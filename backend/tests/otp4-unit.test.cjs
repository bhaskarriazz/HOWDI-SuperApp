// OTP-4 (local security candidate): one authoritative 4-digit length; uniform, never truncated, well-formedness check.
const { test } = require('node:test'); const assert = require('node:assert/strict'); const fs = require('node:fs');
const sr04 = require('../security-sr04.cjs');
test('single authoritative length is 4 with the agreed limits', () => {
  assert.equal(sr04.OTP.CODE_LENGTH, 4); assert.equal(sr04.OTP.TTL_MINUTES, 3); assert.equal(sr04.OTP.MAX_ATTEMPTS_PER_CODE, 3);
  assert.equal(sr04.OTP.REQUEST_COOLDOWN_SECONDS, 60); assert.deepEqual(sr04.OTP.COOLDOWN_STEPS_MINUTES, [5, 15, 60, 240, 720]); assert.equal(sr04.OTP.REAUTH_AFTER_LOCKS, 1);
});
test('codes are exactly 4 digits and uniform over 0000-9999 (chi-square on leading digit and on value)', () => {
  const N = 200000, lead = Array(10).fill(0), seen = new Uint32Array(10000);
  for (let i = 0; i < N; i++) { const c = sr04.newOtpCode(); assert.match(c, /^\d{4}$/); lead[+c[0]]++; seen[+c]++; }
  const e = N / 10, chi = lead.reduce((s, o) => s + (o - e) ** 2 / e, 0); assert.ok(chi < 27.88, 'leading digit chi2 ' + chi); // p=0.001, 9 dof
  const e2 = N / 10000, chi2 = seen.reduce((s, o) => s + (o - e2) ** 2 / e2, 0); assert.ok(chi2 < 10500, 'value chi2 ' + chi2); // 9999 dof, p≈0.001
  assert.ok(seen.every((x) => x > 0), 'every value appears');
});
test('well-formed check accepts only 4 digits', () => {
  for (const ok of ['0000', '1234', '9999']) assert.equal(sr04.isWellFormedCode(ok), true);
  for (const bad of ['123456', '12345', '123', '', 'abcd', '12 4', null, undefined]) assert.equal(sr04.isWellFormedCode(bad), false);
});
test('generation never derives from a 6-digit value (source check)', () => {
  const src = fs.readFileSync(require.resolve('../security-sr04.cjs'), 'utf8');
  assert.match(src, /crypto\.randomInt\(0, 10 \*\* OTP\.CODE_LENGTH\)/);
  assert.doesNotMatch(src, /1000000|padStart\(6|slice\(0, ?4\)|slice\(-4\)/);
});
test('test-only OTP delivery adapter: never in production, off by default, file git-ignored', () => {
  const d = require('../otp-delivery.cjs'); const path = require('node:path');
  const mode = (e) => { const c = d.startupCheck(e); return c.ok ? c.mode : 'refuse'; };
  assert.equal(mode({}), 'none'); assert.equal(mode({ HOWDI_DEV_OTP_LOG: '1' }), 'none'); assert.equal(mode({ NODE_ENV: 'staging', HOWDI_OTP_DELIVERY: 'test-file' }), 'none');
  assert.equal(mode({ NODE_ENV: 'production' }), 'none');
  for (const e of [{ NODE_ENV: 'production', HOWDI_DEV_OTP_LOG: '1' }, { NODE_ENV: 'production', HOWDI_DEV_OTP_LOG: '0' }, { NODE_ENV: ' Production', HOWDI_OTP_DELIVERY: 'test-file' }, { NODE_ENV: 'test', HOWDI_OTP_DELIVERY: 'sms' }]) assert.equal(mode(e), 'refuse', JSON.stringify(e));
  assert.equal(mode({ NODE_ENV: 'test', HOWDI_OTP_DELIVERY: 'test-file' }), 'test-file');
  assert.equal(d.deliver({ phone: '9000000000', code: '0000' }, {}).delivered, false);
  const ignore = fs.readFileSync(path.join(__dirname, '../../.gitignore'), 'utf8');
  assert.match(ignore, /^backend\/\.dev-otp-log\.jsonl$/m);
});
test('production start-up refuses test OTP delivery settings (fail closed, before any database work)', () => {
  const { spawnSync } = require('node:child_process'); const path = require('node:path');
  const r = spawnSync(process.execPath, [path.join(__dirname, '../server.js')], { env: { PATH: process.env.PATH, NODE_ENV: 'production', HOWDI_DEV_OTP_LOG: '1', HOWDI_OTP_SECRET: 'x'.repeat(10) + 'abcdefghijklmnopqrstuvwxyz', DATABASE_URL: 'postgresql://invalid@127.0.0.1:1/none' }, encoding: 'utf8', timeout: 20000 });
  assert.notEqual(r.status, 0); assert.match(r.stderr + r.stdout, /Test OTP delivery settings/);
});
test('service-wide breaker is alert-only in production', () => {
  assert.equal(sr04.globalMode({ NODE_ENV: 'production', HOWDI_OTP_GLOBAL_MODE: 'pause' }), 'alert');
  assert.equal(sr04.globalMode({ NODE_ENV: 'development' }), 'pause'); assert.equal(sr04.globalMode({ HOWDI_OTP_GLOBAL_MODE: 'alert' }), 'alert');
});
