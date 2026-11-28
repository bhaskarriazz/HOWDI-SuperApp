'use strict';

// Q-011 source-level policy seam only. This module is intentionally not mounted
// by server.js and performs no persistence, payment verification, entitlement
// mutation, moderation decision, or sponsored delivery.
const { CANONICAL_PLANS } = require('./q004-private-contracts.cjs');

const PAID_PLANS = Object.freeze(CANONICAL_PLANS.filter(code => code !== 'HOWDI_MEMBER'));
const PROVIDERS = new Set(['razorpay_test', 'cashfree_sandbox']);

function decision(state, reasonCode, action = null) {
  return { eligible: false, state, reason_code: reasonCode, permitted_action: action };
}

function safeMinor(value) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : null;
}

/*
 * The caller contract is server-internal: `order`, `payment`, `event`, and
 * `quote` must be rows loaded by the server in one owner-scoped transaction.
 * `signature_verified_at` must be written only by the provider adapter after
 * authenticating a provider event or querying the provider API. Request-body
 * values must never be passed here as evidence. This predicate is a consistency
 * check, not an authentication or persistence boundary, and it grants nothing.
 */
function evaluatePaymentBinding({ domain, ownerUserId, domainRef, order, payment, event, quote }) {
  if (!Number.isSafeInteger(Number(ownerUserId)) || Number(ownerUserId) <= 0 ||
      !['MEMBERSHIP', 'BOOST'].includes(domain) || typeof domainRef !== 'string' || !domainRef.trim()) {
    return decision('unavailable', 'BINDING_INPUT_INVALID');
  }
  if (!order || !payment) return decision('pending', 'VERIFIED_PAYMENT_RECORDS_REQUIRED');
  if (!event) return decision('pending', 'VERIFIED_PROVIDER_EVENT_REQUIRED');
  if (!quote) return decision('unavailable', 'SERVER_QUOTE_REQUIRED');
  if (!PROVIDERS.has(order.provider) || payment.provider !== order.provider) return decision('unavailable', 'PROVIDER_MISMATCH');
  if (Number(order.owner_user_id) !== Number(ownerUserId) || Number(payment.owner_user_id) !== Number(ownerUserId)) {
    return decision('unavailable', 'OWNER_MISMATCH');
  }
  if (order.domain !== domain || payment.domain !== domain || order.domain_ref !== domainRef || payment.domain_ref !== domainRef) {
    return decision('unavailable', 'DOMAIN_REFERENCE_MISMATCH');
  }
  if (!order.provider_order_id || payment.provider_order_id !== order.provider_order_id ||
      !payment.provider_payment_id || !event.provider_event_id ||
      event.provider !== order.provider || event.provider_order_id !== order.provider_order_id ||
      !Number.isFinite(Date.parse(event.signature_verified_at)) || event.duplicate_conflict === true ||
      payment.event_id !== event.provider_event_id) {
    return decision('pending', 'VERIFIED_PROVIDER_EVENT_REQUIRED');
  }
  if (event.already_applied !== false) return decision('unavailable', 'PAYMENT_EVENT_ALREADY_BOUND');
  const orderState = String(order.state || '').toLowerCase();
  const paymentState = String(payment.state || '').toLowerCase();
  if (orderState === 'pending' || orderState === 'uncertain') return decision('pending', 'PROVIDER_RECONCILIATION_PENDING');
  if (['failed', 'declined'].includes(orderState) || ['failed', 'declined'].includes(paymentState)) return decision('failed', 'PAYMENT_FAILED');
  if (orderState === 'cancelled') return decision('cancelled', 'PAYMENT_CANCELLED');
  if (orderState === 'expired') return decision('unavailable', 'PAYMENT_ORDER_EXPIRED');
  if (['refunded', 'chargeback'].includes(paymentState) || payment.disputed === true) {
    return decision('unavailable', 'PAYMENT_REVERSED_OR_DISPUTED');
  }
  if (orderState !== 'paid' || !['captured', 'success'].includes(paymentState)) {
    return decision('pending', 'PAYMENT_NOT_FINAL');
  }
  if (!quote.quote_ref || quote.owner_user_id == null || Number(quote.owner_user_id) !== Number(ownerUserId) ||
      quote.domain !== domain || quote.domain_ref !== domainRef || quote.provider !== order.provider ||
      quote.provider_order_id !== order.provider_order_id || quote.approval_state !== 'approved' ||
      !Number.isFinite(Date.parse(quote.approved_at))) {
    return decision('unavailable', 'SERVER_QUOTE_BINDING_MISMATCH');
  }
  const quoted = safeMinor(quote.amount_minor), ordered = safeMinor(order.amount_minor), paid = safeMinor(payment.amount_minor);
  const quoteCurrency = String(quote.currency || '').toUpperCase();
  if (quoted == null || quoted <= 0 || ordered !== quoted || paid !== quoted ||
      !/^[A-Z]{3}$/.test(quoteCurrency) || String(order.currency).toUpperCase() !== quoteCurrency ||
      String(payment.currency).toUpperCase() !== quoteCurrency) {
    return decision('unavailable', 'AMOUNT_OR_CURRENCY_MISMATCH');
  }
  const refunded = safeMinor(payment.refunded_minor);
  if (refunded == null || refunded !== 0 || payment.disputed !== false) return decision('unavailable', 'PAYMENT_REVERSED_OR_DISPUTED');
  if (payment.already_bound !== false) return decision('unavailable', 'PAYMENT_ALREADY_BOUND');
  if (payment.provider_payment_id !== event.provider_payment_id) return decision('unavailable', 'PAYMENT_EVENT_MISMATCH');
  return { eligible: true, state: 'ready_for_domain_transaction', reason_code: null,
    permitted_action: domain === 'MEMBERSHIP' ? 'APPLY_IDEMPOTENT_MEMBERSHIP_TRANSACTION' : 'RESERVE_APPROVED_BOOST_BUDGET' };
}

function evaluateMembershipSettlement(input) {
  const planCode = input && input.membership && input.membership.plan_code;
  if (!PAID_PLANS.includes(planCode)) return decision('unavailable', 'PAID_CANONICAL_PLAN_REQUIRED');
  const membership = input.membership;
  if (Number(membership.owner_user_id) !== Number(input.ownerUserId)) return decision('unavailable', 'OWNER_MISMATCH');
  if (membership.intent_ref !== input.domainRef || !['PENDING_PAYMENT', 'RENEWAL_PENDING'].includes(membership.status)) {
    return decision('unavailable', 'MEMBERSHIP_OWNER_OR_STATE_MISMATCH');
  }
  if (!membership.catalog_version || !membership.period_start || !membership.period_end ||
      !Number.isFinite(Date.parse(membership.period_start)) || !Number.isFinite(Date.parse(membership.period_end)) ||
      Date.parse(membership.period_end) <= Date.parse(membership.period_start)) {
    return decision('unavailable', 'MEMBERSHIP_PERIOD_OR_CATALOG_REQUIRED');
  }
  if (!input.quote) return decision('unavailable', 'SERVER_QUOTE_REQUIRED');
  if (input.quote.plan_code !== planCode || input.quote.catalog_version !== membership.catalog_version ||
      !['MONTHLY', 'YEARLY'].includes(membership.billing_cycle) || input.quote.billing_cycle !== membership.billing_cycle ||
      input.quote.period_start !== membership.period_start || input.quote.period_end !== membership.period_end) {
    return decision('unavailable', 'QUOTE_PLAN_OR_CATALOG_MISMATCH');
  }
  return evaluatePaymentBinding({ ...input, domain: 'MEMBERSHIP' });
}

function evaluateBoostSettlement(input) {
  const boost = input && input.boost;
  if (!boost || Number(boost.owner_user_id) !== Number(input.ownerUserId) || boost.ref !== input.domainRef) {
    return decision('unavailable', 'BOOST_OWNER_OR_REFERENCE_MISMATCH');
  }
  if (!input.quote || boost.budget_approved !== true || !boost.budget_approved_by ||
      String(boost.budget_approved_by) === String(input.ownerUserId) ||
      !Number.isFinite(Date.parse(boost.budget_approved_at)) ||
      safeMinor(boost.approved_budget_minor) == null || boost.approved_budget_minor <= 0 ||
      safeMinor(input.quote.amount_minor) !== safeMinor(boost.approved_budget_minor) ||
      String(input.quote.currency || '').toUpperCase() !== String(boost.currency || '').toUpperCase()) {
    return decision('unavailable', 'BOOST_APPROVED_BUDGET_BINDING_REQUIRED');
  }
  if (boost.delivery_state !== 'not_started' || boost.budget_reserved === true) {
    return decision('unavailable', 'BOOST_ALREADY_RESERVED_OR_STARTED');
  }
  const payment = evaluatePaymentBinding({ ...input, domain: 'BOOST' });
  if (!payment.eligible) return payment;
  if (boost.moderation_status === 'rejected') {
    return decision('refund_required', 'BOOST_REJECTED_AFTER_PAYMENT', 'RECONCILE_REFUND; KEEP_DELIVERY_DISABLED');
  }
  if (boost.moderation_status !== 'approved') {
    return decision('pending_moderation', 'ADMIN_MODERATION_REQUIRED', 'HOLD_FUNDS; KEEP_DELIVERY_DISABLED');
  }
  if (!boost.moderator_ref || String(boost.moderator_ref) === String(input.ownerUserId)) {
    return decision('unavailable', 'INDEPENDENT_ADMIN_DECISION_REQUIRED');
  }
  return { ...payment, permitted_action: 'RESERVE_APPROVED_BOOST_BUDGET; DELIVERY_REQUIRES_SEPARATE_POLICY_GATE' };
}

module.exports = { PAID_PLANS, evaluateMembershipSettlement, evaluateBoostSettlement };
