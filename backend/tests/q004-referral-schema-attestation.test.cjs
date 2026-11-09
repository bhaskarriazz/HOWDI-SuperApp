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
  const calls = [];
  const pool = { query: async (sql, params) => { calls.push({ sql, params }); return { rows: [{ ready: true, columns_ok: true, constraints_ok: true, relations_ok: true, indexes_ok: true, privileges_ok: true }] }; } };
  const result = await attestReferralSchema(pool, { servingRole: 'howdi_sr02_serving' });
  assert.equal(result.ready, true);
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

test('status domain is exact and immutable in the contract', () => {
  assert.deepEqual(ALLOWED_STATUS, ['INVITED', 'REGISTERED', 'QUALIFIED', 'REWARDED', 'EXPIRED']);
  const canonicalDefinition = migration.match(/CONSTRAINT user_referrals_status_contract_ck CHECK \(status IN \([^)]*\)\)/i)?.[0] || '';
  assert.match(canonicalDefinition, /INVITED.*REGISTERED.*QUALIFIED.*REWARDED.*EXPIRED/s);
  assert.doesNotMatch(canonicalDefinition, /OR\s+TRUE|LIKE|SIMILAR|~~|\s~\s/i);
});
