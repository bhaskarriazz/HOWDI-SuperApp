'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { attestReferralSchema, ALLOWED_STATUS, STRUCTURE_SQL } = require('../referral-schema-attestation.cjs');

const root = path.resolve(__dirname, '..', '..');
const migration = fs.readFileSync(path.join(root, 'backend/migrations/0036_referral_schema_bootstrap.up.sql'), 'utf8');
const rollback = fs.readFileSync(path.join(root, 'backend/migrations/0036_referral_schema_bootstrap.down.sql'), 'utf8');

test('migration is transactional and owner-only by contract', () => {
  assert.match(migration, /^BEGIN;/m);
  assert.match(migration, /SET LOCAL lock_timeout/);
  assert.match(migration, /SET LOCAL statement_timeout/);
  assert.match(migration, /COMMIT;/);
  assert.match(migration, /user_referrals_status_contract_ck/);
  assert.match(migration, /INVITED.*REGISTERED.*QUALIFIED.*REWARDED.*EXPIRED/s);
});

test('migration rejects invalid historical counters/statuses without rewriting rows', () => {
  assert.match(migration, /REFERRAL_BOOTSTRAP_NEGATIVE_COUNTER_DATA/);
  assert.match(migration, /REFERRAL_BOOTSTRAP_INVALID_STATUS_DATA/);
  assert.doesNotMatch(migration, /UPDATE\s+public\.user_referral_profiles/i);
  assert.doesNotMatch(migration, /UPDATE\s+public\.user_referrals/i);
});

test('rollback is fail-closed and never drops populated referral objects', () => {
  assert.match(rollback, /REFERRAL_BOOTSTRAP_ROLLBACK_REFUSED_PRESERVE_HISTORICAL_OBJECTS/);
  assert.doesNotMatch(rollback, /DROP\s+(TABLE|COLUMN|INDEX)/i);
});

test('attestation is read-only and requires all four serving DML privileges', async () => {
  const sqlWithoutLiterals = STRUCTURE_SQL.replace(/'(?:''|[^'])*'/g, "''");
  assert.doesNotMatch(sqlWithoutLiterals, /\b(CREATE|ALTER|DROP|INSERT|UPDATE|DELETE)\b/i);
  assert.match(STRUCTURE_SQL, /convalidated IS TRUE/);
  assert.match(STRUCTURE_SQL, /aclexplode/);
  assert.match(STRUCTURE_SQL, /TRUNCATE/);
  assert.match(STRUCTURE_SQL, /TRIGGER/);
  assert.match(STRUCTURE_SQL, /grantable/);
  assert.match(STRUCTURE_SQL, /role_members/);
  assert.match(STRUCTURE_SQL, /indkey\[0\]/);
  assert.match(STRUCTURE_SQL, /indkey\[1\]/);
  assert.match(STRUCTURE_SQL, /indoption\[0\]/);
  assert.match(STRUCTURE_SQL, /indoption\[1\]/);
  assert.doesNotMatch(STRUCTURE_SQL, /indkey\[2\]|indoption\[2\]/);
  assert.match(STRUCTURE_SQL, /default_check/);
  assert.match(STRUCTURE_SQL, /counter_constraints_check/);
  assert.match(STRUCTURE_SQL, /pg_has_role\(\(SELECT oid FROM pg_roles WHERE rolname=\$1\), owners\.owner_oid, 'SET'\)/);
  const calls = [];
  const pool = { query: async (sql, params) => { calls.push({ sql, params }); return { rows: [{ ready: true, columns_ok: true, defaults_ok: true, constraints_ok: true, relations_ok: true, indexes_ok: true, privileges_ok: true, role_membership_ok: true }] }; } };
  const result = await attestReferralSchema(pool, { servingRole: 'howdi_sr02_serving' });
  assert.equal(result.ready, true);
  assert.equal(result.checks.roleMembership, true);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].params, ['howdi_sr02_serving']);
});

test('attestation fails closed on mismatch or query error', async () => {
  const mismatch = { query: async () => ({ rows: [{ ready: false, columns_ok: true, constraints_ok: false, relations_ok: true, indexes_ok: true, privileges_ok: true }] }) };
  assert.equal((await attestReferralSchema(mismatch, { servingRole: 'howdi_sr02_serving' })).ready, false);
  const failure = { query: async () => { throw new Error('secret sql text'); } };
  const result = await attestReferralSchema(failure, { servingRole: 'howdi_sr02_serving' });
  assert.deepEqual(result, { ready: false, reason: 'ATTESTATION_QUERY_FAILED' });
});

test('status-expression mismatch is a hard readiness failure', async () => {
  const pool = { query: async () => ({ rows: [{ ready: false, columns_ok: true, constraints_ok: false, relations_ok: true, indexes_ok: true, privileges_ok: true, role_membership_ok: true }] }) };
  const result = await attestReferralSchema(pool, { servingRole: 'howdi_sr02_serving' });
  assert.equal(result.ready, false);
  assert.equal(result.checks.constraints, false);
  assert.match(STRUCTURE_SQL, /regexp_replace\(lower\(pg_get_constraintdef/);
});

test('missing or incompatible relation definitions fail closed independently', async () => {
  const pool = { query: async () => ({ rows: [{ ready: false, columns_ok: true, constraints_ok: true, relations_ok: false, indexes_ok: true, privileges_ok: true, role_membership_ok: true }] }) };
  const result = await attestReferralSchema(pool, { servingRole: 'howdi_sr02_serving' });
  assert.equal(result.checks.relations, false);
  assert.match(STRUCTURE_SQL, /user_referral_profiles/);
  assert.match(STRUCTURE_SQL, /user_referrals/);
  assert.match(STRUCTURE_SQL, /relkind IN \('r','p'\)/);
});

test('wrong index order, partial index or ownership mismatch fails closed', async () => {
  const pool = { query: async () => ({ rows: [{ ready: false, columns_ok: true, constraints_ok: true, relations_ok: true, indexes_ok: false, privileges_ok: true, role_membership_ok: true }] }) };
  const result = await attestReferralSchema(pool, { servingRole: 'howdi_sr02_serving' });
  assert.equal(result.checks.indexes, false);
  assert.match(STRUCTURE_SQL, /indpred IS NULL/);
  assert.match(STRUCTURE_SQL, /indoption\[1\]/);
  assert.doesNotMatch(STRUCTURE_SQL, /indoption\[2\]/);
  assert.match(STRUCTURE_SQL, /relowner=tbl\.relowner/);
});

test('serving-role ownership, ACL and escalation failures fail closed', async () => {
  const pool = { query: async () => ({ rows: [{ ready: false, columns_ok: true, defaults_ok: true, constraints_ok: true, relations_ok: true, indexes_ok: true, privileges_ok: false, role_membership_ok: false }] }) };
  const result = await attestReferralSchema(pool, { servingRole: 'howdi_sr02_serving' });
  assert.equal(result.checks.privileges, false);
  assert.equal(result.checks.roleMembership, false);
  assert.match(STRUCTURE_SQL, /has_schema_privilege\(\$1,'public','CREATE'\)/);
  assert.match(STRUCTURE_SQL, /c\.relowner=sr\.oid/);
  assert.match(STRUCTURE_SQL, /acl\.is_grantable/);
});

test('default mismatch is an independent readiness failure', async () => {
  const pool = { query: async () => ({ rows: [{ ready: false, columns_ok: true, defaults_ok: false, constraints_ok: true, relations_ok: true, indexes_ok: true, privileges_ok: true, role_membership_ok: true }] }) };
  const result = await attestReferralSchema(pool, { servingRole: 'howdi_sr02_serving' });
  assert.equal(result.ready, false);
  assert.equal(result.checks.defaults, false);
  assert.match(STRUCTURE_SQL, /total_invites/);
  assert.match(STRUCTURE_SQL, /reward_amount/);
});

test('missing or unvalidated counter constraints fail closed', async () => {
  const pool = { query: async () => ({ rows: [{ ready: false, columns_ok: true, defaults_ok: true, constraints_ok: true, counter_constraints_ok: false, relations_ok: true, indexes_ok: true, privileges_ok: true, role_membership_ok: true }] }) };
  const result = await attestReferralSchema(pool, { servingRole: 'howdi_sr02_serving' });
  assert.equal(result.ready, false);
  assert.equal(result.checks.counterConstraints, false);
  assert.match(STRUCTURE_SQL, /convalidated IS TRUE/);
  assert.match(STRUCTURE_SQL, /user_referral_profiles_pending_referrals_nonnegative_ck/);
});

test('status domain is exact and immutable in the contract', () => {
  assert.deepEqual(ALLOWED_STATUS, ['INVITED', 'REGISTERED', 'QUALIFIED', 'REWARDED', 'EXPIRED']);
  const canonicalDefinition = migration.match(/CONSTRAINT user_referrals_status_contract_ck CHECK \(status IN \([^)]*\)\)/i)?.[0] || '';
  assert.match(canonicalDefinition, /INVITED.*REGISTERED.*QUALIFIED.*REWARDED.*EXPIRED/s);
  assert.doesNotMatch(canonicalDefinition, /OR\s+TRUE|LIKE|SIMILAR|~~|\s~\s/i);
});
