'use strict';
// Q-004-C3: tenant advisory lock serializes concurrent owner demotions.
const test = require('node:test');
const assert = require('node:assert/strict');
process.env.ORG_TEST_INCLUDE_MIGRATIONS = '0007,0008,0009,0010,0011,0012,0013,0014,0015,0016';
const L = require('./lib.cjs');

let pool; let S;
test.before(async () => { await L.freshMigrated(); pool = L.appPool(8); S = await L.seed(pool); });
test.after(async () => { await pool.end(); });

test('concurrent owner role demotions preserve at least one active owner and reject the loser as LAST_OWNER', async () => {
  const db = S.db;
  const lakshmi = await L.T.resolveSpace(db, L.U.lakshmi, S.A);
  await L.T.addMembership(db, lakshmi, { userId: L.U.ravi_catalog, role: 'owner' });
  await L.T.respondInvitation(db, L.U.ravi_catalog, { space: S.A, role: 'owner' }, true);
  const ravi = await L.T.resolveSpace(db, L.U.ravi_catalog, S.A);

  const results = await Promise.allSettled([
    L.T.changeRole(db, lakshmi, { userId: L.U.ravi_catalog, from: 'owner', to: 'manager' }),
    L.T.changeRole(db, ravi, { userId: L.U.lakshmi, from: 'owner', to: 'manager' }),
  ]);
  const fulfilled = results.filter((x) => x.status === 'fulfilled');
  const rejected = results.filter((x) => x.status === 'rejected');
  assert.equal(fulfilled.length, 1, JSON.stringify(results));
  assert.equal(rejected.length, 1, JSON.stringify(results));
  assert.equal(rejected[0].reason.code, 'LAST_OWNER');

  const activeOwners = await db.asAdmin('test.supervisor', async (q) => Number((await q.query(`
    SELECT count(*)::int n FROM howdi_org.howdi_org_memberships m
    JOIN howdi_org.howdi_org_role_bundles b ON b.id=m.bundle_id
    WHERE m.tenant_id=(SELECT id FROM howdi_org.howdi_org_tenants WHERE public_code=$1)
      AND b.code='owner' AND m.status='active'`, [S.A])).rows[0].n));
  assert.ok(activeOwners >= 1, `expected at least one active owner, found ${activeOwners}`);
});
