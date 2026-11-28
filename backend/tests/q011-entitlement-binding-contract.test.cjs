'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PAID_PLANS, evaluateMembershipSettlement, evaluateBoostSettlement } = require('../q011-entitlement-binding-contract.cjs');

function validMembership() {
  return {
    ownerUserId: 101,
    domainRef: 'SUB-OPAQUE-A1',
    membership: { owner_user_id: 101, intent_ref: 'SUB-OPAQUE-A1', plan_code: 'HOWDI_PLUS',
      status: 'PENDING_PAYMENT', catalog_version: 'approved-catalog-v1',
      billing_cycle: 'MONTHLY',
      period_start: '2026-12-01T00:00:00Z', period_end: '2027-01-01T00:00:00Z' },
    quote: { quote_ref: 'Q-OPAQUE-A1', owner_user_id: 101, domain: 'MEMBERSHIP', domain_ref: 'SUB-OPAQUE-A1',
      plan_code: 'HOWDI_PLUS', catalog_version: 'approved-catalog-v1', billing_cycle: 'MONTHLY',
      period_start: '2026-12-01T00:00:00Z', period_end: '2027-01-01T00:00:00Z', approval_state: 'approved',
      approved_at: '2026-11-28T00:00:00Z', provider: 'razorpay_test',
      provider_order_id: 'order_1', amount_minor: 49900, currency: 'INR' },
    order: { owner_user_id: 101, domain: 'MEMBERSHIP', domain_ref: 'SUB-OPAQUE-A1', provider: 'razorpay_test',
      provider_order_id: 'order_1', state: 'paid', amount_minor: 49900, currency: 'INR' },
    payment: { owner_user_id: 101, domain: 'MEMBERSHIP', domain_ref: 'SUB-OPAQUE-A1', provider: 'razorpay_test',
      provider_order_id: 'order_1', provider_payment_id: 'pay_1', state: 'captured', amount_minor: 49900,
      currency: 'INR', refunded_minor: 0, disputed: false, already_bound: false, event_id: 'evt_1' },
    event: { provider_event_id: 'evt_1', provider_payment_id: 'pay_1', provider: 'razorpay_test',
      provider_order_id: 'order_1', signature_verified_at: '2026-12-01T00:00:01Z', already_applied: false },
  };
}

function validBoost() {
  const value = validMembership();
  value.domainRef = 'BST-2041';
  value.quote = { ...value.quote, domain: 'BOOST', domain_ref: 'BST-2041' };
  value.order = { ...value.order, domain: 'BOOST', domain_ref: 'BST-2041' };
  value.payment = { ...value.payment, domain: 'BOOST', domain_ref: 'BST-2041' };
  value.boost = { ref: 'BST-2041', owner_user_id: 101, moderation_status: 'approved', moderator_ref: 'staff-23',
    budget_approved: true, budget_approved_by: 'finance-4', budget_approved_at: '2026-11-28T00:00:00Z',
    approved_budget_minor: 49900, currency: 'INR', delivery_state: 'not_started', budget_reserved: false };
  return value;
}

test('Q-011 entitlement contract allows only reviewed canonical paid plan identifiers', () => {
  assert.deepEqual(PAID_PLANS, ['HOWDI_PLUS', 'HOWDI_PREMIUM']);
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.doesNotMatch(server, /q011-entitlement-binding-contract/);
  const input = validMembership();
  assert.equal(evaluateMembershipSettlement(input).eligible, true);
  input.membership.plan_code = 'HOWDI_PRIME';
  assert.equal(evaluateMembershipSettlement(input).reason_code, 'PAID_CANONICAL_PLAN_REQUIRED');
});

test('membership binding needs owner-bound server quote, paid provider order, payment and signed event', () => {
  const input = validMembership();
  assert.equal(evaluateMembershipSettlement(input).permitted_action, 'APPLY_IDEMPOTENT_MEMBERSHIP_TRANSACTION');
  assert.equal(evaluateMembershipSettlement({ ...input, event: null }).reason_code, 'VERIFIED_PROVIDER_EVENT_REQUIRED');
  assert.equal(evaluateMembershipSettlement({ ...input, quote: null }).reason_code, 'SERVER_QUOTE_REQUIRED');
  assert.equal(evaluateMembershipSettlement({ ...input, ownerUserId: 102 }).reason_code, 'OWNER_MISMATCH');
});

test('cross-account, cross-domain, order and event replay cannot bind a payment to membership', () => {
  const input = validMembership();
  assert.equal(evaluateMembershipSettlement({ ...input, payment: { ...input.payment, owner_user_id: 102 } }).reason_code, 'OWNER_MISMATCH');
  assert.equal(evaluateMembershipSettlement({ ...input, order: { ...input.order, domain: 'SHOP' } }).reason_code, 'DOMAIN_REFERENCE_MISMATCH');
  assert.equal(evaluateMembershipSettlement({ ...input, payment: { ...input.payment, provider_order_id: 'order_2' } }).reason_code, 'VERIFIED_PROVIDER_EVENT_REQUIRED');
  assert.equal(evaluateMembershipSettlement({ ...input, event: { ...input.event, already_applied: true } }).reason_code, 'PAYMENT_EVENT_ALREADY_BOUND');
  assert.equal(evaluateMembershipSettlement({ ...input, payment: { ...input.payment, provider_payment_id: 'pay_2' } }).reason_code, 'PAYMENT_EVENT_MISMATCH');
  assert.equal(evaluateMembershipSettlement({ ...input, event: { ...input.event, already_applied: undefined } }).reason_code, 'PAYMENT_EVENT_ALREADY_BOUND');
  assert.equal(evaluateMembershipSettlement({ ...input, payment: { ...input.payment, already_bound: true } }).reason_code, 'PAYMENT_ALREADY_BOUND');
});

test('payment failure, cancellation, uncertainty, reversal and amount mismatch remain non-entitling', () => {
  const input = validMembership();
  assert.equal(evaluateMembershipSettlement({ ...input, order: { ...input.order, state: 'pending' } }).reason_code, 'PROVIDER_RECONCILIATION_PENDING');
  assert.equal(evaluateMembershipSettlement({ ...input, order: { ...input.order, state: 'failed' } }).state, 'failed');
  assert.equal(evaluateMembershipSettlement({ ...input, payment: { ...input.payment, state: 'declined' } }).state, 'failed');
  assert.equal(evaluateMembershipSettlement({ ...input, order: { ...input.order, state: 'cancelled' } }).state, 'cancelled');
  assert.equal(evaluateMembershipSettlement({ ...input, payment: { ...input.payment, state: 'refunded' } }).reason_code, 'PAYMENT_REVERSED_OR_DISPUTED');
  assert.equal(evaluateMembershipSettlement({ ...input, payment: { ...input.payment, disputed: undefined } }).reason_code, 'PAYMENT_REVERSED_OR_DISPUTED');
  assert.equal(evaluateMembershipSettlement({ ...input, payment: { ...input.payment, amount_minor: 49800 } }).reason_code, 'AMOUNT_OR_CURRENCY_MISMATCH');
});

test('membership owner, active-state and period conflicts fail closed', () => {
  const input = validMembership();
  assert.equal(evaluateMembershipSettlement({ ...input, membership: { ...input.membership, owner_user_id: 102 } }).reason_code, 'OWNER_MISMATCH');
  assert.equal(evaluateMembershipSettlement({ ...input, membership: { ...input.membership, status: 'ACTIVE' } }).reason_code, 'MEMBERSHIP_OWNER_OR_STATE_MISMATCH');
  assert.equal(evaluateMembershipSettlement({ ...input, membership: { ...input.membership, period_end: input.membership.period_start } }).reason_code, 'MEMBERSHIP_PERIOD_OR_CATALOG_REQUIRED');
  assert.equal(evaluateMembershipSettlement({ ...input, quote: { ...input.quote, plan_code: 'HOWDI_PREMIUM' } }).reason_code, 'QUOTE_PLAN_OR_CATALOG_MISMATCH');
  assert.equal(evaluateMembershipSettlement({ ...input, quote: { ...input.quote, approval_state: 'pending' } }).reason_code, 'SERVER_QUOTE_BINDING_MISMATCH');
});

test('Boost settlement requires paid owner-bound order and keeps delivery behind independent Admin moderation', () => {
  const input = validBoost();
  const ready = evaluateBoostSettlement(input);
  assert.equal(ready.eligible, true);
  assert.match(ready.permitted_action, /DELIVERY_REQUIRES_SEPARATE_POLICY_GATE/);
  const pending = evaluateBoostSettlement({ ...input, boost: { ...input.boost, moderation_status: 'pending', moderator_ref: null } });
  assert.equal(pending.state, 'pending_moderation');
  assert.match(pending.permitted_action, /KEEP_DELIVERY_DISABLED/);
  assert.equal(evaluateBoostSettlement({ ...input, boost: { ...input.boost, moderator_ref: '101' } }).reason_code, 'INDEPENDENT_ADMIN_DECISION_REQUIRED');
  const rejected = evaluateBoostSettlement({ ...input, boost: { ...input.boost, moderation_status: 'rejected' } });
  assert.equal(rejected.state, 'refund_required');
  assert.match(rejected.permitted_action, /KEEP_DELIVERY_DISABLED/);
});

test('Boost never reserves twice and foreign owner or order references cannot authorize delivery', () => {
  const input = validBoost();
  assert.equal(evaluateBoostSettlement({ ...input, boost: { ...input.boost, owner_user_id: 102 } }).reason_code, 'BOOST_OWNER_OR_REFERENCE_MISMATCH');
  assert.equal(evaluateBoostSettlement({ ...input, order: { ...input.order, domain_ref: 'BST-OTHER' } }).reason_code, 'DOMAIN_REFERENCE_MISMATCH');
  assert.equal(evaluateBoostSettlement({ ...input, quote: { ...input.quote, amount_minor: 1200 } }).reason_code, 'BOOST_APPROVED_BUDGET_BINDING_REQUIRED');
  assert.equal(evaluateBoostSettlement({ ...input, boost: { ...input.boost, budget_approved: undefined } }).reason_code, 'BOOST_APPROVED_BUDGET_BINDING_REQUIRED');
  assert.equal(evaluateBoostSettlement({ ...input, boost: { ...input.boost, budget_reserved: true } }).reason_code, 'BOOST_ALREADY_RESERVED_OR_STARTED');
  assert.equal(evaluateBoostSettlement({ ...input, boost: { ...input.boost, delivery_state: 'started' } }).reason_code, 'BOOST_ALREADY_RESERVED_OR_STARTED');
});
