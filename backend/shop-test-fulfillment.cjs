'use strict';

const transitions = require('./howdi-delivery-transitions.cjs');
const vendorOrderAccess = require('./vendor-order-access.cjs');

const TEST_CARRIER_TARGETS = Object.freeze(['SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED']);
const TEST_CARRIER_TARGET_SET = new Set(TEST_CARRIER_TARGETS);

function parseTestCarrierTarget(value) {
  const target = String(value || '').trim().toUpperCase();
  return TEST_CARRIER_TARGET_SET.has(target) ? target : null;
}

function testCarrierOrderEligible(order, { testMode = false } = {}) {
  // COD is an order-confirmation method, not proof that cash was collected.
  // The isolated carrier simulator accepts it only when its pending, amount-bound
  // HOWDI COD attempt is independently verified by the route's database query.
  return vendorOrderAccess.isTestCarrierEligibleOrder(order, { testMode });
}

function planTestCarrierTransition({ enabled, order, fromStatus, target }) {
  const normalizedTarget = parseTestCarrierTarget(target);
  if (enabled !== true) return { ok: false, status: 404, code: 'TEST_MODE_DISABLED' };
  if (!testCarrierOrderEligible(order, { testMode: enabled === true })) return { ok: false, status: 409, code: 'TEST_ORDER_REQUIRED' };
  if (!normalizedTarget) return { ok: false, status: 400, code: 'INVALID_TEST_CARRIER_STATUS' };
  const currentRank = transitions.rankOf(fromStatus);
  const packedRank = transitions.rankOf('PACKED');
  if (currentRank === null || currentRank < packedRank) {
    return { ok: false, status: 409, code: 'VENDOR_PACKING_REQUIRED' };
  }
  const plan = transitions.planTransition(fromStatus, normalizedTarget);
  if (plan.action === 'reject') return { ok: false, status: plan.status, code: plan.code, message: plan.message };
  return { ok: true, target: normalizedTarget, plan };
}

module.exports = { TEST_CARRIER_TARGETS, parseTestCarrierTarget, testCarrierOrderEligible, planTestCarrierTransition };
