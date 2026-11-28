'use strict';

// FIN-CTRL-02 source-only domain. This module validates and previews proposals;
// it has no database/provider imports, routes, activation, redemption, or posting.
// Every preview is non-payable. Persistent atomicity and audit remain external gates.

const crypto = require('node:crypto');

const FINANCE_ACTIONS = Object.freeze({
  pricing: Object.freeze({ read: 'finance.pricing.read', draft: 'finance.pricing.draft', review: 'finance.pricing.review', approve: 'finance.pricing.approve' }),
  coupon: Object.freeze({ read: 'finance.coupon.read', create: 'finance.coupon.create', edit: 'finance.coupon.edit', review: 'finance.coupon.review', approve: 'finance.coupon.approve', pause: 'finance.coupon.pause' }),
});
const CHARGE_CATEGORIES = Object.freeze([
  'STATUTORY_TAX', 'GATEWAY_PROCESSING', 'THIRD_PARTY_COST', 'PLATFORM_COMMISSION',
  'PLATFORM_SERVICE_FEE', 'BOOKING_FEE', 'CONVENIENCE_FEE', 'PARTNER_COMMISSION',
  'CANCELLATION_FEE', 'RESCHEDULING_FEE', 'REFUND_FEE',
]);
const CALCULATION_METHODS = Object.freeze(['FIXED', 'PERCENTAGE', 'TIERED']);
const BEARERS = Object.freeze(['CUSTOMER', 'PARTNER', 'PLATFORM', 'MERCHANT']);
const TAX_STATUSES = Object.freeze(['NOT_CONFIGURED', 'PROFILE_REQUIRED', 'REFERENCE_UNVERIFIED', 'VERIFIED_REFERENCE']);
const COUPON_TYPES = Object.freeze(['FIXED', 'PERCENTAGE', 'FEE_WAIVER']);
const FUNDING_KINDS = Object.freeze(['HOWDI', 'VENDOR', 'ORGANISATION', 'CAMPAIGN_SPONSOR']);
const MEMBERSHIP_PLANS = Object.freeze(['HOWDI_MEMBER', 'HOWDI_PLUS', 'HOWDI_PREMIUM']);
// Canonical transaction verticals used by coupon eligibility. F07's more
// specific domain choices map to these values; product/service/partner refs
// remain separate filters for narrowing eligibility.
const COUPON_VERTICALS = Object.freeze(['SHOP', 'WORK', 'MOVE', 'LEARN', 'ORGANISATION', 'CONNECT', 'SPARK', 'STUDIO', 'BOOST']);
const WAIVABLE_FEE_CODES = new Set(['HOWDI_PLATFORM_SERVICE_FEE', 'BOOKING_FEE', 'CONVENIENCE_FEE']);
const FORBIDDEN_DISCOUNT_COMPONENTS = new Set([
  'STATUTORY_TAX', 'GATEWAY_PROCESSING', 'PROVIDER_TAX', 'PARTNER_EARNING', 'PARTNER_PAYOUT',
  'SETTLEMENT', 'REFUND', 'CHARGEBACK', 'REGULATED_FARE',
]);
const SAFE_COUPON_BASE_COMPONENTS = new Set(['PRODUCT', 'COURSE', 'SERVICE', 'BOOKING']);
const AUTHORIZED_ACTORS = new WeakMap();
const PRIVATE_WORKFLOW_ACTORS = new WeakMap();
const VALIDATED_CHARGES = new WeakSet();
const VALIDATED_COUPONS = new WeakSet();
const SERVER_COUPON_CONTEXTS = new WeakSet();
// Reuses the existing Admin staff step-up window from admin-staff.cjs.
const STAFF_STEP_UP_MS = 5 * 60 * 1000;

class FinanceDomainError extends Error {
  constructor(code, message = code) { super(message); this.name = 'FinanceDomainError'; this.code = code; }
}
function fail(code, message) { throw new FinanceDomainError(code, message); }
function check(condition, code, message) { if (!condition) fail(code, message); }
function plain(value) { return value !== null && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype; }
function exactKeys(value, allowed, code = 'UNKNOWN_FIELD') {
  check(plain(value), 'INVALID_OBJECT');
  for (const key of Object.keys(value)) if (!allowed.has(key)) fail(code, `Field ${key} is not accepted`);
}
function safeInt(value, code = 'INVALID_INTEGER', min = 0, max = Number.MAX_SAFE_INTEGER) {
  check(Number.isSafeInteger(value) && value >= min && value <= max, code);
  return value;
}
function boundedText(value, label, min = 1, max = 120) {
  check(typeof value === 'string' && value.trim().length >= min && value.trim().length <= max, `INVALID_${label}`);
  return value.trim();
}
function publicRef(value, label = 'REFERENCE') {
  check(typeof value === 'string' && /^[A-Za-z][A-Za-z0-9._:-]{2,119}$/.test(value) &&
    !/^\d+$/.test(value) && !/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(value), `INVALID_${label}`,
  `${label} must be a public opaque reference`);
  return value;
}
function isoInstant(value, label) {
  check(typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value) && Number.isFinite(Date.parse(value)), `INVALID_${label}`);
  return new Date(value).toISOString();
}
function validTimezone(value) {
  check(typeof value === 'string' && value.length <= 80, 'INVALID_TIMEZONE');
  try { new Intl.DateTimeFormat('en-US', { timeZone: value }).format(0); }
  catch { fail('INVALID_TIMEZONE'); }
  return value;
}
function stringList(value, label, max = 100) {
  check(Array.isArray(value) && value.length <= max, `INVALID_${label}`);
  const out = value.map(v => publicRef(v, label));
  check(new Set(out).size === out.length, `DUPLICATE_${label}`);
  return out.sort();
}
function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (!plain(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map(k => [k, stable(value[k])]));
}
function canonicalJson(value) { return JSON.stringify(stable(value)); }
function hash(value) { return crypto.createHash('sha256').update(value).digest('hex'); }
function minorRate(amountPaise, rateBps) {
  const n = (BigInt(amountPaise) * BigInt(rateBps) + 5000n) / 10000n;
  check(n <= BigInt(Number.MAX_SAFE_INTEGER), 'AMOUNT_OVERFLOW');
  return Number(n);
}
function boundAmount(amount, minimum, maximum) {
  let n = amount;
  if (minimum != null) n = Math.max(n, minimum);
  if (maximum != null) n = Math.min(n, maximum);
  return n;
}
function refAuthority(authorities, ref, kind) {
  return plain(authorities) && plain(authorities[kind]) && authorities[kind].verified === true &&
    authorities[kind].reference === ref;
}

const CHARGE_KEYS = new Set([
  'name', 'code', 'category', 'calculationMethod', 'fixedPaise', 'rateBps', 'tiers',
  'minimumPaise', 'maximumPaise', 'currency', 'calculationBasis', 'scope', 'chargeBearer',
  'merchantRef', 'settlementOwnerRef', 'taxStatus', 'legalReference', 'providerReference',
  'effectiveFrom', 'effectiveTo', 'version', 'notes',
]);
const CHARGE_BASES = new Set(['ORDER_SUBTOTAL', 'SERVICE_SUBTOTAL', 'PARTNER_GROSS', 'CUSTOMER_GROSS', 'PER_UNIT', 'PER_BOOKING', 'PER_HOUR', 'PER_DAY', 'PER_WEEK']);

function normalizeChargeScope(scope) {
  exactKeys(scope, new Set(['countryCode', 'stateRefs', 'cityRefs', 'verticals', 'serviceRefs', 'partnerRefs', 'productRefs']));
  check(typeof scope.countryCode === 'string' && /^[A-Z]{2}$/.test(scope.countryCode), 'INVALID_COUNTRY');
  return Object.freeze({
    countryCode: scope.countryCode,
    stateRefs: stringList(scope.stateRefs || [], 'STATE_REFERENCE'),
    cityRefs: stringList(scope.cityRefs || [], 'CITY_REFERENCE'),
    verticals: stringList(scope.verticals || [], 'VERTICAL'),
    serviceRefs: stringList(scope.serviceRefs || [], 'SERVICE_REFERENCE'),
    partnerRefs: stringList(scope.partnerRefs || [], 'PARTNER_REFERENCE'),
    productRefs: stringList(scope.productRefs || [], 'PRODUCT_REFERENCE'),
  });
}
function normalizeTiers(tiers) {
  check(Array.isArray(tiers) && tiers.length >= 1 && tiers.length <= 50, 'INVALID_TIERS');
  let previousEnd = 0;
  return Object.freeze(tiers.map((tier, index) => {
    exactKeys(tier, new Set(['fromPaise', 'toPaiseExclusive', 'fixedPaise', 'rateBps']));
    const fromPaise = safeInt(tier.fromPaise);
    const toPaiseExclusive = tier.toPaiseExclusive == null ? null : safeInt(tier.toPaiseExclusive, 'INVALID_TIER_BOUND', 1);
    check(fromPaise === previousEnd, 'TIER_GAP_OR_OVERLAP');
    check(toPaiseExclusive == null || toPaiseExclusive > fromPaise, 'INVALID_TIER_BOUND');
    check((tier.fixedPaise == null) !== (tier.rateBps == null), 'INVALID_TIER_CALCULATION');
    const out = { fromPaise, toPaiseExclusive };
    if (tier.fixedPaise != null) out.fixedPaise = safeInt(tier.fixedPaise);
    if (tier.rateBps != null) out.rateBps = safeInt(tier.rateBps, 'INVALID_RATE', 0, 10000);
    previousEnd = toPaiseExclusive == null ? Number.MAX_SAFE_INTEGER : toPaiseExclusive;
    if (index < tiers.length - 1) check(toPaiseExclusive != null, 'UNBOUNDED_NONFINAL_TIER');
    return Object.freeze(out);
  }));
}

function validateChargePolicyDraft(input, { now = new Date(), verifiedAuthorities = {}, reservedCodes = [] } = {}) {
  exactKeys(input, CHARGE_KEYS);
  const category = input.category;
  check(CHARGE_CATEGORIES.includes(category), 'INVALID_CHARGE_CATEGORY');
  const method = input.calculationMethod;
  check(CALCULATION_METHODS.includes(method), 'INVALID_CALCULATION_METHOD');
  check(typeof input.currency === 'string' && /^[A-Z]{3}$/.test(input.currency), 'INVALID_CURRENCY');
  check(input.currency === 'INR', 'UNSUPPORTED_CURRENCY_MINOR_UNIT');
  check(CHARGE_BASES.has(input.calculationBasis), 'INVALID_CALCULATION_BASIS');
  check(BEARERS.includes(input.chargeBearer), 'INVALID_CHARGE_BEARER');
  check(TAX_STATUSES.includes(input.taxStatus), 'INVALID_TAX_STATUS');
  const out = {
    name: boundedText(input.name, 'CHARGE_NAME', 3, 120),
    code: boundedText(input.code, 'CHARGE_CODE', 3, 40).toUpperCase(),
    category,
    calculationMethod: method,
    minimumPaise: input.minimumPaise == null ? null : safeInt(input.minimumPaise),
    maximumPaise: input.maximumPaise == null ? null : safeInt(input.maximumPaise),
    currency: input.currency,
    calculationBasis: input.calculationBasis,
    scope: normalizeChargeScope(input.scope),
    chargeBearer: input.chargeBearer,
    merchantRef: input.merchantRef == null ? null : publicRef(input.merchantRef, 'MERCHANT_REFERENCE'),
    settlementOwnerRef: input.settlementOwnerRef == null ? null : publicRef(input.settlementOwnerRef, 'SETTLEMENT_OWNER_REFERENCE'),
    taxStatus: input.taxStatus,
    legalReference: input.legalReference == null ? null : publicRef(input.legalReference, 'LEGAL_REFERENCE'),
    providerReference: input.providerReference == null ? null : publicRef(input.providerReference, 'PROVIDER_REFERENCE'),
    effectiveFrom: isoInstant(input.effectiveFrom, 'EFFECTIVE_FROM'),
    effectiveTo: input.effectiveTo == null ? null : isoInstant(input.effectiveTo, 'EFFECTIVE_TO'),
    version: safeInt(input.version, 'INVALID_VERSION', 1, 2147483647),
    notes: input.notes == null ? '' : boundedText(input.notes, 'NOTES', 0, 1000),
    status: 'DRAFT',
  };
  check(/^[A-Z0-9][A-Z0-9_-]{2,39}$/.test(out.code), 'INVALID_CHARGE_CODE');
  check(Array.isArray(reservedCodes) && reservedCodes.every(c => typeof c === 'string'), 'INVALID_RESERVED_CODES');
  check(!reservedCodes.some(c => c.toUpperCase() === out.code), 'CHARGE_CODE_CONFLICT');
  check(out.maximumPaise == null || out.minimumPaise == null || out.maximumPaise >= out.minimumPaise, 'INVALID_AMOUNT_BOUNDS');
  check(out.effectiveTo == null || Date.parse(out.effectiveTo) > Date.parse(out.effectiveFrom), 'INVALID_EFFECTIVE_WINDOW');
  check(Date.parse(out.effectiveFrom) >= new Date(now).getTime(), 'RETROACTIVE_EFFECTIVE_DATE');
  if (method === 'FIXED') {
    safeInt(input.fixedPaise, 'INVALID_FIXED_AMOUNT');
    check(input.rateBps == null && input.tiers == null, 'MIXED_CALCULATION_METHOD');
    out.fixedPaise = input.fixedPaise;
  } else if (method === 'PERCENTAGE') {
    safeInt(input.rateBps, 'INVALID_RATE', 0, 10000);
    check(input.fixedPaise == null && input.tiers == null, 'MIXED_CALCULATION_METHOD');
    out.rateBps = input.rateBps;
  } else {
    check(input.fixedPaise == null && input.rateBps == null, 'MIXED_CALCULATION_METHOD');
    out.tiers = normalizeTiers(input.tiers);
  }
  if (input.taxStatus === 'VERIFIED_REFERENCE') {
    check(out.legalReference && refAuthority(verifiedAuthorities, out.legalReference, 'legal'), 'VERIFIED_LEGAL_AUTHORITY_REQUIRED');
  }
  if (category === 'STATUTORY_TAX') {
    check(input.taxStatus !== 'NOT_CONFIGURED', 'TAX_PROFILE_REQUIRED');
    check(out.legalReference != null, 'LEGAL_REFERENCE_REQUIRED');
  }
  if (category === 'GATEWAY_PROCESSING') {
    check(out.providerReference != null, 'PROVIDER_REFERENCE_REQUIRED');
  }
  if (category === 'THIRD_PARTY_COST') check(out.providerReference != null, 'PROVIDER_REFERENCE_REQUIRED');
  if (['PARTNER', 'MERCHANT'].includes(out.chargeBearer)) check(out.settlementOwnerRef && out.merchantRef, 'CHARGE_OWNERSHIP_REQUIRED');
  const legalVerified = out.legalReference == null || refAuthority(verifiedAuthorities, out.legalReference, 'legal');
  const providerVerified = out.providerReference == null || refAuthority(verifiedAuthorities, out.providerReference, 'provider');
  const customerPassThroughVerified = category !== 'GATEWAY_PROCESSING' || out.chargeBearer !== 'CUSTOMER' ||
    (refAuthority(verifiedAuthorities, out.providerReference, 'customerPassThrough') && verifiedAuthorities.provider?.customerPassThroughAllowed === true);
  const policy = Object.freeze(out);
  VALIDATED_CHARGES.add(policy);
  return Object.freeze({
    policy,
    activationEligible: false,
    blockers: Object.freeze([
      ...(out.legalReference && !legalVerified ? ['LEGAL_REFERENCE_UNVERIFIED'] : []),
      ...(out.providerReference && !providerVerified ? ['PROVIDER_REFERENCE_UNVERIFIED'] : []),
      ...(category === 'STATUTORY_TAX' && input.taxStatus !== 'VERIFIED_REFERENCE' ? ['LEGAL_TAX_PROFILE_REQUIRED'] : []),
      ...(category === 'GATEWAY_PROCESSING' && out.chargeBearer === 'CUSTOMER' && !customerPassThroughVerified ? ['CUSTOMER_PASS_THROUGH_UNVERIFIED'] : []),
      'INDEPENDENT_REVIEW_AND_APPROVAL_REQUIRED', 'PERSISTENCE_AND_AUDIT_GATES_UNAVAILABLE', 'ACTIVATION_NOT_MOUNTED',
      'GLOBAL_CHARGE_CODE_UNIQUENESS_REQUIRES_DATABASE_CONSTRAINT',
    ]),
  });
}

function previewChargePolicy(validated, basisPaise, { verifiedAuthorities = {} } = {}) {
  safeInt(basisPaise, 'INVALID_PREVIEW_BASIS');
  const policy = validated?.policy || validated;
  check(plain(policy) && VALIDATED_CHARGES.has(policy) && policy.status === 'DRAFT', 'VALIDATED_DRAFT_POLICY_REQUIRED');
  const needsLegal = policy.category === 'STATUTORY_TAX';
  const needsProvider = policy.category === 'GATEWAY_PROCESSING' || policy.category === 'THIRD_PARTY_COST';
  if (needsLegal && (!policy.legalReference || !refAuthority(verifiedAuthorities, policy.legalReference, 'legal'))) {
    return Object.freeze({ state: 'PREVIEW_ONLY', componentPaise: null, previewStatus: 'LEGAL_REFERENCE_UNVERIFIED', payable: false, finalTotalPaise: null, taxStatus: 'LEGAL_TAX_PROFILE_REQUIRED' });
  }
  if (needsProvider && (!policy.providerReference || !refAuthority(verifiedAuthorities, policy.providerReference, 'provider'))) {
    return Object.freeze({ state: 'PREVIEW_ONLY', componentPaise: null, previewStatus: 'PROVIDER_REFERENCE_UNVERIFIED', payable: false, finalTotalPaise: null, taxStatus: 'LEGAL_TAX_PROFILE_REQUIRED' });
  }
  let raw;
  if (policy.calculationMethod === 'FIXED') raw = policy.fixedPaise;
  else if (policy.calculationMethod === 'PERCENTAGE') raw = minorRate(basisPaise, policy.rateBps);
  else {
    const tier = policy.tiers.find(t => basisPaise >= t.fromPaise && (t.toPaiseExclusive == null || basisPaise < t.toPaiseExclusive));
    check(tier, 'NO_MATCHING_TIER');
    raw = tier.fixedPaise == null ? minorRate(basisPaise, tier.rateBps) : tier.fixedPaise;
  }
  const amount = boundAmount(raw, policy.minimumPaise, policy.maximumPaise);
  return Object.freeze({
    state: 'PREVIEW_ONLY', componentPaise: amount, currency: policy.currency, calculationBasisPaise: basisPaise,
    chargeBearer: policy.chargeBearer, settlementOwnerRef: policy.settlementOwnerRef,
    chargeIncludedInFinalTotal: false, payable: false, finalTotalPaise: null,
    taxStatus: 'LEGAL_TAX_PROFILE_REQUIRED', previewStatus: 'PROPOSED_COMPONENT_ONLY',
  });
}

const COUPON_KEYS = new Set([
  'code', 'name', 'currency', 'discount', 'funding', 'eligibility', 'limits', 'stacking', 'startsAt', 'endsAt',
  'timezone', 'version', 'status', 'approvalState', 'scopeRef', 'notes',
]);
function normalizeDiscount(discount) {
  exactKeys(discount, new Set(['type', 'valuePaise', 'rateBps', 'maximumDiscountPaise', 'waivableChargeCodes']));
  check(COUPON_TYPES.includes(discount.type), 'INVALID_COUPON_TYPE');
  const out = { type: discount.type, maximumDiscountPaise: discount.maximumDiscountPaise == null ? null : safeInt(discount.maximumDiscountPaise) };
  if (discount.type === 'FIXED') {
    out.valuePaise = safeInt(discount.valuePaise, 'INVALID_DISCOUNT_AMOUNT', 1);
    check(discount.rateBps == null && discount.waivableChargeCodes == null, 'MIXED_DISCOUNT_TYPES');
  } else if (discount.type === 'PERCENTAGE') {
    out.rateBps = safeInt(discount.rateBps, 'INVALID_DISCOUNT_RATE', 1, 10000);
    check(discount.valuePaise == null && discount.waivableChargeCodes == null, 'MIXED_DISCOUNT_TYPES');
  } else {
    check(discount.valuePaise == null && discount.rateBps == null, 'MIXED_DISCOUNT_TYPES');
    check(Array.isArray(discount.waivableChargeCodes) && discount.waivableChargeCodes.length > 0, 'WAIVABLE_CHARGE_REQUIRED');
    out.waivableChargeCodes = [...new Set(discount.waivableChargeCodes)];
    check(out.waivableChargeCodes.length === discount.waivableChargeCodes.length && out.waivableChargeCodes.every(c => WAIVABLE_FEE_CODES.has(c)), 'FORBIDDEN_FEE_WAIVER');
  }
  return Object.freeze(out);
}
function normalizeCouponEligibility(eligibility) {
  exactKeys(eligibility, new Set([
    'customerType', 'firstQualifyingOrder', 'membershipPlans', 'segmentRefs', 'verticals', 'serviceRefs',
    'productRefs', 'categoryRefs', 'partnerRefs', 'campaignRefs', 'location', 'paymentMethods',
    'minimumOrderPaise', 'excludedServiceRefs', 'excludedProductRefs', 'institutionFeeOnly',
  ]));
  check(['ANY', 'NEW', 'EXISTING'].includes(eligibility.customerType || 'ANY'), 'INVALID_CUSTOMER_TYPE');
  const plans = eligibility.membershipPlans || [];
  check(Array.isArray(plans) && plans.every(p => MEMBERSHIP_PLANS.includes(p)) && new Set(plans).size === plans.length, 'INVALID_MEMBERSHIP_PLAN');
  const verticals = stringList(eligibility.verticals || [], 'VERTICAL');
  check(verticals.every(vertical => COUPON_VERTICALS.includes(vertical)), 'INVALID_VERTICAL');
  const location = eligibility.location || {};
  exactKeys(location, new Set(['countryCode', 'stateRefs', 'cityRefs']));
  if (location.countryCode != null) check(/^[A-Z]{2}$/.test(location.countryCode), 'INVALID_COUNTRY');
  check(Array.isArray(eligibility.paymentMethods || []) && (eligibility.paymentMethods || []).every(m => typeof m === 'string' && /^[A-Z][A-Z0-9_]{1,39}$/.test(m)), 'INVALID_PAYMENT_METHOD');
  return Object.freeze({
    customerType: eligibility.customerType || 'ANY',
    firstQualifyingOrder: eligibility.firstQualifyingOrder === true,
    membershipPlans: Object.freeze([...plans]),
    segmentRefs: Object.freeze(stringList(eligibility.segmentRefs || [], 'SEGMENT_REFERENCE')),
    verticals: Object.freeze(verticals),
    serviceRefs: Object.freeze(stringList(eligibility.serviceRefs || [], 'SERVICE_REFERENCE')),
    productRefs: Object.freeze(stringList(eligibility.productRefs || [], 'PRODUCT_REFERENCE')),
    categoryRefs: Object.freeze(stringList(eligibility.categoryRefs || [], 'CATEGORY_REFERENCE')),
    partnerRefs: Object.freeze(stringList(eligibility.partnerRefs || [], 'PARTNER_REFERENCE')),
    campaignRefs: Object.freeze(stringList(eligibility.campaignRefs || [], 'CAMPAIGN_REFERENCE')),
    location: Object.freeze({ countryCode: location.countryCode || null, stateRefs: Object.freeze(stringList(location.stateRefs || [], 'STATE_REFERENCE')), cityRefs: Object.freeze(stringList(location.cityRefs || [], 'CITY_REFERENCE')) }),
    paymentMethods: Object.freeze([...(eligibility.paymentMethods || [])].sort()),
    minimumOrderPaise: eligibility.minimumOrderPaise == null ? 0 : safeInt(eligibility.minimumOrderPaise),
    excludedServiceRefs: Object.freeze(stringList(eligibility.excludedServiceRefs || [], 'SERVICE_REFERENCE')),
    excludedProductRefs: Object.freeze(stringList(eligibility.excludedProductRefs || [], 'PRODUCT_REFERENCE')),
    institutionFeeOnly: eligibility.institutionFeeOnly === true,
  });
}
function validateCouponDraft(input, { now = new Date(), reservedCodes = [] } = {}) {
  exactKeys(input, COUPON_KEYS);
  const code = boundedText(input.code, 'COUPON_CODE', 4, 40).toUpperCase();
  check(/^[A-Z0-9](?:[A-Z0-9_-]{2,38})[A-Z0-9]$/.test(code), 'INVALID_COUPON_CODE');
  check(typeof input.currency === 'string' && /^[A-Z]{3}$/.test(input.currency), 'INVALID_CURRENCY');
  check(input.currency === 'INR', 'UNSUPPORTED_CURRENCY_MINOR_UNIT');
  check(Array.isArray(reservedCodes) && reservedCodes.every(c => typeof c === 'string'), 'INVALID_RESERVED_CODES');
  check(!reservedCodes.map(c => c.toUpperCase()).includes(code), 'COUPON_CODE_CONFLICT');
  check(FUNDING_KINDS.includes(input.funding?.kind), 'INVALID_COUPON_FUNDER');
  exactKeys(input.funding, new Set(['kind', 'publicRef']));
  const funding = { kind: input.funding.kind, publicRef: input.funding.publicRef == null ? null : publicRef(input.funding.publicRef, 'FUNDING_REFERENCE') };
  if (funding.kind !== 'HOWDI') check(funding.publicRef, 'FUNDING_REFERENCE_REQUIRED');
  const limits = input.limits;
  exactKeys(limits, new Set(['totalRedemptions', 'perCustomer', 'perOrder', 'budgetPaise']));
  const perOrder = safeInt(limits.perOrder, 'INVALID_PER_ORDER_LIMIT', 1, 100);
  const startsAt = isoInstant(input.startsAt, 'STARTS_AT');
  const endsAt = isoInstant(input.endsAt, 'ENDS_AT');
  check(Date.parse(endsAt) > Date.parse(startsAt), 'INVALID_COUPON_WINDOW');
  check(Date.parse(startsAt) >= new Date(now).getTime(), 'RETROACTIVE_COUPON_START');
  const stacking = input.stacking;
  exactKeys(stacking, new Set(['allowed', 'groupRef', 'mutuallyExclusiveWith']));
  check(typeof stacking.allowed === 'boolean', 'INVALID_STACK_RULE');
  if (stacking.allowed) check(stacking.groupRef != null, 'STACK_GROUP_REQUIRED');
  const policy = Object.freeze({
    code, name: boundedText(input.name, 'COUPON_NAME', 3, 120), currency: input.currency, discount: normalizeDiscount(input.discount), funding: Object.freeze(funding),
    eligibility: normalizeCouponEligibility(input.eligibility),
    limits: Object.freeze({
      totalRedemptions: limits.totalRedemptions == null ? null : safeInt(limits.totalRedemptions, 'INVALID_TOTAL_LIMIT', 1),
      perCustomer: limits.perCustomer == null ? null : safeInt(limits.perCustomer, 'INVALID_CUSTOMER_LIMIT', 1),
      perOrder,
      budgetPaise: safeInt(limits.budgetPaise, 'INVALID_COUPON_BUDGET', 1),
    }),
    stacking: Object.freeze({ allowed: stacking.allowed, groupRef: stacking.groupRef == null ? null : publicRef(stacking.groupRef, 'STACK_GROUP_REFERENCE'), mutuallyExclusiveWith: Object.freeze(stringList(stacking.mutuallyExclusiveWith || [], 'COUPON_REFERENCE')) }),
    startsAt, endsAt, timezone: validTimezone(input.timezone),
    version: safeInt(input.version, 'INVALID_VERSION', 1, 2147483647),
    scopeRef: input.scopeRef == null ? null : publicRef(input.scopeRef, 'SCOPE_REFERENCE'),
    notes: input.notes == null ? '' : boundedText(input.notes, 'NOTES', 0, 1000),
    status: 'DRAFT', approvalState: 'PENDING',
  });
  VALIDATED_COUPONS.add(policy);
  check(policy.discount.maximumDiscountPaise == null || policy.discount.maximumDiscountPaise <= policy.limits.budgetPaise, 'DISCOUNT_EXCEEDS_CAMPAIGN_BUDGET');
  return Object.freeze({ coupon: policy, activationEligible: false, blockers: Object.freeze(['FINANCE_APPROVAL_REQUIRED', 'PERSISTENCE_AND_ATOMIC_LIMITS_UNAVAILABLE', 'GLOBAL_CODE_UNIQUENESS_REQUIRES_DATABASE_CONSTRAINT', 'ACTIVATION_NOT_MOUNTED']) });
}

function generateCouponCodes({ count, prefix = 'HOWDI', bytes = 8, randomBytes = crypto.randomBytes } = {}) {
  safeInt(count, 'INVALID_BATCH_SIZE', 1, 500);
  check(typeof prefix === 'string' && /^[A-Z0-9]{2,12}$/.test(prefix), 'INVALID_COUPON_PREFIX');
  safeInt(bytes, 'INVALID_RANDOM_LENGTH', 4, 24);
  const out = new Set();
  for (let tries = 0; out.size < count && tries < count * 10; tries++) out.add(`${prefix}-${randomBytes(bytes).toString('hex').toUpperCase()}`);
  check(out.size === count, 'COUPON_CODE_COLLISION_RETRY_REQUIRED');
  return Object.freeze([...out]);
}

function mismatch(code) { return { state: 'PREVIEW_ONLY', previewEligible: false, reasonCode: code, discountPaise: 0, currency: null, funding: null, payable: false, finalTotalPaise: null, redemptionAllowed: false, taxStatus: 'LEGAL_TAX_PROFILE_REQUIRED' }; }
function evaluateCouponPreview({ coupon, context } = {}) {
  check(plain(coupon) && VALIDATED_COUPONS.has(coupon) && coupon.status === 'DRAFT', 'VALIDATED_DRAFT_COUPON_REQUIRED');
  check(plain(context) && SERVER_COUPON_CONTEXTS.has(context) && context.source === 'SERVER_VERIFIED_COUPON_CONTEXT' && context.usageSource === 'SERVER_COUPON_USAGE_SNAPSHOT', 'SERVER_COUPON_CONTEXT_REQUIRED');
  check(typeof context.at === 'string' && Number.isFinite(Date.parse(context.at)), 'SERVER_CONTEXT_TIME_REQUIRED');
  check(typeof context.currency === 'string' && /^[A-Z]{3}$/.test(context.currency), 'SERVER_CONTEXT_CURRENCY_REQUIRED');
  const e = coupon.eligibility;
  const customer = context.customer;
  const txn = context.transaction;
  const usage = context.usage;
  if (!plain(customer) || customer.source !== 'SERVER_CUSTOMER_RECORD' || customer.status !== 'ACTIVE' || typeof customer.publicRef !== 'string') return mismatch('CUSTOMER_NOT_VERIFIED_OR_ACTIVE');
  publicRef(customer.publicRef, 'CUSTOMER_REFERENCE');
  if (!plain(txn) || txn.source !== 'SERVER_ORDER_CONTEXT' || !Array.isArray(txn.components) || txn.ownerPublicRef !== customer.publicRef || !['DRAFT', 'OPEN', 'UNPAID'].includes(txn.status)) return mismatch('ORDER_CONTEXT_NOT_VERIFIED');
  if (!plain(usage) || usage.source !== 'SERVER_COUPON_USAGE_SNAPSHOT' || usage.customerPublicRef !== customer.publicRef || usage.orderPublicRef !== txn.publicRef) return mismatch('USAGE_SNAPSHOT_INVALID');
  for (const key of ['totalCount', 'customerCount', 'orderCount', 'spentBudgetPaise', 'reservedBudgetPaise']) safeInt(usage[key], 'USAGE_SNAPSHOT_INVALID');
  const at = Date.parse(context.at);
  if (at < Date.parse(coupon.startsAt)) return mismatch('COUPON_NOT_STARTED');
  if (at >= Date.parse(coupon.endsAt)) return mismatch('COUPON_EXPIRED');
  if (context.currency !== txn.currency) return mismatch('CURRENCY_MISMATCH');
  if (context.currency !== coupon.currency) return mismatch('CURRENCY_MISMATCH');
  if (coupon.limits.totalRedemptions != null && usage.totalCount >= coupon.limits.totalRedemptions) return mismatch('COUPON_EXHAUSTED');
  if (coupon.limits.perCustomer != null && usage.customerCount >= coupon.limits.perCustomer) return mismatch('CUSTOMER_LIMIT_REACHED');
  if (usage.orderCount >= coupon.limits.perOrder) return mismatch('ORDER_LIMIT_REACHED');
  const usedBudget = BigInt(usage.spentBudgetPaise) + BigInt(usage.reservedBudgetPaise);
  if (usedBudget >= BigInt(coupon.limits.budgetPaise)) return mismatch('CAMPAIGN_BUDGET_EXHAUSTED');
  if (e.customerType === 'NEW' && customer.customerType !== 'NEW') return mismatch('CUSTOMER_TYPE_INELIGIBLE');
  if (e.customerType === 'EXISTING' && customer.customerType !== 'EXISTING') return mismatch('CUSTOMER_TYPE_INELIGIBLE');
  if (e.firstQualifyingOrder && customer.firstQualifyingOrder !== true) return mismatch('FIRST_ORDER_REQUIRED');
  if (e.membershipPlans.length && !e.membershipPlans.includes(customer.membershipPlan)) return mismatch('MEMBERSHIP_INELIGIBLE');
  if (e.segmentRefs.length && (!Array.isArray(customer.segmentRefs) || !e.segmentRefs.some(r => customer.segmentRefs.includes(r)))) return mismatch('CUSTOMER_SEGMENT_INELIGIBLE');
  if (!Array.isArray(context.appliedCoupons)) return mismatch('STACK_SNAPSHOT_INVALID');
  if (!coupon.stacking.allowed && context.appliedCoupons.length) return mismatch('COUPON_STACK_NOT_ALLOWED');
  if (coupon.stacking.allowed && context.appliedCoupons.some(x => x.groupRef === coupon.stacking.groupRef || coupon.stacking.mutuallyExclusiveWith.includes(x.couponRef))) return mismatch('COUPON_STACK_CONFLICT');
  if (!COUPON_VERTICALS.includes(txn.vertical) || (e.verticals.length && !e.verticals.includes(txn.vertical))) return mismatch('VERTICAL_INELIGIBLE');
  if (e.paymentMethods.length && !e.paymentMethods.includes(txn.paymentMethod)) return mismatch('PAYMENT_METHOD_INELIGIBLE');
  if (e.location.countryCode && e.location.countryCode !== txn.location?.countryCode) return mismatch('LOCATION_INELIGIBLE');
  if (e.location.stateRefs.length && !e.location.stateRefs.includes(txn.location?.stateRef)) return mismatch('LOCATION_INELIGIBLE');
  if (e.location.cityRefs.length && !e.location.cityRefs.includes(txn.location?.cityRef)) return mismatch('LOCATION_INELIGIBLE');
  if (e.campaignRefs.length && !e.campaignRefs.includes(txn.campaignRef)) return mismatch('CAMPAIGN_INELIGIBLE');
  const fundingAuthority = context.fundingAuthority;
  if (!plain(fundingAuthority) || fundingAuthority.source !== 'SERVER_FINANCE_FUNDING_AUTHORITY' || fundingAuthority.verified !== true || fundingAuthority.kind !== coupon.funding.kind || (coupon.funding.publicRef && fundingAuthority.publicRef !== coupon.funding.publicRef)) return mismatch('COUPON_FUNDING_NOT_VERIFIED');
  if (e.institutionFeeOnly && txn.productType !== 'INSTITUTION_FEE_OBLIGATION') return mismatch('INSTITUTION_FEE_ONLY');
  if (txn.productType === 'INSTITUTION_FEE_OBLIGATION') {
    const auth = context.institutionDiscountAuthority;
    if (!plain(auth) || auth.source !== 'SERVER_INSTITUTION_AUTHORITY' || auth.verified !== true || auth.issuedObligation !== true || auth.settlementOwnerMatches !== true || auth.discountAuthorityGranted !== true) return mismatch('INSTITUTION_DISCOUNT_AUTHORITY_REQUIRED');
  }
  const excludedProducts = new Set(e.excludedProductRefs);
  const excludedServices = new Set(e.excludedServiceRefs);
  const candidates = txn.components.filter(c => plain(c) && SAFE_COUPON_BASE_COMPONENTS.has(c.componentType) &&
    !FORBIDDEN_DISCOUNT_COMPONENTS.has(c.componentType) && !excludedProducts.has(c.productRef) && !excludedServices.has(c.serviceRef) &&
    (!e.productRefs.length || e.productRefs.includes(c.productRef)) && (!e.categoryRefs.length || e.categoryRefs.includes(c.categoryRef)) &&
    (!e.partnerRefs.length || e.partnerRefs.includes(c.partnerRef)) && (!e.serviceRefs.length || e.serviceRefs.includes(c.serviceRef)));
  let eligibleBase = 0n;
  for (const c of candidates) eligibleBase += BigInt(safeInt(c.amountPaise, 'INVALID_COMPONENT_AMOUNT'));
  check(eligibleBase <= BigInt(Number.MAX_SAFE_INTEGER), 'AMOUNT_OVERFLOW');
  const basketBase = Number(eligibleBase);
  if (!candidates.length || basketBase < e.minimumOrderPaise) return mismatch('MINIMUM_OR_ELIGIBLE_ORDER_NOT_MET');
  let rawDiscount = 0;
  let discountBase = basketBase;
  if (coupon.discount.type === 'FEE_WAIVER') {
    const feeComponents = txn.components.filter(c => plain(c) && coupon.discount.waivableChargeCodes.includes(c.chargeCode) && WAIVABLE_FEE_CODES.has(c.chargeCode) &&
      c.componentType === c.chargeCode && !FORBIDDEN_DISCOUNT_COMPONENTS.has(c.componentType) && !excludedProducts.has(c.productRef) && !excludedServices.has(c.serviceRef) &&
      (!e.partnerRefs.length || e.partnerRefs.includes(c.partnerRef)) && (!e.serviceRefs.length || e.serviceRefs.includes(c.serviceRef)));
    discountBase = feeComponents.reduce((sum, c) => sum + safeInt(c.amountPaise, 'INVALID_COMPONENT_AMOUNT'), 0);
    check(Number.isSafeInteger(discountBase), 'AMOUNT_OVERFLOW');
    rawDiscount = discountBase;
  } else if (coupon.discount.type === 'FIXED') rawDiscount = coupon.discount.valuePaise;
  else rawDiscount = minorRate(basketBase, coupon.discount.rateBps);
  if (discountBase <= 0) return mismatch('NO_DISCOUNTABLE_VALUE');
  const unspentBudget = BigInt(coupon.limits.budgetPaise) - usedBudget;
  const budgetBound = Number(unspentBudget > BigInt(Number.MAX_SAFE_INTEGER) ? BigInt(Number.MAX_SAFE_INTEGER) : unspentBudget);
  const maximum = coupon.discount.maximumDiscountPaise == null ? Number.MAX_SAFE_INTEGER : coupon.discount.maximumDiscountPaise;
  const requestedDiscount = Math.min(rawDiscount, discountBase, maximum);
  if (requestedDiscount > budgetBound) return mismatch('CAMPAIGN_BUDGET_INSUFFICIENT');
  const discountPaise = requestedDiscount;
  if (discountPaise <= 0) return mismatch('NO_DISCOUNTABLE_VALUE');
  return Object.freeze({
    state: 'PREVIEW_ONLY', previewEligible: true, reasonCode: 'PREVIEW_ELIGIBLE', currency: txn.currency,
    discountPaise, funding: coupon.funding, eligibleBasisPaise: discountBase, qualifyingOrderBasisPaise: basketBase,
    stateDetail: 'NO_REDEMPTION_OR_RESERVATION_CREATED', redemptionAllowed: false,
    payable: false, finalTotalPaise: null, taxStatus: 'LEGAL_TAX_PROFILE_REQUIRED',
    budgetReservationRequired: true, atomicUsageReservationRequired: true,
    capReasons: Object.freeze([...(rawDiscount > discountBase ? ['ELIGIBLE_COMPONENT_CAP'] : []), ...(rawDiscount > maximum ? ['MAXIMUM_DISCOUNT_CAP'] : [])]),
  });
}

function nextVersion(current, expectedVersion, draft, validate, options = {}) {
  const { now = new Date() } = options;
  check(plain(current) && Number.isSafeInteger(current.version) && current.version > 0, 'CURRENT_VERSION_REQUIRED');
  publicRef(current.publicRef, 'POLICY_REFERENCE');
  if (current.version !== expectedVersion) fail('VERSION_CONFLICT');
  const version = current.version + 1;
  const result = validate({ ...draft, version }, { ...options, now });
  const body = result.policy || result.coupon;
  const nextPolicy = result.policy ? Object.freeze({ ...body, publicRef: current.publicRef, version, status: 'DRAFT', supersedesVersion: current.version }) : null;
  const nextCoupon = result.coupon ? Object.freeze({ ...body, publicRef: current.publicRef, version, status: 'DRAFT', approvalState: 'PENDING', supersedesVersion: current.version }) : null;
  if (nextPolicy) VALIDATED_CHARGES.add(nextPolicy);
  if (nextCoupon) VALIDATED_COUPONS.add(nextCoupon);
  return Object.freeze({ ...result, policy: nextPolicy || undefined, coupon: nextCoupon || undefined, oldVersionImmutable: true, retroactiveMutation: false });
}
function nextChargePolicyVersion(current, expectedVersion, draft, options) { return nextVersion(current, expectedVersion, draft, validateChargePolicyDraft, options); }
function nextCouponVersion(current, expectedVersion, draft, options) { return nextVersion(current, expectedVersion, draft, validateCouponDraft, options); }

function buildIdempotencyFingerprints({ action, actorPublicRef, idempotencyKey, payload } = {}) {
  check(typeof action === 'string' && /^[a-z.]{4,80}$/.test(action), 'INVALID_IDEMPOTENCY_ACTION');
  publicRef(actorPublicRef, 'ACTOR_REFERENCE');
  check(typeof idempotencyKey === 'string' && /^[A-Za-z0-9._:-]{16,128}$/.test(idempotencyKey), 'INVALID_IDEMPOTENCY_KEY');
  check(plain(payload), 'INVALID_IDEMPOTENCY_PAYLOAD');
  const commandKey = hash(`howdi:finance:command:v1\0${action}\0${actorPublicRef}\0${idempotencyKey}`);
  const payloadHash = hash(canonicalJson(payload));
  return Object.freeze({ commandKey, payloadHash, atomicEnforcementRequired: true });
}
function compareIdempotencyReplay(prior, current) {
  check(plain(prior) && plain(current) && typeof prior.commandKey === 'string' && typeof prior.payloadHash === 'string', 'INVALID_IDEMPOTENCY_RECORD');
  if (prior.commandKey !== current.commandKey) return Object.freeze({ result: 'NEW_COMMAND' });
  if (prior.payloadHash !== current.payloadHash) return Object.freeze({ result: 'CONFLICT', code: 'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD' });
  return Object.freeze({ result: 'REPLAY', authoritativeRecordRequired: true });
}

function createFinanceAuthorizationService({ resolveStaffSession, authorizeStaff, verifyFreshMfa, now = () => Date.now() } = {}) {
  for (const [name, fn] of Object.entries({ resolveStaffSession, authorizeStaff, verifyFreshMfa })) check(typeof fn === 'function', `MISSING_${name.toUpperCase()}`);
  const valid = s => plain(s) && s.auth_method === 'staff' && Number.isSafeInteger(s.staff_id) && s.staff_id > 0 &&
    typeof s.id === 'string' && s.id.length > 0 && Number.isFinite(Date.parse(s.mfa_verified_at));
  const fresh = s => { const age = now() - Date.parse(s.mfa_verified_at); return age >= 0 && age <= STAFF_STEP_UP_MS; };
  async function authorize(sessionReference, action) {
    check(Object.values(FINANCE_ACTIONS).some(group => Object.values(group).includes(action)), 'UNKNOWN_FINANCE_ACTION');
    const first = await resolveStaffSession(sessionReference);
    if (!valid(first)) fail('NAMED_ACTIVE_STAFF_REQUIRED');
    if (!fresh(first)) fail('FRESH_MFA_REQUIRED');
    const grant = await authorizeStaff(first, action, { organizationId: null });
    if (grant?.allowed !== true || grant.reason !== 'GLOBAL_GRANT') fail('PLATFORM_FINANCE_GRANT_REQUIRED');
    if (await verifyFreshMfa(first, action, sessionReference) !== true) fail('FRESH_MFA_REQUIRED');
    const latest = await resolveStaffSession(sessionReference);
    if (!valid(latest) || latest.id !== first.id || latest.staff_id !== first.staff_id || Date.parse(latest.mfa_verified_at) !== Date.parse(first.mfa_verified_at)) fail('STALE_STAFF_BOUNDARY');
    if (!fresh(latest)) fail('FRESH_MFA_REQUIRED');
    const currentGrant = await authorizeStaff(latest, action, { organizationId: null });
    if (currentGrant?.allowed !== true || currentGrant.reason !== 'GLOBAL_GRANT') fail('PLATFORM_FINANCE_GRANT_REQUIRED');
    if (await verifyFreshMfa(latest, action, sessionReference) !== true) fail('FRESH_MFA_REQUIRED');
    const actor = Object.freeze({});
    AUTHORIZED_ACTORS.set(actor, { permission: action, staffKey: String(latest.staff_id), sessionKey: latest.id, expiresAt: now() + STAFF_STEP_UP_MS });
    return actor;
  }
  function requireActor(actor, action) {
    consumeActor(actor, action);
  }
  return Object.freeze({ authorize, requireActor });
}

function createCouponPreviewService({ resolveStaffSession, authorizeStaff, verifyFreshMfa, loadCouponSnapshot, loadServerEvaluationContext } = {}) {
  check(typeof loadCouponSnapshot === 'function' && typeof loadServerEvaluationContext === 'function', 'MISSING_COUPON_PREVIEW_SOURCE');
  const auth = createFinanceAuthorizationService({ resolveStaffSession, authorizeStaff, verifyFreshMfa });
  async function simulate({ sessionReference, couponRef, orderRef } = {}) {
    publicRef(couponRef, 'COUPON_REFERENCE'); publicRef(orderRef, 'ORDER_REFERENCE');
    check(typeof sessionReference === 'string' && sessionReference.length > 0, 'STAFF_SESSION_REQUIRED');
    const firstToken = await auth.authorize(sessionReference, FINANCE_ACTIONS.coupon.read);
    const first = consumeActor(firstToken, FINANCE_ACTIONS.coupon.read);
    const snapshot = await loadCouponSnapshot({ couponRef, sessionReference });
    if (snapshot?.source !== 'SERVER_COUPON_DRAFT_SNAPSHOT' || snapshot.couponRef !== couponRef || !plain(snapshot.coupon) || !VALIDATED_COUPONS.has(snapshot.coupon)) fail('COUPON_SOURCE_REQUIRED');
    const context = await loadServerEvaluationContext({ couponRef, orderRef, coupon: snapshot.coupon });
    if (!plain(context) || context.source !== 'SERVER_VERIFIED_COUPON_CONTEXT' || context.usageSource !== 'SERVER_COUPON_USAGE_SNAPSHOT' || context.couponRef !== couponRef || context.transaction?.publicRef !== orderRef) fail('SERVER_COUPON_CONTEXT_REQUIRED');
    SERVER_COUPON_CONTEXTS.add(context);
    const lastToken = await auth.authorize(sessionReference, FINANCE_ACTIONS.coupon.read);
    const last = consumeActor(lastToken, FINANCE_ACTIONS.coupon.read);
    if (first.staffKey !== last.staffKey || first.sessionKey !== last.sessionKey) fail('STALE_STAFF_BOUNDARY');
    const preview = evaluateCouponPreview({ coupon: snapshot.coupon, context });
    return Object.freeze({ state: 'PREVIEW_ONLY', preview });
  }
  return Object.freeze({ simulate });
}

function requireActor(actor, expectedPermission) {
  return consumeActor(actor, expectedPermission);
}
function consumeActor(actor, expectedPermission) {
  const identity = AUTHORIZED_ACTORS.get(actor);
  if (!identity || identity.expiresAt < Date.now() || (Array.isArray(expectedPermission) ? !expectedPermission.includes(identity.permission) : identity.permission !== expectedPermission)) {
    AUTHORIZED_ACTORS.delete(actor);
    fail('AUTHORIZED_FINANCE_ACTOR_REQUIRED');
  }
  AUTHORIZED_ACTORS.delete(actor);
  return identity;
}
function identitiesDiffer(identity, other) { return identity.staffKey !== other.staffKey && identity.sessionKey !== other.sessionKey; }
function startFinanceReview({ kind, publicRef: ref, version, payload, actor } = {}) {
  check(kind === 'pricing' || kind === 'coupon', 'INVALID_REVIEW_KIND');
  const allowedPermissions = kind === 'pricing' ? [FINANCE_ACTIONS.pricing.draft] : [FINANCE_ACTIONS.coupon.create, FINANCE_ACTIONS.coupon.edit];
  const identity = consumeActor(actor, allowedPermissions);
  publicRef(ref, 'POLICY_REFERENCE');
  safeInt(version, 'INVALID_VERSION', 1);
  check(plain(payload) && (kind === 'pricing' ? VALIDATED_CHARGES.has(payload) : VALIDATED_COUPONS.has(payload)), 'VALIDATED_DRAFT_REQUIRED');
  check(payload.version === version, 'VERSION_CONFLICT');
  const payloadHash = hash(canonicalJson(payload));
  const workflow = Object.freeze({ kind, publicRef: ref, version, payloadHash, status: 'SUBMITTED_FOR_REVIEW', activationState: 'INACTIVE' });
  PRIVATE_WORKFLOW_ACTORS.set(workflow, { maker: { staffKey: identity.staffKey, sessionKey: identity.sessionKey }, reviewer: null, approver: null });
  return workflow;
}
function reviewFinanceDraft(workflow, actor, decision, reason = '') {
  check(plain(workflow) && workflow.status === 'SUBMITTED_FOR_REVIEW', 'REVIEW_NOT_PENDING');
  const privateActors = PRIVATE_WORKFLOW_ACTORS.get(workflow);
  check(privateActors, 'WORKFLOW_SOURCE_REQUIRED');
  const permission = workflow.kind === 'pricing' ? FINANCE_ACTIONS.pricing.review : FINANCE_ACTIONS.coupon.review;
  const identity = requireActor(actor, permission);
  check(identitiesDiffer(identity, privateActors.maker), 'MAKER_CANNOT_REVIEW');
  check(decision === 'PASS_TO_APPROVER' || decision === 'REQUEST_CHANGES', 'INVALID_REVIEW_DECISION');
  if (decision === 'REQUEST_CHANGES') check(typeof reason === 'string' && reason.trim().length >= 3 && reason.length <= 500, 'REVIEW_REASON_REQUIRED');
  const next = Object.freeze({ ...workflow, status: decision === 'PASS_TO_APPROVER' ? 'REVIEWED' : 'CHANGES_REQUESTED', reviewReason: decision === 'REQUEST_CHANGES' ? reason.trim() : null });
  PRIVATE_WORKFLOW_ACTORS.set(next, { ...privateActors, reviewer: { staffKey: identity.staffKey, sessionKey: identity.sessionKey } });
  return next;
}
function approveFinanceDraft(workflow, actor, decision, reason = '') {
  check(plain(workflow) && workflow.status === 'REVIEWED', 'INDEPENDENT_REVIEW_REQUIRED');
  const privateActors = PRIVATE_WORKFLOW_ACTORS.get(workflow);
  check(privateActors?.reviewer, 'WORKFLOW_SOURCE_REQUIRED');
  const permission = workflow.kind === 'pricing' ? FINANCE_ACTIONS.pricing.approve : FINANCE_ACTIONS.coupon.approve;
  const identity = requireActor(actor, permission);
  check(identitiesDiffer(identity, privateActors.maker) && identitiesDiffer(identity, privateActors.reviewer), 'MAKER_CHECKER_APPROVER_MUST_DIFFER');
  check(decision === 'APPROVE_INACTIVE' || decision === 'REJECT', 'INVALID_APPROVAL_DECISION');
  if (decision === 'REJECT') check(typeof reason === 'string' && reason.trim().length >= 3 && reason.length <= 500, 'REJECTION_REASON_REQUIRED');
  const next = Object.freeze({ ...workflow, status: decision === 'APPROVE_INACTIVE' ? 'APPROVED_INACTIVE' : 'REJECTED', approvalReason: decision === 'REJECT' ? reason.trim() : null, activationState: 'INACTIVE' });
  PRIVATE_WORKFLOW_ACTORS.set(next, { ...privateActors, approver: { staffKey: identity.staffKey, sessionKey: identity.sessionKey } });
  return next;
}
function resubmitFinanceDraft(workflow, actor, payload, { now = new Date() } = {}) {
  check(plain(workflow) && workflow.status === 'CHANGES_REQUESTED', 'CHANGES_NOT_REQUESTED');
  const privateActors = PRIVATE_WORKFLOW_ACTORS.get(workflow);
  check(privateActors?.maker, 'WORKFLOW_SOURCE_REQUIRED');
  check(plain(payload), 'INVALID_REVIEW_PAYLOAD');
  const allowedPermissions = workflow.kind === 'pricing' ? [FINANCE_ACTIONS.pricing.draft] : [FINANCE_ACTIONS.coupon.create, FINANCE_ACTIONS.coupon.edit];
  const identity = consumeActor(actor, allowedPermissions);
  check(identity.staffKey === privateActors.maker.staffKey, 'ONLY_DRAFT_MAKER_MAY_RESUBMIT');
  const newVersion = workflow.version + 1;
  const source = { ...payload, version: newVersion };
  const validated = workflow.kind === 'pricing' ? validateChargePolicyDraft(source, { now }) : validateCouponDraft(source, { now });
  const candidate = validated.policy || validated.coupon;
  if (workflow.kind === 'pricing') VALIDATED_CHARGES.add(candidate);
  else VALIDATED_COUPONS.add(candidate);
  const next = Object.freeze({ kind: workflow.kind, publicRef: workflow.publicRef, version: newVersion,
    supersedesVersion: workflow.version, payloadHash: hash(canonicalJson(payload)), status: 'SUBMITTED_FOR_REVIEW', activationState: 'INACTIVE' });
  PRIVATE_WORKFLOW_ACTORS.set(next, { maker: { staffKey: identity.staffKey, sessionKey: identity.sessionKey }, reviewer: null, approver: null, priorReview: { reason: workflow.reviewReason, version: workflow.version, payloadHash: workflow.payloadHash } });
  return Object.freeze({ ...validated, workflow: next, priorVersionImmutable: true });
}
function pauseCouponDraft(workflow, actor) {
  check(plain(workflow) && workflow.kind === 'coupon' && ['APPROVED_INACTIVE', 'ACTIVE'].includes(workflow.status), 'COUPON_NOT_PAUSABLE');
  requireActor(actor, FINANCE_ACTIONS.coupon.pause);
  const privateActors = PRIVATE_WORKFLOW_ACTORS.get(workflow);
  check(privateActors, 'WORKFLOW_SOURCE_REQUIRED');
  const next = Object.freeze({ ...workflow, status: 'PAUSED_INACTIVE', activationState: 'INACTIVE' });
  PRIVATE_WORKFLOW_ACTORS.set(next, privateActors);
  return next;
}

function restoreFinanceWorkflow(snapshot) {
  check(plain(snapshot), 'INVALID_PERSISTED_WORKFLOW');
  const { participants, ...workflow } = snapshot;
  check(['pricing', 'coupon'].includes(workflow.kind), 'INVALID_REVIEW_KIND');
  publicRef(workflow.publicRef, 'POLICY_REFERENCE');
  safeInt(workflow.version, 'INVALID_VERSION', 1, 2147483647);
  check(/^[a-f0-9]{64}$/.test(workflow.payloadHash), 'INVALID_WORKFLOW_HASH');
  check(['DRAFT', 'SUBMITTED_FOR_REVIEW', 'REVIEWED', 'CHANGES_REQUESTED', 'APPROVED_INACTIVE', 'REJECTED', 'PAUSED_INACTIVE'].includes(workflow.status), 'INVALID_WORKFLOW_STATUS');
  check(workflow.activationState === 'INACTIVE', 'FINANCE_ACTIVATION_FORBIDDEN');
  check(plain(participants) && plain(participants.maker), 'WORKFLOW_SOURCE_REQUIRED');
  const validIdentity = (value) => plain(value) && /^\d{1,18}$/.test(value.staffKey) && typeof value.sessionKey === 'string' && value.sessionKey.length > 0 && value.sessionKey.length <= 100;
  check(validIdentity(participants.maker), 'INVALID_WORKFLOW_ACTOR');
  for (const key of ['reviewer', 'approver']) check(participants[key] == null || validIdentity(participants[key]), 'INVALID_WORKFLOW_ACTOR');
  if (['REVIEWED', 'CHANGES_REQUESTED', 'APPROVED_INACTIVE', 'REJECTED', 'PAUSED_INACTIVE'].includes(workflow.status)) check(validIdentity(participants.reviewer), 'WORKFLOW_REVIEWER_REQUIRED');
  if (['APPROVED_INACTIVE', 'REJECTED', 'PAUSED_INACTIVE'].includes(workflow.status)) check(validIdentity(participants.approver), 'WORKFLOW_APPROVER_REQUIRED');
  const restored = Object.freeze(workflow);
  PRIVATE_WORKFLOW_ACTORS.set(restored, {
    maker: { staffKey: participants.maker.staffKey, sessionKey: participants.maker.sessionKey },
    reviewer: participants.reviewer ? { staffKey: participants.reviewer.staffKey, sessionKey: participants.reviewer.sessionKey } : null,
    approver: participants.approver ? { staffKey: participants.approver.staffKey, sessionKey: participants.approver.sessionKey } : null,
    priorReview: participants.priorReview || null,
  });
  return restored;
}
function snapshotFinanceWorkflow(workflow) {
  check(plain(workflow), 'INVALID_PERSISTED_WORKFLOW');
  const actors = PRIVATE_WORKFLOW_ACTORS.get(workflow);
  check(actors?.maker, 'WORKFLOW_SOURCE_REQUIRED');
  return Object.freeze({
    ...workflow,
    participants: Object.freeze({
      maker: Object.freeze({ ...actors.maker }),
      reviewer: actors.reviewer ? Object.freeze({ ...actors.reviewer }) : null,
      approver: actors.approver ? Object.freeze({ ...actors.approver }) : null,
      priorReview: actors.priorReview ? Object.freeze({ ...actors.priorReview }) : null,
    }),
  });
}
module.exports = {
  FINANCE_ACTIONS, CHARGE_CATEGORIES, CALCULATION_METHODS, BEARERS, COUPON_TYPES, FUNDING_KINDS,
  MEMBERSHIP_PLANS, COUPON_VERTICALS, WAIVABLE_FEE_CODES, FinanceDomainError,
  validateChargePolicyDraft, previewChargePolicy, validateCouponDraft, evaluateCouponPreview,
  generateCouponCodes, nextChargePolicyVersion, nextCouponVersion,
  buildIdempotencyFingerprints, compareIdempotencyReplay,
  createFinanceAuthorizationService, createCouponPreviewService,
  startFinanceReview, reviewFinanceDraft, approveFinanceDraft, resubmitFinanceDraft, pauseCouponDraft,
  restoreFinanceWorkflow, snapshotFinanceWorkflow,
};
