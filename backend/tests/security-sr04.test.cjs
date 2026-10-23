'use strict';
// SR-04 policy unit tests (hermetic).
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const sr04 = require('../security-sr04.cjs');
const b1 = require('../security-batch1.cjs');
const sr02 = require('../security-sr02.cjs');

test('shared admin: no admin/admin or empty-password fallback in any environment', () => {
  for (const NODE_ENV of [undefined, '', 'development', 'test', 'staging', 'production', 'Production']) {
    const env = NODE_ENV === undefined ? {} : { NODE_ENV };
    assert.deepEqual(b1.checkAdminCredentials('admin', 'admin', env), { configured: false, authenticated: false }, String(NODE_ENV));
    assert.equal(b1.checkAdminCredentials('', '', env).authenticated, false);
    assert.equal(b1.checkAdminCredentials('ops', '', { ...env, ADMIN_USERNAME: 'ops', ADMIN_PASSWORD: '   ' }).configured, false);
    assert.equal(b1.checkAdminCredentials('ops', 's3cret!', { ...env, ADMIN_USERNAME: 'ops', ADMIN_PASSWORD: 's3cret!' }).authenticated, true);
    assert.equal(b1.checkAdminCredentials('ops', '', { ...env, ADMIN_USERNAME: 'ops', ADMIN_PASSWORD: 's3cret!' }).authenticated, false);
    assert.equal(b1.checkAdminCredentials('admin', 'admin', { ...env, ADMIN_USERNAME: 'ops', ADMIN_PASSWORD: 's3cret!' }).authenticated, false);
  }
});

test('OTP hash is keyed, purpose- and phone-bound, and not the legacy unsalted SHA-256', () => {
  const env = { HOWDI_OTP_SECRET: crypto.randomBytes(32).toString('hex') }; // SR-05 N-2: a valid secret (32+ chars, 10+ distinct)
  const h = sr04.otpHash('9876543210', '123456', 'login', env);
  assert.match(h, /^h2:[0-9a-f]{64}$/);
  assert.notEqual(h, crypto.createHash('sha256').update('otp:9876543210:123456').digest('hex'));
  assert.notEqual(h, sr04.otpHash('9876543210', '123456', 'recovery', env));
  assert.notEqual(h, sr04.otpHash('9876543211', '123456', 'login', env));
  assert.notEqual(h, sr04.otpHash('9876543210', '123456', 'login', { HOWDI_OTP_SECRET: crypto.randomBytes(32).toString('hex') }));
  assert.equal(sr04.otpSecret({ HOWDI_OTP_SECRET: 'short' }), null);
});

test('developer OTP file is opt-in and never in production', () => {
  assert.equal(sr04.devOtpLogEnabled({}), false);
  assert.equal(sr04.devOtpLogEnabled({ NODE_ENV: 'development' }), false);
  assert.equal(sr04.devOtpLogEnabled({ HOWDI_DEV_OTP_LOG: '1', NODE_ENV: 'development' }), true);
  assert.equal(sr04.devOtpLogEnabled({ HOWDI_DEV_OTP_LOG: '1', NODE_ENV: 'production' }), false);
});

test('session tokens are opaque, high-entropy, redactable, and stored as SHA-256', () => {
  const a = sr04.newSessionToken(), b = sr04.newSessionToken();
  assert.match(a, /^howdi-session-v2-[A-Za-z0-9_-]{43}$/);
  assert.notEqual(a, b);
  assert.equal(sr04.hashSessionToken(a), crypto.createHash('sha256').update(a).digest('hex'));
  assert.ok(!sr02.redactTokens(`token ${a} here`).includes(a), 'SR-02 audit redaction still matches the new format');
  assert.equal(sr04.plausibleToken(a), true);
  for (const bad of ['', 'x'.repeat(300), 'howdi-session-\u0000aaaaaaaaaaaaaaaaaaaaaaaa', "' OR 1=1 --aaaaaaaaaaaaaaa", null, 42]) assert.equal(sr04.plausibleToken(bad), false, String(bad));
});

test('session mode defaults to the rollback-safe compat mode; unknown values do too', () => {
  assert.equal(sr04.sessionTokenMode({}), 'compat');
  assert.equal(sr04.sessionTokenMode({ HOWDI_SESSION_TOKEN_MODE: 'hash_only' }), 'hash_only');
  assert.equal(sr04.sessionTokenMode({ HOWDI_SESSION_TOKEN_MODE: 'HASH_ONLY ' }), 'hash_only');
  assert.equal(sr04.sessionTokenMode({ HOWDI_SESSION_TOKEN_MODE: 'off' }), 'compat');
});

test('OTP verify throttle scopes exist and are independent of generation', () => {
  assert.ok(sr02.THROTTLE_LIMITS.otp_phone && sr02.THROTTLE_LIMITS.otp_ip);
  assert.equal(sr04.OTP.MAX_ATTEMPTS_PER_CODE, 3); // OTP-4: 3 attempts per 4-digit code
  assert.ok(sr04.OTP.REQUEST_COOLDOWN_SECONDS >= 30);
});
