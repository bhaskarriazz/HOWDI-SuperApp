'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const access = require('../vendor-order-access.cjs');

const eligibleActivation = Object.freeze({
  application_status: 'approved', profile_status: 'active', profile_documents_verified: true,
  business_status: 'active', business_documents_verified: true, business_active: true,
  catalogue_access: true, documents_verified: true, account_active: true, capability_active: true,
});

test('Vendor operation access is bound to the session-derived user and profile and requires every activation gate', async () => {
  const calls = [];
  const db = { async query(sql, values) {
    calls.push({ sql: String(sql), values });
    return { rows: [eligibleActivation] };
  } };
  const result = await access.loadVendorOperationAccess(db, { vendorProfileId: 71, userId: 11 });
  assert.equal(result.eligible, true);
  assert.deepEqual(calls[0].values, [71, 11]);
  assert.match(calls[0].sql, /vp\.id=\$1 AND vp\.user_id=\$2/);
  assert.match(calls[0].sql, /r\.code='VENDOR'.*role_status/);

  for (const field of ['application_status', 'profile_status', 'profile_documents_verified', 'business_status',
    'business_documents_verified', 'business_active', 'documents_verified', 'account_active', 'capability_active']) {
    const denied = await access.loadVendorOperationAccess({ query: async () => ({ rows: [{ ...eligibleActivation, [field]: field.endsWith('_status') ? 'pending' : false }] }) },
      { vendorProfileId: 71, userId: 11 });
    assert.equal(denied.eligible, false, `${field} must fail closed`);
  }
  assert.equal((await access.loadVendorOperationAccess({ query: async () => ({ rows: [{ ...eligibleActivation, catalogue_access: false }] }) },
    { vendorProfileId: 71, userId: 11 })).eligible, true, 'catalogue closure must not prevent servicing already-placed orders');
  assert.equal((await access.loadVendorOperationAccess(db, { vendorProfileId: 0, userId: 11 })).eligible, false);
});

test('mutating Vendor authorization locks account, capability, latest application, business and KYC rows in the caller transaction', async () => {
  const calls = [];
  const db = { async query(sql, values) {
    calls.push({ sql: String(sql), values });
    return { rows: String(sql).includes('FROM vendor_profiles vp') ? [eligibleActivation] : [] };
  } };
  const result = await access.loadVendorOperationAccess(db, { vendorProfileId: 71, userId: 11, lock: true });
  assert.equal(result.eligible, true);
  assert.equal(calls.length, 6);
  assert.ok(calls.slice(0, 5).every(x => /FOR SHARE/.test(x.sql)));
  assert.deepEqual(calls.at(-1).values, [71, 11]);
});

test('pending, suspended, unverified and revoked Vendor operation states all fail closed', async () => {
  const deniedStates = [
    ['pending application', { application_status: 'pending' }],
    ['suspended Vendor profile', { profile_status: 'suspended' }],
    ['suspended business', { business_status: 'suspended' }],
    ['revoked Vendor role', { capability_active: false }],
    ['unverified documents', { documents_verified: false }],
  ];
  for (const [label, change] of deniedStates) {
    const result = await access.loadVendorOperationAccess({
      query: async () => ({ rows: [{ ...eligibleActivation, ...change }] }),
    }, { vendorProfileId: 71, userId: 11 });
    assert.equal(result.eligible, false, label);
  }
});

test('TEST COD is eligible only as an amount-bound pending COD attempt in exact test mode', () => {
  const cod = { payment_method: 'COD', payment_status: 'PENDING', confirmation_state: 'CONFIRMED_COD', test_cod_attempt_verified: true };
  assert.equal(access.isTestCarrierEligibleOrder(cod, { testMode: true }), true);
  assert.equal(access.isVendorFulfillmentConfirmed(cod, { testMode: true }), true);
  assert.equal(access.isTestCarrierEligibleOrder(cod, { testMode: false }), false);
  assert.equal(access.isTestCarrierEligibleOrder({ ...cod, test_cod_attempt_verified: false }, { testMode: true }), false);
  assert.equal(access.isTestCarrierEligibleOrder({ ...cod, payment_status: 'PAID' }, { testMode: true }), false);
  assert.equal(cod.payment_status, 'PENDING', 'the policy must not convert COD confirmation into collected cash');
});

test('online TEST order requires a matching simulator attempt; live paid state is not accepted by test carrier', () => {
  const online = { payment_method: 'UPI', payment_status: 'SIMULATED', confirmation_state: 'CONFIRMED_SIMULATED', test_payment_attempt_verified: true };
  assert.equal(access.isTestCarrierEligibleOrder(online, { testMode: true }), true);
  assert.equal(access.isTestCarrierEligibleOrder({ ...online, test_payment_attempt_verified: false }, { testMode: true }), false);
  assert.equal(access.isTestCarrierEligibleOrder({ payment_method: 'UPI', payment_status: 'PAID', confirmation_state: 'CONFIRMED_PAID' }, { testMode: true }), false);
  assert.match(access.TEST_COD_ATTEMPT_VERIFIED_SQL, /latest\.attempt_no DESC,latest\.created_at DESC/);
  assert.match(access.TEST_COD_ATTEMPT_VERIFIED_SQL, /a\.customer_user_id=o\.user_id/);
  assert.match(access.TEST_COD_ATTEMPT_VERIFIED_SQL, /a\.expected_amount=o\.grand_total AND t\.amount=o\.grand_total/);
  assert.match(access.TEST_ONLINE_ATTEMPT_VERIFIED_SQL, /a\.provider='HOWDI_TEST_SIMULATOR'/);
  assert.match(access.TEST_ONLINE_ATTEMPT_VERIFIED_SQL, /t\.status='PENDING'/);
});

test('server-issued capabilities require valid payment/order state and exact item state', () => {
  const order = { order_status: 'PLACED', payment_method: 'COD', payment_status: 'PENDING', confirmation_state: 'CONFIRMED_COD', test_cod_attempt_verified: true };
  assert.deepEqual(access.vendorOrderCapabilities(order, [{ status: 'NEW' }], { testMode: true }), { can_accept: true, can_pack: false });
  assert.deepEqual(access.vendorOrderCapabilities(order, [{ status: 'ACCEPTED' }], { testMode: true }), { can_accept: false, can_pack: true });
  assert.deepEqual(access.vendorOrderCapabilities(order, [{ status: 'PACKED' }], { testMode: true }), { can_accept: false, can_pack: false });
  assert.deepEqual(access.vendorOrderCapabilities({ ...order, test_cod_attempt_verified: false }, [{ status: 'NEW' }], { testMode: true }), { can_accept: false, can_pack: false });
  assert.deepEqual(access.vendorOrderCapabilities({ ...order, order_status: 'CANCELLED' }, [{ status: 'NEW' }], { testMode: true }), { can_accept: false, can_pack: false });
  assert.deepEqual(access.vendorOrderCapabilities({ ...order, order_status: 'UNKNOWN' }, [{ status: 'NEW' }], { testMode: true }), { can_accept: false, can_pack: false });
});

test('vendor status transitions are forward-only, idempotent on replay, and prevent unsafe delivery/cancellation', () => {
  const order = { order_status: 'PLACED', payment_method: 'COD', payment_status: 'PENDING', confirmation_state: 'CONFIRMED_COD', test_cod_attempt_verified: true };
  assert.deepEqual(access.transitionDecision(order, [{ status: 'NEW' }], 'ACCEPTED', { testMode: true }), { ok: true, idempotent: false });
  assert.deepEqual(access.transitionDecision(order, [{ status: 'ACCEPTED' }], 'ACCEPTED', { testMode: true }), { ok: true, idempotent: true });
  assert.equal(access.transitionDecision(order, [{ status: 'NEW' }], 'PACKED', { testMode: true }).code, 'ORDER_ACTION_NOT_ALLOWED');
  assert.equal(access.transitionDecision({ ...order, test_cod_attempt_verified: false }, [{ status: 'NEW' }], 'ACCEPTED', { testMode: true }).code, 'ORDER_PAYMENT_NOT_CONFIRMED');
  assert.equal(access.transitionDecision(order, [{ status: 'PACKED' }], 'ACCEPTED', { testMode: true }).code, 'ORDER_ACTION_NOT_ALLOWED');
  assert.equal(access.transitionDecision(order, [{ status: 'SHIPPED' }], 'CANCELLED', { testMode: true }).code, 'ORDER_STATE_CONFLICT');
  assert.equal(access.transitionDecision(order, [{ status: 'DELIVERED' }], 'SHIPPED', { testMode: true }).code, 'ORDER_STATE_CONFLICT');
  const unconfirmed = access.transitionDecision({
    order_status: 'PLACED', payment_method: 'UPI', payment_status: 'PENDING', confirmation_state: 'PENDING',
  }, [{ status: 'NEW' }], 'ACCEPTED');
  assert.equal(unconfirmed.code, 'ORDER_PAYMENT_NOT_CONFIRMED');
  assert.equal(unconfirmed.message, 'The order cannot enter vendor fulfilment before payment or COD confirmation.');
});

test('Vendor cannot cancel a settled or refund-in-flight order outside the cancellation/refund workflow', () => {
  for (const payment_status of ['PAID', 'PARTIALLY_REFUNDED', 'REFUND_PENDING', 'REFUNDED']) {
    const result = access.transitionDecision({
      order_status: 'PROCESSING', payment_method: 'UPI', payment_status, confirmation_state: 'CONFIRMED_PAID',
    }, [{ status: 'ACCEPTED' }], 'CANCELLED');
    assert.equal(result.ok, false, `${payment_status} cancellation must be refused`);
    assert.equal(result.code, 'PAID_ORDER_REQUIRES_REFUND_WORKFLOW', `${payment_status} uses the shared cancellation contract`);
    assert.match(result.message, /cancellation\/refund workflow/i);
  }
});

test('Vendor cancellation still permits confirmed COD because confirmation does not claim cash collection', () => {
  const cod = { order_status: 'PROCESSING', payment_method: 'COD', payment_status: 'COD_CONFIRMED', confirmation_state: 'CONFIRMED_COD' };
  assert.deepEqual(access.transitionDecision(cod, [{ status: 'ACCEPTED' }], 'CANCELLED'), { ok: true, idempotent: false });
  const testCod = { ...cod, payment_status: 'PENDING', test_cod_attempt_verified: true };
  assert.deepEqual(access.transitionDecision(testCod, [{ status: 'ACCEPTED' }], 'CANCELLED', { testMode: true }), { ok: true, idempotent: false });
});

test('settled-payment guard takes precedence over a replayed cancellation; unpaid replay stays idempotent', () => {
  for (const payment_status of ['PAID', 'PARTIALLY_REFUNDED', 'REFUND_PENDING', 'REFUNDED']) {
    const result = access.transitionDecision({
      order_status: 'CANCELLED', payment_method: 'UPI', payment_status, confirmation_state: 'CONFIRMED_PAID',
    }, [{ status: 'CANCELLED' }], 'CANCELLED');
    assert.equal(result.ok, false, `${payment_status} cancellation replay must be refused`);
    assert.equal(result.code, 'PAID_ORDER_REQUIRES_REFUND_WORKFLOW');
  }
  const unpaid = access.transitionDecision({
    order_status: 'CANCELLED', payment_method: 'COD', payment_status: 'COD_CONFIRMED', confirmation_state: 'CONFIRMED_COD',
  }, [{ status: 'CANCELLED' }], 'CANCELLED');
  assert.deepEqual(unpaid, { ok: true, idempotent: true });
});

test('sensitive Vendor routes use server authorization and expose action grants only on the session-owned queue', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const vendorReturns = source.slice(source.indexOf('const vendorReturnsMatch='), source.indexOf('// HOWDI V13 — VENDOR ORDER QUEUE'));
  const vendorReturnsCreate = vendorReturns.slice(vendorReturns.indexOf('const createVendorReturnMatch='));
  const queue = source.slice(source.indexOf('if(req.method==="GET" && pathname==="/api/vendor/orders")'), source.indexOf('const vendorTestCarrierEventMatch='));
  const carrier = source.slice(source.indexOf('const vendorTestCarrierEventMatch='), source.indexOf('const vendorOrderStatusMatch='));
  const status = source.slice(source.indexOf('const vendorOrderStatusMatch='), source.indexOf('if(req.method==="GET" && pathname==="/api/vendor/products")'));
  for (const block of [vendorReturns, queue, carrier, status]) assert.match(block, /loadVendorOperationAccess/);
  assert.match(vendorReturns, /WHERE r\.vendor_profile_id=\$1/);
  assert.match(vendorReturnsCreate, /loadVendorOperationAccess\(client,\{vendorProfileId:vendor\.id,userId:user\.id,lock:true\}\)/);
  assert.match(vendorReturnsCreate, /FROM order_items WHERE order_id=\$1 AND vendor_profile_id=\$2 ORDER BY id FOR UPDATE/);
  assert.match(vendorReturnsCreate, /FOR UPDATE OF o/);
  assert.ok(vendorReturnsCreate.indexOf('loadVendorOperationAccess') < vendorReturnsCreate.indexOf('INSERT INTO order_returns'), 'return creation checks active capability before writing');
  assert.ok(vendorReturnsCreate.indexOf('FOR UPDATE OF o') < vendorReturnsCreate.indexOf('INSERT INTO order_returns'), 'return creation locks the owned order before writing');
  assert.match(queue, /vendorOrderCapabilities[\s\S]*can_accept|vendorOrderCapabilities/);
  assert.match(queue, /o\.confirmation_state/);
  assert.match(carrier, /oi\.vendor_profile_id=\$2/);
  assert.match(status, /oi\.vendor_profile_id=\$2/);
  assert.match(status, /vendorOrderStatusBoundary\.handleTransition/);
  assert.match(status, /EVIDENCE_REQUIRED/);
  assert.match(status, /if\(boundary\.handled\)return boundary\.response/);
  assert.ok(status.indexOf('vendorOrderStatusBoundary.handleTransition') < status.indexOf('UPDATE order_items'), 'refused transitions must exit before item writes');
  assert.doesNotMatch(status, /status:"success"[^\n]*status:requested/);
  assert.match(status, /fulfillmentStatus:requested/);
});
