'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../shop-test-fulfillment.cjs');

const paidTest = { payment_status: 'SIMULATED', confirmation_state: 'CONFIRMED_SIMULATED', payment_method: 'UPI', test_payment_attempt_verified: true };
const codTest = { payment_status: 'PENDING', confirmation_state: 'CONFIRMED_COD', payment_method: 'COD', test_cod_attempt_verified: true };

test('test carrier target allowlist is narrow and normalized', () => {
  assert.deepEqual(F.TEST_CARRIER_TARGETS, ['SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED']);
  assert.equal(F.parseTestCarrierTarget(' delivered '), 'DELIVERED');
  for (const status of ['ACCEPTED', 'PACKED', 'CANCELLED', 'RETURNED', 'REFUNDED', '']) assert.equal(F.parseTestCarrierTarget(status), null);
});

test('test carrier simulator fails closed unless mode and a verified payment attempt are both true', () => {
  assert.deepEqual(F.planTestCarrierTransition({ enabled: false, order: paidTest, fromStatus: 'PACKED', target: 'SHIPPED' }),
    { ok: false, status: 404, code: 'TEST_MODE_DISABLED' });
  assert.equal(F.planTestCarrierTransition({ enabled: true, order: { ...paidTest, test_payment_attempt_verified: false }, fromStatus: 'PACKED', target: 'SHIPPED' }).code,
    'TEST_ORDER_REQUIRED');
  assert.equal(F.planTestCarrierTransition({ enabled: true, order: { payment_status: 'PAID', confirmation_state: 'CONFIRMED_PAID' }, fromStatus: 'PACKED', target: 'SHIPPED' }).code,
    'TEST_ORDER_REQUIRED', 'the test carrier must not act on a live or provider-paid order');
});

test('verified TEST COD can use synthetic delivery without claiming that cash was collected', () => {
  const delivered = F.planTestCarrierTransition({ enabled: true, order: codTest, fromStatus: 'PACKED', target: 'DELIVERED' });
  assert.equal(delivered.ok, true);
  assert.deepEqual(delivered.plan.intermediates, ['SHIPPED', 'OUT_FOR_DELIVERY']);
  assert.equal(codTest.payment_status, 'PENDING');
  assert.equal(codTest.confirmation_state, 'CONFIRMED_COD');
  assert.equal(F.planTestCarrierTransition({ enabled: true, order: { ...codTest, test_cod_attempt_verified: false }, fromStatus: 'PACKED', target: 'DELIVERED' }).code,
    'TEST_ORDER_REQUIRED');
  assert.equal(F.planTestCarrierTransition({ enabled: false, order: codTest, fromStatus: 'PACKED', target: 'DELIVERED' }).code,
    'TEST_MODE_DISABLED');
});

test('test carrier simulator requires vendor packing before movement', () => {
  assert.equal(F.planTestCarrierTransition({ enabled: true, order: paidTest, fromStatus: 'ACCEPTED', target: 'SHIPPED' }).code,
    'VENDOR_PACKING_REQUIRED');
});

test('test carrier simulator follows the shared forward-only shipment planner', () => {
  const shipped = F.planTestCarrierTransition({ enabled: true, order: paidTest, fromStatus: 'PACKED', target: 'SHIPPED' });
  assert.equal(shipped.ok, true);
  assert.deepEqual(shipped.plan.intermediates, []);
  const delivered = F.planTestCarrierTransition({ enabled: true, order: paidTest, fromStatus: 'PACKED', target: 'DELIVERED' });
  assert.equal(delivered.ok, true);
  assert.deepEqual(delivered.plan.intermediates, ['SHIPPED', 'OUT_FOR_DELIVERY']);
  assert.equal(F.planTestCarrierTransition({ enabled: true, order: paidTest, fromStatus: 'DELIVERED', target: 'SHIPPED' }).code,
    'INVALID_STATUS_TRANSITION');
});
