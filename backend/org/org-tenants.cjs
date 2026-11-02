'use strict';
// Organisation OS — tenant lifecycle (ADM-TEN) and memberships.
const crypto = require('crypto');
const { OrgError, isId, lockTenantMembershipChanges } = require('./org-db.cjs');
const { appendAudit, verifyChain } = require('./org-audit.cjs');
const V = require('./org-verification.cjs'); // organisation verification (0029)

// Organisation kinds come from the catalogue howdi_org.howdi_org_kinds (migration 0030): one kernel for every organisation type.
// Before 0030 is applied the kernel keeps the original five. The set is refreshed from the database by refreshKinds(pool).
const KINDS = new Set(['store', 'school', 'college', 'startup', 'other']);
let KIND_ROWS = new Map(); // kind -> { family, label, unit_label, regulated }
async function refreshKinds(q) {
  try {
    const rows = (await q.query(`SELECT kind, family, template_kind, label, unit_label, regulated FROM howdi_org.howdi_org_kinds ORDER BY sort_order`)).rows;
    if (rows.length) { KINDS.clear(); KIND_ROWS = new Map(); for (const r of rows) { KINDS.add(r.kind); KIND_ROWS.set(r.kind, r); } }
  } catch { /* catalogue not migrated yet: original five stay */ }
  return KINDS;
}
const kindInfo = (kind) => KIND_ROWS.get(kind) || null;
// Slice 0 activated stores only. A kind stays refused — no new application, no move into approval or beyond — unless it is named in
// HOWDI_ORG_ACTIVE_KINDS, so every deployment is store-only until someone switches a kind on deliberately
// (for the School OS pilot: HOWDI_ORG_ACTIVE_KINDS=school). Read per call, never cached, so a test or a deployment can set it.
const activeKinds = (env = process.env) => new Set(['store', ...String(env.HOWDI_ORG_ACTIVE_KINDS || '')
  .split(',').map((k) => k.trim().toLowerCase()).filter((k) => KINDS.has(k))]);
const ACTIVE_KINDS = { has: (k) => activeKinds().has(k), get size() { return activeKinds().size; }, [Symbol.iterator]: () => activeKinds()[Symbol.iterator]() };
const ACTIVATION_STATUSES = new Set(['approved', 'provisioned', 'handed_over', 'active']);

// Legal lifecycle transitions. Anything else is refused (ILLEGAL_TRANSITION) and writes no audit event.
const TRANSITIONS = {
  applied: ['under_verification'],
  under_verification: ['correction_requested', 'approved', 'rejected'],
  correction_requested: ['under_verification'],
  approved: ['provisioned'],
  rejected: [],
  provisioned: ['handed_over'],
  handed_over: ['active'],
  active: ['suspended', 'closing'],
  suspended: ['active', 'closing'],
  closing: ['closed'],
  closed: [],
};
// Which admin role may move an organisation INTO a status. Supervisors may do every legal transition.
const REVIEWER_TARGETS = new Set(['under_verification', 'correction_requested', 'rejected']);
const canTransition = (roles, to) => roles.includes('org_supervisor') || (roles.includes('org_reviewer') && REVIEWER_TARGETS.has(to));

// Controlled reason codes for lifecycle transitions (audit privacy policy). Free-text reasons are never accepted, stored
// or returned: an immutable audit trail must not capture names, phone numbers, e-mail addresses or other personal data,
// and free text cannot be reliably screened. Each target status accepts only its own codes.
const REASON_CODES = Object.freeze({
  under_verification: ['review_started', 'correction_received'],
  correction_requested: ['documents_incomplete', 'documents_unreadable', 'details_mismatch'],
  approved: ['documents_verified'],
  rejected: ['ineligible_business', 'documents_invalid', 'duplicate_application', 'applicant_withdrew'],
  provisioned: ['workspace_provisioned'],
  handed_over: ['handover_completed'],
  active: ['activation_confirmed', 'suspension_resolved'],
  suspended: ['policy_violation', 'owner_request', 'security_concern'],
  closing: ['owner_request', 'policy_violation', 'inactivity'],
  closed: ['closure_completed'],
});
const isReasonCodeFor = (to, code) => typeof code === 'string' && Array.isArray(REASON_CODES[to]) && REASON_CODES[to].includes(code);

// Membership status transitions (organisation side).
const MEMBERSHIP_TRANSITIONS = { invited: ['active', 'ended'], active: ['suspended', 'ended'], suspended: ['active', 'ended'], ended: [] };

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function newPublicCode() {
  const bytes = crypto.randomBytes(6);
  let s = 'ORG-';
  for (let i = 0; i < 6; i += 1) s += B32[bytes[i] % 32];
  return s;
}
const CODE_RE = /^ORG-[A-Z2-7]{6}$/;

// ---------- applications (account acting for itself) ----------
async function createTenantApplication(db, { userId, kind, displayName }) {
  if (!isId(userId)) throw new OrgError(401, 'SIGN_IN_REQUIRED', 'Sign in first.');
  if (!KINDS.has(kind)) throw new OrgError(400, 'INVALID_KIND', 'Choose a valid organisation type.');
  if (!ACTIVE_KINDS.has(kind)) throw new OrgError(400, 'KIND_NOT_AVAILABLE', `Only ${[...activeKinds()].sort().join(' and ')} organisations can apply at the moment.`);
  const name = String(displayName || '').trim();
  if (name.length < 2 || name.length > 120) throw new OrgError(400, 'INVALID_NAME', 'Enter an organisation name of 2–120 characters.');
  return db.asUser(userId, async (q) => {
    let row;
    for (let attempt = 0; attempt < 5 && !row; attempt += 1) {
      const r = await q.query(
        `INSERT INTO howdi_org.howdi_org_tenants (public_code, kind, display_name, created_by_user_id)
         VALUES ($1, $2, $3, $4) ON CONFLICT (public_code) DO NOTHING RETURNING id, public_code, status`,
        [newPublicCode(), kind, name, String(userId)]);
      row = r.rows[0];
    }
    if (!row) throw new OrgError(503, 'CODE_UNAVAILABLE', 'Please try again.');
    await q.setScope('tenant', { tenantId: row.id, userId });
    await appendAudit(q, { tenantId: row.id, actorKind: 'member', actorUserId: userId, action: 'tenant.applied',
      subjectType: 'tenant', subjectRef: row.public_code, detail: { kind } });
    return { code: row.public_code, status: row.status };
  });
}

// ---------- organisation registration (account acting for itself, with a representative declaration) ----------
// The applicant declares that they represent the organisation (their position + an explicit authority declaration).
// The declaration is "pending" until a named HOWDI admin approves or rejects the application (transitionTenant below).
// Nothing here grants a role; the first Owner membership is created only at handover, for this same person.
const OPEN_APPLICATION_STATUSES = ['applied', 'under_verification', 'correction_requested'];
const MAX_OPEN_APPLICATIONS = 3;
const availableKinds = () => [...activeKinds()].sort();
async function applyForOrganisation(db, { userId, kind, displayName, positionTitle, authorityDeclared, details, contactVerified }) {
  if (!isId(userId)) throw new OrgError(401, 'SIGN_IN_REQUIRED', 'Sign in first.');
  if (!KINDS.has(kind)) throw new OrgError(400, 'INVALID_KIND', 'Choose a valid organisation type.');
  if (!ACTIVE_KINDS.has(kind)) throw new OrgError(400, 'KIND_NOT_AVAILABLE', `Only ${availableKinds().join(' and ')} organisations can apply at the moment.`);
  const name = String(displayName || '').trim();
  if (name.length < 2 || name.length > 120) throw new OrgError(400, 'INVALID_NAME', 'Enter an organisation name of 2–120 characters.');
  const position = String(positionTitle || '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (position.length < 2 || position.length > 80) throw new OrgError(400, 'INVALID_POSITION', 'Enter your position in the organisation (2–80 characters).');
  if (authorityDeclared !== true) throw new OrgError(400, 'AUTHORITY_DECLARATION_REQUIRED', 'Confirm that you are authorised to represent this organisation.');
  return db.asUser(userId, async (q) => {
    // With organisation verification (0029) every application carries details and a verified contact; nothing is optional.
    const det = (await V.hasVerificationTables(q)) ? V.validateDetails(details) : null;
    if (det && contactVerified !== true) throw new OrgError(400, 'CONTACT_NOT_VERIFIED', 'Verify your phone number with the code we sent.');
    // One applicant at a time: the open-application limit cannot be raced.
    await q.query(`SELECT pg_advisory_xact_lock(hashtext('howdi_org_apply:' || $1))`, [String(userId)]);
    const open = (await q.query(
      `SELECT count(*)::int AS n FROM howdi_org.howdi_org_tenants WHERE created_by_user_id = $1 AND status = ANY($2::text[])`,
      [String(userId), OPEN_APPLICATION_STATUSES])).rows[0].n;
    if (open >= MAX_OPEN_APPLICATIONS) throw new OrgError(409, 'TOO_MANY_OPEN_APPLICATIONS', `You already have ${MAX_OPEN_APPLICATIONS} applications waiting for review.`);
    let row;
    for (let attempt = 0; attempt < 5 && !row; attempt += 1) {
      const r = await q.query(
        `INSERT INTO howdi_org.howdi_org_tenants (public_code, kind, display_name, created_by_user_id)
         VALUES ($1, $2, $3, $4) ON CONFLICT (public_code) DO NOTHING RETURNING id, public_code, status`,
        [newPublicCode(), kind, name, String(userId)]);
      row = r.rows[0];
    }
    if (!row) throw new OrgError(503, 'CODE_UNAVAILABLE', 'Please try again.');
    if (det) {
      await q.query(
        `INSERT INTO howdi_org.howdi_org_tenant_representatives (tenant_id, user_id, position_title, authority_declared, contact_verified_at, contact_channel)
         VALUES ($1, $2, $3, TRUE, now(), 'phone')`, [row.id, String(userId), position]);
      await V.insertDetails(q, row.id, det);
    } else {
      await q.query(
        `INSERT INTO howdi_org.howdi_org_tenant_representatives (tenant_id, user_id, position_title, authority_declared)
         VALUES ($1, $2, $3, TRUE)`, [row.id, String(userId), position]);
    }
    await q.setScope('tenant', { tenantId: row.id, userId });
    // Audit privacy: no free text (the position title stays out of the immutable trail).
    await appendAudit(q, { tenantId: row.id, actorKind: 'member', actorUserId: userId, action: 'tenant.applied',
      subjectType: 'tenant', subjectRef: row.public_code, detail: { kind, representative: 'declared' } });
    return { code: row.public_code, kind, name, status: row.status, representative: { position_title: position, verification_status: 'pending' } };
  });
}

async function myApplications(db, userId) {
  if (!isId(userId)) throw new OrgError(401, 'SIGN_IN_REQUIRED', 'Sign in first.');
  return db.asUser(userId, async (q) => {
    const hasV = await V.hasVerificationTables(q);
    const contactCol = hasV ? 'r.contact_verified_at' : 'NULL::timestamptz AS contact_verified_at';
    const rows = (await q.query(
      `SELECT t.id, t.public_code AS code, t.kind, t.display_name AS name, t.status, t.created_at, t.updated_at,
              r.position_title, r.verification_status, ${contactCol}
       FROM howdi_org.howdi_org_tenants t
       LEFT JOIN howdi_org.howdi_org_tenant_representatives r ON r.tenant_id = t.id
       WHERE t.created_by_user_id = $1
       ORDER BY t.created_at DESC, t.id DESC`, [String(userId)])).rows;
    const extras = hasV ? await V.applicationExtras(q, rows.map((r) => r.id)) : new Map();
    return rows.map((r) => {
      const x = extras.get(String(r.id)) || {};
      return {
        code: r.code, kind: r.kind, name: r.name, status: r.status,
        created_at: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
        updated_at: r.updated_at instanceof Date ? r.updated_at.toISOString() : r.updated_at,
        representative: r.verification_status ? { position_title: r.position_title, verification_status: r.verification_status, contact_verified: !!r.contact_verified_at } : null,
        details: x.details || null, evidence: x.evidence || [], decision: x.decision || null,
        can_add_evidence: ['applied', 'correction_requested'].includes(r.status), can_resubmit: r.status === 'correction_requested',
      };
    });
  });
}

// ---------- spaces and membership context ----------
async function listSpaces(db, userId) {
  return db.asUser(userId, async (q) => (await q.query(
    `SELECT t.public_code AS code, t.kind, t.display_name AS name, b.code AS role, b.label AS role_label
     FROM howdi_org.howdi_org_memberships m
     JOIN howdi_org.howdi_org_tenants t ON t.id = m.tenant_id
     JOIN howdi_org.howdi_org_role_bundles b ON b.id = m.bundle_id
     WHERE m.user_id = $1 AND m.status = 'active' AND t.status = 'active'
       AND NOT EXISTS (SELECT 1 FROM howdi_org.howdi_org_memberships sx WHERE sx.tenant_id = m.tenant_id AND sx.user_id = m.user_id AND sx.status = 'suspended')
     ORDER BY t.display_name, b.code`, [String(userId)])).rows);
}

// Resolves a chosen Space (public code) into a verified organisation context, or null when the account is not an
// active member of an active organisation. Any suspended membership in that tenant is an organisation-wide access hold,
// even if another role row remains active. The Space code is only a selector; membership is re-checked every time.
async function resolveSpace(db, userId, code) {
  if (!isId(userId) || typeof code !== 'string' || !CODE_RE.test(code)) return null;
  const rows = await db.asUser(userId, async (q) => (await q.query(
    `SELECT t.id AS tenant_id, t.public_code, t.kind, b.code AS bundle, bc.capability
     FROM howdi_org.howdi_org_memberships m
     JOIN howdi_org.howdi_org_tenants t ON t.id = m.tenant_id
     JOIN howdi_org.howdi_org_role_bundles b ON b.id = m.bundle_id
     LEFT JOIN howdi_org.howdi_org_bundle_capabilities bc ON bc.bundle_id = b.id
     WHERE m.user_id = $1 AND m.status = 'active' AND t.status = 'active' AND t.public_code = $2
       AND NOT EXISTS (SELECT 1 FROM howdi_org.howdi_org_memberships sx WHERE sx.tenant_id = m.tenant_id AND sx.user_id = m.user_id AND sx.status = 'suspended')`,
    [String(userId), code])).rows);
  if (!rows.length) return null;
  const caps = new Set(rows.map((r) => r.capability).filter(Boolean));
  return {
    tenantId: String(rows[0].tenant_id), code: rows[0].public_code, kind: rows[0].kind, userId: String(userId),
    bundles: [...new Set(rows.map((r) => r.bundle))], can: (c) => caps.has(c),
  };
}

// ---------- organisation-side membership management (service layer; no public route in Slice 0) ----------
async function listMembers(db, ctx) {
  if (!ctx.can('members.view')) throw new OrgError(403, 'NOT_ALLOWED', 'Your role cannot do this.');
  return db.asTenant(ctx, async (q) => (await q.query(
    `SELECT m.user_id, b.code AS role, b.label AS role_label, m.status
     FROM howdi_org.howdi_org_memberships m
     JOIN howdi_org.howdi_org_role_bundles b ON b.id = m.bundle_id
     WHERE m.tenant_id = $1 AND m.status <> 'ended'
     ORDER BY m.id`, [ctx.tenantId])).rows);
}

const NT = require('./org-notify.cjs');
async function addMembership(db, ctx, { userId, role }) {
  if (!ctx.can('members.manage')) throw new OrgError(403, 'NOT_ALLOWED', 'Your role cannot do this.');
  if (!isId(userId)) throw new OrgError(400, 'INVALID_PERSON', 'Choose a HOWDI account.');
  // Only an Owner can invite another Owner.
  if (String(role) === 'owner' && !ctx.bundles.includes('owner')) throw new OrgError(403, 'OWNER_ONLY', 'Only an owner can invite another owner.');
  const res = await db.asTenant(ctx, async (q) => {
    const b = (await q.query(`SELECT id FROM howdi_org.howdi_org_role_bundles WHERE tenant_kind = $1 AND code = $2`,
      [ctx.kind, String(role)])).rows[0];
    if (!b) throw new OrgError(400, 'INVALID_ROLE', 'Choose a role that exists for this organisation.');
    const r = await q.query(
      `INSERT INTO howdi_org.howdi_org_memberships (tenant_id, user_id, bundle_id, status, invited_by_user_id)
       VALUES ($1, $2, $3, 'invited', $4) ON CONFLICT (tenant_id, user_id, bundle_id) DO UPDATE SET status = 'invited', ended_at = NULL WHERE howdi_org.howdi_org_memberships.status = 'ended' RETURNING id`,
      [ctx.tenantId, String(userId), b.id, ctx.userId]);
    if (!r.rows[0]) throw new OrgError(409, 'ALREADY_MEMBER', 'This person already has this role here.');
    await appendAudit(q, { tenantId: ctx.tenantId, actorKind: 'member', actorUserId: ctx.userId, action: 'membership.invited',
      subjectType: 'membership', subjectRef: `${role}`, detail: { role, subject_user_id: String(userId) } });
    return { role, status: 'invited' };
  });
  await NT.emit([{ userId, kind: 'ORG_INVITE', title: 'You have an invitation to join an organisation', body: 'Open your invitations to accept or decline.', route: '/spaces/invitations' }]);
  return res;
}

async function setMembershipStatus(db, ctx, { userId, role, to, noForcedAccept }) {
  if (!ctx.can('members.manage')) throw new OrgError(403, 'NOT_ALLOWED', 'Your role cannot do this.');
  return db.asTenant(ctx, async (q) => {
    await lockTenantMembershipChanges(q, ctx.tenantId);
    const m = (await q.query(
      `SELECT m.id, m.status FROM howdi_org.howdi_org_memberships m
       JOIN howdi_org.howdi_org_role_bundles b ON b.id = m.bundle_id
       WHERE m.tenant_id = $1 AND m.user_id = $2 AND b.code = $3 FOR UPDATE OF m`, [ctx.tenantId, String(userId), String(role)])).rows[0];
    if (!m) throw new OrgError(404, 'NOT_FOUND', 'Membership not found.');
    // Owners: only an owner may change another owner's membership, and the last active owner can never be suspended or ended.
    if (String(role) === 'owner') {
      if (!ctx.bundles.includes('owner')) throw new OrgError(403, 'OWNER_ONLY', 'Only an owner can change an owner\u2019s membership.');
      if (m.status === 'active' && (to === 'suspended' || to === 'ended')) {
        const others = (await q.query(
          `SELECT count(*)::int AS n FROM howdi_org.howdi_org_memberships m2
           JOIN howdi_org.howdi_org_role_bundles b2 ON b2.id = m2.bundle_id
           WHERE m2.tenant_id = $1 AND b2.code = 'owner' AND m2.status = 'active' AND m2.id <> $2`, [ctx.tenantId, m.id])).rows[0].n;
        if (others < 1) throw new OrgError(409, 'LAST_OWNER', 'An organisation must keep at least one owner.');
      }
    }
    // A manager can never make an invitation "active" for someone: accepting is the invitee's own act (not built yet).
    if (noForcedAccept && m.status === 'invited' && to === 'active') throw new OrgError(422, 'ACCEPT_BY_INVITEE', 'Only the invited person can accept an invitation.');
    if (!(MEMBERSHIP_TRANSITIONS[m.status] || []).includes(to)) {
      throw new OrgError(422, 'ILLEGAL_TRANSITION', `A ${m.status} membership cannot become ${to}.`);
    }
    await q.query(`UPDATE howdi_org.howdi_org_memberships SET status = $2, ended_at = CASE WHEN $3 THEN now() ELSE NULL END
                   WHERE id = $1`, [m.id, to, to === 'ended']);
    await appendAudit(q, { tenantId: ctx.tenantId, actorKind: 'member', actorUserId: ctx.userId, action: 'membership.status_changed',
      subjectType: 'membership', subjectRef: `${role}`, detail: { from: m.status, to, subject_user_id: String(userId) } });
    // Offboarding (founder batch, step 30): ending a membership closes the employee record when no role remains, revokes open
    // invitations here, and records it. The global identity is untouched; every later request re-checks membership (resolveSpace).
    if (to === 'ended') await require('./org-people.cjs').offboard(q, ctx, userId, { role });
    return { role, status: to };
  }).then(async (out) => { if (to === 'ended' || to === 'suspended') await require('./org-people.cjs').clearContextFor(db, userId, ctx.tenantId); return out; });
}

// ---------- HOWDI Admin: lifecycle transitions (Admin API v1) ----------
async function transitionTenant(db, { admin, code, to, reason, reasonCode, expectedStatus, idempotencyKey, checks, guard, onApply }) {
  if (typeof code !== 'string' || !CODE_RE.test(code)) throw new OrgError(404, 'NOT_FOUND', 'Organisation not found.');
  if (typeof to !== 'string' || !(to in TRANSITIONS)) throw new OrgError(400, 'INVALID_STATUS', 'Unknown target status.');
  if (typeof expectedStatus !== 'string' || !(expectedStatus in TRANSITIONS)) throw new OrgError(400, 'EXPECTED_STATUS_REQUIRED', 'expected_status is required.');
  if (reason !== undefined) throw new OrgError(400, 'FREE_TEXT_REASON_NOT_ACCEPTED', 'Send reason_code (a listed code), not free-text reason.');
  if (reasonCode === undefined || reasonCode === null || reasonCode === '') throw new OrgError(400, 'REASON_REQUIRED', 'reason_code is required.');
  if (!isReasonCodeFor(to, reasonCode)) throw new OrgError(400, 'INVALID_REASON_CODE', `reason_code must be one of: ${(REASON_CODES[to] || []).join(', ')}`);
  if (!canTransition(admin.roles, to)) throw new OrgError(403, 'ADMIN_ROLE_REQUIRED', 'Your admin role cannot make this change.');
  return db.asAdmin(admin.username, async (q) => {
    const t = (await q.query(
      `SELECT id, public_code, status, created_by_user_id, kind FROM howdi_org.howdi_org_tenants WHERE public_code = $1 FOR UPDATE`,
      [code])).rows[0];
    if (!t) throw new OrgError(404, 'NOT_FOUND', 'Organisation not found.');
    // Reviewer independence (conflict of interest) is checked here, inside the same transaction and after the row lock.
    if (guard) await guard(q, t);
    const prior = (await q.query(
      `SELECT seq, detail, actor_admin FROM howdi_org.howdi_org_audit_events
       WHERE tenant_id = $1 AND detail ? 'idempotency_key' AND detail ->> 'idempotency_key' = $2 LIMIT 1`,
      [t.id, idempotencyKey])).rows[0];
    if (prior) {
      if (prior.detail.to !== to || prior.detail.from !== expectedStatus || prior.actor_admin !== admin.username || prior.detail.reason_code !== reasonCode) {
        throw new OrgError(409, 'IDEMPOTENCY_CONFLICT', 'This Idempotency-Key was already used for a different change.');
      }
      return { code: t.public_code, tenant_status: prior.detail.to, audit_seq: String(prior.seq), replayed: true };
    }
    if (t.status !== expectedStatus) throw new OrgError(409, 'STALE_STATUS', `The organisation is now ${t.status}. Refresh and try again.`);
    if (!TRANSITIONS[t.status].includes(to)) throw new OrgError(422, 'ILLEGAL_TRANSITION', `An organisation cannot move from ${t.status} to ${to}.`);
    if (ACTIVATION_STATUSES.has(to) && !ACTIVE_KINDS.has(t.kind)) throw new OrgError(422, 'KIND_NOT_AVAILABLE', `Only ${[...activeKinds()].sort().join(' and ')} organisations can be activated at the moment.`);
    // Deployments (and the core suite) without migration 0028 have no representative table: those keep the earlier behaviour.
    const hasReps = (await q.query(`SELECT to_regclass('howdi_org.howdi_org_tenant_representatives') IS NOT NULL AS ok`)).rows[0].ok;
    const rep = hasReps ? (await q.query(
      `SELECT user_id, verification_status FROM howdi_org.howdi_org_tenant_representatives WHERE tenant_id = $1 FOR UPDATE`, [t.id])).rows[0] : null;
    // Verified representative ownership: an organisation whose applicant declared themselves its representative is handed over
    // only after that declaration was verified (by the approval), and only to that same person.
    if (to === 'handed_over' && rep && (rep.verification_status !== 'verified' || String(rep.user_id) !== String(t.created_by_user_id))) {
      throw new OrgError(409, 'REPRESENTATIVE_NOT_VERIFIED', 'The representative has not been verified for this organisation.');
    }
    // Organisation verification (0029): an approval needs details, a verified contact, evidence of authority and every reviewer
    // check; each review decision is kept as an immutable record (decision, reason code, checklist, reviewer, time).
    const verifying = rep && hasReps && await V.hasVerificationTables(q);
    if (verifying && to === 'approved') {
      const gaps = await V.approvalGaps(q, t.id, checks);
      if (gaps.length) throw new OrgError(422, 'APPROVAL_REQUIREMENTS_NOT_MET', `Before approving: ${gaps.join(', ')}.`);
    }
    await q.query(`UPDATE howdi_org.howdi_org_tenants SET status = $2, updated_at = now() WHERE id = $1`, [t.id, to]);
    if (verifying && ['under_verification', 'correction_requested', 'approved', 'rejected'].includes(to)) {
      await V.recordReview(q, { tenantId: t.id, decision: to, reasonCode, checks, admin: admin.username });
    }
    if (rep && (to === 'approved' || to === 'rejected')) {
      await q.query(
        `UPDATE howdi_org.howdi_org_tenant_representatives SET verification_status = $2, decided_at = now(), decided_reason_code = $3
         WHERE tenant_id = $1 AND verification_status = 'pending'`, [t.id, to === 'approved' ? 'verified' : 'rejected', reasonCode]);
    }
    // onApply: runs only for a change that is really applied (never for a replay or a refused change), in the same transaction.
    if (onApply) await onApply(q, t);
    const ev = await appendAudit(q, { tenantId: t.id, actorKind: 'howdi_admin', actorAdmin: admin.username, action: 'tenant.transition',
      subjectType: 'tenant', subjectRef: t.public_code, detail: { from: t.status, to, reason_code: reasonCode, idempotency_key: idempotencyKey } });
    if (to === 'handed_over') {
      // Admin handoff: the applicant becomes the organisation's first Owner. Written in the organisation's own scope.
      await q.setScope('tenant', { tenantId: t.id });
      const owner = (await q.query(`SELECT id FROM howdi_org.howdi_org_role_bundles WHERE tenant_kind = $1 AND code = 'owner'`, [t.kind])).rows[0];
      if (!owner) throw new OrgError(409, 'NO_OWNER_ROLE', 'This organisation type has no Owner role configured.');
      const ins = await q.query(
        `INSERT INTO howdi_org.howdi_org_memberships (tenant_id, user_id, bundle_id, status)
         VALUES ($1, $2, $3, 'active') ON CONFLICT (tenant_id, user_id, bundle_id) DO NOTHING RETURNING id`,
        [t.id, t.created_by_user_id, owner.id]);
      if (ins.rows[0]) {
        await appendAudit(q, { tenantId: t.id, actorKind: 'system', action: 'membership.created', subjectType: 'membership',
          subjectRef: 'owner', detail: { role: 'owner', via: 'handover', subject_user_id: String(t.created_by_user_id) } });
      }
      await q.setScope('admin', { admin: admin.username });
    }
    // Contract 1.1 (D1): the lifecycle state is `tenant_status`, so the response envelope's `status` stays "success".
    return { code: t.public_code, tenant_status: to, audit_seq: ev.seq, replayed: false };
  });
}

// ---------- read-only views for the organisation screens (roles matrix, audit activity) ----------
// Roles and what each may do, for the viewer's own kind of organisation. Needs members.view. Codes and labels only.
async function listRoles(db, ctx) {
  if (!ctx.can('members.view')) throw new OrgError(403, 'NOT_ALLOWED', 'Your role cannot do this.');
  return db.asTenant(ctx, async (q) => {
    const caps = (await q.query(`SELECT code, description FROM howdi_org.howdi_org_capabilities ORDER BY code`)).rows;
    const rows = (await q.query(
      `SELECT b.code, b.label, bc.capability FROM howdi_org.howdi_org_role_bundles b
       LEFT JOIN howdi_org.howdi_org_bundle_capabilities bc ON bc.bundle_id = b.id
       WHERE b.tenant_kind = $1 ORDER BY b.id`, [ctx.kind])).rows;
    const roles = [];
    for (const r of rows) {
      let x = roles.find((y) => y.code === r.code);
      if (!x) { x = { code: r.code, label: r.label, capabilities: [] }; roles.push(x); }
      if (r.capability) x.capabilities.push(r.capability);
    }
    return { capabilities: caps, roles };
  });
}

// Newest-first page of this organisation's audit trail. Needs audit.view. before = a seq to page from. Returns only what a
// reader needs: no internal ids, no free-form detail. The hash chain is re-verified so the screen can say whether it holds.
async function listAudit(db, ctx, { before, limit } = {}) {
  if (!ctx.can('audit.view')) throw new OrgError(403, 'NOT_ALLOWED', 'Your role cannot do this.');
  const lim = Math.min(Math.max(parseInt(limit, 10) || 30, 1), 100);
  const bf = /^\d{1,18}$/.test(String(before || '')) ? String(before) : null;
  return db.asTenant(ctx, async (q) => {
    const rows = (await q.query(
      `SELECT seq, created_at, action, actor_kind, actor_user_id, subject_type, subject_ref
       FROM howdi_org.howdi_org_audit_events WHERE tenant_id = $1 AND ($2::bigint IS NULL OR seq < $2::bigint)
       ORDER BY seq DESC LIMIT $3`, [ctx.tenantId, bf, lim + 1])).rows;
    const chain = await verifyChain(q, ctx.tenantId);
    return { rows: rows.slice(0, lim), more: rows.length > lim, chain: { ok: Boolean(chain.ok), count: Number(chain.count || 0) } };
  });
}

module.exports = {
  refreshKinds, kindInfo, KIND_ROWS: () => KIND_ROWS,
  applyForOrganisation, myApplications, availableKinds, MAX_OPEN_APPLICATIONS,
  KINDS, ACTIVE_KINDS, activeKinds, ACTIVATION_STATUSES, REASON_CODES, isReasonCodeFor, TRANSITIONS, REVIEWER_TARGETS, MEMBERSHIP_TRANSITIONS, CODE_RE, canTransition,
  createTenantApplication, listSpaces, resolveSpace, listMembers, listRoles, listAudit, addMembership, setMembershipStatus, transitionTenant,
};
