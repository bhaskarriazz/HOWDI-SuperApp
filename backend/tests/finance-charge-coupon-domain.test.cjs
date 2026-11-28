'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createAdminAuthz, CATALOG, TEMPLATES, NONMONEY } = require('../admin-authz.cjs');
const d = require('../finance-charge-coupon-domain.cjs');

const NOW = '2026-11-28T02:00:00.000Z';
function charge(overrides = {}) {
  return {
    name: 'Platform service fee', code: 'PLATFORM_SERVICE', category: 'PLATFORM_SERVICE_FEE', calculationMethod: 'PERCENTAGE', rateBps: 500,
    currency: 'INR', calculationBasis: 'SERVICE_SUBTOTAL', scope: { countryCode: 'IN', verticals: ['SHOP'], partnerRefs: ['VENDOR-001'] },
    chargeBearer: 'PLATFORM', taxStatus: 'PROFILE_REQUIRED', effectiveFrom: '2026-11-29T00:00:00.000Z', effectiveTo: null, version: 1,
    ...overrides,
  };
}
function coupon(overrides = {}) {
  return {
    code: 'FALL25', name: 'Preview promotion', currency: 'INR', discount: { type: 'PERCENTAGE', rateBps: 1500, maximumDiscountPaise: 120 },
    funding: { kind: 'HOWDI' },
    eligibility: { customerType: 'NEW', firstQualifyingOrder: true, membershipPlans: ['HOWDI_PLUS'], segmentRefs: ['SEGMENT-NEW'],
      verticals: ['SHOP'], serviceRefs: [], productRefs: ['PRODUCT-001'], categoryRefs: ['CATEGORY-001'], partnerRefs: ['VENDOR-001'],
      campaignRefs: ['CAMPAIGN-001'], location: { countryCode: 'IN', stateRefs: ['STATE-TS'], cityRefs: [] }, paymentMethods: ['UPI'],
      minimumOrderPaise: 500, excludedServiceRefs: [], excludedProductRefs: [], institutionFeeOnly: false },
    limits: { totalRedemptions: 100, perCustomer: 1, perOrder: 1, budgetPaise: 5000 },
    stacking: { allowed: false, groupRef: null, mutuallyExclusiveWith: [] },
    startsAt: '2026-11-28T03:00:00.000Z', endsAt: '2026-12-31T23:59:59.000Z', timezone: 'Asia/Kolkata', version: 1,
    status: 'DRAFT', approvalState: 'PENDING', scopeRef: 'SCOPE-01', ...overrides,
  };
}
function verifiedContext(overrides = {}) {
  return {
    source: 'SERVER_VERIFIED_COUPON_CONTEXT', usageSource: 'SERVER_COUPON_USAGE_SNAPSHOT', couponRef: 'COUPON-01', at: '2026-11-28T03:30:00.000Z', currency: 'INR',
    customer: { source: 'SERVER_CUSTOMER_RECORD', publicRef: 'USER-A', status: 'ACTIVE', customerType: 'NEW', firstQualifyingOrder: true,
      membershipPlan: 'HOWDI_PLUS', segmentRefs: ['SEGMENT-NEW'] },
    transaction: { source: 'SERVER_ORDER_CONTEXT', publicRef: 'ORDER-A', ownerPublicRef: 'USER-A', status: 'UNPAID', currency: 'INR', vertical: 'SHOP',
      paymentMethod: 'UPI', campaignRef: 'CAMPAIGN-001', productType: 'PRODUCT_ORDER', location: { countryCode: 'IN', stateRef: 'STATE-TS' },
      components: [
        { componentType: 'PRODUCT', productRef: 'PRODUCT-001', categoryRef: 'CATEGORY-001', partnerRef: 'VENDOR-001', amountPaise: 1000 },
        { componentType: 'STATUTORY_TAX', amountPaise: 180 },
        { componentType: 'GATEWAY_PROCESSING', amountPaise: 20 },
        { componentType: 'PARTNER_EARNING', amountPaise: 700 },
        { componentType: 'BOOKING_FEE', chargeCode: 'BOOKING_FEE', partnerRef: 'VENDOR-001', amountPaise: 40 },
      ] },
    usage: { source: 'SERVER_COUPON_USAGE_SNAPSHOT', customerPublicRef: 'USER-A', orderPublicRef: 'ORDER-A', totalCount: 2, customerCount: 0, orderCount: 0, spentBudgetPaise: 100, reservedBudgetPaise: 0 },
    fundingAuthority: { source: 'SERVER_FINANCE_FUNDING_AUTHORITY', verified: true, kind: 'HOWDI' },
    appliedCoupons: [], ...overrides,
  };
}
function code(expected, fn) { assert.throws(fn, error => error?.code === expected); }
const staffSessions = {
  maker: { auth_method: 'staff', staff_id: 11, id: 'session-maker', mfa_verified_at: new Date().toISOString(), grants: ['finance.pricing.draft', 'finance.coupon.read', 'finance.coupon.create', 'finance.coupon.edit', 'finance.coupon.review'] },
  reviewer: { auth_method: 'staff', staff_id: 12, id: 'session-reviewer', mfa_verified_at: new Date().toISOString(), grants: ['finance.pricing.review', 'finance.coupon.review', 'finance.coupon.approve'] },
  approver: { auth_method: 'staff', staff_id: 13, id: 'session-approver', mfa_verified_at: new Date().toISOString(), grants: ['finance.pricing.approve', 'finance.coupon.approve'] },
  pauser: { auth_method: 'staff', staff_id: 14, id: 'session-pauser', mfa_verified_at: new Date().toISOString(), grants: ['finance.coupon.pause'] },
};
function authService({ mfa = true, grants = true, grantReason = 'GLOBAL_GRANT', resolve } = {}) {
  return d.createFinanceAuthorizationService({
    resolveStaffSession: async ref => resolve ? resolve(ref) : staffSessions[ref],
    authorizeStaff: async (s, action, scope) => ({ allowed: grants && scope.organizationId === null && s.grants?.includes(action), reason: grantReason }),
    verifyFreshMfa: async () => mfa,
  });
}
async function previewCoupon(validatedCoupon, context) {
  const service = d.createCouponPreviewService({
    resolveStaffSession: async ref => staffSessions[ref],
    authorizeStaff: async (s, action, scope) => ({ allowed: scope.organizationId === null && s.grants?.includes(action), reason: 'GLOBAL_GRANT' }),
    verifyFreshMfa: async () => true,
    loadCouponSnapshot: async ({ couponRef }) => ({ source: 'SERVER_COUPON_DRAFT_SNAPSHOT', coupon: validatedCoupon, couponRef }),
    loadServerEvaluationContext: async () => context,
  });
  return (await service.simulate({ sessionReference: 'maker', couponRef: 'COUPON-01', orderRef: 'ORDER-A' })).preview;
}

test('charge drafts validate fixed, percentage and contiguous tiers with safe paise rounding', () => {
  const p = d.validateChargePolicyDraft(charge(), { now: NOW });
  assert.equal(p.policy.status, 'DRAFT'); assert.equal(p.activationEligible, false);
  const preview = d.previewChargePolicy(p, 10000);
  assert.equal(preview.componentPaise, 500); assert.equal(preview.finalTotalPaise, null); assert.equal(preview.payable, false);
  const halfUp = d.validateChargePolicyDraft(charge({ rateBps: 5000 }), { now: NOW });
  assert.equal(d.previewChargePolicy(halfUp, 1).componentPaise, 1);
  const tiered = d.validateChargePolicyDraft(charge({ calculationMethod: 'TIERED', rateBps: undefined, tiers: [
    { fromPaise: 0, toPaiseExclusive: 1000, rateBps: 100 }, { fromPaise: 1000, toPaiseExclusive: null, fixedPaise: 20 },
  ] }), { now: NOW });
  assert.equal(d.previewChargePolicy(tiered, 1000).componentPaise, 20);
  code('TIER_GAP_OR_OVERLAP', () => d.validateChargePolicyDraft(charge({ calculationMethod: 'TIERED', rateBps: undefined, tiers: [
    { fromPaise: 0, toPaiseExclusive: 100, fixedPaise: 1 }, { fromPaise: 101, toPaiseExclusive: null, fixedPaise: 1 },
  ] }), { now: NOW }));
});

test('charge policies fail closed for tax/provider authority and refuse unvalidated input', () => {
  const tax = d.validateChargePolicyDraft(charge({ category: 'STATUTORY_TAX', taxStatus: 'REFERENCE_UNVERIFIED', legalReference: 'LEGAL-REF-1' }), { now: NOW });
  assert.equal(tax.activationEligible, false); assert.ok(tax.blockers.includes('LEGAL_TAX_PROFILE_REQUIRED'));
  assert.equal(d.previewChargePolicy(tax, 1000).componentPaise, null);
  const gateway = d.validateChargePolicyDraft(charge({ category: 'GATEWAY_PROCESSING', providerReference: 'PROVIDER-1', taxStatus: 'PROFILE_REQUIRED' }), { now: NOW });
  assert.ok(gateway.blockers.includes('PROVIDER_REFERENCE_UNVERIFIED'));
  assert.equal(d.previewChargePolicy(gateway, 1000).previewStatus, 'PROVIDER_REFERENCE_UNVERIFIED');
  code('VALIDATED_DRAFT_POLICY_REQUIRED', () => d.previewChargePolicy({ policy: charge() }, 100));
  code('CHARGE_CODE_CONFLICT', () => d.validateChargePolicyDraft(charge(), { now: NOW, reservedCodes: ['platform_service'] }));
  code('UNSUPPORTED_CURRENCY_MINOR_UNIT', () => d.validateChargePolicyDraft(charge({ currency: 'USD' }), { now: NOW }));
});

test('charge validation preserves explicit merchant and settlement ownership', () => {
  code('CHARGE_OWNERSHIP_REQUIRED', () => d.validateChargePolicyDraft(charge({ chargeBearer: 'MERCHANT' }), { now: NOW }));
  const p = d.validateChargePolicyDraft(charge({ chargeBearer: 'MERCHANT', merchantRef: 'MERCHANT-01', settlementOwnerRef: 'SCHOOL-01' }), { now: NOW });
  const view = d.previewChargePolicy(p, 1000);
  assert.equal(view.settlementOwnerRef, 'SCHOOL-01'); assert.equal(view.chargeBearer, 'MERCHANT'); assert.equal(view.finalTotalPaise, null);
});

test('coupon drafts enforce allowed memberships, funding, dates, limits and safe fee-waiver codes', () => {
  const v = d.validateCouponDraft(coupon(), { now: NOW, reservedCodes: ['OTHER'] });
  assert.equal(v.coupon.status, 'DRAFT'); assert.equal(v.activationEligible, false);
  code('INVALID_MEMBERSHIP_PLAN', () => d.validateCouponDraft(coupon({ eligibility: { ...coupon().eligibility, membershipPlans: ['PRIME'] } }), { now: NOW }));
  code('FUNDING_REFERENCE_REQUIRED', () => d.validateCouponDraft(coupon({ funding: { kind: 'VENDOR' } }), { now: NOW }));
  code('INVALID_TIMEZONE', () => d.validateCouponDraft(coupon({ timezone: 'Mars/Olympus' }), { now: NOW }));
  code('UNSUPPORTED_CURRENCY_MINOR_UNIT', () => d.validateCouponDraft(coupon({ currency: 'USD' }), { now: NOW }));
  code('FORBIDDEN_FEE_WAIVER', () => d.validateCouponDraft(coupon({ discount: { type: 'FEE_WAIVER', waivableChargeCodes: ['GATEWAY_PROCESSING'] } }), { now: NOW }));
  code('COUPON_CODE_CONFLICT', () => d.validateCouponDraft(coupon(), { now: NOW, reservedCodes: ['fall25'] }));
  code('COUPON_CODE_COLLISION_RETRY_REQUIRED', () => d.generateCouponCodes({ count: 3, randomBytes: n => Buffer.alloc(n, 1) }));
  let randomByte = 0;
  const batch = d.generateCouponCodes({ count: 3, randomBytes: n => Buffer.alloc(n, ++randomByte) });
  assert.equal(batch.length, 3); assert.equal(new Set(batch).size, 3);
});

test('coupon eligibility is server-context-bound and never discounts tax, gateway or partner payout', async () => {
  const c = d.validateCouponDraft(coupon(), { now: NOW }).coupon;
  const result = await previewCoupon(c, verifiedContext());
  assert.equal(result.previewEligible, true); assert.equal(result.discountPaise, 120); assert.equal(result.eligibleBasisPaise, 1000);
  assert.equal(result.redemptionAllowed, false); assert.equal(result.finalTotalPaise, null); assert.equal(result.payable, false);
  assert.equal((await previewCoupon(c, verifiedContext({ transaction: { ...verifiedContext().transaction, ownerPublicRef: 'USER-B' } }))).reasonCode, 'ORDER_CONTEXT_NOT_VERIFIED');
  assert.equal((await previewCoupon(c, verifiedContext({ customer: { ...verifiedContext().customer, membershipPlan: 'HOWDI_MEMBER' } }))).reasonCode, 'MEMBERSHIP_INELIGIBLE');
  assert.equal((await previewCoupon(c, verifiedContext({ usage: { ...verifiedContext().usage, spentBudgetPaise: 5000 } }))).reasonCode, 'CAMPAIGN_BUDGET_EXHAUSTED');
  assert.equal((await previewCoupon(c, verifiedContext({ usage: { ...verifiedContext().usage, spentBudgetPaise: 4950 } }))).reasonCode, 'CAMPAIGN_BUDGET_INSUFFICIENT');
  assert.equal((await previewCoupon(c, verifiedContext({ fundingAuthority: { source: 'CLIENT', verified: true, kind: 'HOWDI' } }))).reasonCode, 'COUPON_FUNDING_NOT_VERIFIED');
  assert.equal((await previewCoupon(c, verifiedContext({ appliedCoupons: [{ couponRef: 'COUPON-X' }] }))).reasonCode, 'COUPON_STACK_NOT_ALLOWED');
  assert.equal((await previewCoupon(c, verifiedContext({ at: '2027-01-01T00:00:00.000Z' }))).reasonCode, 'COUPON_EXPIRED');
  const fixed = d.validateCouponDraft(coupon({ code: 'FIXED25', discount: { type: 'FIXED', valuePaise: 2000, maximumDiscountPaise: null } }), { now: NOW }).coupon;
  const capped = await previewCoupon(fixed, verifiedContext());
  assert.equal(capped.discountPaise, 1000); assert.ok(capped.capReasons.includes('ELIGIBLE_COMPONENT_CAP'));
  code('SERVER_COUPON_CONTEXT_REQUIRED', () => d.evaluateCouponPreview({ coupon: c, context: verifiedContext() }));
  code('VALIDATED_DRAFT_COUPON_REQUIRED', () => d.evaluateCouponPreview({ coupon: { ...c }, context: verifiedContext() }));
});

test('fee waiver targets only approved platform/booking/convenience fee components', async () => {
  const v = d.validateCouponDraft(coupon({ discount: { type: 'FEE_WAIVER', waivableChargeCodes: ['BOOKING_FEE'] } }), { now: NOW }).coupon;
  const r = await previewCoupon(v, verifiedContext());
  assert.equal(r.discountPaise, 40); assert.equal(r.eligibleBasisPaise, 40);
});

test('institution fee preview requires authoritative issued obligation, ownership and discount authority', async () => {
  const c = d.validateCouponDraft(coupon({ eligibility: { ...coupon().eligibility, institutionFeeOnly: true } }), { now: NOW }).coupon;
  const txn = { ...verifiedContext().transaction, productType: 'INSTITUTION_FEE_OBLIGATION' };
  assert.equal((await previewCoupon(c, verifiedContext({ transaction: txn }))).reasonCode, 'INSTITUTION_DISCOUNT_AUTHORITY_REQUIRED');
  const approved = { source: 'SERVER_INSTITUTION_AUTHORITY', verified: true, issuedObligation: true, settlementOwnerMatches: true, discountAuthorityGranted: true };
  assert.equal((await previewCoupon(c, verifiedContext({ transaction: txn, institutionDiscountAuthority: approved }))).previewEligible, true);
});

test('idempotency fingerprints are stable and detect conflicting key reuse without claiming persistence', () => {
  const a = d.buildIdempotencyFingerprints({ action: 'finance.coupon.create', actorPublicRef: 'STAFF-01', idempotencyKey: 'request-key-000001', payload: { amount: 5, code: 'A' } });
  const b = d.buildIdempotencyFingerprints({ action: 'finance.coupon.create', actorPublicRef: 'STAFF-01', idempotencyKey: 'request-key-000001', payload: { code: 'A', amount: 5 } });
  const changed = d.buildIdempotencyFingerprints({ action: 'finance.coupon.create', actorPublicRef: 'STAFF-01', idempotencyKey: 'request-key-000001', payload: { code: 'B', amount: 5 } });
  assert.equal(a.commandKey, b.commandKey); assert.equal(a.payloadHash, b.payloadHash); assert.equal(a.atomicEnforcementRequired, true);
  assert.equal(d.compareIdempotencyReplay(a, b).result, 'REPLAY');
  assert.equal(d.compareIdempotencyReplay(a, changed).code, 'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD');
});

test('version conflicts fail and approved/applied policy is copied into a future immutable version', () => {
  const current = { publicRef: 'POLICY-01', version: 2, status: 'ACTIVE', appliedAt: NOW };
  code('VERSION_CONFLICT', () => d.nextChargePolicyVersion(current, 1, charge(), { now: NOW }));
  const next = d.nextChargePolicyVersion(current, 2, charge(), { now: NOW });
  assert.equal(next.policy.version, 3); assert.equal(next.policy.publicRef, 'POLICY-01'); assert.equal(next.policy.status, 'DRAFT');
  assert.equal(next.oldVersionImmutable, true); assert.equal(next.retroactiveMutation, false);
  code('RETROACTIVE_EFFECTIVE_DATE', () => d.nextChargePolicyVersion(current, 2, charge({ effectiveFrom: '2026-11-27T00:00:00.000Z' }), { now: NOW }));
});

test('staff actions are default-deny, global-only and not added to role templates', async () => {
  const actions = Object.values(d.FINANCE_ACTIONS).flatMap(x => Object.values(x));
  for (const action of actions) {
    assert.equal(CATALOG[action].risk, 'sensitive'); assert.equal(CATALOG[action].global_only, true);
    assert.equal(NONMONEY.includes(action), false);
    for (const name of ['super_admin', 'operations', 'finance', 'reviewer', 'support']) assert.equal(TEMPLATES[name].actions.includes(action), false);
  }
  const authz = createAdminAuthz({ pool: { query: async () => ({ rows: [] }) }, env: { HOWDI_ADMIN_REQUIRE_STAFF: '1' } });
  const namedStaff = { auth_method: 'staff', staff_id: 99, id: 'no-grant-session' };
  for (const action of actions) {
    assert.deepEqual(await authz.can(namedStaff, action), { allowed: false, reason: 'NO_GRANT' });
    assert.deepEqual(await authz.can(namedStaff, action, { organizationId: 22 }), { allowed: false, reason: 'GLOBAL_ONLY' });
  }
  const noGrant = authService({ grants: false });
  await assert.rejects(noGrant.authorize('maker', 'finance.coupon.create'), e => e.code === 'PLATFORM_FINANCE_GRANT_REQUIRED');
  const mfaDenied = authService({ mfa: false });
  await assert.rejects(mfaDenied.authorize('maker', 'finance.coupon.create'), e => e.code === 'FRESH_MFA_REQUIRED');
  const staleMfa = d.createFinanceAuthorizationService({
    resolveStaffSession: async () => ({ ...staffSessions.maker, mfa_verified_at: new Date(Date.now() - 6 * 60 * 1000).toISOString() }),
    authorizeStaff: async () => ({ allowed: true, reason: 'GLOBAL_GRANT' }), verifyFreshMfa: async () => true,
  });
  await assert.rejects(staleMfa.authorize('maker', 'finance.coupon.create'), e => e.code === 'FRESH_MFA_REQUIRED');
  const orgOnly = d.createFinanceAuthorizationService({
    resolveStaffSession: async () => staffSessions.maker,
    authorizeStaff: async () => ({ allowed: true, reason: 'ORG_GRANT' }), verifyFreshMfa: async () => true,
  });
  await assert.rejects(orgOnly.authorize('maker', 'finance.coupon.create'), e => e.code === 'PLATFORM_FINANCE_GRANT_REQUIRED');
  let calls = 0;
  const stale = authService({ resolve: async () => (++calls === 1 ? staffSessions.maker : { ...staffSessions.maker, id: 'changed-session' }) });
  await assert.rejects(stale.authorize('maker', 'finance.coupon.create'), e => e.code === 'STALE_STAFF_BOUNDARY');
});

test('review and approval require fresh distinct maker, reviewer and approver; approval remains inactive', async () => {
  const auth = authService();
  const maker = await auth.authorize('maker', 'finance.coupon.create');
  const reviewer = await auth.authorize('reviewer', 'finance.coupon.review');
  const approver = await auth.authorize('approver', 'finance.coupon.approve');
  const couponDraft = d.validateCouponDraft(coupon(), { now: NOW }).coupon;
  const workflow = d.startFinanceReview({ kind: 'coupon', publicRef: 'COUPON-01', version: 1, payload: couponDraft, actor: maker });
  assert.equal(Object.hasOwn(workflow, 'maker'), false); assert.equal(Object.hasOwn(workflow, 'staffId'), false);
  code('AUTHORIZED_FINANCE_ACTOR_REQUIRED', () => d.startFinanceReview({ kind: 'coupon', publicRef: 'COUPON-01', version: 1, payload: couponDraft, actor: maker }));
  code('AUTHORIZED_FINANCE_ACTOR_REQUIRED', () => d.startFinanceReview({ kind: 'coupon', publicRef: 'COUPON-01', version: 1, payload: {}, actor: {} }));
  const sameMakerReviewAction = await auth.authorize('maker', 'finance.coupon.review');
  code('MAKER_CANNOT_REVIEW', () => d.reviewFinanceDraft(workflow, sameMakerReviewAction, 'PASS_TO_APPROVER'));
  const reviewed = d.reviewFinanceDraft(workflow, reviewer, 'PASS_TO_APPROVER');
  const sameReviewerApprovalAction = await auth.authorize('reviewer', 'finance.coupon.approve');
  code('MAKER_CHECKER_APPROVER_MUST_DIFFER', () => d.approveFinanceDraft(reviewed, sameReviewerApprovalAction, 'APPROVE_INACTIVE'));
  const approved = d.approveFinanceDraft(reviewed, approver, 'APPROVE_INACTIVE');
  assert.equal(approved.status, 'APPROVED_INACTIVE'); assert.equal(approved.activationState, 'INACTIVE');
  const reviewerForChanges = await auth.authorize('reviewer', 'finance.coupon.review');
  const changes = d.reviewFinanceDraft(workflow, reviewerForChanges, 'REQUEST_CHANGES', 'Please provide a verified campaign scope');
  const makerAgain = await auth.authorize('maker', 'finance.coupon.edit');
  const resent = d.resubmitFinanceDraft(changes, makerAgain, { ...couponDraft, code: 'FALL26' }, { now: NOW });
  assert.equal(resent.workflow.version, 2); assert.equal(resent.workflow.supersedesVersion, 1); assert.equal(resent.workflow.status, 'SUBMITTED_FOR_REVIEW');
});

test('coupon pause is a recorded inactive intent only and cannot be forged from a public DTO', async () => {
  const auth = authService();
  const maker = await auth.authorize('maker', 'finance.coupon.create');
  const reviewer = await auth.authorize('reviewer', 'finance.coupon.review');
  const approver = await auth.authorize('approver', 'finance.coupon.approve');
  const pauser = await auth.authorize('pauser', 'finance.coupon.pause');
  const couponDraft = d.validateCouponDraft(coupon({ code: 'FALL26' }), { now: NOW }).coupon;
  const proposed = d.startFinanceReview({ kind: 'coupon', publicRef: 'COUPON-02', version: 1, payload: couponDraft, actor: maker });
  const reviewed = d.reviewFinanceDraft(proposed, reviewer, 'PASS_TO_APPROVER');
  const approved = d.approveFinanceDraft(reviewed, approver, 'APPROVE_INACTIVE');
  assert.equal(d.pauseCouponDraft(approved, pauser).status, 'PAUSED_INACTIVE');
  const pauserAgain = await auth.authorize('pauser', 'finance.coupon.pause');
  code('WORKFLOW_SOURCE_REQUIRED', () => d.pauseCouponDraft({ ...approved }, pauserAgain));
});

test('coupon vertical taxonomy accepts F07 canonical mappings and rejects unknown transaction verticals', async () => {
  assert.deepEqual(d.COUPON_VERTICALS, ['SHOP', 'WORK', 'MOVE', 'LEARN', 'ORGANISATION', 'CONNECT', 'SPARK', 'STUDIO', 'BOOST']);
  const invalid = coupon({ eligibility: { ...coupon().eligibility, verticals: ['UNMAPPED_VERTICAL'] } });
  code('INVALID_VERTICAL', () => d.validateCouponDraft(invalid, { now: NOW }));
  const valid = d.validateCouponDraft(coupon(), { now: NOW }).coupon;
  const base = verifiedContext();
  const unsupported = await previewCoupon(valid, { ...base, transaction: { ...base.transaction, vertical: 'UNMAPPED_VERTICAL' } });
  assert.equal(unsupported.reasonCode, 'VERTICAL_INELIGIBLE');
});
