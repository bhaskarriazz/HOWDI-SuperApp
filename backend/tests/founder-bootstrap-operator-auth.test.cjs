'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { CREDENTIAL_TTL_MS, createCredential, verifyCredential } = require('../founder-bootstrap-operator-auth.cjs');

const env = {
  HOWDI_BOOTSTRAP_ENVIRONMENT: 'local-founder-review',
  HOWDI_BOOTSTRAP_OPERATOR_AUTH_KEY: '8f'.repeat(32),
  NODE_ENV: 'development',
};
const databaseUrl = 'postgres://operator:ignored@127.0.0.1:5432/howdi_local';
const issue = (opts = {}) => createCredential({ env, databaseUrl, operator: 'founder-operator', action: 'issue', target: 'founder@example.test', now: 1_800_000_000_000, ...opts });
const verify = (token, opts = {}) => verifyCredential(token, { env, databaseUrl, operator: 'founder-operator', action: 'issue', target: 'founder@example.test', now: 1_800_000_000_001, ...opts });

test('operator authorization credential is signed, short-lived, target and environment bound', () => {
  const credential = issue();
  assert.match(credential.token, /^hfb1\./);
  assert.equal(credential.payload.expires_at - credential.payload.issued_at, CREDENTIAL_TTL_MS);
  assert.doesNotMatch(credential.token, /founder@example\.test|founder-operator|ignored/);
  assert.equal(verify(credential.token).jti_hash, credential.jti_hash);
  assert.throws(() => verify(credential.token, { target: 'other@example.test' }), { code: 'OPERATOR_AUTH_INVALID' });
  assert.throws(() => verify(credential.token, { operator: 'different-operator' }), { code: 'OPERATOR_AUTH_INVALID' });
  assert.throws(() => verify(credential.token, { action: 'redeem' }), { code: 'OPERATOR_AUTH_INVALID' });
  assert.throws(() => verify(credential.token, { databaseUrl: 'postgres://operator:ignored@127.0.0.1:5432/other' }), { code: 'OPERATOR_AUTH_ENV_MISMATCH' });
  assert.throws(() => verify(credential.token, { env: { ...env, HOWDI_BOOTSTRAP_ENVIRONMENT: 'different-local-env' } }), { code: 'OPERATOR_AUTH_ENV_MISMATCH' });
});

test('expired, malformed, tampered and absent credentials fail closed without exposing token contents', () => {
  const credential = issue();
  assert.throws(() => verify(credential.token, { now: credential.payload.expires_at }), { code: 'OPERATOR_AUTH_EXPIRED' });
  assert.throws(() => verify(''), { code: 'OPERATOR_AUTH_INVALID' });
  assert.throws(() => verify(credential.token.slice(0, -1) + (credential.token.endsWith('A') ? 'B' : 'A')), { code: 'OPERATOR_AUTH_INVALID' });
  assert.throws(() => createCredential({ env: { ...env, HOWDI_BOOTSTRAP_OPERATOR_AUTH_KEY: '' }, databaseUrl, operator: 'founder-operator', action: 'issue', target: 'founder@example.test' }), { code: 'OPERATOR_AUTH_NOT_CONFIGURED' });
});
