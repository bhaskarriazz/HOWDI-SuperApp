'use strict';

// FIN-CTRL-01 — isolated, non-money simulation engine. No routes, SQL, taxes, charge, or settlement.
// Caller must derive parties, product scope, issued fee obligations, regulatory profiles and trusted triggers from server sources.
// In particular, never accept request.issuedObligation or policy prices/parties directly from a client as authority.
// Never use a preview as an invoice, price offer, entitlement, or payment authorization.

const DOMAINS = Object.freeze([
  'RIDE', 'DELIVERY', 'WORK', 'SHOP_VENDOR', 'ORGANISATION', 'SCHOOL',
  'LEARN_COURSE', 'LEARN_SUBSCRIPTION', 'LEARN_CLASS', 'LEARN_TUTORING', 'LEARN_BATCH',
  'MOVE_FREIGHT', 'MOVE_RENTAL', 'CONNECT_CREATOR', 'HOWDI_ACCOUNT', 'SPARK_AI', 'STUDIO', 'BOOST',
]);

const PRODUCT_MODELS = Object.freeze({
  RIDE: Object.freeze(['PASSENGER_RIDE']),
  DELIVERY: Object.freeze(['COURIER_DELIVERY', 'PARCEL_DELIVERY']),
  LEARN_COURSE: Object.freeze(['COURSE_PURCHASE', 'COURSE_BUNDLE']),
  LEARN_SUBSCRIPTION: Object.freeze(['LEARNER_SUBSCRIPTION']),
  LEARN_CLASS: Object.freeze(['TEACHER_1_TO_1', 'TEACHER_GROUP_CLASS']),
  LEARN_TUTORING: Object.freeze(['TUTORING']),
  LEARN_BATCH: Object.freeze(['BATCH', 'WORKSHOP', 'DOUBT_SESSION']),
  MOVE_FREIGHT: Object.freeze(['GOODS_FREIGHT', 'AGRICULTURAL_TRANSPORT']),
  MOVE_RENTAL: Object.freeze(['VEHICLE_RENTAL']),
  CONNECT_CREATOR: Object.freeze(['FAN_SUBSCRIPTION', 'CREATOR_MEMBERSHIP']),
  HOWDI_ACCOUNT: Object.freeze(['ACCOUNT_PLAN']),
  SHOP_VENDOR: Object.freeze(['PRODUCT_ORDER', 'VENDOR_CONTRACT', 'BUSINESS_ADD_ON']),
  WORK: Object.freeze(['WORK_SERVICE', 'TRACTOR_HIRE', 'MACHINERY_HIRE', 'AGRICULTURAL_OPERATION']),
  ORGANISATION: Object.freeze(['BUSINESS_OS_SUBSCRIPTION', 'INSTITUTION_FEE_OBLIGATION']),
  SCHOOL: Object.freeze(['INSTITUTION_FEE_OBLIGATION']),
  SPARK_AI: Object.freeze(['SPARK_SUBSCRIPTION', 'AI_CREDIT_PACKAGE', 'AI_USAGE_PACKAGE']),
  STUDIO: Object.freeze(['WEBSITE_BUILD', 'LANDING_PAGE', 'SIGNUP_PAGE', 'PREMIUM_TEMPLATE', 'THEME_TEMPLATE', 'BUILDER_PLAN', 'DESIGNER_ROYALTY']),
  BOOST: Object.freeze(['BOOST_PROMOTION']),
});

const LEARN_DOMAINS = new Set(Object.keys(PRODUCT_MODELS).filter(k => k.startsWith('LEARN_')));
const MOVE_DOMAINS = new Set(['RIDE', 'DELIVERY', 'MOVE_FREIGHT', 'MOVE_RENTAL']);
const COMMERCIAL_DOMAINS = new Set([
  'CONNECT_CREATOR', 'HOWDI_ACCOUNT', 'SHOP_VENDOR', 'WORK', 'ORGANISATION', 'SCHOOL', 'SPARK_AI', 'STUDIO', 'BOOST',
]);
const PARTY_KINDS = new Set([
  'LEARNER', 'GUARDIAN', 'PASSENGER', 'SHIPPER', 'RENTER', 'CUSTOMER',
  'TEACHER', 'INSTITUTION', 'VENDOR', 'DRIVER', 'RIDER', 'CARRIER',
  'FREIGHT_OPERATOR', 'VEHICLE_OWNER', 'RENTAL_OPERATOR', 'BUSINESS', 'SERVICE_PROVIDER',
  'USER', 'HOWDI', 'HOWDI_PLATFORM', 'PLATFORM', 'CREATOR', 'DESIGNER', 'SCHOOL',
  'ORGANISATION', 'STARTUP', 'WORKER', 'AGRICULTURAL_OPERATOR', 'SPARK_PROVIDER',
]);

class PricingPolicyError extends Error {
  constructor(code, message) { super(message); this.name = 'PricingPolicyError'; this.code = code; }
}

function enforce(ok, code, message) {
  if (!ok) throw new PricingPolicyError(code, message);
}

function nonnegativeInt(value, label) {
  enforce(Number.isSafeInteger(value) && value >= 0, 'INVALID_AMOUNT', `${label} must be a non-negative safe integer in minor currency units`);
  return value;
}

function positiveInt(value, label, max = 10000) {
  enforce(Number.isSafeInteger(value) && value >= 1 && value <= max, 'INVALID_QUANTITY', `${label} must be a positive safe integer within the preview limit`);
  return value;
}

function rateBps(value, label, max = 10000) {
  nonnegativeInt(value, label);
  enforce(value <= max, 'INVALID_RATE', `${label} exceeds the configured allowed range`);
  return value;
}

function addSafe(...numbers) {
  const n = numbers.reduce((a, b) => a + BigInt(b), 0n);
  enforce(n <= BigInt(Number.MAX_SAFE_INTEGER) && n >= 0n, 'OVERFLOW', 'Amount overflow');
  return Number(n);
}

function signedSumSafe(...numbers) {
  const n = numbers.reduce((a, b) => a + BigInt(b), 0n);
  enforce(n <= BigInt(Number.MAX_SAFE_INTEGER) && n >= -BigInt(Number.MAX_SAFE_INTEGER), 'OVERFLOW', 'Signed amount overflow');
  return Number(n);
}

function multiplySafe(left, right, label = 'Amount') {
  nonnegativeInt(left, `${label} rate`);
  nonnegativeInt(right, `${label} quantity`);
  const product = BigInt(left) * BigInt(right);
  enforce(product <= BigInt(Number.MAX_SAFE_INTEGER), 'OVERFLOW', `${label} overflow`);
  return Number(product);
}

function multiplyDivideHalfUpSafe(rate, quantity, denominator, label = 'Amount') {
  nonnegativeInt(rate, `${label} rate`);
  nonnegativeInt(quantity, `${label} quantity`);
  enforce(Number.isSafeInteger(denominator) && denominator > 0, 'INVALID_POLICY', `${label} denominator must be a positive integer`);
  const d = BigInt(denominator);
  const result = (BigInt(rate) * BigInt(quantity) + d / 2n) / d;
  enforce(result <= BigInt(Number.MAX_SAFE_INTEGER), 'OVERFLOW', `${label} overflow`);
  return Number(result);
}

function percentRoundHalfUp(amount, rate, maxRateBps = 10000) {
  const raw = BigInt(nonnegativeInt(amount, 'Percentage amount')) * BigInt(rateBps(rate, 'Percentage rate', maxRateBps));
  const rounded = (raw + 5000n) / 10000n;
  enforce(rounded <= BigInt(Number.MAX_SAFE_INTEGER), 'OVERFLOW', 'Rate overflow');
  return Number(rounded);
}

function publicRef(value, label) {
  enforce(typeof value === 'string' && /^[A-Za-z][A-Za-z0-9._:-]{2,119}$/.test(value) &&
    !/^\d+$/.test(value) && !/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(value),
  'INVALID_PARTY_REFERENCE', `${label} must be an opaque public reference, not a raw database identifier`);
  return value;
}

function normalizeParties(parties, required) {
  if (parties == null && !required) return null;
  enforce(parties && typeof parties === 'object', 'PARTIES_REQUIRED', 'Payer, supplier, and settlement-owner references are required');
  const out = {};
  for (const key of ['payer', 'supplier', 'settlementOwner']) {
    const party = parties[key];
    enforce(party && typeof party === 'object' && PARTY_KINDS.has(party.kind), 'INVALID_PARTY', `A valid ${key} kind is required`);
    out[key] = Object.freeze({ kind: party.kind, publicRef: publicRef(party.publicRef, `${key} public reference`) });
  }
  return Object.freeze(out);
}

function resolveCommercialParties(policy, request, domain) {
  const parties = normalizeParties(policy.parties, true);
  if (domain === 'SHOP_VENDOR') {
    enforce(parties.supplier.kind === 'VENDOR' && parties.settlementOwner.kind === 'VENDOR' &&
      parties.supplier.publicRef === parties.settlementOwner.publicRef,
    'VENDOR_SETTLEMENT_OWNER_MISMATCH', 'Vendor products must retain the same explicit vendor supplier and settlement owner');
  }
  if ((domain === 'SCHOOL' || request.issuedObligation != null) && request.issuedObligation != null) {
    const obligation = request.issuedObligation;
    enforce(domain === 'SCHOOL' || domain === 'ORGANISATION', 'INVALID_OBLIGATION_DOMAIN', 'Issued fee obligations are supported only for School or Organisation previews');
    enforce(policy.product?.kind === 'INSTITUTION_FEE_OBLIGATION', 'OBLIGATION_PRODUCT_MISMATCH', 'Issued fee obligations may only price an institution fee product');
    enforce(obligation && obligation.status === 'ISSUED' && obligation.source === 'SERVER_ISSUED_RECORD',
      'ISSUED_OBLIGATION_REQUIRED', 'Fee preview requires a server-loaded issued obligation');
    const obligationRef = publicRef(obligation.publicRef, 'issued obligation reference');
    const institutionRef = publicRef(obligation.institutionPublicRef, 'institution reference');
    enforce(obligation.currency === policy.currency, 'CURRENCY_MISMATCH', 'Issued obligation currency must match the preview policy');
    nonnegativeInt(obligation.amountPaise, 'issued obligation amount');
    enforce(['INSTITUTION', 'SCHOOL', 'ORGANISATION'].includes(parties.supplier.kind) &&
      parties.supplier.publicRef === institutionRef &&
      ['INSTITUTION', 'SCHOOL', 'ORGANISATION'].includes(parties.settlementOwner.kind) &&
      parties.settlementOwner.publicRef === institutionRef,
    'INSTITUTION_SETTLEMENT_OWNER_MISMATCH', 'An issued institution fee must retain its institution as supplier and settlement owner');
    return { parties, obligation: { publicRef: obligationRef, institutionPublicRef: institutionRef,
      amountPaise: obligation.amountPaise, currency: obligation.currency, status: 'SERVER_ASSERTED_ISSUED' } };
  }
  return { parties, obligation: null };
}

function monthlyOrYearlyPrice(product, request, label) {
  const billingPeriod = request.billingPeriod;
  enforce(billingPeriod === 'MONTHLY' || billingPeriod === 'YEARLY', 'INVALID_BILLING_PERIOD', 'Choose MONTHLY or YEARLY for preview');
  enforce(request.units == null || request.units === 1, 'INVALID_QUANTITY', 'A recurring product preview covers one period only');
  const pricePaise = nonnegativeInt(billingPeriod === 'MONTHLY' ? product.monthlyPricePaise : product.yearlyPricePaise,
    billingPeriod === 'MONTHLY' ? 'monthlyPricePaise' : 'yearlyPricePaise');
  return { pricePaise, billingPeriod, renewal: 'NOT_EXECUTED', productLabel: label };
}

function calculateCommercialModel(policy, request, resolved) {
  const product = policy.product;
  const domain = policy.domain;
  enforce(policy.currency === 'INR', 'UNSUPPORTED_CURRENCY', 'This commercial preview slice is denominated in integer INR paise');
  enforce(product && typeof product === 'object' && PRODUCT_MODELS[domain]?.includes(product.kind),
    'INVALID_PRODUCT_MODEL', 'A supported commercial product model is required');
  assertNoLegacyPriceInputs(policy, request);
  const { parties, obligation } = resolved;
  let amountPaise;
  let productPreview = { kind: product.kind };
  let revenueSplit = null;

  if (domain === 'CONNECT_CREATOR') {
    const recurring = monthlyOrYearlyPrice(product, request, 'CREATOR_SUBSCRIPTION');
    enforce(product.kind === 'FAN_SUBSCRIPTION' || product.kind === 'CREATOR_MEMBERSHIP', 'INVALID_PRODUCT_MODEL', 'Creator subscriptions must use an approved Connect product kind');
    enforce(parties.supplier.kind === 'CREATOR', 'SUPPLIER_KIND_MISMATCH', 'Creator subscription supplier must be the creator account');
    amountPaise = recurring.pricePaise;
    revenueSplit = policy.charges?.proposedRevenueSplit;
    enforce(revenueSplit, 'REVENUE_SPLIT_REQUIRED', 'Creator subscriptions require an explicit proposed supplier/platform revenue split');
    productPreview = { kind: product.kind, billingPeriod: recurring.billingPeriod, unitPricePaise: amountPaise,
      recurrence: 'ONE_PERIOD_PREVIEW_ONLY', renewal: 'NOT_EXECUTED', revenueShareState: 'PROPOSED' };
  } else if (domain === 'HOWDI_ACCOUNT') {
    enforce(product.kind === 'ACCOUNT_PLAN' && ['HOWDI_MEMBER', 'HOWDI_PLUS', 'HOWDI_PREMIUM'].includes(product.planCode),
      'INVALID_ACCOUNT_PLAN', 'Only HOWDI_MEMBER, HOWDI_PLUS, and HOWDI_PREMIUM plan identifiers are supported');
    const recurring = monthlyOrYearlyPrice(product, request, 'HOWDI_ACCOUNT_PLAN');
    amountPaise = recurring.pricePaise;
    productPreview = { kind: product.kind, planCode: product.planCode, billingPeriod: recurring.billingPeriod,
      unitPricePaise: amountPaise, renewal: 'NOT_EXECUTED', entitlement: 'NOT_ACTIVATED' };
  } else if (domain === 'SHOP_VENDOR') {
    enforce(['PRODUCT_ORDER', 'VENDOR_CONTRACT', 'BUSINESS_ADD_ON'].includes(product.kind), 'INVALID_PRODUCT_MODEL', 'Unsupported Shop/Vendor product model');
    if (product.kind === 'PRODUCT_ORDER') {
      enforce(Array.isArray(product.items) && product.items.length > 0 && Array.isArray(request.items) && request.items.length > 0,
        'ORDER_LINES_REQUIRED', 'Product order requires server-priced catalog lines and requested quantities');
      const catalog = new Map();
      for (const item of product.items) {
        const ref = publicRef(item?.publicRef, 'catalog item reference');
        enforce(!catalog.has(ref), 'DUPLICATE_CATALOG_ITEM', 'Catalog item references must be unique');
        catalog.set(ref, nonnegativeInt(item.unitPricePaise, 'unitPricePaise'));
      }
      const seen = new Set();
      const lines = request.items.map(line => {
        const ref = publicRef(line?.itemRef, 'order item reference');
        enforce(catalog.has(ref), 'ORDER_ITEM_NOT_IN_CATALOG', 'Order item is not present in the selected server catalog');
        enforce(!seen.has(ref), 'DUPLICATE_ORDER_ITEM', 'Each catalog item may appear once in the preview request');
        seen.add(ref);
        const quantity = positiveInt(line.quantity, 'quantity', 1000);
        const unitPricePaise = catalog.get(ref);
        return { itemRef: ref, quantity, unitPricePaise, lineSubtotalPaise: multiplySafe(unitPricePaise, quantity, 'Shop order line') };
      });
      amountPaise = addSafe(...lines.map(line => line.lineSubtotalPaise));
      productPreview = { kind: product.kind, lines, commercialTermsState: 'PREVIEW_ONLY' };
    } else {
      enforce(product.kind !== 'VENDOR_CONTRACT' || product.contractRef != null, 'VENDOR_CONTRACT_REFERENCE_REQUIRED', 'Negotiated vendor contract requires its opaque reference');
      if (product.billingUnit === 'MONTH' || product.billingUnit === 'YEAR') {
        const expected = product.billingUnit === 'MONTH' ? 'MONTHLY' : 'YEARLY';
        const recurring = monthlyOrYearlyPrice(product, request, product.kind);
        enforce(recurring.billingPeriod === expected, 'INVALID_BILLING_PERIOD', 'Contract/add-on billing period does not match its policy unit');
        amountPaise = recurring.pricePaise;
        productPreview = { kind: product.kind, contractRef: product.contractRef ? publicRef(product.contractRef, 'contract reference') : null,
          billingPeriod: recurring.billingPeriod, unitPricePaise: amountPaise, renewal: 'NOT_EXECUTED', contractState: 'PROPOSED' };
      } else {
        enforce(['ONE_TIME', 'JOB'].includes(product.billingUnit), 'INVALID_BILLING_UNIT', 'Vendor contract/add-on must be ONE_TIME, JOB, MONTH, or YEAR');
        enforce(request.units == null || request.units === 1, 'INVALID_QUANTITY', 'This vendor product is one configured unit');
        const unitPricePaise = nonnegativeInt(product.unitPricePaise, 'unitPricePaise');
        amountPaise = unitPricePaise;
        productPreview = { kind: product.kind, contractRef: product.contractRef ? publicRef(product.contractRef, 'contract reference') : null,
          billingUnit: product.billingUnit, units: 1, unitPricePaise, contractState: 'PROPOSED' };
      }
    }
  } else if (domain === 'WORK') {
    enforce(['WORK_SERVICE', 'TRACTOR_HIRE', 'MACHINERY_HIRE', 'AGRICULTURAL_OPERATION'].includes(product.kind), 'INVALID_PRODUCT_MODEL', 'Unsupported Work or agricultural service model');
    enforce(['HOUR', 'EIGHT_HOUR_BLOCK', 'DAY', 'WEEK', 'JOB'].includes(product.billingUnit), 'INVALID_BILLING_UNIT', 'Work pricing unit must be hour, 8-hour block, day, week, or job');
    const units = positiveInt(request.units ?? (product.billingUnit === 'JOB' ? 1 : 0), 'units', 1000);
    const unitPricePaise = nonnegativeInt(product.unitPricePaise, 'unitPricePaise');
    amountPaise = multiplySafe(unitPricePaise, units, 'Work service');
    productPreview = { kind: product.kind, billingUnit: product.billingUnit, units, unitPricePaise,
      serviceExecution: 'NOT_STARTED' };
  } else if (domain === 'ORGANISATION' || domain === 'SCHOOL') {
    if (product.kind === 'INSTITUTION_FEE_OBLIGATION') {
      enforce(obligation, 'ISSUED_OBLIGATION_REQUIRED', 'Fee pricing can only use a server-loaded issued obligation');
      amountPaise = obligation.amountPaise;
      productPreview = { kind: product.kind, obligationRef: obligation.publicRef, institutionPublicRef: obligation.institutionPublicRef,
        amountPaise, currency: obligation.currency, sourceStatus: obligation.status, settlementState: 'NOT_EXECUTED' };
    } else {
      enforce(domain === 'ORGANISATION' && product.kind === 'BUSINESS_OS_SUBSCRIPTION', 'INVALID_PRODUCT_MODEL', 'Unsupported organisation product model');
      const recurring = monthlyOrYearlyPrice(product, request, 'BUSINESS_OS_SUBSCRIPTION');
      amountPaise = recurring.pricePaise;
      productPreview = { kind: product.kind, billingPeriod: recurring.billingPeriod, unitPricePaise: amountPaise,
        renewal: 'NOT_EXECUTED', organisationEntitlement: 'NOT_ACTIVATED' };
    }
  } else if (domain === 'SPARK_AI') {
    if (product.kind === 'SPARK_SUBSCRIPTION') {
      const recurring = monthlyOrYearlyPrice(product, request, 'SPARK_AI_SUBSCRIPTION');
      amountPaise = recurring.pricePaise;
      productPreview = { kind: product.kind, billingPeriod: recurring.billingPeriod, unitPricePaise: amountPaise,
        renewal: 'NOT_EXECUTED', capability: 'NOT_ACTIVATED' };
    } else if (product.kind === 'AI_CREDIT_PACKAGE') {
      enforce(request.units == null || request.units === 1, 'INVALID_QUANTITY', 'An AI credit package is one package preview');
      amountPaise = nonnegativeInt(product.pricePaise, 'pricePaise');
      productPreview = { kind: product.kind, creditsIncluded: positiveInt(product.creditsIncluded, 'creditsIncluded', 1000000),
        billingUnit: 'PACKAGE', packagePricePaise: amountPaise, creditsGranted: false };
    } else {
      enforce(product.kind === 'AI_USAGE_PACKAGE' && ['REQUEST', 'MINUTE', 'TOKEN_BLOCK'].includes(product.billingUnit),
        'INVALID_BILLING_UNIT', 'Spark AI usage unit must be REQUEST, MINUTE, or TOKEN_BLOCK');
      const units = positiveInt(request.units, 'units', 1000000);
      const unitPricePaise = nonnegativeInt(product.unitPricePaise, 'unitPricePaise');
      amountPaise = multiplySafe(unitPricePaise, units, 'Spark usage');
      productPreview = { kind: product.kind, billingUnit: product.billingUnit, units, unitPricePaise,
        capability: 'NOT_EXECUTED' };
    }
  } else if (domain === 'STUDIO') {
    if (product.kind === 'BUILDER_PLAN') {
      const recurring = monthlyOrYearlyPrice(product, request, 'STUDIO_BUILDER_PLAN');
      amountPaise = recurring.pricePaise;
      productPreview = { kind: product.kind, billingPeriod: recurring.billingPeriod, unitPricePaise: amountPaise,
        renewal: 'NOT_EXECUTED', builderAccess: 'NOT_ACTIVATED' };
    } else {
      const validKinds = ['WEBSITE_BUILD', 'LANDING_PAGE', 'SIGNUP_PAGE', 'PREMIUM_TEMPLATE', 'THEME_TEMPLATE', 'DESIGNER_ROYALTY'];
      enforce(validKinds.includes(product.kind), 'INVALID_PRODUCT_MODEL', 'Unsupported Studio product model');
      enforce(request.units == null || request.units === 1, 'INVALID_QUANTITY', 'Studio deliverables are one configured unit');
      amountPaise = nonnegativeInt(product.pricePaise, 'pricePaise');
      if (product.kind === 'DESIGNER_ROYALTY') {
        revenueSplit = policy.charges?.proposedRevenueSplit;
        enforce(revenueSplit, 'REVENUE_SPLIT_REQUIRED', 'Designer royalty previews require an explicit proposed supplier/platform split');
      }
      productPreview = { kind: product.kind, billingUnit: 'ONE_TIME', unitPricePaise: amountPaise,
        deliverable: 'NOT_CREATED', ...(product.kind === 'DESIGNER_ROYALTY' ? { royaltyState: 'PROPOSED' } : {}) };
    }
  } else {
    enforce(product.kind === 'BOOST_PROMOTION', 'INVALID_PRODUCT_MODEL', 'Unsupported Boost product model');
    const budget = nonnegativeInt(request.proposedBudgetPaise, 'proposedBudgetPaise');
    const min = nonnegativeInt(product.minimumBudgetPaise, 'minimumBudgetPaise');
    const max = nonnegativeInt(product.maximumBudgetPaise, 'maximumBudgetPaise');
    enforce(max >= min && budget >= min && budget <= max, 'BOOST_BUDGET_OUT_OF_RANGE', 'Proposed Boost budget must fit the configured preview range');
    enforce(request.serviceAmountPaise == null || request.serviceAmountPaise === 0, 'CLIENT_PRICE_NOT_ALLOWED', 'Use proposedBudgetPaise for a Boost preview');
    amountPaise = budget;
    productPreview = { kind: product.kind, proposedBudgetPaise: budget, paidDelivery: false, moderation: 'NOT_REQUESTED', campaign: 'NOT_CREATED' };
  }

  enforce(Number.isSafeInteger(amountPaise) && amountPaise >= 0, 'INVALID_AMOUNT', 'Commercial preview amount must be integer paise');
  if (revenueSplit) {
    const supplierShareBps = rateBps(revenueSplit.supplierShareBps, 'supplierShareBps');
    const platformCommissionBps = rateBps(revenueSplit.platformCommissionBps, 'platformCommissionBps');
    enforce(supplierShareBps + platformCommissionBps === 10000, 'INVALID_REVENUE_SPLIT', 'Proposed supplier share and platform commission must explicitly total 10000 basis points');
    productPreview = { ...productPreview, proposedRevenueSplit: { supplierShareBps, platformCommissionBps, state: 'PROPOSED' } };
  }
  const commissionPolicy = policy.charges?.commissionPolicy;
  enforce(commissionPolicy == null || ['FIXED', 'PERCENTAGE', 'TIERED'].includes(commissionPolicy.mode),
    'INVALID_COMMISSION_POLICY', 'Commission policy mode must be FIXED, PERCENTAGE, or TIERED');
  enforce(policy.charges?.proposedRevenueSplit == null || revenueSplit != null,
    'UNSUPPORTED_REVENUE_SPLIT', 'Proposed revenue splits are supported only for creator subscriptions and designer royalties');
  enforce(commissionPolicy == null || (policy.charges?.commissionBps ?? 0) === 0,
    'DUPLICATE_COMMISSION_POLICY', 'Use either the legacy commissionBps field or the configured commission policy, not both');
  enforce(!revenueSplit || commissionPolicy == null && (policy.charges?.commissionBps ?? 0) === 0,
    'DUPLICATE_COMMISSION_POLICY', 'An explicit revenue split cannot be combined with a second commission policy');
  return {
    serviceBasePaise: amountPaise, fixedPaise: 0, perKmPaise: 0, perMinutePaise: 0,
    distanceMeters: 0, durationMinutes: 0, waitingPerMinutePaise: 0, waitingMinutes: 0, weightPaise: 0,
    productPreview: { ...productPreview, discountState: policy.charges?.discountPolicy ? 'PROPOSED' : 'UNCONFIGURED' },
    parties, commissionPolicy, revenueSplit,
    obligation,
  };
}

function calculateCommission(supplierGross, charges, derived) {
  if (derived.revenueSplit) {
    const supplierSharePaise = percentRoundHalfUp(supplierGross, derived.revenueSplit.supplierShareBps);
    return { commissionPaise: supplierGross - supplierSharePaise, supplierSharePaise,
      commissionMode: 'PROPOSED_REVENUE_SPLIT', commissionRateBps: derived.revenueSplit.platformCommissionBps };
  }
  const policy = charges.commissionPolicy;
  if (!policy) return { commissionPaise: percentRoundHalfUp(supplierGross, rateBps(charges.commissionBps ?? 0, 'commissionBps')),
    supplierSharePaise: null, commissionMode: 'PERCENTAGE', commissionRateBps: charges.commissionBps ?? 0 };
  if (policy.mode === 'FIXED') {
    const commissionPaise = nonnegativeInt(policy.amountPaise, 'commissionPolicy.amountPaise');
    enforce(commissionPaise <= supplierGross, 'COMMISSION_EXCEEDS_GROSS', 'Fixed commission cannot exceed supplier gross');
    return { commissionPaise, supplierSharePaise: null, commissionMode: 'FIXED', commissionRateBps: null };
  }
  if (policy.mode === 'PERCENTAGE') {
    const commissionRateBps = rateBps(policy.rateBps, 'commissionPolicy.rateBps');
    return { commissionPaise: percentRoundHalfUp(supplierGross, commissionRateBps), supplierSharePaise: null,
      commissionMode: 'PERCENTAGE', commissionRateBps };
  }
  enforce(policy.mode === 'TIERED' && policy.calculation === 'FLAT_BRACKET' && Array.isArray(policy.tiers) && policy.tiers.length > 0,
    'INVALID_COMMISSION_POLICY', 'Tiered commission must explicitly declare FLAT_BRACKET tiers');
  let previousMax = -1;
  let selected = null;
  for (let i = 0; i < policy.tiers.length; i += 1) {
    const tier = policy.tiers[i];
    const max = tier.maxSupplierGrossPaise == null ? null : nonnegativeInt(tier.maxSupplierGrossPaise, 'tier.maxSupplierGrossPaise');
    enforce(max == null ? i === policy.tiers.length - 1 : max > previousMax, 'INVALID_COMMISSION_POLICY', 'Commission tiers must be increasing with only the final tier open-ended');
    if (max != null) previousMax = max;
    if (max == null || supplierGross <= max) { selected = tier; break; }
  }
  enforce(selected, 'INVALID_COMMISSION_POLICY', 'Commission tiers must cover every supplier gross amount');
  const commissionRateBps = rateBps(selected.rateBps, 'tier.rateBps');
  return { commissionPaise: percentRoundHalfUp(supplierGross, commissionRateBps), supplierSharePaise: null,
    commissionMode: 'TIERED_FLAT_BRACKET', commissionRateBps };
}

function calculateDiscount(supplierGross, charges) {
  const policy = charges.discountPolicy;
  if (policy == null) return { amountPaise: 0, fundedBy: 'NONE' };
  enforce(policy && typeof policy === 'object' && ['PLATFORM', 'SUPPLIER'].includes(policy.fundedBy),
    'INVALID_DISCOUNT_POLICY', 'Discount must have an explicit PLATFORM or SUPPLIER funding owner');
  const hasAmount = policy.amountPaise != null;
  const hasRate = policy.rateBps != null;
  enforce(hasAmount !== hasRate, 'INVALID_DISCOUNT_POLICY', 'Specify exactly one fixed or percentage discount');
  const amountPaise = hasAmount ? nonnegativeInt(policy.amountPaise, 'discountPolicy.amountPaise')
    : percentRoundHalfUp(supplierGross, rateBps(policy.rateBps, 'discountPolicy.rateBps'));
  enforce(amountPaise <= supplierGross, 'DISCOUNT_EXCEEDS_GROSS', 'Discount cannot exceed supplier gross');
  return { amountPaise, fundedBy: policy.fundedBy };
}

function normalizeLearnPayerPolicy(value, payerKind) {
  enforce(value && typeof value === 'object' && Array.isArray(value.allowedPayerTypes) && value.allowedPayerTypes.length > 0,
    'PAYER_POLICY_REQUIRED', 'Learn previews require explicit allowed payer types');
  const allowed = [...new Set(value.allowedPayerTypes)];
  enforce(allowed.every(kind => kind === 'LEARNER' || kind === 'GUARDIAN'), 'INVALID_PAYER_POLICY', 'Learn payer types must be LEARNER or GUARDIAN');
  enforce(allowed.includes(payerKind), 'PAYER_NOT_ALLOWED', 'Preview payer type is not allowed by this policy');
  const guardianRelationshipRequired = value.guardianRelationshipRequired === true;
  enforce(!allowed.includes('GUARDIAN') || guardianRelationshipRequired, 'GUARDIAN_RELATIONSHIP_REQUIRED', 'Guardian payer policy must require a verified student relationship');
  return Object.freeze({
    allowedPayerTypes: Object.freeze(allowed),
    guardianRelationshipRequired,
    authorization: payerKind === 'GUARDIAN' ? 'SERVER_RELATIONSHIP_CHECK_REQUIRED' : 'AUTHENTICATED_LEARNER_REQUIRED',
  });
}

function normalizeCancellationPolicy(value) {
  const source = value || {};
  const cancelCutoffMinutes = source.cancelCutoffMinutes == null ? null : nonnegativeInt(source.cancelCutoffMinutes, 'cancelCutoffMinutes');
  const cancellationRefundBps = source.cancellationRefundBps == null ? null : rateBps(source.cancellationRefundBps, 'cancellationRefundBps');
  const reschedulingAllowed = source.reschedulingAllowed == null ? null : source.reschedulingAllowed;
  enforce(reschedulingAllowed == null || typeof reschedulingAllowed === 'boolean', 'INVALID_CANCELLATION_POLICY', 'reschedulingAllowed must be boolean or null');
  const rescheduleCutoffMinutes = source.rescheduleCutoffMinutes == null ? null : nonnegativeInt(source.rescheduleCutoffMinutes, 'rescheduleCutoffMinutes');
  const maxReschedules = source.maxReschedules == null ? null : nonnegativeInt(source.maxReschedules, 'maxReschedules');
  enforce(reschedulingAllowed !== false || maxReschedules == null || maxReschedules === 0,
    'INVALID_CANCELLATION_POLICY', 'A disabled reschedule policy cannot allow reschedules');
  const configured = [cancelCutoffMinutes, cancellationRefundBps, reschedulingAllowed, rescheduleCutoffMinutes, maxReschedules].some(v => v != null);
  return Object.freeze({
    state: configured ? 'PROPOSED' : 'UNCONFIGURED',
    cancelCutoffMinutes,
    cancellationRefundBps,
    reschedulingAllowed,
    rescheduleCutoffMinutes,
    maxReschedules,
  });
}

function assertNoLegacyPriceInputs(policy, request) {
  const c = policy.charges || {};
  for (const key of ['baseFarePaise', 'perKmPaise', 'perMinutePaise', 'waitingPerMinutePaise', 'perKgPaise']) {
    enforce(nonnegativeInt(c[key] ?? 0, key) === 0, 'DUPLICATE_PRICE_COMPONENT', `${key} must be zero for this product model`);
  }
  enforce(request.serviceAmountPaise == null || nonnegativeInt(request.serviceAmountPaise, 'serviceAmountPaise') === 0,
    'CLIENT_PRICE_NOT_ALLOWED', 'Product-model prices must come from the selected policy, not a supplied service amount');
}

function calculateLearnModel(policy, request, parties) {
  const product = policy.product;
  enforce(product && typeof product === 'object' && PRODUCT_MODELS[policy.domain]?.includes(product.kind),
    'INVALID_PRODUCT_MODEL', 'A supported Learn product model is required');
  assertNoLegacyPriceInputs(policy, request);
  enforce(parties, 'PARTIES_REQUIRED', 'Learn previews require payer, supplier, and settlement-owner references');
  const payerPolicy = normalizeLearnPayerPolicy(policy.payerPolicy, parties.payer.kind);
  const cancellationPolicy = normalizeCancellationPolicy(policy.cancellationPolicy);
  let amountPaise;
  let productPreview;

  if (policy.domain === 'LEARN_COURSE') {
    enforce(product.billingUnit === 'ONE_TIME', 'INVALID_PRODUCT_MODEL', 'Course and bundle purchases must use ONE_TIME pricing');
    amountPaise = nonnegativeInt(product.pricePaise, 'pricePaise');
    enforce(request.units == null || request.units === 1, 'INVALID_QUANTITY', 'A course or bundle purchase is one purchase unit');
    productPreview = { kind: product.kind, billingUnit: 'ONE_TIME', units: 1, unitPricePaise: amountPaise };
  } else if (policy.domain === 'LEARN_SUBSCRIPTION') {
    enforce(product.kind === 'LEARNER_SUBSCRIPTION', 'INVALID_PRODUCT_MODEL', 'A learner subscription model is required');
    const billingPeriod = request.billingPeriod;
    enforce(billingPeriod === 'MONTHLY' || billingPeriod === 'YEARLY', 'INVALID_BILLING_PERIOD', 'Choose MONTHLY or YEARLY for preview');
    enforce(request.units == null || request.units === 1, 'INVALID_QUANTITY', 'A subscription preview covers one period only');
    amountPaise = billingPeriod === 'MONTHLY'
      ? nonnegativeInt(product.monthlyPricePaise, 'monthlyPricePaise')
      : nonnegativeInt(product.yearlyPricePaise, 'yearlyPricePaise');
    productPreview = { kind: product.kind, billingPeriod, units: 1, unitPricePaise: amountPaise, renewal: 'NOT_EXECUTED' };
  } else if (policy.domain === 'LEARN_CLASS') {
    const units = positiveInt(request.units, 'units', 1000);
    const allowedUnits = product.kind === 'TEACHER_1_TO_1' || product.kind === 'TEACHER_GROUP_CLASS'
      ? ['SESSION', 'HOUR', 'DAY', 'WEEK'] : [];
    enforce(allowedUnits.includes(product.billingUnit), 'INVALID_BILLING_UNIT', 'Teacher classes must be priced per session, hour, day, or week');
    const participantCount = positiveInt(request.participantCount ?? (product.kind === 'TEACHER_1_TO_1' ? 1 : 0), 'participantCount', 500);
    enforce(product.kind !== 'TEACHER_1_TO_1' || participantCount === 1, 'INVALID_PARTICIPANT_COUNT', 'A 1:1 class has exactly one learner');
    enforce(product.kind !== 'TEACHER_GROUP_CLASS' || participantCount >= 2, 'INVALID_PARTICIPANT_COUNT', 'A group class requires at least two learners');
    const unitPricePaise = nonnegativeInt(product.unitPricePaise, 'unitPricePaise');
    amountPaise = multiplySafe(unitPricePaise, units, 'Teacher class');
    productPreview = { kind: product.kind, billingUnit: product.billingUnit, units, participantCount, unitPricePaise };
  } else if (policy.domain === 'LEARN_TUTORING') {
    enforce(product.kind === 'TUTORING' && ['HOUR', 'DAY', 'WEEK'].includes(product.billingUnit),
      'INVALID_BILLING_UNIT', 'Tutoring must be priced per hour, day, or week');
    const units = positiveInt(request.units, 'units', 1000);
    const unitPricePaise = nonnegativeInt(product.unitPricePaise, 'unitPricePaise');
    amountPaise = multiplySafe(unitPricePaise, units, 'Tutoring');
    productPreview = { kind: product.kind, billingUnit: product.billingUnit, units, unitPricePaise };
  } else {
    enforce(['BATCH', 'WORKSHOP', 'DOUBT_SESSION'].includes(product.kind) && product.billingUnit === 'SEAT',
      'INVALID_BILLING_UNIT', 'Batch, workshop, and doubt-session products are priced per seat');
    const seatCount = positiveInt(request.seatCount, 'seatCount', 500);
    const pricePerSeatPaise = nonnegativeInt(product.pricePerSeatPaise, 'pricePerSeatPaise');
    amountPaise = multiplySafe(pricePerSeatPaise, seatCount, 'Learn seats');
    productPreview = { kind: product.kind, billingUnit: 'SEAT', seatCount, pricePerSeatPaise };
  }

  return {
    serviceBasePaise: amountPaise,
    fixedPaise: 0,
    perKmPaise: 0,
    perMinutePaise: 0,
    distanceMeters: 0,
    durationMinutes: 0,
    waitingPerMinutePaise: 0,
    waitingMinutes: 0,
    weightPaise: 0,
    productPreview: { ...productPreview, payerPolicy, cancellationPolicy },
    parties,
  };
}

function calculateMoveFreightModel(policy, request, parties) {
  const product = policy.product;
  enforce(product && PRODUCT_MODELS.MOVE_FREIGHT.includes(product.kind), 'INVALID_PRODUCT_MODEL', 'Goods-freight or agricultural-transport product model is required');
  enforce(parties, 'PARTIES_REQUIRED', 'Move previews require payer, supplier, and settlement-owner references');
  enforce(request.serviceAmountPaise == null || nonnegativeInt(request.serviceAmountPaise, 'serviceAmountPaise') === 0,
    'CLIENT_PRICE_NOT_ALLOWED', 'Freight price must be calculated from configured rates, not a supplied service amount');
  const c = policy.charges || {};
  const weightGrams = nonnegativeInt(request.cargoWeightGrams ?? 0, 'cargoWeightGrams');
  enforce(weightGrams <= 100000000, 'INPUT_RANGE', 'Cargo weight exceeds the preview limit');
  const perKgPaise = nonnegativeInt(c.perKgPaise ?? 0, 'perKgPaise');
  enforce(perKgPaise === 0 || weightGrams > 0, 'CARGO_WEIGHT_REQUIRED', 'A positive cargo weight is required when a per-kilogram rate is configured');
  return {
    serviceBasePaise: 0,
    fixedPaise: nonnegativeInt(c.baseFarePaise ?? 0, 'baseFarePaise'),
    perKmPaise: nonnegativeInt(c.perKmPaise ?? 0, 'perKmPaise'),
    perMinutePaise: nonnegativeInt(c.perMinutePaise ?? 0, 'perMinutePaise'),
    distanceMeters: nonnegativeInt(request.distanceMeters ?? 0, 'distanceMeters'),
    durationMinutes: nonnegativeInt(request.durationMinutes ?? 0, 'durationMinutes'),
    waitingPerMinutePaise: nonnegativeInt(c.waitingPerMinutePaise ?? 0, 'waitingPerMinutePaise'),
    waitingMinutes: nonnegativeInt(request.waitingMinutes ?? 0, 'waitingMinutes'),
    weightPaise: multiplyDivideHalfUpSafe(perKgPaise, weightGrams, 1000, 'Freight weight'),
    productPreview: { kind: product.kind, cargoWeightGrams: weightGrams },
    parties,
  };
}

function calculateMoveRentalModel(policy, request, parties) {
  const product = policy.product;
  enforce(product && product.kind === 'VEHICLE_RENTAL' && ['HOUR', 'DAY', 'WEEK', 'MONTH'].includes(product.billingUnit),
    'INVALID_PRODUCT_MODEL', 'Vehicle rental must specify an hourly, daily, weekly, or monthly rate');
  enforce(parties, 'PARTIES_REQUIRED', 'Rental previews require payer, supplier, and settlement-owner references');
  assertNoLegacyPriceInputs(policy, request);
  for (const key of ['durationMinutes', 'waitingMinutes']) {
    enforce(request[key] == null || nonnegativeInt(request[key], key) === 0,
      'RENTAL_TIME_UNIT_CONFLICT', 'Rental time is expressed by rentalUnits, not trip duration or waiting time');
  }
  const units = positiveInt(request.rentalUnits, 'rentalUnits', 1000);
  const unitPricePaise = nonnegativeInt(product.unitPricePaise, 'unitPricePaise');
  const rentalChargePaise = multiplySafe(unitPricePaise, units, 'Rental');
  const includedKmPerUnit = nonnegativeInt(product.includedKmPerUnit ?? 0, 'includedKmPerUnit');
  const allowedDistanceMeters = multiplySafe(multiplySafe(includedKmPerUnit, units, 'Included rental kilometres'), 1000, 'Included rental metres');
  const distanceMeters = nonnegativeInt(request.distanceMeters ?? 0, 'distanceMeters');
  enforce(distanceMeters <= 1000000, 'INPUT_RANGE', 'Rental distance exceeds the preview limit');
  const excessDistanceMeters = Math.max(0, distanceMeters - allowedDistanceMeters);
  const excessKmPaise = nonnegativeInt(product.excessKmPaisePerKm ?? 0, 'excessKmPaisePerKm');
  const excessChargePaise = multiplyDivideHalfUpSafe(excessKmPaise, excessDistanceMeters, 1000, 'Rental excess-distance');
  const refundableDepositPaise = product.refundableDepositPaise == null ? null : nonnegativeInt(product.refundableDepositPaise, 'refundableDepositPaise');
  const potentialDamageLiabilityCapPaise = product.potentialDamageLiabilityCapPaise == null
    ? null : nonnegativeInt(product.potentialDamageLiabilityCapPaise, 'potentialDamageLiabilityCapPaise');
  return {
    serviceBasePaise: addSafe(rentalChargePaise, excessChargePaise),
    fixedPaise: 0,
    perKmPaise: 0,
    perMinutePaise: 0,
    distanceMeters: 0,
    durationMinutes: 0,
    waitingPerMinutePaise: 0,
    waitingMinutes: 0,
    weightPaise: 0,
    productPreview: {
      kind: product.kind, billingUnit: product.billingUnit, rentalUnits: units, unitPricePaise,
      rentalChargePaise, includedKmPerUnit, includedAllowanceMeters: allowedDistanceMeters,
      actualDistanceMeters: distanceMeters, excessDistanceMeters, excessKmPaisePerKm: excessKmPaise,
      excessChargePaise, refundableDepositPaise, potentialDamageLiabilityCapPaise,
      depositIncludedInPricingSubtotal: false, damageLiabilityCharged: false,
    },
    parties,
  };
}

function deriveInputs(policy, request, charges) {
  if (COMMERCIAL_DOMAINS.has(policy.domain) && policy.product != null) {
    const resolved = resolveCommercialParties(policy, request, policy.domain);
    return calculateCommercialModel(policy, request, resolved);
  }
  const requiresParties = LEARN_DOMAINS.has(policy.domain) || policy.domain === 'MOVE_FREIGHT' || policy.domain === 'MOVE_RENTAL';
  const parties = normalizeParties(policy.parties, requiresParties);
  if (LEARN_DOMAINS.has(policy.domain)) return calculateLearnModel(policy, request, parties);
  if (policy.domain === 'MOVE_FREIGHT') return calculateMoveFreightModel(policy, request, parties);
  if (policy.domain === 'MOVE_RENTAL') return calculateMoveRentalModel(policy, request, parties);

  const move = MOVE_DOMAINS.has(policy.domain);
  let productPreview = null;
  if (policy.product != null) {
    enforce(PRODUCT_MODELS[policy.domain]?.includes(policy.product.kind), 'INVALID_PRODUCT_MODEL', 'Product kind does not match the selected domain');
    productPreview = { kind: policy.product.kind };
  }
  return {
    serviceBasePaise: nonnegativeInt(request.serviceAmountPaise, 'serviceAmountPaise'),
    fixedPaise: nonnegativeInt(charges.baseFarePaise ?? 0, 'baseFarePaise'),
    perKmPaise: nonnegativeInt(charges.perKmPaise ?? 0, 'perKmPaise'),
    perMinutePaise: nonnegativeInt(charges.perMinutePaise ?? 0, 'perMinutePaise'),
    distanceMeters: nonnegativeInt(request.distanceMeters ?? 0, 'distanceMeters'),
    durationMinutes: nonnegativeInt(request.durationMinutes ?? 0, 'durationMinutes'),
    waitingPerMinutePaise: move ? nonnegativeInt(charges.waitingPerMinutePaise ?? 0, 'waitingPerMinutePaise') : 0,
    waitingMinutes: move ? nonnegativeInt(request.waitingMinutes ?? 0, 'waitingMinutes') : 0,
    weightPaise: 0,
    productPreview,
    parties,
  };
}

function applyMoveRegulatoryChecks(policy, request, customerBeforeTax, partnerNet, supplierGross) {
  const deliveryProductSelected = policy.domain === 'DELIVERY' && policy.product != null;
  const required = policy.domain === 'RIDE' || policy.domain === 'MOVE_FREIGHT' || policy.domain === 'MOVE_RENTAL' ||
    deliveryProductSelected || policy.requireApprovedRegulatoryProfile === true;
  const legal = request.regulatory;
  if (!required && legal == null) return;
  enforce(legal?.fromApprovedCatalog === true, 'LEGAL_PROFILE_REQUIRED', 'Move preview requires a separately approved jurisdiction/product rule');
  const cap = policy.domain === 'RIDE'
    ? nonnegativeInt(legal.maxPreTaxFarePaise, 'maxPreTaxFarePaise')
    : nonnegativeInt(legal.maxPreTaxChargePaise, 'maxPreTaxChargePaise');
  const minShare = policy.domain === 'RIDE'
    ? rateBps(legal.minPartnerShareBps ?? 0, 'minPartnerShareBps')
    : rateBps(legal.minSupplierShareBps ?? 0, 'minSupplierShareBps');
  enforce(customerBeforeTax <= cap, 'REGULATED_FARE_CAP', 'Pre-tax preview exceeds configured jurisdiction/product cap');
  enforce(partnerNet >= percentRoundHalfUp(supplierGross, minShare), 'REGULATED_PARTNER_SHARE', 'Supplier net is below configured minimum share');
}

function calculatePricingPreview(policy, request) {
  enforce(policy && typeof policy === 'object' && request && typeof request === 'object', 'INVALID_POLICY', 'Policy and request are required');
  enforce(DOMAINS.includes(policy.domain), 'INVALID_DOMAIN', 'Unsupported domain');
  enforce(['DRAFT', 'REVIEW_PENDING', 'APPROVED_PREVIEW'].includes(policy.status), 'NOT_SIMULATABLE', 'Only non-live policy versions can be simulated');
  enforce(/^[A-Za-z0-9._:-]{3,80}$/.test(String(policy.id || '')) && Number.isSafeInteger(policy.version) && policy.version > 0,
    'INVALID_VERSION', 'Policy reference and version required');
  enforce(/^[A-Z]{3}$/.test(String(policy.currency || '')), 'INVALID_CURRENCY', 'Currency code required');
  enforce(policy.scope && /^[A-Z]{2}$/.test(String(policy.scope.countryCode || '')), 'INVALID_SCOPE', 'Country scope required');
  enforce(request.domain === policy.domain && request.currency === policy.currency, 'SCOPE_MISMATCH', 'Domain/currency must match the selected policy');
  for (const key of ['countryCode', 'stateCode', 'cityCode', 'partnerRef', 'vehicleClass', 'serviceClass']) {
    if (policy.scope[key] != null) enforce(String(request.scope?.[key] || '') === String(policy.scope[key]), 'SCOPE_MISMATCH', `${key} does not match selected policy`);
  }
  const now = Date.parse(request.at), from = Date.parse(policy.effectiveFrom), to = policy.effectiveUntil ? Date.parse(policy.effectiveUntil) : null;
  enforce(Number.isFinite(now) && Number.isFinite(from) && (to === null || Number.isFinite(to) && to > from), 'INVALID_DATE', 'Valid effective/quote timestamps required');
  enforce(now >= from && (to === null || now < to), 'POLICY_NOT_EFFECTIVE', 'This policy is not effective at the preview time');

  const c = policy.charges || {};
  const derived = deriveInputs(policy, request, c);
  const base = derived.serviceBasePaise;
  const fixed = derived.fixedPaise;
  const kmRate = derived.perKmPaise;
  const minuteRate = derived.perMinutePaise;
  const metres = nonnegativeInt(derived.distanceMeters, 'distanceMeters');
  const minutes = nonnegativeInt(derived.durationMinutes, 'durationMinutes');
  const waitingRate = nonnegativeInt(derived.waitingPerMinutePaise, 'waitingPerMinutePaise');
  const waitingMinutes = nonnegativeInt(derived.waitingMinutes, 'waitingMinutes');
  enforce(metres <= 1000000 && minutes <= 10080 && waitingMinutes <= 10080, 'INPUT_RANGE', 'Distance or time beyond safe simulation bounds');
  const distance = multiplyDivideHalfUpSafe(kmRate, metres, 1000, 'Distance');
  const time = multiplySafe(minuteRate, minutes, 'Time');
  const waiting = multiplySafe(waitingRate, waitingMinutes, 'Waiting');
  const weight = nonnegativeInt(derived.weightPaise, 'weightPaise');
  const serviceSubtotal = addSafe(base, fixed, distance, time, waiting, weight);
  const commissionBps = rateBps(c.commissionBps ?? 0, 'commissionBps');
  const peakBps = rateBps(c.peakSurchargeBps ?? 0, 'peakSurchargeBps', 20000);
  const weatherBps = rateBps(c.adverseWeatherSurchargeBps ?? 0, 'adverseWeatherSurchargeBps', 20000);
  const surgeCapBps = rateBps(c.maxSurchargeBps ?? 0, 'maxSurchargeBps', 20000);
  enforce(peakBps <= surgeCapBps && weatherBps <= surgeCapBps, 'SURGE_CAP_CONFLICT', 'Configured surge exceeds its maximum');
  const weather = request.conditions?.weatherSeverity ?? 'SAFE';
  enforce(['SAFE', 'ADVERSE', 'UNSAFE'].includes(weather), 'INVALID_WEATHER', 'Unknown weather classification');
  if (weather === 'UNSAFE') throw new PricingPolicyError('UNSAFE_SERVICE_SUSPENDED', 'Unsafe weather or road condition: suspend service, do not surge');
  const peak = request.conditions?.isPeak === true;
  if ((peak && peakBps > 0) || (weather === 'ADVERSE' && weatherBps > 0)) {
    enforce(request.trustedSignals === true, 'UNVERIFIED_TRIGGER', 'Peak/weather adjustments require verified server-side signals');
  }
  const usedSurgeBps = Math.max(peak ? peakBps : 0, weather === 'ADVERSE' ? weatherBps : 0);
  const surcharge = percentRoundHalfUp(serviceSubtotal, usedSurgeBps, 20000);
  const supplierGross = addSafe(serviceSubtotal, surcharge);
  const commissionResult = calculateCommission(supplierGross, c, derived);
  const commission = commissionResult.commissionPaise;
  const platform = nonnegativeInt(c.platformFeePaise ?? 0, 'platformFeePaise');
  const customerFee = nonnegativeInt(c.customerFeePaise ?? 0, 'customerFeePaise');
  let customerFeeBeneficiary = null;
  if (customerFee > 0) {
    enforce(c.customerFeeBeneficiary && PARTY_KINDS.has(c.customerFeeBeneficiary.kind), 'CUSTOMER_FEE_BENEFICIARY_REQUIRED', 'Customer fee requires an explicit beneficiary');
    customerFeeBeneficiary = Object.freeze({ kind: c.customerFeeBeneficiary.kind,
      publicRef: publicRef(c.customerFeeBeneficiary.publicRef, 'customer fee beneficiary reference') });
  }
  const discount = calculateDiscount(supplierGross, c);
  const isNewCommercialModel = COMMERCIAL_DOMAINS.has(policy.domain) && policy.product != null;
  let gateway = 0;
  let bearer = c.gatewayCostBearer ?? (isNewCommercialModel ? null : 'PLATFORM');
  let providerCostStatus = 'CONFIGURED';
  if (isNewCommercialModel && c.gatewayFeeBps == null && c.gatewayFixedPaise == null) {
    gateway = null;
    bearer = 'UNCONFIGURED';
    providerCostStatus = 'UNCONFIGURED';
  } else {
    if (isNewCommercialModel) enforce(c.gatewayFeeBps != null && c.gatewayFixedPaise != null,
      'PROVIDER_COST_POLICY_INCOMPLETE', 'New commercial previews require both gateway rate and fixed-cost fields when provider costs are configured');
    const gatewayBps = rateBps(c.gatewayFeeBps ?? 0, 'gatewayFeeBps');
    const gatewayFixed = nonnegativeInt(c.gatewayFixedPaise ?? 0, 'gatewayFixedPaise');
    gateway = addSafe(percentRoundHalfUp(supplierGross, gatewayBps), gatewayFixed);
    if (isNewCommercialModel && gateway === 0 && bearer == null) bearer = 'NONE';
  }
  enforce(['PLATFORM', 'PARTNER', 'CUSTOMER', 'NONE', 'UNCONFIGURED'].includes(bearer), 'INVALID_GATEWAY_BEARER', 'Unsupported fee bearer');
  enforce(bearer !== 'CUSTOMER' || policy.legalCustomerPassThroughApproved === true,
    'PASS_THROUGH_NOT_APPROVED', 'Gateway fees cannot be passed to customers without legal/contract authorization');
  enforce(bearer !== 'NONE' || gateway === 0, 'INVALID_GATEWAY_BEARER', 'NONE is valid only when provider cost is explicitly zero');
  enforce(bearer !== 'UNCONFIGURED' || gateway === null, 'INVALID_GATEWAY_BEARER', 'Unconfigured provider cost must remain null');
  const knownGateway = gateway ?? 0;
  const gatewayOnCustomer = bearer === 'CUSTOMER' ? knownGateway : 0;
  const gatewayOnPartner = bearer === 'PARTNER' ? knownGateway : 0;
  const gatewayOnPlatform = bearer === 'PLATFORM' ? knownGateway : 0;
  const partnerGross = commissionResult.supplierSharePaise ?? (supplierGross - commission);
  const supplierDiscount = discount.fundedBy === 'SUPPLIER' ? discount.amountPaise : 0;
  const platformDiscount = discount.fundedBy === 'PLATFORM' ? discount.amountPaise : 0;
  const partnerNet = partnerGross - supplierDiscount - gatewayOnPartner;
  enforce(partnerNet >= 0 && partnerNet >= nonnegativeInt(c.minPartnerNetPaise ?? 0, 'minPartnerNetPaise'), 'PARTNER_FLOOR', 'Partner net would violate the approved floor');
  const customerBeforeDiscount = addSafe(supplierGross, platform, customerFee, gatewayOnCustomer);
  enforce(discount.amountPaise <= customerBeforeDiscount, 'DISCOUNT_EXCEEDS_CUSTOMER_CHARGES', 'Preview discount cannot exceed the pre-tax customer subtotal');
  const customerBeforeTax = customerBeforeDiscount - discount.amountPaise;
  const howdiBeforeTax = providerCostStatus === 'UNCONFIGURED' ? null
    : signedSumSafe(commission, platform, -gatewayOnPlatform, -platformDiscount);

  if (policy.domain === 'RIDE' || policy.domain === 'DELIVERY' || policy.domain === 'MOVE_FREIGHT' || policy.domain === 'MOVE_RENTAL') {
    applyMoveRegulatoryChecks(policy, request, customerBeforeTax, partnerNet, supplierGross);
  }
  const productPreview = derived.productPreview ? Object.freeze({
    ...derived.productPreview,
    ...(LEARN_DOMAINS.has(policy.domain) ? {
      teacherGrossEarningsPaise: derived.parties.supplier.kind === 'TEACHER' ? supplierGross : null,
      proposedCommissionPaise: commission,
      teacherNetBeforeTaxPaise: derived.parties.supplier.kind === 'TEACHER' ? partnerNet : null,
      proposedHowdiMarginBeforeTaxPaise: howdiBeforeTax,
    } : {}),
    ...(COMMERCIAL_DOMAINS.has(policy.domain) && policy.product != null ? {
      partnerEarningsState: 'PROPOSED',
      productCommercialState: 'PREVIEW_ONLY',
      ...(derived.obligation ? { obligationSourceRequirement: 'SERVER_ISSUED_RECORD' } : {}),
    } : {}),
  }) : null;

  return Object.freeze({
    state: 'PREVIEW_ONLY', payable: false, finalTotalPaise: null, taxStatus: 'LEGAL_TAX_PROFILE_REQUIRED',
    paymentState: 'NOT_STARTED', settlementState: 'NOT_EXECUTED',
    policyId: policy.id, policyVersion: policy.version, domain: policy.domain, currency: policy.currency,
    parties: derived.parties,
    product: productPreview,
    breakdown: Object.freeze({
      serviceBasePaise: base, fixedPaise: fixed, distancePaise: distance, timePaise: time,
      waitingPaise: waiting, weightPaise: weight, serviceSubtotalPaise: serviceSubtotal,
      surchargePaise: surcharge, surgeBps: usedSurgeBps, supplierGrossPaise: supplierGross,
      commissionPaise: commission, platformCommissionPaise: commission, commissionMode: commissionResult.commissionMode,
      commissionRateBps: commissionResult.commissionRateBps,
      partnerGrossEarningsPaise: partnerGross, partnerNetBeforeTaxPaise: partnerNet,
      customerFeePaise: customerFee, customerFeeBeneficiary,
      discountPaise: discount.amountPaise, discountFundedBy: discount.fundedBy,
      platformFeePaise: platform, gatewayCostPaise: gateway, providerCostStatus,
      knownProviderCostPaise: gateway, gatewayCostBearer: bearer,
      howdiMarginBeforeTaxPaise: howdiBeforeTax, customerSubtotalBeforeTaxPaise: customerBeforeTax,
    }),
    notes: 'Simulation only. The caller must load policies, product prices, party identities, and issued fee obligations from authenticated server sources; this calculator does not prove their authority. No tax, legal price confirmation, payment, settlement, refund, entitlement, or immutable booking quote is performed.',
  });
}

module.exports = { calculatePricingPreview, PricingPolicyError, DOMAINS, PRODUCT_MODELS };
