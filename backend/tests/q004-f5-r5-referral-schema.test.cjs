'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');
const section = source.slice(source.indexOf('Referral schema compatibility:'), source.indexOf('console.log("âœ… HOWDI Referral & Invite Friends PostgreSQL Foundation ready")'));

test('R5 rejects negative persisted referral counters without rewriting them', () => {
  assert.match(section, /COUNT\(\*\) FILTER \(WHERE total_invites < 0\)/);
  assert.match(section, /successful_referrals < 0/);
  assert.match(section, /pending_referrals < 0/);
  assert.match(section, /REFERRAL_SCHEMA_NEGATIVE_COUNTER_DATA/);
  assert.doesNotMatch(section, /UPDATE public\.user_referral_profiles[\s\S]{0,300}GREATEST\(/);
});

test('R5 validates semantic zero defaults instead of substring matching', () => {
  assert.match(section, /const isExactZeroDefault =/);
  assert.match(section, /smallint\|integer\|bigint\|numeric\|decimal/);
  assert.doesNotMatch(section, /!\/0\//);
  assert.match(section, /isExactZeroDefault\(col\.column_default\)/);
  assert.match(section, /isExactZeroDefault\(reward\.column_default\)/);
});

test('R5 repairs status checks to a deterministic enforceable domain', () => {
  assert.match(section, /SELECT conname, convalidated, pg_get_constraintdef/);
  assert.match(section, /user_referrals_status_contract_ck/);
  assert.match(section, /DROP CONSTRAINT IF EXISTS/);
  assert.match(section, /status IN \('INVITED','REGISTERED','QUALIFIED','REWARDED','EXPIRED'\)/);
  assert.match(section, /OR\|AND\|TRUE\|FALSE/);
  assert.match(section, /CANCELLED\|REJECTED/);
});

test('R6 rejects canonical-name boolean-widened status checks', () => {
  assert.match(section, /Boolean[\s\S]{0,180}OR TRUE/);
  assert.match(section, /compact\.includes\('STATUS'\)/);
  assert.match(section, /\/OR\|AND\|TRUE\|FALSE/);
});

test('R5 retains transactional rollback and startup fail-closed behavior', () => {
  assert.match(section, /await referralClient\.query\('BEGIN'\)/);
  assert.match(section, /await referralClient\.query\('COMMIT'\)/);
  assert.match(section, /await referralClient\.query\('ROLLBACK'\)/);
  assert.match(source, /if \(!howdiReferralBootstrapReady\)/);
});
