'use strict';
// Organisation OS — central HOWDI Admin API, contract v1.0 (consumed by Codex Main's separate Admin application).
//
// Base path /api/admin/v1/org. Named admin sessions only: the shared HOWDI_ADMIN_TOKEN and organisation-member sessions
// are refused. Roles: org_reviewer, org_supervisor, org_auditor.
//
//   GET  /health/contract                    any org admin role       { contract: "1.0" }
//   GET  /applications?status=&cursor=       reviewer, supervisor     application queue
//   GET  /tenants/{code}                     reviewer, supervisor, auditor   record, history, member counts by role
//   POST /tenants/{code}/transitions         reviewer (correction/reject/start review), supervisor (all legal)
//        headers: Idempotency-Key   body: { to, reason_code, expected_status }   (free-text `reason` → 400)
//        200: { status: "success", code, tenant_status, audit_seq, replayed }
//   GET  /tenants/{code}/audit?cursor=       supervisor, auditor      events + chain verification; the read is audited
//
// Never returned: internal ids, phone numbers, e-mail, wallet, personal messages, other roles, Spark memory.
// No endpoint moves money. Admins can never edit an organisation's members or settings through this API.
const { createOrgDb, createReadiness, OrgError } = require('./org-db.cjs');
const { appendAudit, verifyChain } = require('./org-audit.cjs');
const { transitionTenant, CODE_RE, isReasonCodeFor, TRANSITIONS, REASON_CODES, canTransition } = require('./org-tenants.cjs');
const V = require('./org-verification.cjs'); // organisation verification (0029)
const { ok, fail, readJson, handleError } = require('./org-http.cjs');
const crypto = require('node:crypto');

const CONTRACT = '1.1'; // 1.1: transitions take reason_code (controlled codes); free-text reason is refused and never returned
const BASE = '/api/admin/v1/org';
const ROLES = ['org_reviewer', 'org_supervisor', 'org_auditor'];
const QUEUE_STATUSES = ['applied', 'under_verification', 'correction_requested'];
const IDEMPOTENCY_RE = /^[A-Za-z0-9_-]{16,80}$/;
const PAGE = 50;

const encodeCursor = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function decodeCursor(s) {
  if (!s) return null;
  try { const o = JSON.parse(Buffer.from(String(s), 'base64url').toString('utf8')); return o && typeof o === 'object' ? o : null; } catch { return null; }
}

// Roles for named admin sessions. Per-person admin roles belong to the separate Admin application (Codex Main) and are
// not built yet. Until then roles are mapped ONLY for explicitly configured test identities, and only when
// NODE_ENV=development|test AND HOWDI_ORG_ADMIN_DEV=1:
//   HOWDI_ORG_ADMIN_DEV_IDENTITIES="test.reviewer=org_reviewer;test.lead=org_supervisor|org_auditor"
// Identity names must start with "test." so a real admin account (for example the non-production default "admin")
// can never be mapped. Any other session, any other environment, or a malformed entry gets no roles (403 everywhere).
const DEV_IDENTITY_RE = /^test\.[a-z0-9][a-z0-9._-]{0,62}$/;
function parseDevIdentities(raw) {
  const map = new Map();
  for (const entry of String(raw || '').split(';')) {
    const [name, roles, extra] = entry.split('=').map((s) => (s || '').trim());
    if (!name && !roles) continue;
    if (extra !== undefined || !DEV_IDENTITY_RE.test(name)) continue;
    const list = String(roles || '').split('|').map((r) => r.trim()).filter((r) => ROLES.includes(r));
    if (list.length) map.set(name, [...new Set(list)]);
  }
  return map;
}
function devAdminRoles(env = process.env) {
  // Fail closed: production, staging or any unset/unknown NODE_ENV maps nothing, whatever else is configured.
  const enabled = ['development', 'test'].includes(String(env.NODE_ENV || '').toLowerCase()) && String(env.HOWDI_ORG_ADMIN_DEV || '') === '1';
  const identities = enabled ? parseDevIdentities(env.HOWDI_ORG_ADMIN_DEV_IDENTITIES) : new Map();
  return function rolesFor(session) {
    if (!enabled || !session || typeof session.username !== 'string') return [];
    return [...(identities.get(session.username) || [])];
  };
}

// Audit API response allowlists. Each event type returns only the detail fields listed here, and each value must pass
// its check (scalar, expected format). Anything else in the stored detail — unexpected keys, nested objects or arrays,
// idempotency keys, internal ids — is never returned. Unknown event types return an empty detail.
const STATUS_SET = new Set(['applied', 'under_verification', 'correction_requested', 'approved', 'rejected', 'provisioned',
  'handed_over', 'active', 'suspended', 'closing', 'closed']);
const MEMBERSHIP_STATUS_SET = new Set(['invited', 'active', 'suspended', 'ended']);
const KIND_SET = new Set(['store', 'school', 'college', 'startup', 'other']);
const isRoleCode = (v) => typeof v === 'string' && /^[a-z][a-z0-9_]{0,39}$/.test(v);
const inSet = (set) => (v) => typeof v === 'string' && set.has(v);
const SUBJECT = Symbol('subject'); // resolved from subject_user_id into a public handle; the id itself is never returned
const AUDIT_DETAIL_ALLOWLIST = {
  'tenant.applied': { kind: inSet(KIND_SET) },
  'tenant.transition': { from: inSet(STATUS_SET), to: inSet(STATUS_SET), reason_code: (v) => typeof v === 'string' },
  'tenant.read': {},
  'evidence.read': {},
  'invitation.created': { kind: inSet(new Set(['employee', 'teacher', 'student', 'guardian', 'member', 'partner'])), role: isRoleCode, existing_identity: (v) => typeof v === 'boolean', [SUBJECT]: true },
  'invitation.accepted': { kind: inSet(new Set(['employee', 'teacher', 'student', 'guardian', 'member', 'partner'])), identity_linked_at_claim: (v) => typeof v === 'boolean' },
  'invitation.declined': { kind: inSet(new Set(['employee', 'teacher', 'student', 'guardian', 'member', 'partner'])) },
  'invitation.revoked': {},
  'employee.updated': { [SUBJECT]: true },
  'membership.offboarded': { employee_record: (v) => typeof v === 'string', context: (v) => typeof v === 'string', [SUBJECT]: true },
  'import.created': { kind: inSet(new Set(['employee', 'student'])), rows: Number.isInteger },
  'import.validated': { valid: Number.isInteger, invalid: Number.isInteger, duplicate: Number.isInteger, existing_user: Number.isInteger, conflict: Number.isInteger },
  'import.applied': { success: Number.isInteger, failed: Number.isInteger },
  'licence.submitted': { licence_type: (v) => typeof v === 'string' && /^[a-z][a-z0-9_]{2,39}$/.test(v), valid_to: (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) },
  'licence.decided': { licence_type: (v) => typeof v === 'string' && /^[a-z][a-z0-9_]{2,39}$/.test(v), decision: inSet(new Set(['verified', 'rejected', 'revoked'])), reason_code: (v) => v === null || (typeof v === 'string' && /^[a-z_]{3,40}$/.test(v)), branch_status: inSet(new Set(['not_required', 'pending', 'verified', 'expired', 'suspended', 'revoked'])) },
  'verification.member_requested': { capability: (v) => typeof v === 'string' && /^[a-z_]{3,32}$/.test(v), [SUBJECT]: true },
  'verification.member_decided': { capability: (v) => typeof v === 'string' && /^[a-z_]{3,32}$/.test(v), decision: inSet(new Set(['verified', 'rejected', 'revoked', 'suspended'])), [SUBJECT]: true },
  'profile.updated': { published: (v) => typeof v === 'boolean' },
  'review.declared': { version: (v) => typeof v === 'string' && /^coi-\d{4}-\d{2}$/.test(v), to: inSet(STATUS_SET) },
  'review.blocked': { conflict_code: (v) => typeof v === 'string' && /^reviewer_[a-z_]{3,40}$/.test(v), to: inSet(STATUS_SET) },
  'evidence.blocked': { conflict_code: (v) => typeof v === 'string' && /^reviewer_[a-z_]{3,40}$/.test(v) },
  'audit.read': { from_seq: (v) => typeof v === 'string' && /^\d{1,18}$/.test(v) },
  'membership.invited': { role: isRoleCode, [SUBJECT]: true },
  'membership.status_changed': { from: inSet(MEMBERSHIP_STATUS_SET), to: inSet(MEMBERSHIP_STATUS_SET), [SUBJECT]: true },
  'membership.created': { role: isRoleCode, via: inSet(new Set(['handover'])), [SUBJECT]: true },
};
const subjectIdOf = (action, detail) => {
  const rule = AUDIT_DETAIL_ALLOWLIST[action];
  const v = detail && detail.subject_user_id;
  return rule && rule[SUBJECT] && typeof v === 'string' && /^\d{1,18}$/.test(v) ? v : null;
};
function auditDetailFor(action, detail, handles) {
  const rule = Object.prototype.hasOwnProperty.call(AUDIT_DETAIL_ALLOWLIST, action) ? AUDIT_DETAIL_ALLOWLIST[action] : null;
  const out = {};
  if (!rule || !detail || typeof detail !== 'object' || Array.isArray(detail)) return out;
  for (const [k, check] of Object.entries(rule)) {
    if (Object.prototype.hasOwnProperty.call(detail, k) && check(detail[k])) out[k] = detail[k];
  }
  if (rule[SUBJECT]) { const id = subjectIdOf(action, detail); out.subject = (id && handles.get(id)) || 'member'; }
  if ('reason_code' in out) { const rc = publicReasonCode(detail); if (rc) out.reason_code = rc; else delete out.reason_code; }
  return out;
}

// Audit reason privacy policy, shared by the audit trail and the organisation history: only a controlled reason code
// that is valid for the transition's target status is ever returned. Stored free text (legacy `reason`, or anything
// planted in detail) is never returned.
function publicReasonCode(detail) {
  if (!detail || typeof detail !== 'object' || Array.isArray(detail)) return null;
  return isReasonCodeFor(detail.to, detail.reason_code) ? detail.reason_code : null;
}

// The declaration a reviewer confirms before every approval (versioned; the text is shown in the admin screen).
// Required for every substantive review decision (founder decision 24 Oct 2026): approve, reject, request corrections.
const DECLARED_DECISIONS = new Set(['approved', 'rejected', 'correction_requested']);
const COI_DECLARATION = { version: 'coi-2026-10', text: 'I have no personal, family, financial or employment relationship with this organisation, its applicant or its representative, and I am not acting for anyone who does.' };

const DOM = require('./org-domains.cjs');
function createOrgAdminApiV1(deps) {
  const { pool, getAdminSession, adminRoles, resolveHandles } = deps;
  // withDevRoles: also accept the test identities from devAdminRoles (they resolve only in NODE_ENV=test|development).
  const devRoles = deps.withDevRoles ? devAdminRoles() : null;
  const db = deps.db || createOrgDb(pool);
  const ready = deps.ready || createReadiness(pool);

  function need(roles, allowed) {
    if (!roles.some((r) => allowed.includes(r))) throw new OrgError(403, 'ADMIN_ROLE_REQUIRED', 'Your admin role cannot do this.');
  }

  // Reviewer independence (conflict of interest). The reviewer's HOWDI customer identities come from deps.reviewerIdentity
  // (verified staff-to-customer link plus any customer account with the staff e-mail). Fail closed: no verified identity,
  // an unavailable check, or any tie to the application (applicant, representative, member) means no decision.
  async function independenceOf(q, admin, tenantId) {
    let idn = null;
    try { idn = deps.reviewerIdentity ? await deps.reviewerIdentity(admin.session) : null; } catch { idn = null; }
    if (!idn) return { independent: false, reason: 'REVIEWER_IDENTITY_UNAVAILABLE' };
    const BY_STATUS = { cooling: 'REVIEWER_LINK_COOLING', pending_approval: 'REVIEWER_LINK_PENDING', identity_unverified: 'REVIEWER_IDENTITY_UNVERIFIED', identity_mismatch: 'REVIEWER_IDENTITY_MISMATCH' };
    if (BY_STATUS[idn.status]) return { independent: false, reason: BY_STATUS[idn.status] };
    if (idn.status !== 'verified') return { independent: false, reason: 'REVIEWER_NOT_LINKED' };
    const ids = [...new Set((idn.userIds || []).map(String).filter((x) => /^[1-9]\d{0,18}$/.test(x)))];
    if (!ids.length) return { independent: false, reason: 'REVIEWER_NOT_LINKED' };
    const hasReps = (await q.query(`SELECT to_regclass('howdi_org.howdi_org_tenant_representatives') IS NOT NULL AS ok`)).rows[0].ok;
    const c = (await q.query(
      `SELECT (t.created_by_user_id::text = ANY($2::text[])) AS applicant,
              ${hasReps ? `EXISTS (SELECT 1 FROM howdi_org.howdi_org_tenant_representatives r WHERE r.tenant_id = t.id AND r.user_id::text = ANY($2::text[]))` : 'FALSE'} AS representative,
              EXISTS (SELECT 1 FROM howdi_org.howdi_org_memberships m WHERE m.tenant_id = t.id AND m.user_id::text = ANY($2::text[])) AS member
       FROM howdi_org.howdi_org_tenants t WHERE t.id = $1`, [tenantId, ids])).rows[0] || {};
    if (c.applicant) return { independent: false, reason: 'REVIEWER_IS_APPLICANT' };
    if (c.representative) return { independent: false, reason: 'REVIEWER_IS_REPRESENTATIVE' };
    if (c.member) return { independent: false, reason: 'REVIEWER_IS_MEMBER' };
    return { independent: true, reason: null };
  }
  // Without an established reviewer identity the record is read-only and the application's personal data is withheld.
  const UNVERIFIED = new Set(['REVIEWER_IDENTITY_UNAVAILABLE', 'REVIEWER_NOT_LINKED', 'REVIEWER_LINK_COOLING', 'REVIEWER_LINK_PENDING', 'REVIEWER_IDENTITY_UNVERIFIED', 'REVIEWER_IDENTITY_MISMATCH']);
  const INDEPENDENCE_TEXT = {
    REVIEWER_IDENTITY_UNAVAILABLE: 'Your independence could not be checked, so no decision can be made. Try again later.',
    REVIEWER_NOT_LINKED: 'Link your HOWDI account before reviewing, so conflicts of interest can be checked.',
    REVIEWER_IS_APPLICANT: 'You applied for this organisation. Another reviewer must decide it.',
    REVIEWER_IS_REPRESENTATIVE: 'You are this organisation\u2019s representative. Another reviewer must decide it.',
    REVIEWER_IS_MEMBER: 'You are or were a member of this organisation. Another reviewer must decide it.',
    REVIEWER_LINK_PENDING: 'Your linked HOWDI account is waiting for approval by another authorised staff member.',
    REVIEWER_IDENTITY_UNVERIFIED: 'A manager has not verified your identity yet, so your independence cannot be established.',
    REVIEWER_IDENTITY_MISMATCH: 'Your linked HOWDI account no longer matches your verified identity. Ask a manager to review it.',
    REVIEWER_LINK_COOLING: 'Your newly linked HOWDI account is in its waiting period. Another reviewer must decide until it ends.',
  };

  async function handle(req, res, url) {
    const p = url.pathname.replace(/\/+$/, '') || '/';
    if (p !== BASE && !p.startsWith(`${BASE}/`)) return false;
    try {
      const r = await ready();
      if (!r.ok) { fail(res, 503, 'ORG_NOT_READY', 'Organisation administration is not available yet.'); return true; }
      const session = await getAdminSession(req);
      if (!session || !session.username || session.viaSharedToken) {
        fail(res, 401, 'ADMIN_SESSION_REQUIRED', 'Sign in with your own HOWDI admin account.'); return true;
      }
      const admin = { username: String(session.username), roles: [...new Set([...(devRoles ? devRoles(session) || [] : []), ...((await adminRoles(session)) || [])])].filter((x) => ROLES.includes(x)), session };
      if (!admin.roles.length) throw new OrgError(403, 'ADMIN_ROLE_REQUIRED', 'Your admin account has no organisation role.');
      const sub = p.slice(BASE.length) || '/';
      let m;

      if (req.method === 'GET' && sub === '/health/contract') { ok(res, { contract: CONTRACT }); return true; }

      if (req.method === 'GET' && sub === '/applications') {
        need(admin.roles, ['org_reviewer', 'org_supervisor', 'org_auditor']); // organisation-level queue metadata only (no personal data)
        const { statusCounts } = require('../admin-application-queue-query.cjs');
        const requestedStatus = url.searchParams.get('status') || 'applied';
        if (requestedStatus !== 'all' && !QUEUE_STATUSES.includes(requestedStatus)) throw new OrgError(400, 'INVALID_STATUS', `status must be one of ${QUEUE_STATUSES.join(', ')} or all`);
        const status = requestedStatus === 'all' ? null : requestedStatus;
        const search = String(url.searchParams.get('q') || url.searchParams.get('search') || '').trim();
        const kind = String(url.searchParams.get('kind') || '').trim().toLowerCase() || null;
        if (search.length > 100) throw new OrgError(400, 'INVALID_SEARCH', 'Search must be at most 100 characters.');
        if (kind && (kind.length > 60 || !/^[a-z0-9_-]+$/.test(kind))) throw new OrgError(400, 'INVALID_KIND_FILTER', 'The kind filter is invalid.');
        if (url.searchParams.has('sort') && url.searchParams.get('sort') !== 'created_at') throw new OrgError(400, 'INVALID_SORT', 'Only created_at sorting is supported.');
        const order = String(url.searchParams.get('order') || 'asc').toLowerCase();
        if (!['asc', 'desc'].includes(order)) throw new OrgError(400, 'INVALID_ORDER', 'Order must be asc or desc.');
        const rawPageSize = url.searchParams.get('pageSize') || url.searchParams.get('limit') || String(PAGE);
        if (!/^\d+$/.test(rawPageSize) || Number(rawPageSize) < 1 || Number(rawPageSize) > PAGE) throw new OrgError(400, 'INVALID_PAGINATION', `pageSize must be between 1 and ${PAGE}.`);
        const pageSize = Number(rawPageSize), term = search ? `%${search}%` : null;
        const cur = decodeCursor(url.searchParams.get('cursor'));
        if (url.searchParams.get('cursor') && (!cur || typeof cur.t !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(cur.t) || Number.isNaN(Date.parse(cur.t)) || !CODE_RE.test(cur.c || ''))) throw new OrgError(400, 'INVALID_CURSOR', 'The cursor is not valid.');
        const cursorOrder = cur?.order || 'asc';
        if (cur?.order && !['asc', 'desc'].includes(cur.order) || cur && cursorOrder !== order) throw new OrgError(400, 'INVALID_CURSOR', 'The cursor does not match the requested sort order.');
        const cursorFilter = crypto.createHash('sha256').update(JSON.stringify({ status: status || 'all', search, kind, pageSize, order })).digest('hex').slice(0, 20);
        if (cur?.filter && cur.filter !== cursorFilter) throw new OrgError(400, 'INVALID_CURSOR', 'The cursor does not match the requested filters.');
        if (cur && !cur.filter && (search || kind || status !== 'applied' || pageSize !== PAGE || order !== 'asc')) throw new OrgError(400, 'INVALID_CURSOR', 'This legacy cursor can only continue the default queue.');
        const tupleOp = order === 'asc' ? '>' : '<';
        const filterSql = `($1::text IS NULL OR t.public_code ILIKE $1 OR t.display_name ILIKE $1) AND ($2::text IS NULL OR lower(t.kind)=$2)`;
        const countsRows = await db.asAdmin(admin.username, async (q) => (await q.query(
          `SELECT t.status AS s,COUNT(*)::int AS n FROM howdi_org.howdi_org_tenants t WHERE ${filterSql} GROUP BY t.status`, [term, kind])).rows);
        const rows = await db.asAdmin(admin.username, async (q) => (await q.query(
          `SELECT t.public_code, t.kind, t.display_name, t.status, t.created_at,
                  to_char(t.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_ts
           FROM howdi_org.howdi_org_tenants t
           WHERE ${filterSql} AND ($3::text IS NULL OR t.status=$3)
             AND ($4::timestamptz IS NULL OR (t.created_at,t.public_code) ${tupleOp} ($4::timestamptz,$5::text))
           ORDER BY t.created_at ${order.toUpperCase()},t.public_code ${order.toUpperCase()} LIMIT $6`,
          [term, kind, status, cur ? cur.t : null, cur ? cur.c : null, pageSize + 1])).rows);
        const page = rows.slice(0, pageSize);
        const total = await db.asAdmin(admin.username, async (q) => Number((await q.query(
          `SELECT COUNT(*)::int AS n FROM howdi_org.howdi_org_tenants t WHERE ${filterSql} AND ($3::text IS NULL OR t.status=$3)`, [term, kind, status])).rows[0].n));
        const extra = await db.asAdmin(admin.username, async (q) => {
          if (!page.length || !(await V.hasVerificationTables(q))) return new Map();
          const r = (await q.query(
            `SELECT t.public_code, d.revision, (SELECT count(*)::int FROM howdi_org.howdi_org_authority_evidence e WHERE e.tenant_id = t.id) AS documents
             FROM howdi_org.howdi_org_tenants t LEFT JOIN howdi_org.howdi_org_application_details d ON d.tenant_id = t.id
             WHERE t.public_code = ANY($1::text[])`, [page.map((t) => t.public_code)])).rows;
          return new Map(r.map((x) => [x.public_code, x]));
        });
        const now = Date.now();
        ok(res, {
          applications: page.map((t) => { const x = extra.get(t.public_code); return { code: t.public_code, kind: t.kind, name: t.display_name, status: t.status,
            submitted_at: new Date(t.created_at).toISOString(), waiting_hours: Math.floor((now - new Date(t.created_at).getTime()) / 3600e3),
            ...(x ? { revision: x.revision || 1, resubmitted: (x.revision || 1) > 1, documents: x.documents } : {}) }; }),
          counts: statusCounts(countsRows, [...STATUS_SET]),
          pagination: { pageSize, total, hasMore: rows.length > pageSize },
          next_cursor: rows.length > pageSize ? encodeCursor({ t: page[page.length - 1].cursor_ts, c: page[page.length - 1].public_code, order, filter: cursorFilter }) : null,
        });
        return true;
      }

      if ((m = sub.match(/^\/tenants\/([^/]+)$/)) && req.method === 'GET') {
        need(admin.roles, ['org_reviewer', 'org_supervisor', 'org_auditor']);
        const code = m[1];
        if (!CODE_RE.test(code)) throw new OrgError(404, 'NOT_FOUND', 'Organisation not found.');
        const out = await db.asAdmin(admin.username, async (q) => {
          const t = (await q.query(`SELECT id, public_code, kind, display_name, status, created_at, updated_at
                                    FROM howdi_org.howdi_org_tenants WHERE public_code = $1`, [code])).rows[0];
          if (!t) throw new OrgError(404, 'NOT_FOUND', 'Organisation not found.');
          const counts = (await q.query(
            `SELECT b.code AS role, count(*)::int AS n FROM howdi_org.howdi_org_memberships mm
             JOIN howdi_org.howdi_org_role_bundles b ON b.id = mm.bundle_id
             WHERE mm.tenant_id = $1 AND mm.status = 'active' GROUP BY b.code ORDER BY b.code`, [t.id])).rows;
          const history = (await q.query(
            `SELECT seq, actor_kind, actor_admin, detail, created_at FROM howdi_org.howdi_org_audit_events
             WHERE tenant_id = $1 AND action IN ('tenant.applied', 'tenant.transition') ORDER BY seq`, [t.id])).rows;
          const viewer = await independenceOf(q, admin, t.id);
          let application = null;
          if (UNVERIFIED.has(viewer.reason) && await V.hasVerificationTables(q)) application = { restricted: true };
          else if (await V.hasVerificationTables(q)) {
            const rep = (await q.query(`SELECT user_id, position_title, verification_status, contact_verified_at, contact_channel, declared_at FROM howdi_org.howdi_org_tenant_representatives WHERE tenant_id = $1`, [t.id])).rows[0];
            const x = (await V.applicationExtras(q, [t.id])).get(String(t.id));
            const reviews = (await q.query(`SELECT revision, decision, reason_code, checks, reviewer_admin, decided_at FROM howdi_org.howdi_org_reviews WHERE tenant_id = $1 ORDER BY decided_at, id`, [t.id])).rows;
            const files = (await q.query(`SELECT public_ref, file_mime, file_size, file_sha256 FROM howdi_org.howdi_org_authority_evidence WHERE tenant_id = $1`, [t.id])).rows;
            const fmeta = new Map(files.map((f) => [f.public_ref, f]));
            application = { rep, details: x.details, evidence: x.evidence.map((e) => ({ ...e, file_mime: fmeta.get(e.ref).file_mime, file_size: fmeta.get(e.ref).file_size, sha256: fmeta.get(e.ref).file_sha256 })), reviews };
          }
          // Reading an organisation's record (including its lifecycle reasons) is itself audited.
          await appendAudit(q, { tenantId: t.id, actorKind: 'howdi_admin', actorAdmin: admin.username, action: 'tenant.read',
            subjectType: 'tenant', subjectRef: t.public_code, detail: {} });
          return { t, counts, history, application, viewer };
        });
        ok(res, {
          tenant: { code: out.t.public_code, kind: out.t.kind, name: out.t.display_name, status: out.t.status,
            created_at: new Date(out.t.created_at).toISOString(), updated_at: new Date(out.t.updated_at).toISOString() },
          declaration: { ...COI_DECLARATION, required_for: [...DECLARED_DECISIONS] },
          viewer: { roles: admin.roles, independent: out.viewer.independent, conflict_code: out.viewer.reason || null, message: out.viewer.reason ? INDEPENDENCE_TEXT[out.viewer.reason] : null },
          // Only decisions this caller may actually make right now: role AND independence. Nothing is offered otherwise.
          actions: out.viewer.independent ? (TRANSITIONS[out.t.status] || []).filter((to) => canTransition(admin.roles, to)).map((to) => ({ to, reason_codes: REASON_CODES[to] || [] })) : [],
          member_counts: Object.fromEntries(out.counts.map((c) => [c.role, c.n])),
          application: out.application && out.application.restricted ? { restricted: true } : out.application ? await (async () => {
            const a = out.application; const hs = a.rep ? await resolveHandles([String(a.rep.user_id)]) : new Map();
            return {
              details: a.details,
              representative: a.rep ? { handle: hs.get(String(a.rep.user_id)) || null, position_title: a.rep.position_title, verification_status: a.rep.verification_status,
                contact_verified_at: a.rep.contact_verified_at ? new Date(a.rep.contact_verified_at).toISOString() : null, contact_channel: a.rep.contact_channel || null,
                declared_at: new Date(a.rep.declared_at).toISOString() } : null,
              evidence: a.evidence,
              reviews: a.reviews.map((r) => ({ revision: r.revision, decision: r.decision, reason_code: r.reason_code, checks: r.checks, reviewer: r.reviewer_admin, decided_at: new Date(r.decided_at).toISOString() })),
              approval_requires: V.REQUIRED_CHECKS,
            };
          })() : null,
          history: out.history.map((h) => ({ seq: String(h.seq), by: h.actor_kind === 'howdi_admin' ? h.actor_admin : h.actor_kind === 'member' ? 'applicant' : 'system',
            from: STATUS_SET.has(h.detail && h.detail.from) ? h.detail.from : null, to: STATUS_SET.has(h.detail && h.detail.to) ? h.detail.to : 'applied',
            reason_code: publicReasonCode(h.detail), at: new Date(h.created_at).toISOString() })),
        });
        return true;
      }

      if ((m = sub.match(/^\/tenants\/([^/]+)\/transitions$/)) && req.method === 'POST') {
        const key = String(req.headers['idempotency-key'] || '');
        if (!IDEMPOTENCY_RE.test(key)) throw new OrgError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Send an Idempotency-Key header (16–80 letters, digits, - or _).');
        const body = await readJson(req);
        let blocked = null;
        // Every substantive decision carries the reviewer's conflict-of-interest declaration, recorded in the same transaction as the decision.
        const d = body.declaration;
        // (Callers whose role cannot approve at all get the role refusal from the transition itself.)
        if (DECLARED_DECISIONS.has(body.to) && canTransition(admin.roles, body.to) && !(d && typeof d === 'object' && d.no_conflict === true && d.version === COI_DECLARATION.version)) {
          throw new OrgError(400, 'COI_DECLARATION_REQUIRED', `Confirm the conflict-of-interest declaration (${COI_DECLARATION.version}) before this decision.`);
        }
        const guard = async (q, t) => {
          const ind = await independenceOf(q, admin, t.id);
          if (!ind.independent) { blocked = { tenantId: t.id, code: t.public_code, reason: ind.reason }; throw new OrgError(409, ind.reason, INDEPENDENCE_TEXT[ind.reason]); }
        };
        const onApply = DECLARED_DECISIONS.has(body.to) ? (q, t) => appendAudit(q, { tenantId: t.id, actorKind: 'howdi_admin', actorAdmin: admin.username, action: 'review.declared', subjectType: 'tenant', subjectRef: t.public_code, detail: { version: COI_DECLARATION.version, to: body.to } }) : null;
        let result;
        try {
          result = await transitionTenant(db, { admin, code: m[1], to: body.to, reason: body.reason, reasonCode: body.reason_code, expectedStatus: body.expected_status, idempotencyKey: key, checks: body.checks, guard, onApply });
        } catch (e) {
          // The refused attempt is recorded in its own transaction (the decision's transaction was rolled back).
          if (blocked) await db.asAdmin(admin.username, (q) => appendAudit(q, { tenantId: blocked.tenantId, actorKind: 'howdi_admin', actorAdmin: admin.username, action: 'review.blocked', subjectType: 'tenant', subjectRef: blocked.code, detail: { conflict_code: blocked.reason.toLowerCase(), to: typeof body.to === 'string' ? body.to.slice(0, 30) : null } })).catch(() => {});
          throw e;
        }
        ok(res, result);
        return true;
      }

      // Evidence of authority: only a named reviewer or supervisor may open a file; every opening is audited.
      if ((m = sub.match(/^\/tenants\/([^/]+)\/evidence\/([^/]+)$/)) && req.method === 'GET') {
        need(admin.roles, ['org_reviewer', 'org_supervisor']);
        const code = m[1]; const ref = m[2];
        if (!CODE_RE.test(code) || !V.REF_RE.test(ref)) throw new OrgError(404, 'NOT_FOUND', 'Document not found.');
        let refused = null;
        const f = await db.asAdmin(admin.username, async (q) => {
          const row = (await q.query(`SELECT e.storage_key, e.file_mime, e.file_sha256, t.id AS tenant_id FROM howdi_org.howdi_org_authority_evidence e
            JOIN howdi_org.howdi_org_tenants t ON t.id = e.tenant_id WHERE t.public_code = $1 AND e.public_ref = $2`, [code, ref])).rows[0];
          if (!row) throw new OrgError(404, 'NOT_FOUND', 'Document not found.');
          // Documents need an established reviewer identity (verified link); the refusal is recorded below.
          const ind = await independenceOf(q, admin, row.tenant_id);
          if (UNVERIFIED.has(ind.reason)) { refused = { tenantId: row.tenant_id, reason: ind.reason }; throw new OrgError(409, ind.reason, INDEPENDENCE_TEXT[ind.reason]); }
          await appendAudit(q, { tenantId: row.tenant_id, actorKind: 'howdi_admin', actorAdmin: admin.username, action: 'evidence.read', subjectType: 'evidence', subjectRef: ref, detail: {} });
          return row;
        }).catch(async (e) => {
          if (refused) await db.asAdmin(admin.username, (q) => appendAudit(q, { tenantId: refused.tenantId, actorKind: 'howdi_admin', actorAdmin: admin.username, action: 'evidence.blocked', subjectType: 'evidence', subjectRef: ref, detail: { conflict_code: refused.reason.toLowerCase() } })).catch(() => {});
          throw e;
        });
        const fp = require('path').join(V.evidenceDir(), require('path').basename(f.storage_key));
        let buf; try { buf = require('fs').readFileSync(fp); } catch { throw new OrgError(404, 'NOT_FOUND', 'Document not found.'); }
        if (require('crypto').createHash('sha256').update(buf).digest('hex') !== f.file_sha256) throw new OrgError(409, 'FILE_INTEGRITY', 'The stored document does not match its record.');
        res.writeHead(200, { 'Content-Type': f.file_mime, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'attachment', 'Content-Security-Policy': "default-src 'none'" });
        res.end(buf);
        return true;
      }

      if ((m = sub.match(/^\/tenants\/([^/]+)\/audit$/)) && req.method === 'GET') {
        need(admin.roles, ['org_supervisor', 'org_auditor']);
        const code = m[1];
        if (!CODE_RE.test(code)) throw new OrgError(404, 'NOT_FOUND', 'Organisation not found.');
        const cur = decodeCursor(url.searchParams.get('cursor'));
        const after = cur && /^\d{1,18}$/.test(String(cur.s || '')) ? String(cur.s) : '0';
        const out = await db.asAdmin(admin.username, async (q) => {
          const t = (await q.query(`SELECT id, public_code FROM howdi_org.howdi_org_tenants WHERE public_code = $1`, [code])).rows[0];
          if (!t) throw new OrgError(404, 'NOT_FOUND', 'Organisation not found.');
          const verification = await verifyChain(q, t.id);
          const events = (await q.query(
            `SELECT seq, actor_kind, actor_user_id, actor_admin, action, subject_type, subject_ref, detail, created_at, hash
             FROM howdi_org.howdi_org_audit_events WHERE tenant_id = $1 AND seq > $2 ORDER BY seq LIMIT ${PAGE + 1}`,
            [t.id, after])).rows;
          // Reading an organisation's audit trail is itself audited.
          await appendAudit(q, { tenantId: t.id, actorKind: 'howdi_admin', actorAdmin: admin.username, action: 'audit.read',
            subjectType: 'tenant', subjectRef: t.public_code, detail: { from_seq: after } });
          return { verification, events };
        });
        const page = out.events.slice(0, PAGE);
        const ids = [];
        for (const e of page) { if (e.actor_user_id) ids.push(String(e.actor_user_id)); const sid = subjectIdOf(e.action, e.detail); if (sid) ids.push(sid); }
        const handles = await resolveHandles(ids);
        ok(res, {
          verification: { ok: out.verification.ok, count: out.verification.count, head: out.verification.head || null,
            broken_at: out.verification.brokenAt || null, problem: out.verification.problem || null },
          events: page.map((e) => {
            const detail = auditDetailFor(e.action, e.detail, handles);
            return {
              seq: String(e.seq), action: e.action, subject_type: e.subject_type, subject: e.subject_ref, detail,
              actor: e.actor_kind === 'howdi_admin' ? { kind: 'howdi_admin', name: e.actor_admin }
                : e.actor_kind === 'member' ? { kind: 'member', handle: handles.get(String(e.actor_user_id)) || null } : { kind: 'system' },
              at: new Date(e.created_at).toISOString(), hash: Buffer.from(e.hash).toString('hex'),
            };
          }),
          next_cursor: out.events.length > PAGE ? encodeCursor({ s: String(page[page.length - 1].seq) }) : null,
        });
        return true;
      }

      // Operational verification decisions (supervisor): branch licences, member capabilities, expiry sweep (steps L–P)
      if ((m = sub.match(/^\/tenants\/([^/]+)\/licences\/(LIC-[A-Z2-7]{8})\/decide$/)) && req.method === 'POST') {
        need(admin.roles, ['org_supervisor']); const body = await readJson(req);
        ok(res, await DOM.adminDecideLicence(db, admin, { code: m[1], licence: m[2], decision: body.decision, reasonCode: body.reason_code })); return true;
      }
      if ((m = sub.match(/^\/tenants\/([^/]+)\/members\/verifications\/decide$/)) && req.method === 'POST') {
        need(admin.roles, ['org_supervisor']); const body = await readJson(req);
        const uid = body.handle && deps.resolveHandle ? await deps.resolveHandle(String(body.handle).replace(/^@/, '')) : null;
        if (!uid) throw new OrgError(404, 'PERSON_NOT_FOUND', 'No HOWDI member has that @handle.');
        ok(res, await DOM.adminDecideMember(db, admin, { code: m[1], userId: uid, capability: body.capability, decision: body.decision, validTo: body.valid_to })); return true;
      }
      if (sub === '/verification/expiry-sweep' && req.method === 'POST') { need(admin.roles, ['org_supervisor']); ok(res, await DOM.expirySweep(db, admin)); return true; }

      fail(res, 404, 'NOT_FOUND', 'Not found.');
      return true;
    } catch (e) { handleError(res, e); return true; }
  }

  return { handle };
}

module.exports = { COI_DECLARATION, DECLARED_DECISIONS, createOrgAdminApiV1, devAdminRoles, parseDevIdentities, auditDetailFor, publicReasonCode, AUDIT_DETAIL_ALLOWLIST, CONTRACT, ROLES };
