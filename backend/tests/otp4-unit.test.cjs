// OTP-4 (local security candidate): one authoritative 4-digit length; uniform, never truncated, well-formedness check.
const { test } = require('node:test'); const assert = require('node:assert/strict'); const fs = require('node:fs');
const sr04 = require('../security-sr04.cjs');
test('single authoritative length is 4 with the agreed limits', () => {
  assert.equal(sr04.OTP.CODE_LENGTH, 4); assert.equal(sr04.OTP.TTL_MINUTES, 3); assert.equal(sr04.OTP.MAX_ATTEMPTS_PER_CODE, 3);
  assert.equal(sr04.OTP.REQUEST_COOLDOWN_SECONDS, 60); assert.deepEqual(sr04.OTP.COOLDOWN_STEPS_MINUTES, [5, 15, 60, 240, 720]);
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
