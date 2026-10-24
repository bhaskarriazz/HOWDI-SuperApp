'use strict';
// Organisation OS — shared people foundation (founder batch 24 Oct 2026, steps D–I): active context, shared invitations,
// employee provisioning (existing identity or invite), bulk import jobs (employee / student), membership offboarding.
// Everything runs on the existing kernel: howdi_org_memberships + role bundles (authorisation), RLS scopes, hash-chained audit.
// No new identity is ever created here: a person is always an existing HOWDI user id, found by the organisation through a
// @handle / phone / e-mail lookup supplied by the server (deps.findUser), or linked at claim time.
const crypto = require('crypto');
const { OrgError } = require('./org-db.cjs');
const { appendAudit } = require('./org-audit.cjs');
const { joinByInvitation } = require('./org-join.cjs');

const need = (ctx, cap) => { if (!ctx.can(cap)) throw new OrgError(403, 'NOT_ALLOWED', 'Your role cannot do this.'); };
const text = (v, field, min, max) => { const t = typeof v === 'string' ? v.trim() : ''; if (t.length < min || t.length > max) throw new OrgError(400, 'INVALID_INPUT', `Check ${field}.`); return t; };
const isId = (v) => /^[1-9]\d{0,18}$/.test(String(v));
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const newCode = (prefix, n = 8) => prefix + '-' + Array.from(crypto.randomBytes(n), (b) => ALPHA[b % 32]).join('');
const normPhone = (v) => { const p = String(v || '').replace(/\D/g, '').slice(-10); return /^[6-9]\d{9}$/.test(p) ? p : null; };
const normEmail = (v) => { const e = String(v || '').trim().toLowerCase(); return /^[^@\s]{1,64}@[^@\s]{3,120}$/.test(e) ? e : null; };
const contactHash = (kind, value) => sha(`howdi.contact.${kind}.${value}`);
const INVITE_DAYS = 14;
const audit = (q, ctx, action, subjectType, subjectRef, detail = {}) => appendAudit(q, { tenantId: ctx.tenantId, actorKind: 'member', actorUserId: ctx.userId, action, subjectType, subjectRef, detail });
// Which membership bundle each invitation kind grants. `member` takes an explicit bundle code.
const KIND_BUNDLE = { employee: 'employee', teacher: 'teacher', student: 'student', guardian: 'guardian', partner: 'reviewer' };

// ---------- D. active context ----------
// Contexts = personal + one per active membership of an active organisation (a branch may be chosen within it).
async function listContexts(db, userId) {
  return db.asUser(userId, async (q) => {
    const rows = (await q.query(
      `SELECT t.public_code AS code, t.kind, t.display_name AS name, b.code AS role, b.label AS role_label, k.unit_label
       FROM howdi_org.howdi_org_memberships m JOIN howdi_org.howdi_org_tenants t ON t.id = m.tenant_id
       JOIN howdi_org.howdi_org_role_bundles b ON b.id = m.bundle_id LEFT JOIN howdi_org.howdi_org_kinds k ON k.kind = t.kind
       WHERE m.user_id = $1 AND m.status = 'active' AND t.status = 'active' ORDER BY t.display_name, b.code`, [String(userId)])).rows;
    const cur = (await q.query(`SELECT t.public_code AS code, br.code AS branch FROM howdi_org.howdi_org_active_contexts c
       LEFT JOIN howdi_org.howdi_org_tenants t ON t.id = c.tenant_id LEFT JOIN howdi_org.howdi_org_branches br ON br.id = c.branch_id WHERE c.user_id = $1`, [String(userId)])).rows[0];
    const active = cur && cur.code && rows.some((r) => r.code === cur.code) ? { organisation: cur.code, branch: cur.branch || null } : { organisation: null, branch: null };
    return { active, contexts: [{ kind: 'personal', code: null, name: 'Personal' }, ...rows] };
  });
}
// Switching context never changes authentication; it records the choice server-side (restored on any device) and the server
// re-checks membership on every request (resolveSpace). An organisation the person is not an active member of is refused.
async function setContext(db, userId, { organisation, branch }) {
  return db.asUser(userId, async (q) => {
    if (!organisation) { await q.query(`DELETE FROM howdi_org.howdi_org_active_contexts WHERE user_id = $1`, [String(userId)]); return { active: { organisation: null, branch: null } }; }
    const t = (await q.query(`SELECT t.id FROM howdi_org.howdi_org_memberships m JOIN howdi_org.howdi_org_tenants t ON t.id = m.tenant_id
      WHERE m.user_id = $1 AND m.status = 'active' AND t.status = 'active' AND t.public_code = $2 LIMIT 1`, [String(userId), String(organisation)])).rows[0];
    if (!t) throw new OrgError(403, 'NOT_A_MEMBER', 'You are not an active member of that organisation.');
    let branchId = null;
    if (branch) { const b = (await q.query(`SELECT id FROM howdi_org.howdi_org_branches WHERE tenant_id = $1 AND code = $2 AND status = 'active'`, [t.id, String(branch).toUpperCase()])).rows[0]; if (!b) throw new OrgError(404, 'NOT_FOUND', 'That branch does not exist here.'); branchId = b.id; }
    await q.query(`INSERT INTO howdi_org.howdi_org_active_contexts (user_id, tenant_id, branch_id) VALUES ($1, $2, $3)
      ON CONFLICT (user_id) DO UPDATE SET tenant_id = EXCLUDED.tenant_id, branch_id = EXCLUDED.branch_id, set_at = now()`, [String(userId), t.id, branchId]);
    return { active: { organisation: String(organisation), branch: branch ? String(branch).toUpperCase() : null } };
  });
}
// The stored context, as a Space code (used when a request carries no X-HOWDI-Space header).
async function storedSpace(db, userId) {
  return db.asUser(userId, async (q) => !(await hasTable(q, 'howdi_org_active_contexts')) ? null : (await q.query(`SELECT t.public_code FROM howdi_org.howdi_org_active_contexts c JOIN howdi_org.howdi_org_tenants t ON t.id = c.tenant_id WHERE c.user_id = $1`, [String(userId)])).rows[0]?.public_code || null);
}

// ---------- E. shared invitations ----------
async function createInvitation(db, ctx, deps, input) {
  need(ctx, 'members.manage');
  const kind = ['employee', 'teacher', 'student', 'guardian', 'member', 'partner'].includes(input.kind) ? input.kind : null;
  if (!kind) throw new OrgError(400, 'INVALID_INPUT', 'Choose the kind of invitation.');
  const bundleCode = kind === 'member' ? text(input.role, 'the role', 2, 32) : KIND_BUNDLE[kind];
  if (bundleCode === 'owner') throw new OrgError(403, 'OWNER_ONLY', 'Owners are invited through the members route by an owner.');
  const name = input.display_name ? text(input.display_name, 'the name', 1, 120) : null;
  // Target: an existing HOWDI identity (handle / phone / e-mail resolved by the server) or a contact to match at claim time.
  let userId = null; let contactKind = null; let contactValue = null;
  if (input.userId) userId = String(input.userId); // the route resolved @handle -> id (an id in the client body is never used)
  else if (input.handle) { userId = await deps.findUser({ handle: String(input.handle) }); if (!userId) throw new OrgError(404, 'NOT_FOUND', 'No HOWDI account has that handle.'); }
  else if (input.phone) { contactValue = normPhone(input.phone); if (!contactValue) throw new OrgError(400, 'INVALID_INPUT', 'Check the phone number.'); contactKind = 'phone'; /* contact-bound on purpose: a phone on an account is not proof the holder owns it (see respondInvitation) */ }
  else if (input.email) { contactValue = normEmail(input.email); if (!contactValue) throw new OrgError(400, 'INVALID_INPUT', 'Check the e-mail address.'); contactKind = 'email'; }
  else throw new OrgError(400, 'INVALID_INPUT', 'Give a HOWDI handle, a phone number or an e-mail address.');
  if (userId && String(userId) === String(ctx.userId)) throw new OrgError(409, 'SELF_ACTION', 'You cannot invite yourself.');
  const token = crypto.randomBytes(6).toString('hex').toUpperCase().slice(0, 10); // one-time claim code
  const payload = {}; for (const k of ['employee_code', 'designation', 'department', 'manager_handle', 'work_type', 'joining_date', 'admission_no', 'class', 'section', 'course', 'batch', 'relation', 'student_ref']) if (input[k] !== undefined) payload[k] = String(input[k]).slice(0, 80);
  const out = await db.asTenant(ctx, async (q) => {
    const b = (await q.query(`SELECT id FROM howdi_org.howdi_org_role_bundles WHERE tenant_kind = $1 AND code = $2`, [ctx.kind, bundleCode])).rows[0];
    if (!b) throw new OrgError(400, 'INVALID_ROLE', `This organisation has no ${bundleCode} role.`);
    let branchId = null;
    if (input.branch) { const br = (await q.query(`SELECT id FROM howdi_org.howdi_org_branches WHERE tenant_id = $1 AND code = $2 AND status = 'active'`, [ctx.tenantId, String(input.branch).toUpperCase()])).rows[0]; if (!br) throw new OrgError(404, 'NOT_FOUND', 'That branch does not exist here.'); branchId = br.id; }
    if (userId) {
      const m = (await q.query(`SELECT status FROM howdi_org.howdi_org_memberships WHERE tenant_id = $1 AND user_id = $2 AND bundle_id = $3`, [ctx.tenantId, String(userId), b.id])).rows[0];
      if (m && m.status === 'active') throw new OrgError(409, 'ALREADY_MEMBER', 'This person already has this role here.');
    }
    const code = newCode('INV');
    const r = await q.query(
      `INSERT INTO howdi_org.howdi_org_invitations (public_code, tenant_id, kind, bundle_id, branch_id, user_id, contact_kind, contact_hash, display_name, token_hash, payload, import_ref, invited_by_user_id, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, $13, now() + make_interval(days => ${INVITE_DAYS}))
       ON CONFLICT DO NOTHING RETURNING public_code`,
      [code, ctx.tenantId, kind, b.id, branchId, userId ? String(userId) : null, userId ? null : contactKind, userId ? null : contactHash(contactKind || 'phone', contactValue || String(userId)), name, sha(`howdi.invite.${token}`), JSON.stringify(payload), input.import_ref || null, ctx.userId]).catch((e) => { if (e.code === '23505') return { rows: [] }; throw e; });
    if (!r.rows[0]) throw new OrgError(409, 'DUPLICATE_INVITATION', 'An invitation for this person and role is already open.');
    await audit(q, ctx, 'invitation.created', 'invitation', code, { kind, role: bundleCode, existing_identity: !!userId, ...(userId ? { subject_user_id: String(userId) } : {}) });
    return { invitation: code, kind, role: bundleCode, linked_identity: !!userId, expires_in_days: INVITE_DAYS };
  });
  // Delivery: an existing identity gets an in-app notification; a contact gets the one-time code through the server's delivery
  // (deps.deliver), never through this response (the code never appears in any API answer).
  if (userId && deps.notify) await deps.notify(userId, { kind: 'ORG_INVITE', title: 'You have an invitation to join an organisation', route: '/spaces/invitations' });
  if (deps.deliver) await deps.deliver({ userId, contactKind, contactValue, code: token, invitation: out.invitation });
  return out;
}
async function listInvitations(db, ctx, status) {
  need(ctx, 'members.view');
  return db.asTenant(ctx, async (q) => (await q.query(
    `SELECT i.public_code AS invitation, i.kind, b.code AS role, br.code AS branch, i.display_name, i.status, i.user_id IS NOT NULL AS linked_identity, i.import_ref, i.created_at, i.expires_at, i.accepted_at
     FROM howdi_org.howdi_org_invitations i JOIN howdi_org.howdi_org_role_bundles b ON b.id = i.bundle_id LEFT JOIN howdi_org.howdi_org_branches br ON br.id = i.branch_id
     WHERE i.tenant_id = $1 AND ($2::text IS NULL OR i.status = $2) ORDER BY i.id DESC LIMIT 200`, [ctx.tenantId, status || null])).rows);
}
async function revokeInvitation(db, ctx, input) {
  need(ctx, 'members.manage');
  const code = text(input.invitation, 'the invitation', 12, 16);
  return db.asTenant(ctx, async (q) => {
    const r = await q.query(`UPDATE howdi_org.howdi_org_invitations SET status = 'revoked', revoked_at = now() WHERE tenant_id = $1 AND public_code = $2 AND status = 'pending' RETURNING public_code`, [ctx.tenantId, code]);
    if (!r.rows[0]) throw new OrgError(404, 'NOT_FOUND', 'No open invitation with that code.');
    await audit(q, ctx, 'invitation.revoked', 'invitation', code, {});
    return { invitation: code, status: 'revoked' };
  });
}
// The person's side: invitations addressed to my identity, and claiming by one-time code (links my identity when the invitation
// was made for a contact). Accepting creates / activates the membership and, for employees, the employee record.
async function myInvitations(db, userId) {
  return db.asUser(userId, async (q) => (await q.query(
    `SELECT i.public_code AS invitation, i.kind, t.public_code AS organisation, t.display_name AS organisation_name, t.kind AS organisation_kind, b.code AS role, b.label AS role_label, i.status, i.expires_at
     FROM howdi_org.howdi_org_invitations i JOIN howdi_org.howdi_org_tenants t ON t.id = i.tenant_id JOIN howdi_org.howdi_org_role_bundles b ON b.id = i.bundle_id
     WHERE i.user_id = $1 AND i.status = 'pending' AND i.expires_at > now() ORDER BY i.id DESC`, [String(userId)])).rows);
}
async function respondInvitation(db, userId, deps, { invitation, code, accept, contact_code }) {
  // An expired invitation is marked expired in its own transaction (the refusal below would roll it back otherwise).
  await db.asUser(userId, (q) => q.query(`UPDATE howdi_org.howdi_org_invitations SET status = 'expired' WHERE status = 'pending' AND expires_at < now() AND (user_id = $1 OR ($2::text IS NOT NULL AND token_hash = $2))`, [String(userId), code ? sha(`howdi.invite.${String(code).trim().toUpperCase()}`) : null])).catch(() => {});
  return db.asUser(userId, async (q) => {
    let inv;
    if (code) { // claim by one-time code (the invitation may be for a contact, not yet linked to an identity)
      await q.query(`SELECT set_config('howdi_org.invite_hash', $1, true)`, [sha(`howdi.invite.${String(code).trim().toUpperCase()}`)]);
      inv = (await q.query(`SELECT i.*, t.kind AS tenant_kind FROM howdi_org.howdi_org_invitations i JOIN howdi_org.howdi_org_tenants t ON t.id = i.tenant_id WHERE i.token_hash = current_setting('howdi_org.invite_hash', true) AND i.status = 'pending' FOR UPDATE OF i`)).rows[0];
      if (!inv) throw new OrgError(404, 'NOT_FOUND', 'That code does not match an open invitation.');
      if (inv.user_id && String(inv.user_id) !== String(userId)) throw new OrgError(403, 'NOT_FOR_YOU', 'This invitation is for another HOWDI account.');
      // Recipient identity at claim (founder security direction, 25 Oct 2026): holding the code is never enough. The invitation was made for
      // a PHONE or an E-MAIL; the claiming account must own that contact and prove it now with a fresh code sent to it.
      // E-mail cannot be proven yet (no verified e-mail channel exists), so an e-mail invitation cannot be claimed by code: it fails closed.
      if (!inv.user_id) {
        if (inv.contact_kind !== 'phone') throw new OrgError(409, 'CONTACT_UNVERIFIABLE', 'This invitation was sent to an e-mail address, which HOWDI cannot verify yet. Ask the organisation to invite your HOWDI handle or mobile number.');
        const mine = await deps.myContacts(userId);
        const owns = !!(mine && mine.phone) && contactHash('phone', normPhone(mine.phone) || '') === inv.contact_hash;
        if (!owns) throw new OrgError(403, 'CONTACT_MISMATCH', 'This invitation was sent to a different phone number. Sign in with the account that has it, or ask the organisation to re-invite you.');
        if (accept) {
        const proof = String(contact_code == null ? '' : contact_code).replace(/\D/g, '');
        if (!proof) throw new OrgError(401, 'CONTACT_CODE_REQUIRED', 'Enter the code we send to your phone number to confirm it is you.');
        if (!deps.contact || typeof deps.contact.verify !== 'function') throw new OrgError(503, 'CONTACT_VERIFICATION_UNAVAILABLE', 'Phone verification is not available right now.');
        const r = await deps.contact.verify(userId, proof);
        if (r !== true) throw new OrgError(r && r.status === 429 ? 429 : 401, r && r.status === 429 ? 'CONTACT_CODE_RETRY_LATER' : 'CONTACT_CODE_INVALID', r && r.status === 429 ? 'Too many attempts. Try again later.' : "That code didn't work. Check it, or request a new one.");
        }
      }
    } else {
      inv = (await q.query(`SELECT i.*, t.kind AS tenant_kind FROM howdi_org.howdi_org_invitations i JOIN howdi_org.howdi_org_tenants t ON t.id = i.tenant_id WHERE i.public_code = $1 AND i.user_id = $2 AND i.status = 'pending' FOR UPDATE OF i`, [String(invitation || ''), String(userId)])).rows[0];
      if (!inv) throw new OrgError(404, 'NOT_FOUND', 'No open invitation with that code for your account.');
    }
    if (new Date(inv.expires_at) < new Date()) throw new OrgError(410, 'EXPIRED', 'This invitation has expired. Ask the organisation to send a new one.');
    if (!accept) {
      await q.query(`UPDATE howdi_org.howdi_org_invitations SET status = 'revoked', revoked_at = now(), user_id = COALESCE(user_id, $2) WHERE id = $1`, [inv.id, String(userId)]);
      await q.setScope('tenant', { tenantId: inv.tenant_id, userId });
      await appendAudit(q, { tenantId: inv.tenant_id, actorKind: 'member', actorUserId: String(userId), action: 'invitation.declined', subjectType: 'invitation', subjectRef: inv.public_code, detail: { kind: inv.kind } });
      return { invitation: inv.public_code, status: 'declined' };
    }
    await q.query(`UPDATE howdi_org.howdi_org_invitations SET status = 'accepted', accepted_at = now(), user_id = $2 WHERE id = $1`, [inv.id, String(userId)]);
    await q.setScope('tenant', { tenantId: inv.tenant_id, userId });
    await joinByInvitation(q, { tenantId: inv.tenant_id, userId, bundleId: inv.bundle_id, invitedBy: inv.invited_by_user_id });
    const p = inv.payload || {};
    if (inv.kind === 'employee') {
      await q.query(`INSERT INTO howdi_org.howdi_org_employees (tenant_id, user_id, job_title, branch_id, employee_code, designation, work_type, joined_on)
        VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE($8::date, CURRENT_DATE))
        ON CONFLICT (tenant_id, user_id) DO UPDATE SET status = 'active', ended_on = NULL, job_title = EXCLUDED.job_title, branch_id = COALESCE(EXCLUDED.branch_id, howdi_org.howdi_org_employees.branch_id), employee_code = COALESCE(EXCLUDED.employee_code, howdi_org.howdi_org_employees.employee_code), designation = COALESCE(EXCLUDED.designation, howdi_org.howdi_org_employees.designation), work_type = COALESCE(EXCLUDED.work_type, howdi_org.howdi_org_employees.work_type)`,
        [inv.tenant_id, String(userId), (p.designation || 'Employee').slice(0, 80), inv.branch_id, p.employee_code || null, p.designation || null, ['full_time', 'part_time', 'contract', 'intern', 'volunteer'].includes(p.work_type) ? p.work_type : null, /^\d{4}-\d{2}-\d{2}$/.test(p.joining_date || '') ? p.joining_date : null]);
    }
    await appendAudit(q, { tenantId: inv.tenant_id, actorKind: 'member', actorUserId: String(userId), action: 'invitation.accepted', subjectType: 'invitation', subjectRef: inv.public_code, detail: { kind: inv.kind, identity_linked_at_claim: !inv.user_id || String(inv.user_id) === String(userId) } });
    await appendAudit(q, { tenantId: inv.tenant_id, actorKind: 'member', actorUserId: String(userId), action: 'membership.created', subjectType: 'membership', subjectRef: inv.kind, detail: { role: inv.kind === 'member' ? 'member' : KIND_BUNDLE[inv.kind], via: 'invitation', subject_user_id: String(userId) } });
    return { invitation: inv.public_code, status: 'accepted', organisation: null, role: inv.kind };
  });
}

// ---------- F. employee provisioning ----------
// Existing identity (by handle) -> membership invited + employee record on acceptance; or an invitation to a contact.
const addEmployee = (db, ctx, deps, input) => createInvitation(db, ctx, deps, { ...input, kind: 'employee' });
async function listEmployees(db, ctx) {
  need(ctx, 'hr.view');
  return db.asTenant(ctx, async (q) => (await q.query(
    `SELECT e.user_id AS employee_user_id, e.employee_code, e.job_title, e.designation, e.work_type, e.joined_on, e.ended_on, e.status, br.code AS branch, d.name AS department, e.manager_user_id
     FROM howdi_org.howdi_org_employees e LEFT JOIN howdi_org.howdi_org_branches br ON br.id = e.branch_id LEFT JOIN howdi_org.howdi_org_departments d ON d.id = e.department_id
     WHERE e.tenant_id = $1 ORDER BY e.status, e.joined_on DESC`, [ctx.tenantId])).rows);
}
async function updateEmployee(db, ctx, deps, input) {
  need(ctx, 'hr.manage');
  const userId = input.userId ? String(input.userId) : await deps.findUser({ handle: text(input.handle, 'the handle', 2, 30) }); if (!userId) throw new OrgError(404, 'NOT_FOUND', 'No HOWDI account has that handle.');
  const managerId = input.manager_handle ? await deps.findUser({ handle: String(input.manager_handle) }) : undefined;
  if (input.manager_handle && !managerId) throw new OrgError(404, 'NOT_FOUND', 'No HOWDI account has the manager handle.');
  return db.asTenant(ctx, async (q) => {
    let branchId; if (input.branch !== undefined) { const br = input.branch ? (await q.query(`SELECT id FROM howdi_org.howdi_org_branches WHERE tenant_id = $1 AND code = $2 AND status = 'active'`, [ctx.tenantId, String(input.branch).toUpperCase()])).rows[0] : null; if (input.branch && !br) throw new OrgError(404, 'NOT_FOUND', 'That branch does not exist here.'); branchId = br ? br.id : null; }
    let deptId; if (input.department !== undefined) { const d = input.department ? (await q.query(`SELECT id FROM howdi_org.howdi_org_departments WHERE tenant_id = $1 AND name = $2 AND status = 'active'`, [ctx.tenantId, String(input.department)])).rows[0] : null; if (input.department && !d) throw new OrgError(404, 'NOT_FOUND', 'That department does not exist here.'); deptId = d ? d.id : null; }
    if (managerId !== undefined && managerId) { const m = (await q.query(`SELECT 1 FROM howdi_org.howdi_org_memberships WHERE tenant_id = $1 AND user_id = $2 AND status = 'active'`, [ctx.tenantId, String(managerId)])).rows[0]; if (!m) throw new OrgError(409, 'MANAGER_NOT_MEMBER', 'The manager must be an active member here.'); }
    const r = await q.query(`UPDATE howdi_org.howdi_org_employees SET
        employee_code = COALESCE($3, employee_code), designation = COALESCE($4, designation), job_title = COALESCE($4, job_title), work_type = COALESCE($5, work_type),
        branch_id = CASE WHEN $6::boolean THEN $7 ELSE branch_id END, department_id = CASE WHEN $8::boolean THEN $9 ELSE department_id END, manager_user_id = CASE WHEN $10::boolean THEN $11 ELSE manager_user_id END
      WHERE tenant_id = $1 AND user_id = $2 AND status = 'active' RETURNING employee_code, designation, work_type`,
      [ctx.tenantId, String(userId), input.employee_code ? String(input.employee_code).slice(0, 24) : null, input.designation ? String(input.designation).slice(0, 80) : null, input.work_type || null,
        branchId !== undefined, branchId ?? null, deptId !== undefined, deptId ?? null, managerId !== undefined, managerId ? String(managerId) : null]).catch((e) => { if (e.code === '23505') throw new OrgError(409, 'DUPLICATE_EMPLOYEE_CODE', 'That employee id is already used here.'); throw e; });
    if (!r.rows[0]) throw new OrgError(404, 'NOT_FOUND', 'No active employee record for that person.');
    await audit(q, ctx, 'employee.updated', 'employee', r.rows[0].employee_code || 'record', { fields: Object.keys(input).filter((k) => k !== 'handle' && k !== 'userId'), subject_user_id: String(userId) });
    return r.rows[0];
  });
}

// ---------- G, I. bulk import (employee / student): create -> validate -> apply (idempotent) ----------
const ROW_LIMIT = 2000;
const EMP_FIELDS = ['employee_code', 'name', 'phone', 'email', 'department', 'designation', 'manager_handle', 'branch', 'joining_date', 'work_type', 'role'];
const STU_FIELDS = ['student_id', 'admission_no', 'name', 'class', 'section', 'course', 'batch', 'guardian_phone', 'guardian_email', 'phone', 'email'];
async function createImport(db, ctx, { kind, rows, idempotency_key }) {
  need(ctx, 'members.manage');
  if (!['employee', 'student'].includes(kind)) throw new OrgError(400, 'INVALID_INPUT', 'kind must be employee or student.');
  if (!Array.isArray(rows) || !rows.length || rows.length > ROW_LIMIT) throw new OrgError(400, 'INVALID_INPUT', `Send 1–${ROW_LIMIT} rows.`);
  const key = idempotency_key ? text(idempotency_key, 'the idempotency key', 8, 80) : null;
  return db.asTenant(ctx, async (q) => {
    if (key) { const prior = (await q.query(`SELECT public_code, status FROM howdi_org.howdi_org_import_jobs WHERE tenant_id = $1 AND idempotency_key = $2`, [ctx.tenantId, key])).rows[0]; if (prior) return { job: prior.public_code, status: prior.status, replayed: true }; }
    const code = newCode('IMP');
    const j = (await q.query(`INSERT INTO howdi_org.howdi_org_import_jobs (public_code, tenant_id, kind, idempotency_key, row_count, created_by_user_id) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`, [code, ctx.tenantId, kind, key, rows.length, ctx.userId])).rows[0];
    const fields = kind === 'employee' ? EMP_FIELDS : STU_FIELDS;
    for (let i = 0; i < rows.length; i++) {
      const src = rows[i] && typeof rows[i] === 'object' ? rows[i] : {}; const clean = {}; for (const f of fields) if (src[f] !== undefined && src[f] !== null) clean[f] = String(src[f]).slice(0, 120);
      await q.query(`INSERT INTO howdi_org.howdi_org_import_rows (job_id, row_no, input) VALUES ($1, $2, $3::jsonb)`, [j.id, i + 1, JSON.stringify(clean)]);
    }
    await audit(q, ctx, 'import.created', 'import', code, { kind, rows: rows.length });
    return { job: code, status: 'created', rows: rows.length };
  });
}
async function validateImport(db, ctx, deps, { job }) {
  need(ctx, 'members.manage');
  return db.asTenant(ctx, async (q) => {
    const j = (await q.query(`SELECT id, kind, status FROM howdi_org.howdi_org_import_jobs WHERE tenant_id = $1 AND public_code = $2 FOR UPDATE`, [ctx.tenantId, String(job)])).rows[0];
    if (!j) throw new OrgError(404, 'NOT_FOUND', 'No import job with that code.');
    if (j.status === 'applied' || j.status === 'purged') throw new OrgError(409, 'BAD_STATE', `This import is already ${j.status}.`);
    const rows = (await q.query(`SELECT row_no, input FROM howdi_org.howdi_org_import_rows WHERE job_id = $1 ORDER BY row_no`, [j.id])).rows;
    const seen = new Map(); const counts = { valid: 0, invalid: 0, duplicate: 0, existing_user: 0, conflict: 0 };
    const branches = new Set((await q.query(`SELECT code FROM howdi_org.howdi_org_branches WHERE tenant_id = $1 AND status = 'active'`, [ctx.tenantId])).rows.map((r) => r.code));
    for (const r of rows) {
      const x = r.input; let outcome = 'valid'; let message = null;
      const phone = x.phone ? normPhone(x.phone) : null; const email = x.email ? normEmail(x.email) : null;
      const keyId = j.kind === 'employee' ? (x.employee_code || '').trim() : (x.admission_no || x.student_id || '').trim();
      if (!x.name || String(x.name).trim().length < 2) { outcome = 'invalid'; message = 'name is required'; }
      else if (j.kind === 'employee' && !phone && !email) { outcome = 'invalid'; message = 'phone or email is required'; }
      else if (x.phone && !phone) { outcome = 'invalid'; message = 'phone is not a valid Indian mobile number'; }
      else if (x.email && !email) { outcome = 'invalid'; message = 'email is not valid'; }
      else if (x.branch && !branches.has(String(x.branch).toUpperCase())) { outcome = 'invalid'; message = `branch ${x.branch} does not exist`; }
      else if (x.work_type && !['full_time', 'part_time', 'contract', 'intern', 'volunteer'].includes(x.work_type)) { outcome = 'invalid'; message = 'work_type is not one of the allowed values'; }
      else if (x.joining_date && !/^\d{4}-\d{2}-\d{2}$/.test(x.joining_date)) { outcome = 'invalid'; message = 'joining_date must be YYYY-MM-DD'; }
      else {
        const dupKeys = [keyId && `id:${keyId}`, phone && `p:${phone}`, email && `e:${email}`].filter(Boolean);
        const dup = dupKeys.find((k) => seen.has(k));
        if (dup) { outcome = 'duplicate'; message = `same as row ${seen.get(dup)}`; }
        else {
          for (const k of dupKeys) seen.set(k, r.row_no);
          if (j.kind === 'employee' && keyId) { const c = (await q.query(`SELECT 1 FROM howdi_org.howdi_org_employees WHERE tenant_id = $1 AND employee_code = $2`, [ctx.tenantId, keyId])).rows[0]; if (c) { outcome = 'conflict'; message = `employee id ${keyId} already exists here`; } }
          if (outcome === 'valid') { const uid = phone ? await deps.findUser({ phone }) : email ? await deps.findUser({ email }) : null; if (uid) { outcome = 'existing_user'; message = 'a HOWDI account already holds this contact; it will be linked, not duplicated'; } }
        }
      }
      counts[outcome]++;
      await q.query(`UPDATE howdi_org.howdi_org_import_rows SET outcome = $3, message = $4 WHERE job_id = $1 AND row_no = $2`, [j.id, r.row_no, outcome, message]);
    }
    await q.query(`UPDATE howdi_org.howdi_org_import_jobs SET status = 'validated', ok_count = $2, failed_count = $3 WHERE id = $1`, [j.id, counts.valid + counts.existing_user, counts.invalid + counts.duplicate + counts.conflict]);
    await audit(q, ctx, 'import.validated', 'import', String(job), counts);
    return { job: String(job), status: 'validated', counts };
  });
}
// Apply creates ONE invitation per valid row (never an active membership): pending membership until the person verifies.
async function applyImport(db, ctx, deps, { job }) {
  need(ctx, 'members.manage');
  const info = await db.asTenant(ctx, async (q) => {
    const j = (await q.query(`SELECT id, kind, status FROM howdi_org.howdi_org_import_jobs WHERE tenant_id = $1 AND public_code = $2 FOR UPDATE`, [ctx.tenantId, String(job)])).rows[0];
    if (!j) throw new OrgError(404, 'NOT_FOUND', 'No import job with that code.');
    if (j.status === 'applied') return { replayed: true };
    if (j.status !== 'validated') throw new OrgError(409, 'VALIDATE_FIRST', 'Validate the import before applying it.');
    return { id: j.id, kind: j.kind, rows: (await q.query(`SELECT row_no, input, outcome FROM howdi_org.howdi_org_import_rows WHERE job_id = $1 AND outcome IN ('valid', 'existing_user') ORDER BY row_no`, [j.id])).rows };
  });
  if (info.replayed) return { job: String(job), status: 'applied', replayed: true };
  const counts = { success: 0, failed: 0 };
  for (const r of info.rows) { // each row in its own transaction: partial completion is recorded row by row (retry re-validates)
    const x = r.input;
    try {
      const inv = await createInvitation(db, ctx, deps, { kind: info.kind, phone: x.phone, email: x.phone ? undefined : x.email, display_name: x.name, branch: x.branch, import_ref: String(job),
        employee_code: x.employee_code, designation: x.designation, department: x.department, manager_handle: x.manager_handle, work_type: x.work_type, joining_date: x.joining_date,
        admission_no: x.admission_no, class: x.class, section: x.section, course: x.course, batch: x.batch });
      counts.success++;
      await db.asTenant(ctx, (q) => q.query(`UPDATE howdi_org.howdi_org_import_rows SET outcome = 'success', result_ref = $3, message = NULL WHERE job_id = $1 AND row_no = $2`, [info.id, r.row_no, inv.invitation]));
    } catch (e) {
      counts.failed++;
      await db.asTenant(ctx, (q) => q.query(`UPDATE howdi_org.howdi_org_import_rows SET outcome = 'failed', message = $3 WHERE job_id = $1 AND row_no = $2`, [info.id, r.row_no, String(e.code || e.message).slice(0, 160)]));
    }
  }
  await db.asTenant(ctx, async (q) => {
    await q.query(`UPDATE howdi_org.howdi_org_import_jobs SET status = 'applied', applied_at = now(), ok_count = $2, failed_count = failed_count + $3 WHERE id = $1`, [info.id, counts.success, counts.failed]);
    await audit(q, ctx, 'import.applied', 'import', String(job), counts);
  });
  return { job: String(job), status: 'applied', counts };
}
async function importStatus(db, ctx, { job }) {
  need(ctx, 'members.view');
  return db.asTenant(ctx, async (q) => {
    const j = (await q.query(`SELECT id, public_code, kind, status, row_count, ok_count, failed_count, created_at, applied_at FROM howdi_org.howdi_org_import_jobs WHERE tenant_id = $1 AND public_code = $2`, [ctx.tenantId, String(job)])).rows[0];
    if (!j) throw new OrgError(404, 'NOT_FOUND', 'No import job with that code.');
    const rows = (await q.query(`SELECT row_no, outcome, message, result_ref FROM howdi_org.howdi_org_import_rows WHERE job_id = $1 ORDER BY row_no`, [j.id])).rows;
    return { job: j.public_code, kind: j.kind, status: j.status, row_count: j.row_count, ok_count: j.ok_count, failed_count: j.failed_count, rows };
  });
}

// ---------- offboarding (membership end hook) ----------
// Called when a membership ends: the employee record is closed, the person's active context leaves this organisation,
// and the audit records the offboarding. The global identity is never touched. Invitations of that person here are revoked.
// Deployments without migrations 0007 / 0031 (the core suite) have no employee / invitation / context tables: checked, never caught
// (a failed statement would abort the surrounding transaction).
const hasTable = async (q, t) => (await q.query(`SELECT to_regclass($1) IS NOT NULL AS ok`, [`howdi_org.${t}`])).rows[0].ok;
async function offboard(q, ctx, userId, { role }) {
  if (await hasTable(q, 'howdi_org_employees') && await hasTable(q, 'howdi_org_invitations')) {
    await q.query(`UPDATE howdi_org.howdi_org_employees SET status = 'ended', ended_on = CURRENT_DATE WHERE tenant_id = $1 AND user_id = $2 AND status = 'active'
                   AND NOT EXISTS (SELECT 1 FROM howdi_org.howdi_org_memberships m WHERE m.tenant_id = $1 AND m.user_id = $2 AND m.status = 'active')`, [ctx.tenantId, String(userId)]);
    await q.query(`UPDATE howdi_org.howdi_org_invitations SET status = 'revoked', revoked_at = now() WHERE tenant_id = $1 AND user_id = $2 AND status = 'pending'`, [ctx.tenantId, String(userId)]);
  }
  await audit(q, ctx, 'membership.offboarded', 'membership', String(role), { subject_user_id: String(userId), employee_record: 'ended_if_last_role', context: 'cleared', sessions: 'per_request_recheck' });
}
async function clearContextFor(db, userId, tenantId) {
  await db.asUser(userId, async (q) => { if (await hasTable(q, 'howdi_org_active_contexts')) await q.query(`DELETE FROM howdi_org.howdi_org_active_contexts WHERE user_id = $1 AND tenant_id = $2`, [String(userId), tenantId]); }).catch(() => {});
}

module.exports = { listContexts, setContext, storedSpace, createInvitation, listInvitations, revokeInvitation, myInvitations, respondInvitation,
  addEmployee, listEmployees, updateEmployee, createImport, validateImport, applyImport, importStatus, offboard, clearContextFor, EMP_FIELDS, STU_FIELDS, ROW_LIMIT };
