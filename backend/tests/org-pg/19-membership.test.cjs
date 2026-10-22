'use strict';
// Membership flows (0016): invitee-owned accept/decline, join requests by exact code, guarded role changes, audit, isolation.
process.env.ORG_TEST_INCLUDE_MIGRATIONS = '0007,0008,0009,0010,0011,0012,0013,0014,0015,0016';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');
let pool; let h; let S;
test.before(async () => { await L.freshMigrated(); pool = L.appPool(6); S = await L.seed(pool); h = await L.startHarness(pool); });
test.after(async () => { await h.close(); await pool.end(); });
const get = (p, who, sp) => h.call('GET', p, { headers: L.asMember(who, sp ? { 'x-howdi-space': sp } : {}) });
const post = (p, who, sp, body) => h.call('POST', p, { headers: L.asMember(who, sp ? { 'x-howdi-space': sp } : {}), body });
const O = '/api/v8/org', own = L.U.lakshmi, mgr = L.U.swathi_mgr;

test('M1 only the invitee can accept; a manager cannot; decline closes it; re-invite works', async () => {
  const inv = (await get(O + '/invitations', L.U.invited)).json.invitations; assert.equal(inv.length, 1); assert.equal(inv[0].role, 'delivery'); assert.equal(inv[0].space, S.A);
  assert.equal((await get(O + '/invitations', L.U.outsider)).json.invitations.length, 0);
  assert.equal((await post(O + '/invitations/accept', L.U.outsider, null, { space: S.A, role: 'delivery' })).status, 404, 'not theirs');
  assert.equal((await post(O + '/members/status', own, S.A, { handle: '@newbie', role: 'delivery', to: 'active' })).status, 422);
  assert.equal((await post(O + '/invitations/decline', L.U.invited, null, { space: S.A, role: 'delivery' })).status, 200);
  assert.equal((await post(O + '/invitations/accept', L.U.invited, null, { space: S.A, role: 'delivery' })).status, 404, 'already closed');
  assert.equal((await post(O + '/members', own, S.A, { handle: '@newbie', role: 'delivery' })).status, 201, 're-invite after decline');
  assert.equal((await post(O + '/invitations/accept', L.U.invited, null, { space: S.A, role: 'delivery' })).status, 200);
  assert.equal((await get(O + '/members', own, S.A)).json.members.find((m) => m.handle === '@newbie').status, 'active');
  assert.equal((await get(O + '/members', L.U.invited, S.A)).status, 403, 'delivery role cannot view members');
  const a = (await get(O + '/audit?limit=100', own, S.A)).json; assert.ok(['membership.invitation_declined', 'membership.invitation_accepted'].every((x) => a.events.some((e) => e.action === x)) && a.chain.ok);
});
test('M2 join requests: exact code only, one open per org, owner decides, others cannot', async () => {
  assert.equal((await post(O + '/join', L.U.outsider, null, { space: 'ORG-ZZZZZZ' })).status, 404);
  assert.equal((await post(O + '/join', L.U.outsider, null, { space: 'bad' })).status, 400);
  assert.equal((await post(O + '/join', L.U.suspended, null, { space: S.A })).status, 409, 'already a member');
  const r = (await post(O + '/join', L.U.outsider, null, { space: S.A, message: 'I run the stall next door' })).json.request; assert.equal(r.status, 'pending');
  assert.equal((await post(O + '/join', L.U.outsider, null, { space: S.A })).status, 409);
  assert.equal((await get(O + '/join/mine', L.U.outsider)).json.requests.length, 1);
  assert.equal((await get(O + '/membership/requests', mgr, S.A)).status, 403);
  assert.equal((await post(O + '/membership/requests/decide', mgr, S.A, { id: r.id, decision: 'approve', role: 'catalog' })).status, 403);
  assert.equal((await get(O + '/membership/requests', own, S.A)).json.rows[0].requester_handle, '@outsider');
  assert.equal((await post(O + '/membership/requests/decide', own, S.A, { id: r.id, decision: 'approve', role: 'nonsense' })).status, 400);
  assert.equal((await post(O + '/membership/requests/decide', own, S.A, { id: r.id, decision: 'approve', role: 'packing' })).status, 201);
  assert.equal((await post(O + '/membership/requests/decide', own, S.A, { id: r.id, decision: 'decline' })).status, 409);
  assert.ok((await get(O + '/spaces', L.U.outsider)).json.spaces.some((s) => s.code === S.A && s.role === 'packing'));
  assert.equal((await get(O + '/membership/requests', L.U.arjun, S.B)).json.rows.length, 0);
  const r2 = (await post(O + '/join', L.U.applicant, null, { space: S.B })).json.request;
  assert.equal((await post(O + '/join/withdraw', L.U.outsider, null, { id: r2.id })).status, 404);
  assert.equal((await post(O + '/membership/requests/decide', own, S.A, { id: r2.id, decision: 'approve', role: 'packing' })).status, 404, 'other org request');
  assert.equal((await post(O + '/join/withdraw', L.U.applicant, null, { id: r2.id })).status, 200);
});
test('M3 role changes: guarded, audited', async () => {
  assert.equal((await post(O + '/membership/role', own, S.A, { handle: '@lakshmi', from: 'owner', to: 'manager' })).status, 422, 'not your own');
  assert.equal((await post(O + '/membership/role', mgr, S.A, { handle: '@ravi', from: 'catalog', to: 'packing' })).status, 403);
  assert.equal((await post(O + '/membership/role', own, S.A, { handle: '@ravi', from: 'catalog', to: 'nonsense' })).status, 400);
  assert.equal((await post(O + '/membership/role', own, S.A, { handle: '@ravi', from: 'manager', to: 'packing' })).status, 404, 'does not hold that role');
  assert.equal((await post(O + '/membership/role', own, S.A, { handle: '@ravi', from: 'catalog', to: 'catalog' })).status, 409);
  assert.equal((await post(O + '/membership/role', own, S.A, { handle: '@ravi', from: 'catalog', to: 'owner' })).status, 201);
  assert.equal((await post(O + '/membership/role', L.U.ravi_catalog, S.A, { handle: '@lakshmi', from: 'owner', to: 'manager' })).status, 201, 'a second owner may');
  assert.equal((await post(O + '/membership/role', own, S.A, { handle: '@ravi', from: 'owner', to: 'catalog' })).status, 403, 'lakshmi is no longer an owner');
  const a = (await get(O + '/audit?limit=100', L.U.ravi_catalog, S.A)).json; assert.ok(a.events.some((e) => e.action === 'membership.role_changed') && a.chain.ok);
  assert.equal((await get(O + '/spaces', L.U.lakshmi)).json.spaces.find((x) => x.code === S.A).role, 'manager');
});
