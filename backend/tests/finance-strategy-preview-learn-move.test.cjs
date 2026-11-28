'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { calculatePricingPreview, PRODUCT_MODELS } = require('../finance-strategy-preview-v1.cjs');

const LEARN_PARTIES = {
  payer: { kind: 'GUARDIAN', publicRef: 'GUARDIAN-A' },
  supplier: { kind: 'TEACHER', publicRef: 'TEACHER-A' },
  settlementOwner: { kind: 'INSTITUTION', publicRef: 'SCHOOL-A' },
};
const MOVE_PARTIES = {
  payer: { kind: 'SHIPPER', publicRef: 'SHIPPER-A' },
  supplier: { kind: 'CARRIER', publicRef: 'CARRIER-A' },
  settlementOwner: { kind: 'BUSINESS', publicRef: 'BUSINESS-A' },
};
const LEARN_PAYER_POLICY = {
  allowedPayerTypes: ['LEARNER', 'GUARDIAN'], guardianRelationshipRequired: true,
};
const CANCELLATION_POLICY = {
  cancelCutoffMinutes: 60, cancellationRefundBps: 5000,
  reschedulingAllowed: true, rescheduleCutoffMinutes: 120, maxReschedules: 1,
};

function policy(domain, product, overrides = {}) {
  const learn = domain.startsWith('LEARN_');
  const move = domain.startsWith('MOVE_') || domain === 'RIDE' || domain === 'DELIVERY';
  return {
    id: `FIN-PREVIEW-${domain}`, version: 1, status: 'DRAFT', domain, currency: 'INR',
    scope: { countryCode: 'IN', stateCode: 'TG', cityCode: 'KHM' },
    effectiveFrom: '2026-01-01T00:00:00.000Z',
    ...(product ? { product } : {}),
    ...(learn ? { parties: LEARN_PARTIES, payerPolicy: LEARN_PAYER_POLICY, cancellationPolicy: CANCELLATION_POLICY } : {}),
    ...(move ? { parties: MOVE_PARTIES } : {}),
    charges: {
      baseFarePaise: 0, perKmPaise: 0, perMinutePaise: 0, waitingPerMinutePaise: 0,
      perKgPaise: 0, commissionBps: 0, platformFeePaise: 0, gatewayFeeBps: 0,
      gatewayFixedPaise: 0, gatewayCostBearer: 'PLATFORM', peakSurchargeBps: 0,
      adverseWeatherSurchargeBps: 0, maxSurchargeBps: 0,
    },
    ...overrides,
  };
}

function request(domain, overrides = {}) {
  return {
    domain, currency: 'INR', scope: { countryCode: 'IN', stateCode: 'TG', cityCode: 'KHM' },
    at: '2026-11-28T10:00:00.000Z', conditions: { isPeak: false, weatherSeverity: 'SAFE' },
    trustedSignals: true,
    regulatory: {
      fromApprovedCatalog: true, maxPreTaxFarePaise: 100000000, minPartnerShareBps: 0,
      maxPreTaxChargePaise: 100000000, minSupplierShareBps: 0,
    },
    ...overrides,
  };
}

function code(codeValue, fn) { assert.throws(fn, error => error?.code === codeValue); }

test('Learn taxonomy names all Phase 1 product models without replacing legacy domains', () => {
  for (const domain of ['RIDE', 'DELIVERY', 'WORK', 'SHOP_VENDOR', 'ORGANISATION', 'SCHOOL']) {
    assert.ok(require('../finance-strategy-preview-v1.cjs').DOMAINS.includes(domain));
  }
  assert.deepEqual(PRODUCT_MODELS.LEARN_COURSE, ['COURSE_PURCHASE', 'COURSE_BUNDLE']);
  assert.deepEqual(PRODUCT_MODELS.LEARN_SUBSCRIPTION, ['LEARNER_SUBSCRIPTION']);
  assert.deepEqual(PRODUCT_MODELS.RIDE, ['PASSENGER_RIDE']);
  assert.deepEqual(PRODUCT_MODELS.DELIVERY, ['COURIER_DELIVERY', 'PARCEL_DELIVERY']);
  assert.deepEqual(PRODUCT_MODELS.MOVE_RENTAL, ['VEHICLE_RENTAL']);
});

test('Learner course and bundle are one-time prices from the policy', () => {
  for (const kind of ['COURSE_PURCHASE', 'COURSE_BUNDLE']) {
    const q = calculatePricingPreview(
      policy('LEARN_COURSE', { kind, billingUnit: 'ONE_TIME', pricePaise: 12500 }),
      request('LEARN_COURSE'),
    );
    assert.equal(q.product.kind, kind);
    assert.equal(q.product.unitPricePaise, 12500);
    assert.equal(q.breakdown.serviceSubtotalPaise, 12500);
    assert.equal(q.payable, false);
    assert.equal(q.finalTotalPaise, null);
  }
});

test('Course quantity and client-supplied amounts cannot override policy pricing', () => {
  const p = policy('LEARN_COURSE', { kind: 'COURSE_PURCHASE', billingUnit: 'ONE_TIME', pricePaise: 12500 });
  code('INVALID_QUANTITY', () => calculatePricingPreview(p, request('LEARN_COURSE', { units: 2 })));
  code('CLIENT_PRICE_NOT_ALLOWED', () => calculatePricingPreview(p, request('LEARN_COURSE', { serviceAmountPaise: 1 })));
});

test('Learner subscription selects one monthly or yearly period and never renews', () => {
  const p = policy('LEARN_SUBSCRIPTION', {
    kind: 'LEARNER_SUBSCRIPTION', monthlyPricePaise: 19900, yearlyPricePaise: 199900,
  });
  const monthly = calculatePricingPreview(p, request('LEARN_SUBSCRIPTION', { billingPeriod: 'MONTHLY' }));
  const yearly = calculatePricingPreview(p, request('LEARN_SUBSCRIPTION', { billingPeriod: 'YEARLY' }));
  assert.equal(monthly.product.unitPricePaise, 19900);
  assert.equal(yearly.product.unitPricePaise, 199900);
  assert.equal(monthly.product.renewal, 'NOT_EXECUTED');
  assert.equal(yearly.product.renewal, 'NOT_EXECUTED');
  assert.equal(monthly.payable, false);
  assert.equal(monthly.finalTotalPaise, null);
});

test('Teacher 1:1 hourly class returns gross, proposed commission, margin and guardian gate', () => {
  const p = policy('LEARN_CLASS', { kind: 'TEACHER_1_TO_1', billingUnit: 'HOUR', unitPricePaise: 6000 }, {
    charges: { ...policy('LEARN_CLASS', {}).charges, commissionBps: 1000, platformFeePaise: 100, gatewayFeeBps: 200, gatewayCostBearer: 'PLATFORM' },
  });
  const q = calculatePricingPreview(p, request('LEARN_CLASS', { units: 2, participantCount: 1 }));
  assert.equal(q.product.teacherGrossEarningsPaise, 12000);
  assert.equal(q.product.proposedCommissionPaise, 1200);
  assert.equal(q.product.teacherNetBeforeTaxPaise, 10800);
  assert.equal(q.product.proposedHowdiMarginBeforeTaxPaise, 1060);
  assert.equal(q.parties.payer.publicRef, 'GUARDIAN-A');
  assert.equal(q.parties.supplier.publicRef, 'TEACHER-A');
  assert.equal(q.parties.settlementOwner.publicRef, 'SCHOOL-A');
  assert.equal(q.product.payerPolicy.authorization, 'SERVER_RELATIONSHIP_CHECK_REQUIRED');
  assert.deepEqual(q.product.cancellationPolicy, { state: 'PROPOSED', ...CANCELLATION_POLICY });
  assert.equal(q.breakdown.gatewayCostBearer, 'PLATFORM');
  assert.equal(q.breakdown.customerSubtotalBeforeTaxPaise, 12100);
  assert.equal(q.payable, false);
  assert.equal(q.finalTotalPaise, null);
});

test('Teacher group class supports per-session pricing and explicit participant count', () => {
  const p = policy('LEARN_CLASS', { kind: 'TEACHER_GROUP_CLASS', billingUnit: 'SESSION', unitPricePaise: 5000 });
  const q = calculatePricingPreview(p, request('LEARN_CLASS', { units: 3, participantCount: 12 }));
  assert.equal(q.product.billingUnit, 'SESSION');
  assert.equal(q.product.units, 3);
  assert.equal(q.product.participantCount, 12);
  assert.equal(q.breakdown.serviceSubtotalPaise, 15000);
  code('INVALID_PARTICIPANT_COUNT', () => calculatePricingPreview(p, request('LEARN_CLASS', { units: 1, participantCount: 1 })));
});

test('Tutoring supports separate hourly, daily and weekly units', () => {
  for (const billingUnit of ['HOUR', 'DAY', 'WEEK']) {
    const p = policy('LEARN_TUTORING', { kind: 'TUTORING', billingUnit, unitPricePaise: 3000 });
    const q = calculatePricingPreview(p, request('LEARN_TUTORING', { units: 2 }));
    assert.equal(q.product.billingUnit, billingUnit);
    assert.equal(q.breakdown.serviceSubtotalPaise, 6000);
    assert.equal(q.product.teacherGrossEarningsPaise, 6000);
  }
});

test('Batch, workshop and doubt-session pricing is per seat', () => {
  for (const kind of ['BATCH', 'WORKSHOP', 'DOUBT_SESSION']) {
    const p = policy('LEARN_BATCH', { kind, billingUnit: 'SEAT', pricePerSeatPaise: 725 });
    const q = calculatePricingPreview(p, request('LEARN_BATCH', { seatCount: 16 }));
    assert.equal(q.product.seatCount, 16);
    assert.equal(q.breakdown.serviceSubtotalPaise, 11600);
    assert.equal(q.product.teacherGrossEarningsPaise, 11600);
  }
});

test('Learn guardian payer requires an explicit relationship policy; calculator does not attest relationship', () => {
  const p = policy('LEARN_COURSE', { kind: 'COURSE_PURCHASE', billingUnit: 'ONE_TIME', pricePaise: 5000 });
  code('GUARDIAN_RELATIONSHIP_REQUIRED', () => calculatePricingPreview({ ...p, payerPolicy: { ...LEARN_PAYER_POLICY, guardianRelationshipRequired: false } }, request('LEARN_COURSE')));
  code('PAYER_NOT_ALLOWED', () => calculatePricingPreview({ ...p, payerPolicy: { allowedPayerTypes: ['LEARNER'], guardianRelationshipRequired: false } }, request('LEARN_COURSE')));
});

test('Learn previews default cancellation/reschedule fields to explicit unconfigured values', () => {
  const p = policy('LEARN_TUTORING', { kind: 'TUTORING', billingUnit: 'HOUR', unitPricePaise: 1000 }, { cancellationPolicy: null });
  const q = calculatePricingPreview(p, request('LEARN_TUTORING', { units: 1 }));
  assert.deepEqual(q.product.cancellationPolicy, {
    state: 'UNCONFIGURED', cancelCutoffMinutes: null, cancellationRefundBps: null,
    reschedulingAllowed: null, rescheduleCutoffMinutes: null, maxReschedules: null,
  });
});

test('Learn preview rejects unsafe private party identifiers', () => {
  const p = policy('LEARN_COURSE', { kind: 'COURSE_PURCHASE', billingUnit: 'ONE_TIME', pricePaise: 5000 }, {
    parties: { ...LEARN_PARTIES, payer: { kind: 'GUARDIAN', publicRef: '910001' } },
  });
  code('INVALID_PARTY_REFERENCE', () => calculatePricingPreview(p, request('LEARN_COURSE')));
});

test('Freight includes base, distance, duration, waiting and rounded cargo-weight rates', () => {
  const p = policy('MOVE_FREIGHT', { kind: 'GOODS_FREIGHT' }, { charges: {
    ...policy('MOVE_FREIGHT', {}).charges,
    baseFarePaise: 100, perKmPaise: 10000, perMinutePaise: 50,
    waitingPerMinutePaise: 100, perKgPaise: 1,
  } });
  const q = calculatePricingPreview(p, request('MOVE_FREIGHT', {
    distanceMeters: 1500, durationMinutes: 30, waitingMinutes: 5, cargoWeightGrams: 500,
  }));
  assert.equal(q.product.kind, 'GOODS_FREIGHT');
  assert.equal(q.breakdown.distancePaise, 15000);
  assert.equal(q.breakdown.timePaise, 1500);
  assert.equal(q.breakdown.waitingPaise, 500);
  assert.equal(q.breakdown.weightPaise, 1);
  assert.equal(q.breakdown.serviceSubtotalPaise, 17101);
});

test('Agricultural transport remains a distinct freight product model', () => {
  const p = policy('MOVE_FREIGHT', { kind: 'AGRICULTURAL_TRANSPORT' }, { charges: {
    ...policy('MOVE_FREIGHT', {}).charges, baseFarePaise: 1000,
  } });
  const q = calculatePricingPreview(p, request('MOVE_FREIGHT'));
  assert.equal(q.product.kind, 'AGRICULTURAL_TRANSPORT');
  assert.equal(q.breakdown.serviceSubtotalPaise, 1000);
});

test('Move vehicle rental supports hour, day, week and month rate units', () => {
  for (const billingUnit of ['HOUR', 'DAY', 'WEEK', 'MONTH']) {
    const p = policy('MOVE_RENTAL', { kind: 'VEHICLE_RENTAL', billingUnit, unitPricePaise: 2500, refundableDepositPaise: 0 });
    const q = calculatePricingPreview(p, request('MOVE_RENTAL', { rentalUnits: 2, distanceMeters: 0 }));
    assert.equal(q.product.billingUnit, billingUnit);
    assert.equal(q.product.rentalChargePaise, 5000);
    assert.equal(q.product.refundableDepositPaise, 0);
    assert.equal(q.product.depositIncludedInPricingSubtotal, false);
  }
});

test('Rental allowance and excess kilometres are separate from deposit and damage liability', () => {
  const p = policy('MOVE_RENTAL', {
    kind: 'VEHICLE_RENTAL', billingUnit: 'DAY', unitPricePaise: 5000,
    includedKmPerUnit: 100, excessKmPaisePerKm: 200,
    refundableDepositPaise: 5000, potentialDamageLiabilityCapPaise: 20000,
  });
  const q = calculatePricingPreview(p, request('MOVE_RENTAL', { rentalUnits: 3, distanceMeters: 350000 }));
  assert.equal(q.product.includedAllowanceMeters, 300000);
  assert.equal(q.product.excessDistanceMeters, 50000);
  assert.equal(q.product.excessChargePaise, 10000);
  assert.equal(q.breakdown.serviceSubtotalPaise, 25000);
  assert.equal(q.product.refundableDepositPaise, 5000);
  assert.equal(q.product.potentialDamageLiabilityCapPaise, 20000);
  assert.equal(q.product.depositIncludedInPricingSubtotal, false);
  assert.equal(q.product.damageLiabilityCharged, false);
  assert.equal(q.payable, false);
  assert.equal(q.finalTotalPaise, null);
  code('RENTAL_TIME_UNIT_CONFLICT', () => calculatePricingPreview(p, request('MOVE_RENTAL', {
    rentalUnits: 3, distanceMeters: 350000, durationMinutes: 10,
  })));
});

test('Move safety suspension and approved product cap fail closed', () => {
  const p = policy('MOVE_RENTAL', { kind: 'VEHICLE_RENTAL', billingUnit: 'HOUR', unitPricePaise: 10000 });
  code('UNSAFE_SERVICE_SUSPENDED', () => calculatePricingPreview(p, request('MOVE_RENTAL', { rentalUnits: 1, conditions: { weatherSeverity: 'UNSAFE' } })));
  code('LEGAL_PROFILE_REQUIRED', () => calculatePricingPreview(p, request('MOVE_RENTAL', { rentalUnits: 1, regulatory: null })));
  code('REGULATED_FARE_CAP', () => calculatePricingPreview(p, request('MOVE_RENTAL', {
    rentalUnits: 1, regulatory: { fromApprovedCatalog: true, maxPreTaxChargePaise: 5000, minSupplierShareBps: 0 },
  })));
});

test('Move surge is max-of-approved signals, requires trusted triggers, and supports configured 200% cap', () => {
  const p = policy('MOVE_FREIGHT', { kind: 'GOODS_FREIGHT' }, { charges: {
    ...policy('MOVE_FREIGHT', {}).charges,
    baseFarePaise: 1000, peakSurchargeBps: 500, adverseWeatherSurchargeBps: 15000, maxSurchargeBps: 15000,
  } });
  const q = calculatePricingPreview(p, request('MOVE_FREIGHT', {
    conditions: { isPeak: true, weatherSeverity: 'ADVERSE' }, trustedSignals: true,
  }));
  assert.equal(q.breakdown.surgeBps, 15000);
  assert.equal(q.breakdown.surchargePaise, 1500);
  code('UNVERIFIED_TRIGGER', () => calculatePricingPreview(p, request('MOVE_FREIGHT', {
    conditions: { isPeak: true, weatherSeverity: 'ADVERSE' }, trustedSignals: false,
  })));
});

test('Delivery retains its legacy no-cap path unless policy requires an approved profile', () => {
  const p = policy('DELIVERY', null);
  const legacyRequest = request('DELIVERY', { serviceAmountPaise: 1000, regulatory: null });
  assert.equal(calculatePricingPreview(p, legacyRequest).breakdown.serviceSubtotalPaise, 1000);
  code('LEGAL_PROFILE_REQUIRED', () => calculatePricingPreview({ ...p, requireApprovedRegulatoryProfile: true }, legacyRequest));
  const explicitProduct = policy('DELIVERY', { kind: 'PARCEL_DELIVERY' });
  code('LEGAL_PROFILE_REQUIRED', () => calculatePricingPreview(explicitProduct, legacyRequest));
});

test('Gateway cost is attributed to exactly one allowed bearer in Learn preview', () => {
  const p = policy('LEARN_CLASS', { kind: 'TEACHER_1_TO_1', billingUnit: 'SESSION', unitPricePaise: 10000 }, {
    legalCustomerPassThroughApproved: true,
    charges: { ...policy('LEARN_CLASS', {}).charges, commissionBps: 1000, gatewayFeeBps: 200, gatewayCostBearer: 'CUSTOMER' },
  });
  const q = calculatePricingPreview(p, request('LEARN_CLASS', { units: 1, participantCount: 1 }));
  assert.equal(q.breakdown.gatewayCostPaise, 200);
  assert.equal(q.breakdown.customerSubtotalBeforeTaxPaise, 10200);
  assert.equal(q.breakdown.partnerNetBeforeTaxPaise, 9000);
  assert.equal(q.breakdown.howdiMarginBeforeTaxPaise, 1000);
});

test('Policy multiplication overflow is rejected before JS number rounding', () => {
  const p = policy('LEARN_BATCH', { kind: 'BATCH', billingUnit: 'SEAT', pricePerSeatPaise: Number.MAX_SAFE_INTEGER });
  code('OVERFLOW', () => calculatePricingPreview(p, request('LEARN_BATCH', { seatCount: 2 })));
});

test('Legacy minute calculation also rejects overflow exactly', () => {
  const p = policy('RIDE', null, { charges: {
    ...policy('RIDE', {}).charges, perMinutePaise: Number.MAX_SAFE_INTEGER,
  } });
  code('OVERFLOW', () => calculatePricingPreview(p, request('RIDE', {
    serviceAmountPaise: 0, durationMinutes: 2,
    regulatory: { fromApprovedCatalog: true, maxPreTaxFarePaise: Number.MAX_SAFE_INTEGER, minPartnerShareBps: 0 },
  })));
});
