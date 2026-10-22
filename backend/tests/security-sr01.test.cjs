'use strict';
// SR-01 hermetic checks for backend/security-sr01.cjs (no DB, no server): `node --test backend/tests/security-sr01.test.cjs`
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const sr = require('../security-sr01.cjs');

test('DEP-011 closure is a code constant: the policy module never reads the environment', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'security-sr01.cjs'), 'utf8');
  assert.equal(/process\.env/.test(src), false, 'security-sr01.cjs must not read process.env');
  for (const k of ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'HOWDI_PAYMENT_PROVIDER', 'HOWDI_PAYMENT_ADAPTER_SECRET', 'HOWDI_DEV_PAYMENT_SIMULATION', 'NODE_ENV']) process.env[k] = 'x';
  delete require.cache[require.resolve('../security-sr01.cjs')];
  assert.equal(require('../security-sr01.cjs').legacyLearnPaymentsOpen(), false);
});

test('DEP-011 matcher: every spelling of the payment write paths is caught; reads and unrelated paths are not', () => {
  const id = '0f0e0d0c-0000-4000-8000-000000000001';
  const writes = [
    ['POST', `/api/learning/course-purchases/${id}/razorpay-order`],
    ['POST', `/api/learning/course-purchases/${id}/razorpay-verify/`],
    ['POST', `/API/Learning/Course-Purchases/${id}/PROVIDER-SESSION`],
    ['POST', `//api//learning/course-purchases/${id}/dev-confirm`],
    ['POST', `/api/learning/course-purchases/${id}/%72azorpay-order`],
    ['PUT', `/api/learning/course-purchases/${id}/razorpay-order`],
    ['PATCH', '/api/payments/adapter/events'],
    ['POST', '/api/payments/adapter/events/'],
    ['POST', '/api/payments/razorpay/webhook'],
    ['DELETE', '/api/payments/razorpay/webhook'],
  ];
  for (const [m, p] of writes) assert.equal(sr.isLegacyLearnPaymentWrite(m, p, {}), true, `${m} ${p}`);
  assert.equal(sr.isLegacyLearnPaymentWrite('GET', `/api/learning/course-purchases/${id}/razorpay-order`, { 'x-http-method-override': 'POST' }), true, 'method override is treated as a write');
  for (const [m, p] of [['GET', '/api/learning/razorpay/status'], ['GET', '/api/learning/payment-provider/status'], ['GET', `/api/learning/course-purchases/${id}/razorpay-order`], ['POST', '/api/learning/course-purchases'], ['POST', '/api/learning/enroll'], ['POST', '/api/orders/payment-provider-event']])
    assert.equal(sr.isLegacyLearnPaymentWrite(m, p, {}), false, `${m} ${p}`);
});

test('DEP-010 account policy: only an explicit ACTIVE status on an active row may act', () => {
  assert.equal(sr.accountMayAct({ is_active: true, account_status: 'ACTIVE' }), true);
  assert.equal(sr.accountMayAct({ is_active: true, account_status: ' active ' }), true);
  for (const u of [null, undefined, {}, { is_active: true }, { is_active: true, account_status: null }, { is_active: true, account_status: '' },
    { is_active: true, account_status: 'SUSPENDED' }, { is_active: true, account_status: 'BLOCKED' }, { is_active: true, account_status: 'DELETED' },
    { is_active: true, account_status: 'PENDING' }, { is_active: true, account_status: 'UNKNOWN' }, { is_active: false, account_status: 'ACTIVE' },
    { is_active: null, account_status: 'ACTIVE' }, { is_active: 'true', account_status: 'ACTIVE' }, { is_active: true, account_status: 1 }])
    assert.equal(sr.accountMayAct(u), false, JSON.stringify(u));
});

test('DEP-012 refusal payload is stable', () => {
  assert.equal(sr.CLIENT_CREDIT_CLOSED.code, 'CLIENT_CREDIT_DISABLED');
  assert.ok(Object.isFrozen(sr.CLIENT_CREDIT_CLOSED));
});
