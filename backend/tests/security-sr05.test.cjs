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

test('N-2 production start-up refuses a missing or invalid HOWDI_OTP_SECRET; development does not', () => {
  const good = require('node:crypto').randomBytes(32).toString('hex');
  for (const v of [undefined, '', '   ', 'short', 'a'.repeat(64), 'abababababababababababababababab', '0123456789'.slice(0, 9).repeat(4)])
    assert.equal(sr05.otpSecretStartupCheck({ NODE_ENV: 'production', HOWDI_OTP_SECRET: v }).ok, false, String(v));
  assert.equal(sr05.otpSecretStartupCheck({ NODE_ENV: 'Production ', HOWDI_OTP_SECRET: undefined }).ok, false);
  assert.equal(sr05.otpSecretStartupCheck({ NODE_ENV: 'production', HOWDI_OTP_SECRET: good }).ok, true);
  assert.equal(sr05.otpSecretStartupCheck({ NODE_ENV: 'production', HOWDI_OTP_SECRET: '  ' + good + '  ' }).ok, true);
  for (const e of [{}, { NODE_ENV: 'development' }, { NODE_ENV: 'test', HOWDI_OTP_SECRET: 'short' }]) assert.equal(sr05.otpSecretStartupCheck(e).ok, true);
  const msg = sr05.otpSecretStartupCheck({ NODE_ENV: 'production', HOWDI_OTP_SECRET: 'not-long-enough-secret' }).message;
  assert.match(msg, /invalid/); assert.ok(!msg.includes('not-long-enough-secret'), 'the message never echoes the value');
  const sr04 = require('../security-sr04.cjs');
  assert.equal(sr04.otpSecret({ HOWDI_OTP_SECRET: 'a'.repeat(64) }), null, 'SR-04 key selection uses the same validity rule');
  assert.ok(sr04.otpSecret({ HOWDI_OTP_SECRET: good }));
});

test('N-3 staff key ring: v2 labels, v1 compatibility, rotation, fail closed, no key material', () => {
  const crypto = require('node:crypto'); const lib = require('../admin-staff.cjs');
  const A = crypto.randomBytes(32), B = crypto.randomBytes(32), C = crypto.randomBytes(32);
  const ringA = lib.keyRing({ HOWDI_STAFF_SECRET_KEY: A.toString('hex') });
  const ringBA = lib.keyRing({ HOWDI_STAFF_SECRET_KEY: B.toString('base64'), HOWDI_STAFF_SECRET_KEY_PREVIOUS: ` ${A.toString('hex')} , bogus, ${B.toString('hex')}` });
  const ringB = lib.keyRing({ HOWDI_STAFF_SECRET_KEY: B.toString('hex') }), ringC = lib.keyRing({ HOWDI_STAFF_SECRET_KEY: C.toString('hex') });
  assert.equal(lib.keyRing({}), null); assert.equal(lib.keyRing({ HOWDI_STAFF_SECRET_KEY: 'short' }), null);
  assert.equal(ringBA.previous.length, 1); assert.equal(ringBA.ignored, 2, 'invalid and duplicate-of-current entries are ignored');
  assert.match(ringA.currentId, /^[0-9a-f]{16}$/); assert.notEqual(ringA.currentId, ringB.currentId);
  const secret = crypto.randomBytes(20); const sA = lib.sealRing(ringA, secret);
  assert.ok(sA.startsWith('v2.' + ringA.currentId + '.')); assert.ok(!sA.includes(A.toString('hex')) && !sA.includes(A.toString('base64')));
  const o = lib.openRing(ringBA, sA); assert.ok(o.plain.equals(secret)); assert.equal(o.current, false); assert.equal(o.keyId, ringA.currentId);
  assert.throws(() => lib.openRing(ringB, sA), lib.StaffKeyMismatch, 'a retired key cannot open its data');
  assert.throws(() => lib.openRing(ringC, sA), lib.StaffKeyMismatch);
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', A, iv); const enc = Buffer.concat([c.update(secret), c.final()]);
  const v1 = `v1.${iv.toString('base64')}.${c.getAuthTag().toString('base64')}.${enc.toString('base64')}`;
  assert.ok(lib.openRing(ringBA, v1).plain.equals(secret), 'pre-SR-05 v1 values open with a previous key'); assert.equal(lib.sealedKeyId(v1), 'v1-unlabelled');
  assert.throws(() => lib.openRing(ringB, v1), lib.StaffKeyMismatch);
  const tampered = sA.slice(0, -4) + (sA.slice(-4) === 'AAAA' ? 'BBBB' : 'AAAA');
  assert.throws(() => lib.openRing(ringA, tampered), lib.StaffKeyMismatch, 'tampering is detected');
  for (const bad of ['', 'v3.x', 'v2.a.b', null]) assert.throws(() => lib.openRing(ringA, bad), lib.StaffKeyMismatch);
});
