'use strict';

// FIN-CTRL-01 — isolated, non-money simulation engine. No routes, SQL, taxes, charge, or settlement.
// Caller must derive parties, product scope, regulatory profiles and trusted triggers from server sources.
// Never use a preview as an invoice, price offer, entitlement, or payment authorization.

const DOMAINS = Object.freeze([
  'RIDE', 'DELIVERY', 'WORK', 'SHOP_VENDOR', 'ORGANISATION', 'SCHOOL',
  'LEARN_COURSE', 'LEARN_SUBSCRIPTION', 'LEARN_CLASS', 'LEARN_TUTORING', 'LEARN_BATCH',
  'MOVE_FREIGHT', 'MOVE_RENTAL',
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
});

const LEARN_DOMAINS = new Set(Object.keys(PRODUCT_MODELS).filter(k => k.startsWith('LEARN_')));
const MOVE_DOMAINS = new Set(['RIDE', 'DELIVERY', 'MOVE_FREIGHT', 'MOVE_RENTAL']);
const PARTY_KINDS = new Set([
  'LEARNER', 'GUARDIAN', 'PASSENGER', 'SHIPPER', 'RENTER', 'CUSTOMER',
  'TEACHER', 'INSTITUTION', 'VENDOR', 'DRIVER', 'RIDER', 'CARRIER',
  'FREIGHT_OPERATOR', 'VEHICLE_OWNER', 'RENTAL_OPERATOR', 'BUSINESS', 'SERVICE_PROVIDER',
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
  const commission = percentRoundHalfUp(supplierGross, commissionBps);
  const platform = nonnegativeInt(c.platformFeePaise ?? 0, 'platformFeePaise');
  const gatewayBps = rateBps(c.gatewayFeeBps ?? 0, 'gatewayFeeBps');
  const gatewayFixed = nonnegativeInt(c.gatewayFixedPaise ?? 0, 'gatewayFixedPaise');
  const gateway = addSafe(percentRoundHalfUp(supplierGross, gatewayBps), gatewayFixed);
  const bearer = c.gatewayCostBearer ?? 'PLATFORM';
  enforce(['PLATFORM', 'PARTNER', 'CUSTOMER'].includes(bearer), 'INVALID_GATEWAY_BEARER', 'Unsupported fee bearer');
  enforce(bearer !== 'CUSTOMER' || policy.legalCustomerPassThroughApproved === true,
    'PASS_THROUGH_NOT_APPROVED', 'Gateway fees cannot be passed to customers without legal/contract authorization');
  const gatewayOnCustomer = bearer === 'CUSTOMER' ? gateway : 0;
  const gatewayOnPartner = bearer === 'PARTNER' ? gateway : 0;
  const gatewayOnPlatform = bearer === 'PLATFORM' ? gateway : 0;
  const partnerNet = supplierGross - commission - gatewayOnPartner;
  enforce(partnerNet >= 0 && partnerNet >= nonnegativeInt(c.minPartnerNetPaise ?? 0, 'minPartnerNetPaise'), 'PARTNER_FLOOR', 'Partner net would violate the approved floor');
  const customerBeforeTax = addSafe(supplierGross, platform, gatewayOnCustomer);
  const howdiBeforeTax = signedSumSafe(commission, platform, -gatewayOnPlatform);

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
  }) : null;

  return Object.freeze({
    state: 'PREVIEW_ONLY', payable: false, finalTotalPaise: null, taxStatus: 'LEGAL_TAX_PROFILE_REQUIRED',
    policyId: policy.id, policyVersion: policy.version, domain: policy.domain, currency: policy.currency,
    parties: derived.parties,
    product: productPreview,
    breakdown: Object.freeze({
      serviceBasePaise: base, fixedPaise: fixed, distancePaise: distance, timePaise: time,
      waitingPaise: waiting, weightPaise: weight, serviceSubtotalPaise: serviceSubtotal,
      surchargePaise: surcharge, surgeBps: usedSurgeBps, supplierGrossPaise: supplierGross,
      commissionPaise: commission, platformFeePaise: platform, gatewayCostPaise: gateway,
      gatewayCostBearer: bearer, partnerNetBeforeTaxPaise: partnerNet,
      howdiMarginBeforeTaxPaise: howdiBeforeTax, customerSubtotalBeforeTaxPaise: customerBeforeTax,
    }),
    notes: 'Simulation only. No taxes, legal price confirmation, payment, settlement, refund, entitlement, or immutable booking quote is performed.',
  });
}

module.exports = { calculatePricingPreview, PricingPolicyError, DOMAINS, PRODUCT_MODELS };
