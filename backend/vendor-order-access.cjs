'use strict';

const refundStatePolicy = require('./refund-state-policy.cjs');

const TEST_COD_ATTEMPT_VERIFIED_SQL = `EXISTS (
  SELECT 1 FROM commerce_payment_attempts a
  JOIN payment_transactions t ON t.id=a.transaction_id
  WHERE a.id=(SELECT latest.id FROM commerce_payment_attempts latest
    WHERE latest.order_id=o.id AND latest.customer_user_id=o.user_id
    ORDER BY latest.attempt_no DESC,latest.created_at DESC LIMIT 1)
    AND a.order_id=o.id AND a.customer_user_id=o.user_id AND a.payment_kind='COD'
    AND UPPER(COALESCE(a.method,''))='COD' AND a.status='COD_CONFIRMED' AND a.provider='HOWDI'
    AND t.order_id=o.id AND t.customer_user_id=o.user_id AND t.source='CHECKOUT'
    AND t.status='PENDING' AND t.provider='HOWDI' AND UPPER(COALESCE(t.method,''))='COD'
    AND a.expected_amount=o.grand_total AND t.amount=o.grand_total
    AND UPPER(a.expected_currency)=UPPER(o.currency) AND UPPER(t.currency)=UPPER(o.currency)
)`;

const TEST_ONLINE_ATTEMPT_VERIFIED_SQL = `EXISTS (
  SELECT 1 FROM commerce_payment_attempts a
  JOIN payment_transactions t ON t.id=a.transaction_id
  WHERE a.id=(SELECT latest.id FROM commerce_payment_attempts latest
    WHERE latest.order_id=o.id AND latest.customer_user_id=o.user_id
    ORDER BY latest.attempt_no DESC,latest.created_at DESC LIMIT 1)
    AND a.order_id=o.id AND a.customer_user_id=o.user_id AND a.payment_kind='ONLINE'
    AND UPPER(COALESCE(a.method,''))=UPPER(COALESCE(o.payment_method,''))
    AND a.status='SIMULATED' AND a.provider='HOWDI_TEST_SIMULATOR'
    AND t.order_id=o.id AND t.customer_user_id=o.user_id AND t.source='CHECKOUT'
    AND t.status='PENDING' AND t.provider='HOWDI'
    AND UPPER(COALESCE(t.method,''))=UPPER(COALESCE(o.payment_method,''))
    AND a.expected_amount=o.grand_total AND t.amount=o.grand_total
    AND UPPER(a.expected_currency)=UPPER(o.currency) AND UPPER(t.currency)=UPPER(o.currency)
)`;

const ACTIVATION_SQL = `
  SELECT LOWER(a.status) AS application_status,LOWER(vp.status) AS profile_status,
         LOWER(COALESCE(vp.kyc_status,'')) IN ('verified','approved') AS profile_documents_verified,
         LOWER(hv.status) AS business_status,LOWER(COALESCE(hv.kyc_status,'')) IN ('verified','approved') AS business_documents_verified,
         hv.active AS business_active,hv.catalogue_access,
         LOWER(COALESCE(vk.status,'')) IN ('verified','approved') AS documents_verified,
         u.is_active=TRUE AND UPPER(COALESCE(u.account_status,''))='ACTIVE' AS account_active,
         EXISTS(SELECT 1 FROM user_roles ur JOIN roles r ON r.id=ur.role_id
           WHERE ur.user_id=vp.user_id AND r.code='VENDOR' AND r.is_active=TRUE AND UPPER(ur.role_status)='ACTIVE') AS capability_active
    FROM vendor_profiles vp JOIN users u ON u.id=vp.user_id
    LEFT JOIN LATERAL (SELECT status,converted_vendor_id FROM howdi_vendor_applications
      WHERE user_id=vp.user_id ORDER BY created_at DESC,id DESC LIMIT 1) a ON TRUE
    LEFT JOIN howdi_vendors hv ON hv.id=a.converted_vendor_id
    LEFT JOIN vendor_kyc vk ON vk.vendor_profile_id=vp.id
   WHERE vp.id=$1 AND vp.user_id=$2 LIMIT 1`;

async function loadVendorOperationAccess(db, { vendorProfileId, userId, lock = false } = {}) {
  if (!db || typeof db.query !== 'function') throw new TypeError('A PostgreSQL pool or transaction client is required');
  if (!Number.isSafeInteger(Number(vendorProfileId)) || Number(vendorProfileId) <= 0
      || !Number.isSafeInteger(Number(userId)) || Number(userId) <= 0) {
    return { eligible: false, activation: null };
  }

  if (lock) {
    // Serialize sensitive writes against account/profile, active capability, latest
    // application, business activation, and KYC revocation while the caller's
    // surrounding transaction remains open.
    await db.query(`SELECT u.id FROM users u JOIN vendor_profiles vp ON vp.user_id=u.id
      WHERE u.id=$1 AND vp.id=$2 FOR SHARE OF u,vp`, [Number(userId), Number(vendorProfileId)]);
    await db.query(`SELECT ur.user_id FROM user_roles ur JOIN roles r ON r.id=ur.role_id
      WHERE ur.user_id=$1 AND r.code='VENDOR' AND r.is_active=TRUE FOR SHARE OF ur,r`, [Number(userId)]);
    await db.query(`SELECT id FROM howdi_vendor_applications WHERE user_id=$1
      ORDER BY created_at DESC,id DESC LIMIT 1 FOR SHARE`, [Number(userId)]);
    await db.query(`SELECT id FROM howdi_vendors WHERE id=(
      SELECT converted_vendor_id FROM howdi_vendor_applications WHERE user_id=$1
      ORDER BY created_at DESC,id DESC LIMIT 1) FOR SHARE`, [Number(userId)]);
    await db.query(`SELECT id FROM vendor_kyc WHERE vendor_profile_id=$1 FOR SHARE`, [Number(vendorProfileId)]);
  }

  const activation = (await db.query(ACTIVATION_SQL, [Number(vendorProfileId), Number(userId)])).rows[0] || null;
  return { eligible: isVendorOrderOperationsEligible(activation), activation };
}

function isVendorOrderOperationsEligible(row) {
  if (!row || typeof row !== 'object') return false;
  return String(row.application_status || '').trim().toLowerCase() === 'approved'
    && String(row.profile_status || '').trim().toLowerCase() === 'active'
    && row.profile_documents_verified === true
    && String(row.business_status || '').trim().toLowerCase() === 'active'
    && row.business_documents_verified === true
    && row.business_active === true
    && row.documents_verified === true
    && row.account_active === true
    && row.capability_active === true;
}

function isVerifiedTestCodOrder(order, { testMode = false } = {}) {
  return testMode === true
    && String(order?.payment_method || '').toUpperCase() === 'COD'
    && String(order?.payment_status || '').toUpperCase() === 'PENDING'
    && String(order?.confirmation_state || '').toUpperCase() === 'CONFIRMED_COD'
    && order?.test_cod_attempt_verified === true;
}

function isVerifiedOnlineTestOrder(order, { testMode = false } = {}) {
  return testMode === true
    && String(order?.payment_method || '').toUpperCase() !== 'COD'
    && String(order?.payment_status || '').toUpperCase() === 'SIMULATED'
    && String(order?.confirmation_state || '').toUpperCase() === 'CONFIRMED_SIMULATED'
    && order?.test_payment_attempt_verified === true;
}

function isTestCarrierEligibleOrder(order, { testMode = false } = {}) {
  return isVerifiedTestCodOrder(order, { testMode }) || isVerifiedOnlineTestOrder(order, { testMode });
}

function isVendorFulfillmentConfirmed(order, options = {}) {
  const payment = String(order?.payment_status || '').toUpperCase();
  const confirmation = String(order?.confirmation_state || '').toUpperCase();
  if (payment === 'PAID' && confirmation === 'CONFIRMED_PAID') return true;
  // COD confirmation authorizes fulfilment, not a claim that cash has been collected.
  if (confirmation === 'CONFIRMED_COD' && String(order?.payment_method || '').toUpperCase() === 'COD') {
    if (payment === 'COD_CONFIRMED') return true;
    return isVerifiedTestCodOrder(order, options);
  }
  return isVerifiedOnlineTestOrder(order, options);
}

function normalizedItemStates(items) {
  return (Array.isArray(items) ? items : []).map(item =>
    String(item?.fulfillment_status ?? item?.status ?? 'NEW').trim().toUpperCase());
}

function vendorOrderCapabilities(order, items, options = {}) {
  const states = normalizedItemStates(items);
  const confirmed = isVendorFulfillmentConfirmed(order, options);
  const validOrderState = ['PLACED', 'PROCESSING', 'CONFIRMED', 'PACKED'].includes(String(order?.order_status ?? order?.status ?? '').toUpperCase());
  return Object.freeze({
    can_accept: confirmed && validOrderState && states.length > 0 && states.every(state => state === 'NEW'),
    can_pack: confirmed && validOrderState && states.length > 0 && states.every(state => state === 'ACCEPTED'),
  });
}

function transitionDecision(order, items, requested, options = {}) {
  const target = String(requested || '').trim().toUpperCase();
  const states = normalizedItemStates(items);
  if (!states.length) return { ok: false, code: 'VENDOR_ORDER_NOT_FOUND' };
  const orderStatus = String(order?.order_status ?? order?.status ?? '').toUpperCase();
  // Apply the financial guard before the no-op shortcut; an older cancelled row must not hide settled payment.
  if (target === 'CANCELLED') {
    const cancellation = refundStatePolicy.orderStatusDecision({
      current: orderStatus, paymentStatus: order?.payment_status, requested: target,
    });
    if (!cancellation.ok) return { ok: false, code: cancellation.code, message: cancellation.message };
  }
  if (orderStatus === 'CANCELLED' && target === 'CANCELLED' && states.every(state => state === 'CANCELLED')) return { ok: true, idempotent: true };
  if (!isVendorFulfillmentConfirmed(order, options)) {
    return {
      ok: false,
      code: 'ORDER_PAYMENT_NOT_CONFIRMED',
      message: 'The order cannot enter vendor fulfilment before payment or COD confirmation.',
    };
  }
  if (!['PLACED', 'PROCESSING', 'CONFIRMED', 'PACKED'].includes(orderStatus)) return { ok: false, code: 'ORDER_STATE_CONFLICT' };
  if (states.every(state => state === target)) return { ok: true, idempotent: true };
  const capabilities = vendorOrderCapabilities(order, items, options);
  if (target === 'ACCEPTED') return capabilities.can_accept ? { ok: true, idempotent: false } : { ok: false, code: 'ORDER_ACTION_NOT_ALLOWED' };
  if (target === 'PACKED') return capabilities.can_pack ? { ok: true, idempotent: false } : { ok: false, code: 'ORDER_ACTION_NOT_ALLOWED' };
  if (target === 'SHIPPED' && states.every(state => ['PACKED', 'SHIPPED'].includes(state))) return { ok: true, idempotent: false };
  if (target === 'CANCELLED' && states.every(state => ['NEW', 'ACCEPTED', 'PACKED'].includes(state))) return { ok: true, idempotent: false };
  return { ok: false, code: 'ORDER_STATE_CONFLICT' };
}

module.exports = {
  ACTIVATION_SQL,
  TEST_COD_ATTEMPT_VERIFIED_SQL,
  TEST_ONLINE_ATTEMPT_VERIFIED_SQL,
  loadVendorOperationAccess,
  isVendorOrderOperationsEligible,
  isVerifiedTestCodOrder,
  isVerifiedOnlineTestOrder,
  isTestCarrierEligibleOrder,
  isVendorFulfillmentConfirmed,
  normalizedItemStates,
  vendorOrderCapabilities,
  transitionDecision,
};
