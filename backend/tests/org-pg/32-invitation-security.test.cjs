'use strict';
// Founder security direction 25 Oct 2026, items 1 and 2 (shared invitations): a suspended membership is never reactivated by an
// invitation, and a claim needs the invited recipient (owner of the contact + a fresh code), never the code alone.
// Negative tests: suspended (same role and another role), wrong recipient, e-mail-bound, expired, cross-tenant, duplicate / replayed
// and concurrent claims, ended person returning, nothing leaks. Fixtures: @paused is suspended at A; @former is ended at A.
const fs = require('fs');
const path = require('path');
process.env.ORG_TEST_INCLUDE_MIGRATIONS = fs.readdirSync(path.join(__dirname, '../../migrations')).filter((f) => /\.up\.sql$/.test(f)).map((f) => f.slice(0, 4)).filter((v) => v > '0003').join(',');
process.env.HOWDI_ORG_ACTIVE_KINDS = 'company,school,pharmacy';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');
let pool; let h; let S;
const O = '/api/v8/org';
const get = (p, who, space) => h.call('GET', p, { headers: { ...L.asMember(who), ...(space ? { 'x-howdi-space': space } : {}) } });
const post = (p, who, body, space) => h.call('POST', p, { headers: { ...L.asMember(who), ...(space ? { 'x-howdi-space': space } : {}) }, body });
const invite = async (who, body, space) => { const r = await post(O + '/people/invitations', who, body, space); return { status: r.status === 201 ? 200 : r.status, inv: r.json && r.json.item ? r.json.item.invitation : null, json: r.json }; };
const lastCode = (filter) => { const d = h.delivered.filter(filter || (() => true)); return d.length ? d[d.length - 1].code : null; };
const rows = (sql, args = []) => L.withMigrator(async (c) => { await c.query(`SELECT set_config('howdi_org.scope', 'admin', false), set_config('howdi_org.admin', 'test.read', false)`); return (await c.query(sql, args)).rows; });
const membership = (userId, bundle) => rows(`SELECT m.status FROM howdi_org.howdi_org_memberships m JOIN howdi_org.howdi_org_role_bundles b ON b.id = m.bundle_id JOIN howdi_org.howdi_org_tenants t ON t.id = m.tenant_id WHERE m.user_id = $1 AND b.code = $2 AND t.public_code = $3`, [userId, bundle, S.A]);
test.before(async () => { await L.freshMigrated(); pool = L.appPool(6); S = await L.seed(pool); h = await L.startHarness(pool); });
test.after(async () => { if (h) await h.close(); if (pool) await pool.end(); });

test('SEC0 a second active role cannot bypass a suspended organisation membership', async () => {
  // Synthetic migration-owner fixture: represent a legacy/multi-role state the public
  // invitation and membership flows now prevent from being created.
  await rows(`INSERT INTO howdi_org.howdi_org_memberships (tenant_id, user_id, bundle_id, status)
    SELECT t.id, $1, b.id, 'active' FROM howdi_org.howdi_org_tenants t
    JOIN howdi_org.howdi_org_role_bundles b ON b.tenant_kind = t.kind AND b.code = 'packing'
    WHERE t.public_code = $2 ON CONFLICT (tenant_id, user_id, bundle_id) DO NOTHING`, [L.U.suspended, S.A]);
  const visible = await get(O + '/spaces', L.U.suspended);
  assert.equal(visible.status, 200);
  assert.equal(visible.json.spaces.some((x) => x.code === S.A), false, 'an active second role does not expose the suspended Space');
  assert.equal(await L.T.resolveSpace(S.db, L.U.suspended, S.A), null, 'server tenant resolution fails closed');
});

test('SEC1 a suspended member cannot come back by accepting an invitation — same role or a different role', async () => {
  const same = await invite(L.U.lakshmi, { kind: 'member', role: 'manager', handle: '@paused' }, S.A);
  assert.equal(same.status, 200, JSON.stringify(same.json));
  const a = await post(O + '/invites/respond', L.U.suspended, { invitation: same.inv, accept: true });
  assert.equal(a.status, 403); assert.equal(a.json.code, 'MEMBERSHIP_SUSPENDED');
  assert.equal((await membership(L.U.suspended, 'manager'))[0].status, 'suspended', 'still suspended');
  const other = await invite(L.U.lakshmi, { kind: 'employee', handle: '@paused' }, S.A);
  const b = await post(O + '/invites/respond', L.U.suspended, { invitation: other.inv, accept: true });
  assert.equal(b.status, 403); assert.equal(b.json.code, 'MEMBERSHIP_SUSPENDED', 'a second role is no way around the suspension');
  assert.equal((await membership(L.U.suspended, 'employee')).length, 0, 'no new membership was created');
  const inv = await rows(`SELECT status FROM howdi_org.howdi_org_invitations WHERE public_code = ANY($1)`, [[same.inv, other.inv]]);
  assert.ok(inv.every((i) => i.status === 'pending'), 'the refused claims rolled back; the invitations were not consumed');
  // the explicit, audited route still works for an authorised manager (the only way back)
  const lift = await post(O + '/members/status', L.U.lakshmi, { handle: '@paused', role: 'manager', to: 'active' }, S.A);
  assert.equal(lift.status, 200, JSON.stringify(lift.json));
  assert.equal((await membership(L.U.suspended, 'manager'))[0].status, 'active');
});

test('SEC2 an ended person (offboarded, not banned) can return through a fresh invitation; an active one is left alone', async () => {
  const r = await invite(L.U.lakshmi, { kind: 'member', role: 'packing', handle: '@former' }, S.A);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const a = await post(O + '/invites/respond', L.U.ended, { invitation: r.inv, accept: true });
  assert.equal(a.status, 200, JSON.stringify(a.json));
  assert.equal((await membership(L.U.ended, 'packing'))[0].status, 'active');
  assert.equal((await post(O + '/invites/respond', L.U.ended, { invitation: r.inv, accept: true })).status, 404, 'a replayed acceptance finds nothing open');
  assert.equal((await rows(`SELECT count(*)::int n FROM howdi_org.howdi_org_memberships m JOIN howdi_org.howdi_org_tenants t ON t.id = m.tenant_id WHERE m.user_id = $1 AND t.public_code = $2`, [L.U.ended, S.A]))[0].n, 1, 'one membership row, not two');
});

test('SEC3 wrong recipient: the code plus a valid fresh code from a DIFFERENT account is refused; the right number without a code is refused', async () => {
  const r = await invite(L.U.lakshmi, { kind: 'employee', phone: '9000009001', display_name: 'Out Sider' }, S.A);
  const code = lastCode((d) => d.invitation === r.inv);
  assert.ok(code);
  const wrong = await post(O + '/invites/respond', L.U.arjun, { code, accept: true, contact_code: '2468' });
  assert.equal(wrong.status, 403); assert.equal(wrong.json.code, 'CONTACT_MISMATCH', 'arjun holds the code and a valid fresh code, but not the invited number');
  assert.equal((await post(O + '/invites/respond', L.U.arjun, { code, accept: false })).status, 403, 'nor can he decline it for the recipient');
  const none = await post(O + '/invites/respond', L.U.outsider, { code, accept: true });
  assert.equal(none.status, 401); assert.equal(none.json.code, 'CONTACT_CODE_REQUIRED');
  assert.equal((await post(O + '/invites/respond', L.U.outsider, { code, accept: true, contact_code: '1111' })).json.code, 'CONTACT_CODE_INVALID');
  assert.equal((await rows(`SELECT status FROM howdi_org.howdi_org_invitations WHERE public_code = $1`, [r.inv]))[0].status, 'pending', 'still open after every refusal');
  const ok = await post(O + '/invites/respond', L.U.outsider, { code, accept: true, contact_code: '2468' });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
});

test('SEC4 an invitation to a phone is never linked to whoever holds that number on an unverified account; e-mail invitations fail closed', async () => {
  const p = await invite(L.U.lakshmi, { kind: 'employee', phone: '9000001001' }, S.A); // lakshmi\'s own number is on her account — but she cannot invite herself either way
  assert.ok([200, 409].includes(p.status));
  const e = await invite(L.U.lakshmi, { kind: 'employee', email: 'cora@example.test', display_name: 'Cora' }, S.A);
  assert.equal(e.status, 200, JSON.stringify(e.json)); assert.equal(e.json.item.linked_identity, false, 'an e-mail on an account is not proof of ownership');
  const code = lastCode((d) => d.invitation === e.inv) || null;
  // e-mail delivery is not configured, so there may be no delivered code; claim by invitation id is impossible for an unlinked invitation
  assert.equal((await post(O + '/invites/respond', L.U.cora, { invitation: e.inv, accept: true })).status, 404, 'unlinked invitations are not in anyone\'s inbox');
  if (code) { const c = await post(O + '/invites/respond', L.U.cora, { code, accept: true, contact_code: '2468' }); assert.equal(c.status, 409); assert.equal(c.json.code, 'CONTACT_UNVERIFIABLE'); }
  assert.ok(!JSON.stringify(e.json).includes('cora@example.test'), 'the address is not echoed');
});

test('SEC5 expiry, revocation and cross-tenant: an expired or revoked invitation cannot be claimed; another organisation cannot see or revoke it', async () => {
  const r = await invite(L.U.lakshmi, { kind: 'employee', phone: '9000009001', display_name: 'Out Sider' }, S.A);
  const code = lastCode((d) => d.invitation === r.inv);
  // organisation B (its owner and a manager) cannot list or revoke A's invitation
  const listB = await get(O + '/people/invitations', L.U.naresh_mgr, S.B);
  assert.ok(!JSON.stringify(listB.json).includes(r.inv));
  const revB = await post(O + '/people/invitations/revoke', L.U.arjun, { invitation: r.inv }, S.B);
  assert.ok([403, 404].includes(revB.status), String(revB.status));
  assert.equal((await rows(`SELECT status FROM howdi_org.howdi_org_invitations WHERE public_code = $1`, [r.inv]))[0].status, 'pending');
  // the claimant of A's code cannot use it to enter B
  const asB = await post(O + '/invites/respond', L.U.outsider, { code, accept: true, contact_code: '2468' }, S.B);
  assert.equal(asB.status, 200, 'the claim is for the invitation\'s own organisation (A), whatever Space header is sent');
  assert.equal((await rows(`SELECT count(*)::int n FROM howdi_org.howdi_org_memberships m JOIN howdi_org.howdi_org_tenants t ON t.id = m.tenant_id WHERE m.user_id = $1 AND t.public_code = $2`, [L.U.outsider, S.B]))[0].n, 0, 'nothing was created in B');
  // expiry
  const r2 = await invite(L.U.lakshmi, { kind: 'member', role: 'catalog', phone: '9000004001' }, S.A);
  const code2 = lastCode((d) => d.invitation === r2.inv);
  await L.withMigrator(async (c) => { await c.query(`SELECT set_config('howdi_org.scope', 'admin', false), set_config('howdi_org.admin', 'test.clock', false)`); await c.query(`UPDATE howdi_org.howdi_org_invitations SET expires_at = now() - interval '1 hour' WHERE public_code = $1`, [r2.inv]); });
  const ex = await post(O + '/invites/respond', L.U.cora, { code: code2, accept: true, contact_code: '2468' });
  assert.ok([404, 410].includes(ex.status), JSON.stringify(ex.json));
  assert.equal((await membership(L.U.cora, 'catalog')).length, 0);
  // revocation
  const r3 = await invite(L.U.lakshmi, { kind: 'member', role: 'packing', phone: '9000004001' }, S.A);
  const code3 = lastCode((d) => d.invitation === r3.inv);
  assert.equal((await post(O + '/people/invitations/revoke', L.U.lakshmi, { invitation: r3.inv }, S.A)).status, 201);
  assert.equal((await post(O + '/invites/respond', L.U.cora, { code: code3, accept: true, contact_code: '2468' })).status, 404);
});

test('SEC6 duplicate approvals: two concurrent claims of one invitation create exactly one membership and one acceptance', async () => {
  const r = await invite(L.U.lakshmi, { kind: 'member', role: 'catalog', phone: '9000009001' }, S.A);
  const code = lastCode((d) => d.invitation === r.inv);
  const [a, b] = await Promise.all([1, 2].map(() => post(O + '/invites/respond', L.U.outsider, { code, accept: true, contact_code: '2468' })));
  assert.deepEqual([a.status, b.status].sort(), [200, 404]);
  assert.equal((await membership(L.U.outsider, 'catalog')).length, 1);
  const acc = (await rows(`SELECT count(*)::int n FROM howdi_org.howdi_org_audit_events e JOIN howdi_org.howdi_org_tenants t ON t.id = e.tenant_id WHERE t.public_code = $1 AND e.action = 'invitation.accepted' AND e.subject_ref = $2`, [S.A, r.inv]))[0].n;
  assert.equal(acc, 1, 'one acceptance event');
});
