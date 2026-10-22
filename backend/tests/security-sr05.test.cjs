'use strict';
// SR-05 P1 corrections — hermetic unit tests.
const test = require('node:test');
const assert = require('node:assert/strict');
const sr05 = require('../security-sr05.cjs');

test('N-1 password policy: 10–128 characters, not common, not trivial, not personal', () => {
  const bad = [
    ['short', 'Ab1!xyz9q'], ['short', 'abcd'], ['long', 'Aa1!'.repeat(33)], ['blank', '            '], ['repetitive', 'zzzzzzzzzzzz'],
    ['repetitive', 'abababababab'], ['sequence', 'abcdefghijk'], ['sequence', '9876543210x'.slice(0, 10)], ['common', 'Password123'], ['common', 'QWERTYUIOP'],
  ];
  for (const [reason, pw] of bad) assert.equal(sr05.checkNewPassword(pw).reason, reason, pw);
  assert.equal(sr05.checkNewPassword('priyaexample77!', { email: 'PriyaExample@example.test' }).reason, 'contains_email');
  assert.equal(sr05.checkNewPassword('Pass9812345678x', { phone: '9812345678' }).reason, 'contains_phone');
  assert.equal(sr05.checkNewPassword('Pass-345678-xyz', { phone: '+91 98123 45678' }).reason, 'contains_phone');
  assert.equal(sr05.checkNewPassword('Meera@2026!xy', { name: 'Meera Lakshmi' }).reason, 'contains_name');
  for (const ok of ['Tidal-Lantern-42', 'correct horse battery staple', 'Tr0ub4dor&3xx', 'Sr04!Pass_ab12'])
    assert.equal(sr05.checkNewPassword(ok, { name: 'SR04 Asha', email: 'someone@example.test', phone: '9000000001' }).ok, true, ok);
  assert.equal(sr05.checkNewPassword(null).ok, false);
  assert.equal(sr05.checkNewPassword(12345678901).ok, false);
  assert.equal(sr05.PASSWORD_POLICY.MIN, 10);
  assert.equal(sr05.WEAK_PASSWORD.code, 'WEAK_PASSWORD');
});

test('N-1 the vendor route only bounds an authentication password (it never sets one)', () => {
  assert.equal(sr05.plausibleLoginPassword('abcd1'), true);
  assert.equal(sr05.plausibleLoginPassword(''), false);
  assert.equal(sr05.plausibleLoginPassword('x'.repeat(1025)), false);
  assert.equal(sr05.plausibleLoginPassword(undefined), false);
});
