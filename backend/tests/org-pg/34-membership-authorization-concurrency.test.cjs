'use strict';
// Real PostgreSQL concurrency acceptance for tenant suspension and role-changing operations.
process.env.ORG_TEST_INCLUDE_MIGRATIONS = '0007,0008,0009,0010,0011,0012,0013,0014,0015,0016';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');

let pool; let h; let S;
const O = '/api/v8/org';
const get = (p, who, space) => h.call('GET', p, { headers: L.asMember(who, space ? { 'x-howdi-space': space } : {}) });
const post = (p, who, space, body) => h.call('POST', p, { headers: L.asMember(who, space ? { 'x-howdi-space': space } : {}), body });
const rows = (sql, args = []) => L.withMigrator(async (c) => {
  await c.query(`SELECT set_config('howdi_org.scope', 'admin', false), set_config('howdi_org.admin', 'test.concurrency', false)`);
  return (await c.query(sql, args)).rows;
});

test.before(async () => { await L.freshMigrated(); pool = L.appPool(8); S = await L.seed(pool); h = await L.startHarness(pool); });
test.after(async () => { if (h) await h.close(); if (pool) await pool.end(); });

test('join approval racing membership suspension cannot restore access through a second role', async () => {
  const owner = await L.T.resolveSpace(S.db, L.U.lakshmi, S.A);
  await L.T.addMembership(S.db, owner, { userId: L.U.outsider, role: 'packing' });
  await L.T.setMembershipStatus(S.db, owner, { userId: L.U.outsider, role: 'packing', to: 'active' });
  const request = (await rows(`INSERT INTO howdi_org.howdi_org_join_requests (tenant_id, user_id, message)
    SELECT id, $1, 'synthetic concurrent-review request' FROM howdi_org.howdi_org_tenants WHERE public_code = $2 RETURNING id`, [L.U.outsider, S.A]))[0];

  const [approval, suspension] = await Promise.all([
    post(O + '/membership/requests/decide', L.U.lakshmi, S.A, { id: request.id, decision: 'approve', role: 'catalog' }),
    post(O + '/members/status', L.U.lakshmi, S.A, { handle: '@outsider', role: 'packing', to: 'suspended' }),
  ]);
  assert.equal(suspension.status, 200, JSON.stringify(suspension.json));
  assert.ok(approval.status === 201 || (approval.status === 403 && approval.json.code === 'MEMBERSHIP_SUSPENDED'), JSON.stringify(approval.json));
  assert.equal(await L.T.resolveSpace(S.db, L.U.outsider, S.A), null, 'any suspended role closes the tenant context, even if approval committed first');
  const visibleSpaces = await get(O + '/spaces', L.U.outsider);
  assert.equal(visibleSpaces.json.spaces.some((x) => x.code === S.A), false);
  const protectedRead = await get(O + '/members', L.U.outsider, S.A);
  assert.equal(protectedRead.status, 403, 'an active role created by the racing approval cannot authorize a tenant request');
  const memberships = await rows(`SELECT b.code AS role, m.status FROM howdi_org.howdi_org_memberships m
    JOIN howdi_org.howdi_org_role_bundles b ON b.id = m.bundle_id JOIN howdi_org.howdi_org_tenants t ON t.id = m.tenant_id
    WHERE t.public_code = $1 AND m.user_id = $2 ORDER BY b.code`, [S.A, L.U.outsider]);
  assert.ok(memberships.some((m) => m.role === 'packing' && m.status === 'suspended'));
});

test('role change racing membership ending settles one serialized transition without duplicate membership rows', async () => {
  const [change, ending] = await Promise.all([
    post(O + '/membership/role', L.U.lakshmi, S.A, { handle: '@swathi', from: 'manager', to: 'catalog' }),
    post(O + '/members/status', L.U.lakshmi, S.A, { handle: '@swathi', role: 'manager', to: 'ended' }),
  ]);
  assert.ok((change.status === 201 && ending.status === 404) || (change.status === 404 && ending.status === 200),
    `expected one serialized winner, got change=${change.status} end=${ending.status}`);
  const memberships = await rows(`SELECT b.code AS role, m.status FROM howdi_org.howdi_org_memberships m
    JOIN howdi_org.howdi_org_role_bundles b ON b.id = m.bundle_id JOIN howdi_org.howdi_org_tenants t ON t.id = m.tenant_id
    WHERE t.public_code = $1 AND m.user_id = $2`, [S.A, L.U.swathi_mgr]);
  assert.equal(memberships.length, 1, 'a role transition neither duplicates nor strands a second membership row');
  assert.ok((memberships[0].role === 'catalog' && memberships[0].status === 'active') ||
    (memberships[0].role === 'manager' && memberships[0].status === 'ended'), JSON.stringify(memberships));
});
