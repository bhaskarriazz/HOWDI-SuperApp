'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { calculatePricingPreview } = require('../finance-strategy-preview-v1.cjs');
const BASE = {
  id: 'FIN-C01-RIDE-PREVIEW', version: 1, status: 'DRAFT', domain: 'RIDE', currency: 'INR',
  scope: { countryCode: 'IN', stateCode: 'TG', cityCode: 'KHM' },
  effectiveFrom: '2026-01-01T00:00:00.000Z',
  charges: {
    baseFarePaise: 4000, perKmPaise: 1000, perMinutePaise: 0,
    commissionBps: 1500, platformFeePaise: 500, gatewayFeeBps: 200,
    gatewayFixedPaise: 0, gatewayCostBearer: 'PLATFORM',
    peakSurchargeBps: 2000, adverseWeatherSurchargeBps: 1000, maxSurchargeBps: 2000,
  },
};
const INPUT = {
  domain: 'RIDE', currency: 'INR', scope: { countryCode: 'IN', stateCode: 'TG', cityCode: 'KHM' },
  at: '2026-11-28T10:00:00Z', serviceAmountPaise: 0, distanceMeters: 1500,
  durationMinutes: 0, trustedSignals: true,
  conditions: { isPeak: true, weatherSeverity: 'SAFE' },
  regulatory: { fromApprovedCatalog: true, maxPreTaxFarePaise: 7600, minPartnerShareBps: 8000 },
};
function throws(code, policy = BASE, request = INPUT) {
  assert.throws(() => calculatePricingPreview(policy, request), (error) => error?.code === code);
}
test('RIDE 1.5km integer distance, peak and partner/net breakdown', () => {
  const q = calculatePricingPreview(BASE, INPUT);
  assert.equal(q.breakdown.distancePaise, 1500);
  assert.equal(q.breakdown.surchargePaise, 1100);
  assert.equal(q.breakdown.commissionPaise, 990);
  assert.equal(q.breakdown.partnerNetBeforeTaxPaise, 5610);
  assert.equal(q.breakdown.customerSubtotalBeforeTaxPaise, 7100);
  assert.equal(q.breakdown.howdiMarginBeforeTaxPaise, 1358);
  assert.equal(q.payable, false);
  assert.equal(q.finalTotalPaise, null);
});
test('Max-of-two approved surge rates, not additive stacking', () => {
  const q = calculatePricingPreview(
    { ...BASE, charges: { ...BASE.charges, peakSurchargeBps: 500, adverseWeatherSurchargeBps: 1200 } },
    { ...INPUT, conditions: { isPeak: true, weatherSeverity: 'ADVERSE' } },
  );
  assert.equal(q.breakdown.surgeBps, 1200);
});
test('Unsafe weather always suspends service', () => throws('UNSAFE_SERVICE_SUSPENDED', BASE, { ...INPUT, conditions: { weatherSeverity: 'UNSAFE' } }));
test('Unverified peak signal fails closed', () => throws('UNVERIFIED_TRIGGER', BASE, { ...INPUT, trustedSignals: false }));
test('Local regulated cap enforced', () => throws('REGULATED_FARE_CAP', BASE, { ...INPUT, regulatory: { ...INPUT.regulatory, maxPreTaxFarePaise: 7000 } }));
test('Regulatory profile required before ride preview', () => throws('LEGAL_PROFILE_REQUIRED', BASE, { ...INPUT, regulatory: null }));
test('Driver share below configured legal minimum fails', () => throws('REGULATED_PARTNER_SHARE', { ...BASE, charges: { ...BASE.charges, commissionBps: 3000 } }));
test('Unapproved gateway cost pass-through is blocked', () => throws('PASS_THROUGH_NOT_APPROVED', { ...BASE, charges: { ...BASE.charges, gatewayCostBearer: 'CUSTOMER' } }));
test('Approved customer gateway cost allocation appears once', () => {
  const q = calculatePricingPreview(
    { ...BASE, legalCustomerPassThroughApproved: true, charges: { ...BASE.charges, gatewayCostBearer: 'CUSTOMER' } },
    { ...INPUT, regulatory: { ...INPUT.regulatory, maxPreTaxFarePaise: 8000 } },
  );
  assert.equal(q.breakdown.customerSubtotalBeforeTaxPaise, 7232);
  assert.equal(q.breakdown.gatewayCostPaise, 132);
});
test('Partner gateway cost does not also charge customer', () => {
  const q = calculatePricingPreview({ ...BASE, charges: { ...BASE.charges, gatewayCostBearer: 'PARTNER' } }, INPUT);
  assert.equal(q.breakdown.partnerNetBeforeTaxPaise, 5478);
  assert.equal(q.breakdown.customerSubtotalBeforeTaxPaise, 7100);
});
test('One metre is deterministically rounded to one paise', () => {
  const q = calculatePricingPreview(
    { ...BASE, charges: { ...BASE.charges, peakSurchargeBps: 0, adverseWeatherSurchargeBps: 0 } },
    { ...INPUT, distanceMeters: 1, conditions: { isPeak: false, weatherSeverity: 'SAFE' } },
  );
  assert.equal(q.breakdown.distancePaise, 1);
});
test('Partner-specific rates reject other partners', () => throws('SCOPE_MISMATCH', { ...BASE, scope: { ...BASE.scope, partnerRef: 'vendor-1' } }));
test('Future effective policy cannot be used early', () => throws('POLICY_NOT_EFFECTIVE', { ...BASE, effectiveFrom: '2027-01-01T00:00:00Z' }));
test('Works gross, commission, platform and provider costs computed independently', () => {
  const policy = { ...BASE, domain: 'WORK', scope: { countryCode: 'IN' }, charges: {
    baseFarePaise: 0, commissionBps: 1000, platformFeePaise: 500,
    gatewayFeeBps: 200, gatewayCostBearer: 'PLATFORM',
  }};
  const q = calculatePricingPreview(policy, {
    ...INPUT, domain: 'WORK', scope: { countryCode: 'IN' },
    serviceAmountPaise: 10000, distanceMeters: 0, conditions: { isPeak: false, weatherSeverity: 'SAFE' },
  });
  assert.equal(q.breakdown.partnerNetBeforeTaxPaise, 9000);
  assert.equal(q.breakdown.howdiMarginBeforeTaxPaise, 1300);
  assert.equal(q.breakdown.customerSubtotalBeforeTaxPaise, 10500);
});
test('Negative amount rejected', () => throws('INVALID_AMOUNT', BASE, { ...INPUT, serviceAmountPaise: -1 }));
test('Conflicting surcharge cap rejected', () => throws('SURGE_CAP_CONFLICT', { ...BASE, charges: { ...BASE.charges, peakSurchargeBps: 4000 } }));
test('No guessed GST or final payable amount', () => {
  const q = calculatePricingPreview(BASE, INPUT);
  assert.equal(q.taxStatus, 'LEGAL_TAX_PROFILE_REQUIRED');
  assert.equal(q.finalTotalPaise, null);
});
test('No preview ever returns money-moving instructions', () => {
  const q = calculatePricingPreview(BASE, INPUT);
  assert.equal(q.state, 'PREVIEW_ONLY');
  assert.equal(q.payable, false);
  assert.equal(q.providerOrder, undefined);
  assert.equal(q.paymentToken, undefined);
});
