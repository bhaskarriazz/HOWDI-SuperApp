'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const IDENTITY_SELECTOR = /^(user_?id|actor_?id|owner_?id|person_?user_?id|organization_?id|org_?id|role|guardian_?id|subject_?owner_?id)$/i;
const SCOPE_VALUES = new Set(['subject.read', 'subject.manage', 'subject.claim']);
const RELATIONSHIP_TYPES = new Set(['GUARDIAN', 'CO_OWNER', 'DELEGATE']);
const APPROVAL_RESOURCE = 'SUBJECT_RELATIONSHIP';
const APPROVAL_ACTION = 'ACTIVATE';

function fail(code, status = 409) { return Object.assign(new Error(code), { code, status }); }
function digest(value) { return crypto.createHash('sha256').update(String(value)).digest('hex'); }
function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${stable(value[k])}`).join(',')}}`;
  return JSON.stringify(value);
}

async function ensureSubjectFoundationSchema(db) {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'migrations', '20261018-subject-relationship-approval-foundation.sql'), 'utf8');
  await db.query(sql);
}

function createSubjectFoundation({ pool, authContext, send, readBody }) {
  if (!pool || !authContext || !send || !readBody) throw new TypeError('SUBJECT_FOUNDATION_DEPENDENCIES_REQUIRED');
  const reply = (res, status, payload) => { send(res, status, payload); return true; };

  async function tx(fn) {
    const c = await pool.connect();
    let open = false;
    try { await c.query('BEGIN'); open = true; const result = await fn(c); await c.query('COMMIT'); open = false; return result; }
    catch (e) { if (open) await c.query('ROLLBACK'); throw e; }
    finally { c.release(); }
  }

  async function lockActor(c, ctx) {
    const r = (await c.query(`SELECT s.id AS session_id, s.user_id, u.account_status
      FROM user_sessions s JOIN users u ON u.id=s.user_id
      WHERE s.id=$1 AND s.user_id=$2 AND s.is_active=TRUE AND s.expires_at>NOW()
        AND u.is_active=TRUE AND u.account_status='ACTIVE'
      FOR SHARE OF s,u`, [ctx.sessionId, ctx.userId])).rows[0];
    if (!r) throw fail('AUTH_REQUIRED', 401);
    return r;
  }

  async function currentOrg(c, actor) {
    return (await c.query(`SELECT sc.organization_id, sc.id AS context_id
      FROM session_contexts sc
      JOIN user_sessions s ON s.id=sc.session_id AND s.user_id=sc.user_id AND s.is_active=TRUE AND s.expires_at>NOW()
      JOIN users u ON u.id=sc.user_id AND u.is_active=TRUE AND u.account_status='ACTIVE'
      JOIN organizations o ON o.id=sc.organization_id AND o.lifecycle_status='ACTIVE'
      JOIN organization_membership_episodes me ON me.organization_id=o.id AND me.user_id=sc.user_id
        AND me.effective_to IS NULL AND me.lifecycle_status='ACTIVE'
      WHERE sc.session_id=$1 AND sc.user_id=$2 AND sc.revoked_at IS NULL AND sc.expires_at>NOW()
        AND EXISTS (SELECT 1 FROM organization_membership_roles mr
          JOIN organization_roles r ON r.id=mr.role_id AND r.organization_id=o.id AND r.lifecycle_status='ACTIVE'
          JOIN organization_role_permissions rp ON rp.role_id=r.id
          WHERE mr.membership_id=me.id AND mr.lifecycle_status='ACTIVE')
      FOR SHARE OF sc,s,u,o,me`, [actor.session_id, actor.user_id])).rows[0] || null;
  }

  async function requirePermission(c, actor, orgId, permissionKey) {
    const row = (await c.query(`SELECT me.id AS membership_id
      FROM session_contexts sc
      JOIN user_sessions s ON s.id=sc.session_id AND s.user_id=sc.user_id AND s.is_active=TRUE AND s.expires_at>NOW()
      JOIN users u ON u.id=sc.user_id AND u.is_active=TRUE AND u.account_status='ACTIVE'
      JOIN organizations o ON o.id=sc.organization_id AND o.lifecycle_status='ACTIVE'
      JOIN organization_membership_episodes me ON me.organization_id=o.id AND me.user_id=sc.user_id
        AND me.lifecycle_status='ACTIVE' AND me.effective_to IS NULL
      JOIN organization_membership_roles mr ON mr.membership_id=me.id AND mr.lifecycle_status='ACTIVE'
      JOIN organization_roles r ON r.id=mr.role_id AND r.organization_id=o.id AND r.lifecycle_status='ACTIVE'
      JOIN organization_role_permissions rp ON rp.role_id=r.id
      JOIN organization_permissions p ON p.id=rp.permission_id AND p.permission_key=$4
      WHERE sc.session_id=$1 AND sc.user_id=$2 AND sc.organization_id=$3
        AND sc.revoked_at IS NULL AND sc.expires_at>NOW()
      LIMIT 1 FOR SHARE OF sc,s,u,o,me,mr,r,rp,p`,
    [actor.session_id, actor.user_id, orgId, permissionKey])).rows[0];
    if (!row) throw fail('ORGANIZATION_PERMISSION_REQUIRED', 403);
    return row;
  }

  function idempotency(req) {
    const key = String(req.headers['idempotency-key'] || '').trim();
    if (!/^[A-Za-z0-9._:-]{16,128}$/.test(key)) throw fail('IDEMPOTENCY_KEY_REQUIRED', 400);
    return key;
  }

  async function canReadSubject(c, actor, subject) {
    if (subject.lifecycle_status !== 'ACTIVE') return false;
    if (subject.organization_id != null) {
      const context = await currentOrg(c, actor);
      if (!context || String(context.organization_id) !== String(subject.organization_id)) return false;
      await requirePermission(c, actor, subject.organization_id, 'subjects.read');
    }
    if (String(subject.person_user_id || '') === String(actor.user_id)) return true;
    return (await c.query(`SELECT 1 FROM subject_relationships r
      WHERE r.subject_id=$1 AND r.person_user_id=$2 AND r.lifecycle_status='ACTIVE'
        AND r.effective_from<=NOW() AND (r.effective_to IS NULL OR r.effective_to>NOW())
        AND 'subject.read'=ANY(r.scope)`, [subject.id, actor.user_id])).rowCount > 0;
  }

  async function handle(req, res, url) {
    const pathname = url.pathname.replace(/\/+$/, '') || '/';
    const subjectPath = pathname === '/api/subjects' || pathname.startsWith('/api/subjects/');
    const approvalPath = pathname === '/api/approvals' || pathname.startsWith('/api/approvals/');
    if (!subjectPath && !approvalPath) return false;

    try {
      const ctx = await authContext(req);
      if (!ctx) return reply(res, 401, { ok: false, code: 'AUTH_REQUIRED' });
      const body = req.method === 'GET' ? {} : await readBody(req);
      if (body && Object.keys(body).some(k => IDENTITY_SELECTOR.test(k))) throw fail('CLIENT_AUTHORITY_SELECTOR_DENIED', 403);
      const result = await tx(async c => {
        const actor = await lockActor(c, ctx);

        if (req.method === 'POST' && pathname === '/api/subjects') {
          const scope = body.scope == null ? 'PERSONAL' : String(body.scope);
          if (!['PERSONAL', 'ORGANIZATION'].includes(scope)) throw fail('INVALID_SCOPE', 400);
          const key = idempotency(req);
          let organizationId = null;
          if (scope === 'ORGANIZATION') {
            const selected = await currentOrg(c, actor);
            if (!selected) throw fail('CONTEXT_REQUIRED', 409);
            await requirePermission(c, actor, selected.organization_id, 'subjects.create');
            organizationId = selected.organization_id;
          }
          const fingerprint = digest(stable({ scope, organizationId: organizationId == null ? null : String(organizationId) }));
          const inserted = (await c.query(`INSERT INTO subjects(organization_id,created_by_user_id,idempotency_key,request_fingerprint)
            VALUES($1,$2,$3,$4) ON CONFLICT(created_by_user_id,idempotency_key) DO NOTHING
            RETURNING id,public_ref,lifecycle_status,organization_id,person_user_id`,
          [organizationId, actor.user_id, key, fingerprint])).rows[0];
          if (inserted) {
            await c.query("INSERT INTO subject_events(subject_id,actor_user_id,event_kind,event_detail) VALUES($1,$2,'CREATED',$3::jsonb)", [inserted.id, actor.user_id, JSON.stringify({ scope })]);
            return { status: 201, payload: { ok: true, subjectRef: inserted.public_ref, status: inserted.lifecycle_status, scope } };
          }
          const old = (await c.query('SELECT id,public_ref,lifecycle_status,request_fingerprint,organization_id FROM subjects WHERE created_by_user_id=$1 AND idempotency_key=$2 FOR UPDATE', [actor.user_id, key])).rows[0];
          if (!old || old.request_fingerprint !== fingerprint) throw fail('IDEMPOTENCY_KEY_REUSED', 409);
          return { status: 200, payload: { ok: true, subjectRef: old.public_ref, status: old.lifecycle_status, scope, replayed: true } };
        }

        let m;
        if (req.method === 'POST' && (m = pathname.match(/^\/api\/subjects\/([0-9a-f-]{36})\/link-self$/i))) {
          const subject = (await c.query('SELECT id,public_ref,created_by_user_id,person_user_id,lifecycle_status FROM subjects WHERE public_ref=$1 FOR UPDATE', [m[1]])).rows[0];
          if (!subject) throw fail('SUBJECT_NOT_FOUND', 404);
          if (subject.lifecycle_status !== 'ACTIVE') throw fail('SUBJECT_INACTIVE', 409);
          if (String(subject.person_user_id || '') === String(actor.user_id)) return { status: 200, payload: { ok: true, subjectRef: subject.public_ref, linked: true, replayed: true } };
          if (subject.person_user_id != null || String(subject.created_by_user_id) !== String(actor.user_id)) throw fail('SUBJECT_LINK_NOT_AUTHORIZED', 403);
          await c.query('UPDATE subjects SET person_user_id=$2,updated_at=NOW() WHERE id=$1', [subject.id, actor.user_id]);
          await c.query("INSERT INTO subject_events(subject_id,actor_user_id,event_kind,event_detail) VALUES($1,$2,'PERSON_LINKED','{}'::jsonb)", [subject.id, actor.user_id]);
          return { status: 200, payload: { ok: true, subjectRef: subject.public_ref, linked: true } };
        }

        if (req.method === 'POST' && (m = pathname.match(/^\/api\/subjects\/([0-9a-f-]{36})\/relationships$/i))) {
          const subject = (await c.query('SELECT id,public_ref,organization_id,lifecycle_status FROM subjects WHERE public_ref=$1 FOR SHARE', [m[1]])).rows[0];
          if (!subject) throw fail('SUBJECT_NOT_FOUND', 404);
          if (subject.lifecycle_status !== 'ACTIVE') throw fail('SUBJECT_INACTIVE', 409);
          const type = String(body.relationshipType || '').toUpperCase();
          if (!RELATIONSHIP_TYPES.has(type)) throw fail('INVALID_RELATIONSHIP_TYPE', 400);
          const scope = Array.isArray(body.scope) ? [...new Set(body.scope.map(String))].sort() : ['subject.read'];
          if (!scope.length || scope.some(s => !SCOPE_VALUES.has(s))) throw fail('INVALID_RELATIONSHIP_SCOPE', 400);
          if (scope.some(s => s !== 'subject.read')) throw fail('ELEVATED_RELATIONSHIP_SCOPE_REQUIRES_SEPARATE_POLICY', 403);
          if (subject.organization_id != null) {
            const selected = await currentOrg(c, actor);
            if (!selected || String(selected.organization_id) !== String(subject.organization_id)) throw fail('ORGANIZATION_CONTEXT_REQUIRED', 403);
            await requirePermission(c, actor, subject.organization_id, 'subjects.relationship.request');
          }
          const evidenceRef = String(body.consentEvidenceRef || '').trim();
          if (!/^[A-Za-z0-9._:-]{8,180}$/.test(evidenceRef)) throw fail('CONSENT_EVIDENCE_REFERENCE_REQUIRED', 400);
          const key = idempotency(req);
          const evidenceDigest = digest(evidenceRef);
          const fingerprint = digest(stable({ type, scope, evidenceDigest }));
          const inserted = (await c.query(`INSERT INTO subject_relationships(subject_id,person_user_id,relationship_type,lifecycle_status,scope,consent_evidence_digest,idempotency_key,request_fingerprint,created_by_user_id)
            VALUES($1,$2,$3,'PENDING',$4::text[],$5,$6,$7,$2)
            ON CONFLICT(subject_id,person_user_id,idempotency_key) DO NOTHING
            RETURNING id,public_ref,lifecycle_status,scope`, [subject.id, actor.user_id, type, scope, evidenceDigest, key, fingerprint])).rows[0];
          if (inserted) {
            await c.query("INSERT INTO subject_relationship_events(relationship_id,actor_user_id,event_kind,event_detail) VALUES($1,$2,'REQUESTED',$3::jsonb)", [inserted.id, actor.user_id, JSON.stringify({ relationshipType: type, scope })]);
            return { status: 201, payload: { ok: true, relationshipRef: inserted.public_ref, status: inserted.lifecycle_status, scope: inserted.scope } };
          }
          const old = (await c.query('SELECT id,public_ref,lifecycle_status,scope,request_fingerprint FROM subject_relationships WHERE subject_id=$1 AND person_user_id=$2 AND idempotency_key=$3 FOR UPDATE', [subject.id, actor.user_id, key])).rows[0];
          if (!old || old.request_fingerprint !== fingerprint) throw fail('IDEMPOTENCY_KEY_REUSED', 409);
          return { status: 200, payload: { ok: true, relationshipRef: old.public_ref, status: old.lifecycle_status, scope: old.scope, replayed: true } };
        }

        if (req.method === 'POST' && (m = pathname.match(/^\/api\/subjects\/([0-9a-f-]{36})\/relationships\/([0-9a-f-]{36})\/revoke$/i))) {
          const rel = (await c.query(`SELECT r.id,r.public_ref,r.person_user_id,r.lifecycle_status,s.id AS subject_id,s.organization_id,s.person_user_id AS subject_person_user_id
            FROM subject_relationships r JOIN subjects s ON s.id=r.subject_id
            WHERE s.public_ref=$1 AND r.public_ref=$2 FOR UPDATE OF r,s`, [m[1], m[2]])).rows[0];
          if (!rel) throw fail('RELATIONSHIP_NOT_FOUND', 404);
          if (rel.lifecycle_status === 'REVOKED') return { status: 200, payload: { ok: true, relationshipRef: rel.public_ref, status: 'REVOKED', replayed: true } };
          let permitted = String(rel.person_user_id) === String(actor.user_id) || String(rel.subject_person_user_id || '') === String(actor.user_id);
          if (!permitted && rel.organization_id != null) {
            const selected = await currentOrg(c, actor);
            if (selected && String(selected.organization_id) === String(rel.organization_id)) {
              try { await requirePermission(c, actor, rel.organization_id, 'subjects.relationship.manage'); permitted = true; } catch (e) { if (e.status !== 403) throw e; }
            }
          }
          if (!permitted) throw fail('RELATIONSHIP_REVOKE_NOT_AUTHORIZED', 403);
          await c.query("UPDATE subject_relationships SET lifecycle_status='REVOKED',effective_to=NOW(),revoked_at=NOW(),revoked_by_user_id=$2 WHERE id=$1", [rel.id, actor.user_id]);
          await c.query("INSERT INTO subject_relationship_events(relationship_id,actor_user_id,event_kind,event_detail) VALUES($1,$2,'REVOKED','{}'::jsonb)", [rel.id, actor.user_id]);
          return { status: 200, payload: { ok: true, relationshipRef: rel.public_ref, status: 'REVOKED' } };
        }

        if (req.method === 'GET' && (m = pathname.match(/^\/api\/subjects\/([0-9a-f-]{36})$/i))) {
          const subject = (await c.query('SELECT id,public_ref,organization_id,person_user_id,lifecycle_status,created_at FROM subjects WHERE public_ref=$1 FOR SHARE', [m[1]])).rows[0];
          if (!subject) throw fail('SUBJECT_NOT_FOUND', 404);
          if (!(await canReadSubject(c, actor, subject))) throw fail('SUBJECT_ACCESS_DENIED', 404);
          return { status: 200, payload: { ok: true, subject: { subjectRef: subject.public_ref, status: subject.lifecycle_status, scope: subject.organization_id == null ? 'PERSONAL/RELATIONSHIP' : 'ORGANIZATION', createdAt: subject.created_at } } };
        }

        if (req.method === 'POST' && pathname === '/api/approvals') {
          const key = idempotency(req);
          if (String(body.resourceType || '') !== APPROVAL_RESOURCE || String(body.actionKey || '') !== APPROVAL_ACTION) throw fail('APPROVAL_RESOURCE_UNSUPPORTED', 400);
          const context = await currentOrg(c, actor);
          if (!context) throw fail('CONTEXT_REQUIRED', 409);
          const resourceRef = String(body.resourceRef || '');
          if (!/^[0-9a-f-]{36}$/i.test(resourceRef)) throw fail('APPROVAL_RESOURCE_INVALID', 400);
          const relationship = (await c.query(`SELECT r.id,r.public_ref,r.lifecycle_status,s.organization_id
            FROM subject_relationships r JOIN subjects s ON s.id=r.subject_id
            WHERE r.public_ref=$1 AND r.lifecycle_status='PENDING' AND s.organization_id=$2
            FOR SHARE OF r,s`, [resourceRef, context.organization_id])).rows[0];
          if (!relationship) throw fail('APPROVAL_RESOURCE_UNAVAILABLE', 404);
          const policy = (await c.query(`SELECT id,policy_version,request_permission_key,decision_permission_key,allow_self_approval FROM approval_policies
            WHERE organization_id=$1 AND resource_type=$2 AND action_key=$3 AND lifecycle_status='ACTIVE'`, [context.organization_id, APPROVAL_RESOURCE, APPROVAL_ACTION])).rows[0];
          if (!policy) throw fail('APPROVAL_POLICY_UNAVAILABLE', 409);
          await requirePermission(c, actor, context.organization_id, policy.request_permission_key);
          const policySnapshot = { version: policy.policy_version, requestPermission: policy.request_permission_key, decisionPermission: policy.decision_permission_key, allowSelfApproval: policy.allow_self_approval };
          const fingerprint = digest(stable({ organizationId: String(context.organization_id), policyId: String(policy.id), policySnapshot, resourceType: APPROVAL_RESOURCE, resourceRef, actionKey: APPROVAL_ACTION }));
          const inserted = (await c.query(`INSERT INTO approval_requests(organization_id,policy_id,policy_version,request_permission_key,decision_permission_key,allow_self_approval,policy_snapshot,resource_type,resource_ref,action_key,requester_user_id,idempotency_key,request_fingerprint)
            VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11,$12,$13) ON CONFLICT(requester_user_id,idempotency_key) DO NOTHING RETURNING id,public_ref`,
          [context.organization_id, policy.id, policy.policy_version, policy.request_permission_key, policy.decision_permission_key, policy.allow_self_approval, JSON.stringify(policySnapshot), APPROVAL_RESOURCE, resourceRef, APPROVAL_ACTION, actor.user_id, key, fingerprint])).rows[0];
          if (inserted) {
            await c.query("INSERT INTO approval_request_events(request_id,sequence_no,event_kind,actor_user_id,reason_code) VALUES($1,1,'REQUESTED',$2,'REQUESTED')", [inserted.id, actor.user_id]);
            return { status: 201, payload: { ok: true, approvalRef: inserted.public_ref, status: 'PENDING' } };
          }
          const old = (await c.query('SELECT id,public_ref,request_fingerprint FROM approval_requests WHERE requester_user_id=$1 AND idempotency_key=$2 FOR UPDATE', [actor.user_id, key])).rows[0];
          if (!old || old.request_fingerprint !== fingerprint) throw fail('IDEMPOTENCY_KEY_REUSED', 409);
          return { status: 200, payload: { ok: true, approvalRef: old.public_ref, status: 'PENDING', replayed: true } };
        }

        if (req.method === 'POST' && (m = pathname.match(/^\/api\/approvals\/([0-9a-f-]{36})\/decision$/i))) {
          const decision = String(body.decision || '').toUpperCase();
          if (!['APPROVED', 'REJECTED'].includes(decision)) throw fail('INVALID_APPROVAL_DECISION', 400);
          const reasonCode = String(body.reasonCode || (decision === 'APPROVED' ? 'APPROVED_BY_POLICY' : 'REJECTED_BY_POLICY'));
          if (!/^[A-Z0-9._:-]{1,80}$/.test(reasonCode)) throw fail('INVALID_APPROVAL_REASON', 400);
          const row = (await c.query(`SELECT ar.*,p.lifecycle_status AS policy_status
            FROM approval_requests ar JOIN approval_policies p ON p.id=ar.policy_id
            WHERE ar.public_ref=$1 FOR UPDATE OF ar,p`, [m[1]])).rows[0];
          if (!row) throw fail('APPROVAL_NOT_FOUND', 404);
          const context = await currentOrg(c, actor);
          if (!context || String(context.organization_id) !== String(row.organization_id) || row.policy_status !== 'ACTIVE') throw fail('APPROVAL_CONTEXT_INVALID', 403);
          await requirePermission(c, actor, row.organization_id, row.decision_permission_key);
          if (!row.allow_self_approval && String(row.requester_user_id) === String(actor.user_id)) throw fail('SELF_APPROVAL_DENIED', 403);
          const latest = (await c.query('SELECT sequence_no,event_kind,actor_user_id FROM approval_request_events WHERE request_id=$1 ORDER BY sequence_no DESC LIMIT 1', [row.id])).rows[0];
          if (latest?.sequence_no === 2) {
            if (latest.event_kind === decision && String(latest.actor_user_id) === String(actor.user_id)) return { status: 200, payload: { ok: true, approvalRef: row.public_ref, status: decision, replayed: true } };
            throw fail('APPROVAL_ALREADY_DECIDED', 409);
          }
          if (!latest || latest.event_kind !== 'REQUESTED') throw fail('APPROVAL_STATE_INVALID', 409);
          if (row.resource_type !== APPROVAL_RESOURCE || row.action_key !== APPROVAL_ACTION) throw fail('APPROVAL_RESOURCE_UNSUPPORTED', 409);
          const relationship = (await c.query(`SELECT r.id,r.public_ref,r.lifecycle_status,s.organization_id
            FROM subject_relationships r JOIN subjects s ON s.id=r.subject_id
            WHERE r.public_ref=$1 FOR UPDATE OF r,s`, [row.resource_ref])).rows[0];
          if (!relationship || String(relationship.organization_id) !== String(row.organization_id) || relationship.lifecycle_status !== 'PENDING') throw fail('APPROVAL_RESOURCE_STALE', 409);
          const next = decision === 'APPROVED' ? 'ACTIVE' : 'REJECTED';
          if (decision === 'APPROVED') await c.query("UPDATE subject_relationships SET lifecycle_status='ACTIVE',effective_from=NOW(),verified_by_user_id=$2 WHERE id=$1", [relationship.id, actor.user_id]);
          else await c.query("UPDATE subject_relationships SET lifecycle_status='REJECTED',effective_to=NOW() WHERE id=$1", [relationship.id]);
          await c.query('INSERT INTO subject_relationship_events(relationship_id,actor_user_id,event_kind,event_detail) VALUES($1,$2,$3,$4::jsonb)', [relationship.id, actor.user_id, decision, JSON.stringify({ reasonCode })]);
          await c.query('INSERT INTO approval_request_events(request_id,sequence_no,event_kind,actor_user_id,reason_code) VALUES($1,2,$2,$3,$4)', [row.id, decision, actor.user_id, reasonCode]);
          return { status: 200, payload: { ok: true, approvalRef: row.public_ref, status: next } };
        }

        throw fail('ROUTE_NOT_FOUND', 404);
      });
      return reply(res, result.status, result.payload);
    } catch (e) {
      const status = e.status || ({ '23505': 409, '23503': 409, '23514': 400, '40001': 409, '40P01': 409 }[e.code] || 503);
      const code = e.status ? e.code : (status === 409 ? 'CONCURRENT_CHANGE_RETRY' : status === 400 ? 'INVALID_INPUT' : 'SUBJECT_FOUNDATION_UNAVAILABLE');
      if (status >= 500) console.error('SUBJECT_FOUNDATION_ERROR', code);
      return reply(res, status, { ok: false, code });
    }
  }

  return { handle };
}

module.exports = { ensureSubjectFoundationSchema, createSubjectFoundation };
