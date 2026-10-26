'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');
const T = require('../../org/org-tenants.cjs');
const M = require('../../org/org-membership.cjs');
const { createOrgDb } = require('../../org/org-db.cjs');

let pool; let db; let seeded;
const SECOND_OWNER = '2010';

test.before(async () => {
  await L.freshMigrated();
  pool = L.appPool(6);
  seeded = await L.seed(pool);
  db = createOrgDb(pool);
});
test.after(async () => { if (pool) await pool.end(); });

test('concurrent owner status and role changes cannot remove the final active owner', async () => {
  const lakshmi = await T.resolveSpace(db, L.U.lakshmi, seeded.A);
  await T.addMembership(db, lakshmi, { userId: SECOND_OWNER, role: 'owner' });
  await T.setMembershipStatus(db, lakshmi, { userId: SECOND_OWNER, role: 'owner', to: 'active' });
  const second = await T.resolveSpace(db, SECOND_OWNER, seeded.A);

  const results = await Promise.allSettled([
    T.setMembershipStatus(db, lakshmi, { userId: SECOND_OWNER, role: 'owner', to: 'ended' }),
    M.changeRole(db, second, { userId: L.U.lakshmi, from: 'owner', to: 'manager' }),
  ]);

  assert.equal(results.filter((x) => x.status === 'fulfilled').length, 1);
  const rejected = results.find((x) => x.status === 'rejected');
  assert.equal(rejected.reason.code, 'LAST_OWNER');
  const activeOwners = await db.asAdmin('test.owner-check', async (q) => (await q.query(
    `SELECT count(*)::int AS n FROM howdi_org.howdi_org_memberships m
     JOIN howdi_org.howdi_org_role_bundles b ON b.id = m.bundle_id
     WHERE m.tenant_id = (SELECT id FROM howdi_org.howdi_org_tenants WHERE public_code = $1)
       AND b.code = 'owner' AND m.status = 'active'`, [seeded.A])).rows[0].n);
  assert.equal(activeOwners, 1, 'one active owner remains after competing removal attempts');
});
