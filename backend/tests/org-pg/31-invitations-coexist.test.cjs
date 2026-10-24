'use strict';
// Reconciliation batch (25 Oct 2026): the older membership-row invitation (0016) and the shared invitation table (0031) coexist
// until the founder decides their migration. With EVERY migration applied, both inboxes must work for the same person.
// (0031 alone had dropped the 0016 branch of tenants_select_invitee; 0033 restores it. This file pins the full chain so a later
// migration cannot silently break either mechanism again.)
const fs = require('fs');
const path = require('path');
process.env.ORG_TEST_INCLUDE_MIGRATIONS = fs.readdirSync(path.join(__dirname, '../../migrations')).filter((f) => /\.up\.sql$/.test(f)).map((f) => f.slice(0, 4)).filter((v) => v > '0003').join(',');
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');
let pool; let h; let S;
test.before(async () => { await L.freshMigrated(); pool = L.appPool(6); S = await L.seed(pool); h = await L.startHarness(pool); });
test.after(async () => { await h.close(); await pool.end(); });
const get = (p, who, sp) => h.call('GET', p, { headers: L.asMember(who, sp ? { 'x-howdi-space': sp } : {}) });
const post = (p, who, sp, body) => h.call('POST', p, { headers: L.asMember(who, sp ? { 'x-howdi-space': sp } : {}), body });
const O = '/api/v8/org', own = L.U.lakshmi;

test('X1 older inbox: an invited membership row still shows the inviting organisation and can be accepted (all migrations applied)', async () => {
  const inv = (await get(O + '/invitations', L.U.invited)).json.invitations;
  assert.equal(inv.length, 1, 'the 0016 invitation is visible with 0031+0033 applied'); assert.equal(inv[0].space, S.A);
  assert.equal((await get(O + '/invitations', L.U.outsider)).json.invitations.length, 0);
  assert.equal((await post(O + '/invitations/accept', L.U.invited, null, { space: S.A, role: 'delivery' })).status, 200);
  assert.equal((await get(O + '/members', own, S.A)).json.members.find((m) => m.handle === '@newbie').status, 'active');
});
test('X2 shared inbox: a 0031 invitation to the same organisation shows it too, and neither inbox leaks other organisations', async () => {
  const c = await post(O + '/people/invitations', own, S.A, { kind: 'member', handle: '@outsider', role: 'delivery' });
  assert.equal(c.status, 201, JSON.stringify(c.json).slice(0, 200));
  const mine = (await get(O + '/invites', L.U.outsider)).json.invitations;
  assert.equal(mine.length, 1); assert.equal(mine[0].organisation, S.A);
  assert.equal((await get(O + '/invitations', L.U.outsider)).json.invitations.length, 0, 'the older inbox does not list shared invitations');
  assert.equal((await get(O + '/invites', L.U.invited)).json.invitations.length, 0, 'the shared inbox does not list older invitations');
  const noLeak = JSON.stringify(mine).includes(S.B);
  assert.equal(noLeak, false);
});
