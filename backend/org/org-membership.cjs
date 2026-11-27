'use strict';
// Organisation OS — membership flows (migration 0016): the invitee accepts or declines their OWN invitation; people ask to join an organisation by its exact code and
// members.manage decides; role changes are guarded (never your own, never to/from owner unless you are an owner, never leaving the organisation without an owner).
const { OrgError, isId } = require('./org-db.cjs');
const { appendAudit } = require('./org-audit.cjs');
const { lockJoinableMemberships } = require('./org-join.cjs');
const M = 'howdi_org.howdi_org_';
const CODE_RE = /^ORG-[A-Z2-7]{6}$/;
const need = (ctx, cap) => { if (!ctx.can(cap)) throw new OrgError(403, 'NOT_ALLOWED', 'Your role cannot do this.'); };
const audit = (q, tenantId, userId, action, type, ref, detail) => appendAudit(q, { tenantId, actorKind: 'member', actorUserId: userId, action, subjectType: type, subjectRef: String(ref), detail: detail || {} });
const space = (v) => { const c = String(v || '').trim().toUpperCase(); if (!CODE_RE.test(c)) throw new OrgError(400, 'INVALID_INPUT', 'Check the organisation code (it looks like ORG-ABC234).'); return c; };

// ---- the invitee's own side (user scope; no organisation context yet) ----
async function myInvitations(db, userId) {
  return db.asUser(userId, async (q) => (await q.query(`SELECT t.public_code AS space, t.display_name AS name, t.kind, b.code AS role, b.label AS role_label, m.created_at AS invited_at
    FROM ${M}memberships m JOIN ${M}tenants t ON t.id = m.tenant_id JOIN ${M}role_bundles b ON b.id = m.bundle_id WHERE m.user_id = $1 AND m.status = 'invited' AND t.status = 'active' ORDER BY m.id DESC LIMIT 50`, [String(userId)])).rows);
}
async function respondInvitation(db, userId, input, accept) {
  const code = space(input.space), role = String(input.role || '').slice(0, 48);
  return db.asUser(userId, async (q) => {
    const m = (await q.query(`SELECT m.id, m.tenant_id FROM ${M}memberships m JOIN ${M}tenants t ON t.id = m.tenant_id JOIN ${M}role_bundles b ON b.id = m.bundle_id
      WHERE m.user_id = $1 AND m.status = 'invited' AND t.status = 'active' AND t.public_code = $2 AND b.code = $3`, [String(userId), code, role])).rows[0];
    if (!m) throw new OrgError(404, 'NOT_FOUND', 'You have no open invitation for that organisation and role.');
    // User-scope RLS only lets the invitee lock the invited row. After proving
    // ownership above, use that row's tenant to lock the invitee's other roles.
    if (accept) {
      await q.setScope('tenant', { tenantId: m.tenant_id, userId });
      await lockJoinableMemberships(q, { tenantId: m.tenant_id, userId });
    }
    const to = accept ? 'active' : 'ended';
    const r = await q.query(`UPDATE ${M}memberships SET status = $2::varchar, ended_at = CASE WHEN $2::varchar = 'ended' THEN now() ELSE NULL END WHERE id = $1 AND user_id = $3 AND tenant_id = $4 AND status = 'invited'`, [m.id, to, String(userId), m.tenant_id]);
    if (r.rowCount !== 1) throw new OrgError(409, 'BAD_TRANSITION', 'That invitation is no longer open.');
    if (!accept) await q.setScope('tenant', { tenantId: m.tenant_id, userId }); // audit belongs to the organisation
    await audit(q, m.tenant_id, userId, accept ? 'membership.invitation_accepted' : 'membership.invitation_declined', 'membership', role, { role, subject_user_id: String(userId) });
    return { space: code, role, status: accept ? 'active' : 'declined' };
  });
}
// ---- join requests: the asker's side ----
async function requestJoin(db, userId, input) {
  const code = space(input.space), msg = String(input.message || '').trim().slice(0, 300);
  return db.asUser(userId, async (q) => {
    await q.query(`SELECT set_config('howdi_org.lookup_code', $1, true)`, [code]);
    const t = (await q.query(`SELECT id, display_name FROM ${M}tenants WHERE public_code = $1 AND status = 'active'`, [code])).rows[0];
    await q.query(`SELECT set_config('howdi_org.lookup_code', '', true)`);
    if (!t) throw new OrgError(404, 'NOT_FOUND', 'No organisation with that code is accepting requests.');
    if ((await q.query(`SELECT 1 FROM ${M}memberships WHERE tenant_id = $1 AND user_id = $2 AND status IN ('invited','active','suspended') LIMIT 1`, [t.id, String(userId)])).rows[0]) throw new OrgError(409, 'ALREADY_MEMBER', 'You already belong to, or are invited to, this organisation.');
    if ((await q.query(`SELECT count(*)::int n FROM ${M}join_requests WHERE user_id = $1 AND status = 'pending'`, [String(userId)])).rows[0].n >= 5) throw new OrgError(409, 'LIMIT', 'You have too many open requests. Withdraw one first.');
    let r; try { r = await q.query(`INSERT INTO ${M}join_requests (tenant_id, user_id, message) VALUES ($1,$2,$3) RETURNING id`, [t.id, String(userId), msg]); } catch (e) { if (e.code === '23505') throw new OrgError(409, 'ALREADY_EXISTS', 'You already have an open request to this organisation.'); throw e; }
    await q.setScope('tenant', { tenantId: t.id, userId });
    await audit(q, t.id, userId, 'membership.join_requested', 'join_request', r.rows[0].id, { subject_user_id: String(userId) });
    return { id: String(r.rows[0].id), space: code, name: t.display_name, status: 'pending' };
  });
}
async function myJoinRequests(db, userId) {
  return db.asUser(userId, async (q) => (await q.query(`SELECT j.id::text AS id, j.status, j.message, j.created_at, j.decided_at, j.role_given, (SELECT t.public_code FROM ${M}tenants t WHERE t.id = j.tenant_id) AS space
    FROM ${M}join_requests j WHERE j.user_id = $1 ORDER BY j.id DESC LIMIT 50`, [String(userId)])).rows);
}
async function withdrawJoin(db, userId, input) {
  return db.asUser(userId, async (q) => {
    const j = (await q.query(`SELECT id, tenant_id FROM ${M}join_requests WHERE id = $1 AND user_id = $2 AND status = 'pending' FOR UPDATE`, [String(input.id || '').replace(/\D/g, '') || '0', String(userId)])).rows[0];
    if (!j) throw new OrgError(404, 'NOT_FOUND', 'You have no open request with that number.');
    await q.query(`UPDATE ${M}join_requests SET status = 'withdrawn' WHERE id = $1 AND user_id = $2`, [j.id, String(userId)]);
    await q.setScope('tenant', { tenantId: j.tenant_id, userId }); await audit(q, j.tenant_id, userId, 'membership.join_withdrawn', 'join_request', j.id);
    return { id: String(j.id), status: 'withdrawn' };
  });
}
// ---- the organisation's side (tenant scope) ----
async function listJoinRequests(db, ctx) {
  need(ctx, 'members.manage');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT id::text AS id, user_id AS requester_user_id, message, status, created_at, decided_at, role_given FROM ${M}join_requests WHERE tenant_id = $1 ORDER BY (status = 'pending') DESC, id DESC LIMIT 100`, [ctx.tenantId])).rows);
}
const isOwner = (ctx) => ctx.bundles.includes('owner');
async function roleBundle(q, ctx, role) {
  const b = (await q.query(`SELECT id, code FROM ${M}role_bundles WHERE tenant_kind = $1 AND code = $2`, [ctx.kind, String(role || '')])).rows[0];
  if (!b) throw new OrgError(400, 'INVALID_ROLE', 'Choose a role that exists for this organisation.');
  if (b.code === 'owner' && !isOwner(ctx)) throw new OrgError(403, 'NOT_ALLOWED', 'Only an owner can give the owner role.');
  return b;
}
const NT = require('./org-notify.cjs');
async function decideJoin(db, ctx, input) {
  need(ctx, 'members.manage'); const approve = input.decision === 'approve'; if (!approve && input.decision !== 'decline') throw new OrgError(400, 'INVALID_INPUT', 'Choose approve or decline.');
  let notes = [];
  const res = await db.asTenant(ctx, async (q) => {
    const j = (await q.query(`SELECT id, user_id, status FROM ${M}join_requests WHERE tenant_id = $1 AND id = $2 FOR UPDATE`, [ctx.tenantId, String(input.id || '').replace(/\D/g, '') || '0'])).rows[0];
    if (!j) throw new OrgError(404, 'NOT_FOUND', 'There is no request with that number.'); if (j.status !== 'pending') throw new OrgError(409, 'BAD_TRANSITION', 'That request was already settled.');
    if (String(j.user_id) === String(ctx.userId)) throw new OrgError(403, 'SELF_APPROVAL', 'Someone else must decide your own request.');
    let role = null;
    if (approve) {
      // A suspended membership is an organisation-wide access hold, not a role-local
      // state that can be bypassed by approving a different join request.
      const suspended = (await q.query(`SELECT id FROM ${M}memberships WHERE tenant_id = $1 AND user_id = $2 AND status = 'suspended' FOR UPDATE`, [ctx.tenantId, String(j.user_id)])).rows[0];
      if (suspended) throw new OrgError(403, 'MEMBERSHIP_SUSPENDED', 'This person has suspended access to the organisation and cannot receive another role until the suspension is explicitly lifted.');
      const b = await roleBundle(q, ctx, input.role); role = b.code;
      await q.query(`INSERT INTO ${M}memberships (tenant_id, user_id, bundle_id, status, invited_by_user_id) VALUES ($1,$2,$3,'active',$4)
        ON CONFLICT (tenant_id, user_id, bundle_id) DO UPDATE SET status = 'active', ended_at = NULL WHERE ${M}memberships.status = 'ended'`, [ctx.tenantId, j.user_id, b.id, ctx.userId]);
      if (!(await q.query(`SELECT 1 FROM ${M}memberships WHERE tenant_id = $1 AND user_id = $2 AND bundle_id = $3 AND status = 'active'`, [ctx.tenantId, j.user_id, b.id])).rows[0]) throw new OrgError(409, 'ALREADY_MEMBER', 'That person already has this role here.');
    }
    await q.query(`UPDATE ${M}join_requests SET status = $2, decided_by_user_id = $3, decided_at = now(), role_given = $4 WHERE tenant_id = $1 AND id = $5`, [ctx.tenantId, approve ? 'approved' : 'declined', ctx.userId, role, j.id]);
    await audit(q, ctx.tenantId, ctx.userId, approve ? 'membership.join_approved' : 'membership.join_declined', 'join_request', j.id, { role, subject_user_id: String(j.user_id) });
    notes = [{ userId: j.user_id, kind: 'ORG_JOIN', title: approve ? 'Your request to join was approved' : 'Your request to join was declined', body: null, route: '/spaces' }];
    return { id: String(j.id), status: approve ? 'approved' : 'declined', role, requester_user_id: String(j.user_id) };
  });
  await NT.emit(notes); return res;
}
async function changeRole(db, ctx, input) {
  need(ctx, 'members.manage'); if (!isId(input.userId)) throw new OrgError(400, 'INVALID_PERSON', 'Give a person\u2019s @handle.'); if (String(input.userId) === String(ctx.userId)) throw new OrgError(422, 'SELF_CHANGE', 'You can’t change your own role here.');
  return db.asTenant(ctx, async (q) => {
    const from = (await q.query(`SELECT m.id, m.status, b.code FROM ${M}memberships m JOIN ${M}role_bundles b ON b.id = m.bundle_id WHERE m.tenant_id = $1 AND m.user_id = $2 AND b.code = $3 AND m.status IN ('active','suspended') FOR UPDATE OF m`, [ctx.tenantId, String(input.userId), String(input.from || '')])).rows[0];
    if (!from) throw new OrgError(404, 'NOT_FOUND', 'That person does not hold that role here.');
    if (from.code === 'owner' && !isOwner(ctx)) throw new OrgError(403, 'NOT_ALLOWED', 'Only an owner can change an owner’s role.');
    const to = await roleBundle(q, ctx, input.to); if (to.code === from.code) throw new OrgError(409, 'NO_CHANGE', 'They already have that role.');
    if ((await q.query(`SELECT 1 FROM ${M}memberships WHERE tenant_id = $1 AND user_id = $2 AND bundle_id = $3 AND status <> 'ended'`, [ctx.tenantId, String(input.userId), to.id])).rows[0]) throw new OrgError(409, 'ALREADY_MEMBER', 'They already have that role.');
    if (from.code === 'owner') { const n = (await q.query(`SELECT count(*)::int n FROM ${M}memberships m JOIN ${M}role_bundles b ON b.id = m.bundle_id WHERE m.tenant_id = $1 AND b.code = 'owner' AND m.status = 'active' AND m.user_id <> $2`, [ctx.tenantId, String(input.userId)])).rows[0].n; if (n < 1) throw new OrgError(409, 'LAST_OWNER', 'An organisation must keep at least one owner.'); }
    try { await q.query(`UPDATE ${M}memberships SET bundle_id = $2 WHERE id = $1`, [from.id, to.id]); } catch (e) { if (e.code === '23505') throw new OrgError(409, 'ALREADY_MEMBER', 'They already have that role.'); throw e; }
    await audit(q, ctx.tenantId, ctx.userId, 'membership.role_changed', 'membership', from.code, { from: from.code, to: to.code, subject_user_id: String(input.userId) });
    return { member_user_id: String(input.userId), from: from.code, to: to.code };
  });
}
const GET = { requests: 'listJoinRequests' };
const POST = { role: 'changeRole', 'requests/decide': 'decideJoin' };
module.exports = { myInvitations, respondInvitation, requestJoin, myJoinRequests, withdrawJoin, listJoinRequests, decideJoin, changeRole, GET, POST };
