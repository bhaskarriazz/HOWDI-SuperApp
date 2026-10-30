'use strict';
// Q-004-C3: serialize every owner-reducing membership mutation within its tenant.
const test = require('node:test');
const assert = require('node:assert/strict');
const { Client } = require('pg');
process.env.ORG_TEST_INCLUDE_MIGRATIONS = '0007,0008,0009,0010,0011,0012,0013,0014,0015,0016';
const L = require('./lib.cjs');
const Membership = require('../../org/org-membership.cjs');
const ROUNDS = Math.max(1, Math.min(50, Number(process.env.Q004_OWNER_ROUNDS || 25)));

let pool; let S; let superuser; let tenantId; let ownerBundle; let frontDeskBundle; let ownerIds; let lakshmi; let ravi;
const ownerUsers = () => [L.U.lakshmi, L.U.ravi_catalog];

async function resetBothOwners() {
  // Fixture repair is intentionally privileged and test-only. Application operations below
  // continue through S.db, the same tenant-scoped runtime connection used by production code.
  await superuser.query(`UPDATE howdi_org.howdi_org_memberships SET bundle_id=$2,status='active',ended_at=NULL WHERE id=ANY($1::bigint[])`, [ownerIds, ownerBundle]);
  // changeRole reuses the membership row, but remove any alternate test role left by a prior round.
  await superuser.query(`DELETE FROM howdi_org.howdi_org_memberships WHERE tenant_id=$1 AND user_id=ANY($2::bigint[]) AND bundle_id=$3 AND id<>ALL($4::bigint[])`, [tenantId, ownerUsers(), frontDeskBundle, ownerIds]);
  lakshmi = await L.T.resolveSpace(S.db, L.U.lakshmi, S.A);
  ravi = await L.T.resolveSpace(S.db, L.U.ravi_catalog, S.A);
}

async function activeOwners() {
  return Number((await superuser.query(`
    SELECT count(*)::int n FROM howdi_org.howdi_org_memberships m
    JOIN howdi_org.howdi_org_role_bundles b ON b.id=m.bundle_id
    WHERE m.tenant_id=$1 AND b.code='owner' AND m.status='active'`, [tenantId])).rows[0].n);
}

test.before(async () => {
  // This suite needs privileged fixture inspection/reset because the migrator role is
  // subject to Organisation RLS. Skip it when the isolated superuser URL is not configured.
  if (!L.SUPER_URL) return;
  superuser = new Client({ connectionString: L.SUPER_URL });
  await superuser.connect();
  await L.freshMigrated(); pool = L.appPool(12); S = await L.seed(pool);
  lakshmi = await L.T.resolveSpace(S.db, L.U.lakshmi, S.A);
  await L.T.addMembership(S.db, lakshmi, { userId: L.U.ravi_catalog, role: 'owner' });
  await Membership.respondInvitation(S.db, L.U.ravi_catalog, { space: S.A, role: 'owner' }, true);
  const tenant = (await superuser.query(`SELECT id FROM howdi_org.howdi_org_tenants WHERE public_code=$1`, [S.A])).rows[0];
  tenantId = tenant.id;
  ownerBundle = (await superuser.query(`SELECT id FROM howdi_org.howdi_org_role_bundles WHERE tenant_kind='store' AND code='owner'`)).rows[0].id;
  frontDeskBundle = (await superuser.query(`SELECT id FROM howdi_org.howdi_org_role_bundles WHERE tenant_kind='store' AND code='front_desk'`)).rows[0].id;
  ownerIds = (await superuser.query(`SELECT id FROM howdi_org.howdi_org_memberships WHERE tenant_id=$1 AND bundle_id=$2 AND user_id=ANY($3::bigint[])`, [tenantId, ownerBundle, ownerUsers()])).rows.map((r) => r.id);
  assert.equal(ownerIds.length, 2, 'setup must have two owner membership rows');
  assert.equal(await activeOwners(), 2, 'setup must have two active owners');
  await resetBothOwners();
});
test.after(async () => { if (pool) await pool.end(); if (superuser) await superuser.end(); });

async function race(name, operations, allowActorAuthorizationReject = false) {
  const outcomes = {};
  for (let i = 0; i < ROUNDS; i += 1) {
    await resetBothOwners();
    assert.equal(await activeOwners(), 2, `${name} setup round ${i + 1}`);
    const results = await Promise.allSettled(operations());
    const keys = results.map((r) => r.status === 'fulfilled' ? 'ok' : (r.reason && r.reason.code) || 'ERR');
    const outcome = keys.join('+'); outcomes[outcome] = (outcomes[outcome] || 0) + 1;
    assert.equal(keys.filter((k) => k === 'ok').length, 1, `${name} should allow exactly one operation: ${JSON.stringify(keys)}`);
    assert.equal(keys.filter((k) => k !== 'ok').length, 1, `${name} should reject the competing operation: ${JSON.stringify(keys)}`);
    if (allowActorAuthorizationReject) {
      assert.ok(['LAST_OWNER', 'NOT_ALLOWED', 'NOT_FOUND'].includes(keys.find((k) => k !== 'ok')), `${name} returned an unexpected rejection: ${JSON.stringify(keys)}`);
    } else {
      assert.equal(keys.filter((k) => k === 'LAST_OWNER').length, 1, `${name} should reject the competing owner demotion as LAST_OWNER: ${JSON.stringify(keys)}`);
    }
    assert.ok(await activeOwners() >= 1, `${name} round ${i + 1} left the tenant without an active owner`);
  }
  console.log(`[Q004 owner race] ${name}: ${ROUNDS} rounds, outcomes=${JSON.stringify(outcomes)}`);
}

test('concurrent owner demotion × 2 preserves one active owner', { skip: !L.SUPER_URL && 'ORG_TEST_SUPERUSER_URL required for privileged fixture setup' }, async () => race('demotion x2', () => [
  Membership.changeRole(S.db, lakshmi, { userId: L.U.ravi_catalog, from: 'owner', to: 'front_desk' }),
  Membership.changeRole(S.db, ravi, { userId: L.U.lakshmi, from: 'owner', to: 'front_desk' }),
]));

test('concurrent owner suspension × 2 preserves one active owner', { skip: !L.SUPER_URL && 'ORG_TEST_SUPERUSER_URL required for privileged fixture setup' }, async () => race('suspension x2', () => [
  L.T.setMembershipStatus(S.db, lakshmi, { userId: L.U.ravi_catalog, role: 'owner', to: 'suspended' }),
  L.T.setMembershipStatus(S.db, ravi, { userId: L.U.lakshmi, role: 'owner', to: 'suspended' }),
] , true));

test('concurrent demotion + suspension preserves one active owner', { skip: !L.SUPER_URL && 'ORG_TEST_SUPERUSER_URL required for privileged fixture setup' }, async () => race('demotion + suspension', () => [
  Membership.changeRole(S.db, lakshmi, { userId: L.U.ravi_catalog, from: 'owner', to: 'front_desk' }),
  L.T.setMembershipStatus(S.db, ravi, { userId: L.U.lakshmi, role: 'owner', to: 'suspended' }),
] , true));

test('concurrent owner ending × 2 preserves one active owner', { skip: !L.SUPER_URL && 'ORG_TEST_SUPERUSER_URL required for privileged fixture setup' }, async () => race('ending x2', () => [
  L.T.setMembershipStatus(S.db, lakshmi, { userId: L.U.ravi_catalog, role: 'owner', to: 'ended' }),
  L.T.setMembershipStatus(S.db, ravi, { userId: L.U.lakshmi, role: 'owner', to: 'ended' }),
] , true));

test('concurrent demotion + ending preserves one active owner', { skip: !L.SUPER_URL && 'ORG_TEST_SUPERUSER_URL required for privileged fixture setup' }, async () => race('demotion + ending', () => [
  Membership.changeRole(S.db, lakshmi, { userId: L.U.ravi_catalog, from: 'owner', to: 'front_desk' }),
  L.T.setMembershipStatus(S.db, ravi, { userId: L.U.lakshmi, role: 'owner', to: 'ended' }),
] , true));

test('concurrent suspension + ending preserves one active owner', { skip: !L.SUPER_URL && 'ORG_TEST_SUPERUSER_URL required for privileged fixture setup' }, async () => race('suspension + ending', () => [
  L.T.setMembershipStatus(S.db, lakshmi, { userId: L.U.ravi_catalog, role: 'owner', to: 'suspended' }),
  L.T.setMembershipStatus(S.db, ravi, { userId: L.U.lakshmi, role: 'owner', to: 'ended' }),
] , true));
