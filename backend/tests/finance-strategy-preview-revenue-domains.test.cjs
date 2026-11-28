'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { calculatePricingPreview, DOMAINS, PRODUCT_MODELS } = require('../finance-strategy-preview-v1.cjs');

const USER_PARTIES = {
  payer: { kind: 'CUSTOMER', publicRef: 'CUSTOMER-A' },
  supplier: { kind: 'SERVICE_PROVIDER', publicRef: 'SUPPLIER-A' },
  settlementOwner: { kind: 'BUSINESS', publicRef: 'BUSINESS-A' },
};
function policy(domain, product, overrides = {}) {
  return {
    id: `FIN-REVENUE-${domain}`, version: 1, status: 'DRAFT', domain, currency: 'INR',
    scope: { countryCode: 'IN' }, effectiveFrom: '2026-01-01T00:00:00.000Z', product,
    parties: USER_PARTIES,
    charges: { commissionBps: 0, platformFeePaise: 0, customerFeePaise: 0 },
    ...overrides,
  };
}
function request(domain, overrides = {}) {
  return { domain, currency: 'INR', scope: { countryCode: 'IN' }, at: '2026-11-28T10:00:00.000Z', ...overrides };
}
function code(expected, fn) { assert.throws(fn, error => error?.code === expected); }
function preview(domain, product, input = {}, overrides = {}) {
  return calculatePricingPreview(policy(domain, product, overrides), request(domain, input));
}
function assertPreviewOnly(result) {
  assert.equal(result.state, 'PREVIEW_ONLY');
  assert.equal(result.payable, false);
  assert.equal(result.finalTotalPaise, null);
  assert.equal(result.taxStatus, 'LEGAL_TAX_PROFILE_REQUIRED');
  assert.equal(result.paymentState, 'NOT_STARTED');
  assert.equal(result.settlementState, 'NOT_EXECUTED');
}

test('Revenue-domain taxonomy adds models without replacing Learn/Move or legacy domains', () => {
  for (const domain of ['RIDE', 'DELIVERY', 'WORK', 'SHOP_VENDOR', 'ORGANISATION', 'SCHOOL', 'LEARN_COURSE', 'MOVE_RENTAL']) {
    assert.ok(DOMAINS.includes(domain));
  }
  assert.deepEqual(PRODUCT_MODELS.HOWDI_ACCOUNT, ['ACCOUNT_PLAN']);
  assert.deepEqual(PRODUCT_MODELS.BOOST, ['BOOST_PROMOTION']);
});

test('Connect fan subscription previews one period and separates proposed creator revenue share', () => {
  const creator = { payer: USER_PARTIES.payer, supplier: { kind: 'CREATOR', publicRef: 'CREATOR-A' }, settlementOwner: { kind: 'CREATOR', publicRef: 'CREATOR-A' } };
  const p = policy('CONNECT_CREATOR', { kind: 'FAN_SUBSCRIPTION', monthlyPricePaise: 1000, yearlyPricePaise: 10000 }, {
    parties: creator, charges: { commissionBps: 0, platformFeePaise: 0,
      proposedRevenueSplit: { supplierShareBps: 7000, platformCommissionBps: 3000 } },
  });
  const result = calculatePricingPreview(p, request('CONNECT_CREATOR', { billingPeriod: 'MONTHLY', units: 1 }));
  assertPreviewOnly(result);
  assert.equal(result.breakdown.partnerGrossEarningsPaise, 700);
  assert.equal(result.breakdown.platformCommissionPaise, 300);
  assert.equal(result.product.renewal, 'NOT_EXECUTED');
  assert.equal(result.product.revenueShareState, 'PROPOSED');
  code('INVALID_REVENUE_SPLIT', () => calculatePricingPreview(policy('CONNECT_CREATOR', {
    kind: 'CREATOR_MEMBERSHIP', monthlyPricePaise: 10, yearlyPricePaise: 100,
  }, { parties: creator, charges: { commissionBps: 0, platformFeePaise: 0,
    proposedRevenueSplit: { supplierShareBps: 6000, platformCommissionBps: 3000 } },
  }), request('CONNECT_CREATOR', { billingPeriod: 'MONTHLY' })));
  code('REVENUE_SPLIT_REQUIRED', () => calculatePricingPreview(policy('CONNECT_CREATOR', {
    kind: 'CREATOR_MEMBERSHIP', monthlyPricePaise: 10, yearlyPricePaise: 100,
  }, { parties: creator }), request('CONNECT_CREATOR', { billingPeriod: 'MONTHLY' })));
});

test('HOWDI account plans accept only existing identifiers and never activate entitlements', () => {
  for (const planCode of ['HOWDI_MEMBER', 'HOWDI_PLUS', 'HOWDI_PREMIUM']) {
    const result = preview('HOWDI_ACCOUNT', { kind: 'ACCOUNT_PLAN', planCode, monthlyPricePaise: 1200, yearlyPricePaise: 12000 }, { billingPeriod: 'YEARLY' });
    assertPreviewOnly(result);
    assert.equal(result.product.planCode, planCode);
    assert.equal(result.product.entitlement, 'NOT_ACTIVATED');
  }
  code('INVALID_ACCOUNT_PLAN', () => preview('HOWDI_ACCOUNT', { kind: 'ACCOUNT_PLAN', planCode: 'HOWDI_PRIME', monthlyPricePaise: 1, yearlyPricePaise: 2 }, { billingPeriod: 'MONTHLY' }));
  code('INVALID_BILLING_PERIOD', () => preview('HOWDI_ACCOUNT', { kind: 'ACCOUNT_PLAN', planCode: 'HOWDI_PLUS', monthlyPricePaise: 1, yearlyPricePaise: 2 }, { billingPeriod: 'LIFETIME' }));
  code('UNSUPPORTED_CURRENCY', () => calculatePricingPreview(policy('HOWDI_ACCOUNT', {
    kind: 'ACCOUNT_PLAN', planCode: 'HOWDI_PLUS', monthlyPricePaise: 1, yearlyPricePaise: 2,
  }, { currency: 'USD' }), request('HOWDI_ACCOUNT', { currency: 'USD', billingPeriod: 'MONTHLY' })));
});

test('Shop order uses policy catalog paise and request quantities, never client prices', () => {
  const vendor = { payer: USER_PARTIES.payer, supplier: { kind: 'VENDOR', publicRef: 'VENDOR-A' }, settlementOwner: { kind: 'VENDOR', publicRef: 'VENDOR-A' } };
  const result = calculatePricingPreview(policy('SHOP_VENDOR', { kind: 'PRODUCT_ORDER', items: [
    { publicRef: 'SKU-A', unitPricePaise: 150 }, { publicRef: 'SKU-B', unitPricePaise: 200 },
  ] }, { parties: vendor, charges: { commissionBps: 0, commissionPolicy: { mode: 'FIXED', amountPaise: 50 }, platformFeePaise: 0 } }),
  request('SHOP_VENDOR', { items: [{ itemRef: 'SKU-A', quantity: 2, unitPricePaise: 1 }, { itemRef: 'SKU-B', quantity: 1, unitPricePaise: 1 }] }));
  assertPreviewOnly(result);
  assert.equal(result.breakdown.serviceSubtotalPaise, 500);
  assert.equal(result.breakdown.platformCommissionPaise, 50);
  assert.equal(result.breakdown.partnerGrossEarningsPaise, 450);
  code('ORDER_ITEM_NOT_IN_CATALOG', () => preview('SHOP_VENDOR', { kind: 'PRODUCT_ORDER', items: [{ publicRef: 'SKU-A', unitPricePaise: 100 }] }, { items: [{ itemRef: 'SKU-B', quantity: 1 }] }, { parties: vendor }));
  code('VENDOR_SETTLEMENT_OWNER_MISMATCH', () => preview('SHOP_VENDOR', { kind: 'BUSINESS_ADD_ON', billingUnit: 'ONE_TIME', unitPricePaise: 1 }, {}, {
    parties: { ...vendor, settlementOwner: { kind: 'BUSINESS', publicRef: 'OTHER-BUSINESS' } },
  }));
});

test('Shop supports finance-configured percentage and explicitly flat tier commission', () => {
  const vendor = { payer: USER_PARTIES.payer, supplier: { kind: 'VENDOR', publicRef: 'VENDOR-A' }, settlementOwner: { kind: 'VENDOR', publicRef: 'VENDOR-A' } };
  const product = { kind: 'VENDOR_CONTRACT', contractRef: 'CONTRACT-A', billingUnit: 'ONE_TIME', unitPricePaise: 10000 };
  const percent = preview('SHOP_VENDOR', product, {}, { parties: vendor, charges: { commissionBps: 0,
    commissionPolicy: { mode: 'PERCENTAGE', rateBps: 1250 }, platformFeePaise: 0 } });
  assert.equal(percent.breakdown.platformCommissionPaise, 1250);
  const tiered = preview('SHOP_VENDOR', product, {}, { parties: vendor, charges: { commissionBps: 0,
    commissionPolicy: { mode: 'TIERED', calculation: 'FLAT_BRACKET', tiers: [
      { maxSupplierGrossPaise: 5000, rateBps: 500 }, { maxSupplierGrossPaise: null, rateBps: 1000 },
    ] }, platformFeePaise: 0 } });
  assert.equal(tiered.breakdown.platformCommissionPaise, 1000);
  code('INVALID_COMMISSION_POLICY', () => preview('SHOP_VENDOR', product, {}, { parties: vendor, charges: { commissionPolicy: {
    mode: 'TIERED', calculation: 'MARGINAL', tiers: [{ maxSupplierGrossPaise: null, rateBps: 100 }],
  } } }));
});

test('vendor contracts and business add-ons remain proposed and do not renew', () => {
  const vendor = { payer: USER_PARTIES.payer, supplier: { kind: 'VENDOR', publicRef: 'VENDOR-A' }, settlementOwner: { kind: 'VENDOR', publicRef: 'VENDOR-A' } };
  const result = preview('SHOP_VENDOR', { kind: 'VENDOR_CONTRACT', contractRef: 'CONTRACT-A', billingUnit: 'YEAR', monthlyPricePaise: 1, yearlyPricePaise: 500 },
    { billingPeriod: 'YEARLY' }, { parties: vendor });
  assert.equal(result.product.contractState, 'PROPOSED');
  assert.equal(result.product.renewal, 'NOT_EXECUTED');
  const addOn = preview('SHOP_VENDOR', { kind: 'BUSINESS_ADD_ON', billingUnit: 'MONTH', monthlyPricePaise: 300, yearlyPricePaise: 3000 },
    { billingPeriod: 'MONTHLY' }, { parties: vendor });
  assert.equal(addOn.product.kind, 'BUSINESS_ADD_ON');
  assert.equal(addOn.breakdown.serviceSubtotalPaise, 300);
  assert.equal(addOn.product.contractState, 'PROPOSED');
});

test('Work rates support hour, eight-hour block, day, week, job, and agricultural equipment models', () => {
  for (const [kind, billingUnit] of [
    ['WORK_SERVICE', 'HOUR'], ['WORK_SERVICE', 'EIGHT_HOUR_BLOCK'], ['WORK_SERVICE', 'DAY'], ['WORK_SERVICE', 'WEEK'], ['WORK_SERVICE', 'JOB'],
    ['TRACTOR_HIRE', 'DAY'], ['MACHINERY_HIRE', 'HOUR'], ['AGRICULTURAL_OPERATION', 'JOB'],
  ]) {
    const result = preview('WORK', { kind, billingUnit, unitPricePaise: 250 }, { units: 2 });
    assertPreviewOnly(result);
    assert.equal(result.breakdown.serviceSubtotalPaise, 500);
    assert.equal(result.product.serviceExecution, 'NOT_STARTED');
  }
  code('INVALID_BILLING_UNIT', () => preview('WORK', { kind: 'TRACTOR_HIRE', billingUnit: 'MONTH', unitPricePaise: 500 }, { units: 1 }));
});

test('Organisation subscriptions stay unactivated and use one configured period', () => {
  const result = preview('ORGANISATION', { kind: 'BUSINESS_OS_SUBSCRIPTION', monthlyPricePaise: 1000, yearlyPricePaise: 9000 }, { billingPeriod: 'YEARLY' });
  assertPreviewOnly(result);
  assert.equal(result.product.organisationEntitlement, 'NOT_ACTIVATED');
  assert.equal(result.breakdown.serviceSubtotalPaise, 9000);
});

test('institution fee preview uses only a matching server-issued obligation and institution settlement owner', () => {
  const schoolParties = { payer: { kind: 'GUARDIAN', publicRef: 'GUARDIAN-A' },
    supplier: { kind: 'INSTITUTION', publicRef: 'SCHOOL-A' }, settlementOwner: { kind: 'INSTITUTION', publicRef: 'SCHOOL-A' } };
  const p = policy('SCHOOL', { kind: 'INSTITUTION_FEE_OBLIGATION' }, { parties: schoolParties });
  const obligation = { publicRef: 'FEE-ISSUED-A', institutionPublicRef: 'SCHOOL-A', amountPaise: 25000,
    currency: 'INR', status: 'ISSUED', source: 'SERVER_ISSUED_RECORD' };
  const result = calculatePricingPreview(p, request('SCHOOL', { issuedObligation: obligation }));
  assertPreviewOnly(result);
  assert.equal(result.breakdown.supplierGrossPaise, 25000);
  assert.equal(result.product.obligationRef, 'FEE-ISSUED-A');
  assert.equal(result.product.settlementState, 'NOT_EXECUTED');
  code('ISSUED_OBLIGATION_REQUIRED', () => calculatePricingPreview(p, request('SCHOOL')));
  code('ISSUED_OBLIGATION_REQUIRED', () => calculatePricingPreview(p, request('SCHOOL', { issuedObligation: { ...obligation, status: 'DRAFT' } })));
  code('OBLIGATION_PRODUCT_MISMATCH', () => calculatePricingPreview(policy('ORGANISATION', {
    kind: 'BUSINESS_OS_SUBSCRIPTION', monthlyPricePaise: 1, yearlyPricePaise: 10,
  }, { parties: schoolParties }), request('ORGANISATION', { billingPeriod: 'MONTHLY', issuedObligation: obligation })));
  code('INSTITUTION_SETTLEMENT_OWNER_MISMATCH', () => calculatePricingPreview(policy('SCHOOL', { kind: 'INSTITUTION_FEE_OBLIGATION' }, {
    parties: { ...schoolParties, settlementOwner: { kind: 'HOWDI', publicRef: 'HOWDI-PLATFORM' } },
  }), request('SCHOOL', { issuedObligation: obligation })));
});

test('Spark subscription, credits and usage are previews only', () => {
  const subscription = preview('SPARK_AI', { kind: 'SPARK_SUBSCRIPTION', monthlyPricePaise: 99, yearlyPricePaise: 999 }, { billingPeriod: 'MONTHLY' });
  assert.equal(subscription.product.capability, 'NOT_ACTIVATED');
  const credits = preview('SPARK_AI', { kind: 'AI_CREDIT_PACKAGE', creditsIncluded: 100, pricePaise: 1000 });
  assert.equal(credits.product.creditsGranted, false);
  const usage = preview('SPARK_AI', { kind: 'AI_USAGE_PACKAGE', billingUnit: 'TOKEN_BLOCK', unitPricePaise: 50 }, { units: 3 });
  assert.equal(usage.breakdown.serviceSubtotalPaise, 150);
  assert.equal(usage.product.capability, 'NOT_EXECUTED');
  for (const result of [subscription, credits, usage]) assertPreviewOnly(result);
});

test('Studio product and builder models do not create deliverables or builder access', () => {
  for (const kind of ['WEBSITE_BUILD', 'LANDING_PAGE', 'SIGNUP_PAGE', 'PREMIUM_TEMPLATE', 'THEME_TEMPLATE']) {
    const result = preview('STUDIO', { kind, pricePaise: 700 });
    assertPreviewOnly(result);
  assert.equal(result.product.deliverable, 'NOT_CREATED');
  }
  const builder = preview('STUDIO', { kind: 'BUILDER_PLAN', monthlyPricePaise: 200, yearlyPricePaise: 2000 }, { billingPeriod: 'MONTHLY' });
  assert.equal(builder.product.builderAccess, 'NOT_ACTIVATED');
  assert.equal(builder.product.renewal, 'NOT_EXECUTED');
});

test('designer royalty separates a proposed split from one-time template price', () => {
  const designerParties = { payer: USER_PARTIES.payer, supplier: { kind: 'DESIGNER', publicRef: 'DESIGNER-A' }, settlementOwner: { kind: 'DESIGNER', publicRef: 'DESIGNER-A' } };
  const result = preview('STUDIO', { kind: 'DESIGNER_ROYALTY', pricePaise: 1001 }, {}, { parties: designerParties,
    charges: { commissionBps: 0, platformFeePaise: 0,
      proposedRevenueSplit: { supplierShareBps: 7500, platformCommissionBps: 2500 } },
  });
  assert.equal(result.breakdown.partnerGrossEarningsPaise, 751);
  assert.equal(result.breakdown.platformCommissionPaise, 250);
  assert.equal(result.product.royaltyState, 'PROPOSED');
});

test('Boost accepts a bounded proposed budget but never requests or delivers paid promotion', () => {
  const result = preview('BOOST', { kind: 'BOOST_PROMOTION', minimumBudgetPaise: 100, maximumBudgetPaise: 10000 }, { proposedBudgetPaise: 2500 });
  assertPreviewOnly(result);
  assert.equal(result.breakdown.serviceSubtotalPaise, 2500);
  assert.equal(result.product.paidDelivery, false);
  assert.equal(result.product.moderation, 'NOT_REQUESTED');
  code('BOOST_BUDGET_OUT_OF_RANGE', () => preview('BOOST', { kind: 'BOOST_PROMOTION', minimumBudgetPaise: 100, maximumBudgetPaise: 10000 }, { proposedBudgetPaise: 10001 }));
});

test('customer fee, supplier/platform-funded discounts, and provider costs stay separate', () => {
  const p = policy('HOWDI_ACCOUNT', { kind: 'ACCOUNT_PLAN', planCode: 'HOWDI_PLUS', monthlyPricePaise: 1000, yearlyPricePaise: 10000 }, {
    charges: { commissionBps: 1000, platformFeePaise: 10, customerFeePaise: 20,
      customerFeeBeneficiary: { kind: 'PLATFORM', publicRef: 'HOWDI-PLATFORM' },
      discountPolicy: { amountPaise: 50, fundedBy: 'PLATFORM' },
      gatewayFeeBps: 100, gatewayFixedPaise: 5, gatewayCostBearer: 'PLATFORM' },
  });
  const result = calculatePricingPreview(p, request('HOWDI_ACCOUNT', { billingPeriod: 'MONTHLY' }));
  assert.equal(result.breakdown.customerFeePaise, 20);
  assert.equal(result.breakdown.customerFeeBeneficiary.publicRef, 'HOWDI-PLATFORM');
  assert.equal(result.breakdown.discountPaise, 50);
  assert.equal(result.breakdown.discountFundedBy, 'PLATFORM');
  assert.equal(result.breakdown.gatewayCostPaise, 15);
  assert.equal(result.breakdown.gatewayCostBearer, 'PLATFORM');
  assert.equal(result.breakdown.platformCommissionPaise, 100);
  assert.equal(result.breakdown.platformFeePaise, 10);
  assert.equal(result.breakdown.partnerGrossEarningsPaise, 900);
  assert.equal(result.breakdown.customerSubtotalBeforeTaxPaise, 980);
  assert.equal(result.finalTotalPaise, null);

  const supplierFunded = preview('HOWDI_ACCOUNT', { kind: 'ACCOUNT_PLAN', planCode: 'HOWDI_MEMBER', monthlyPricePaise: 1000, yearlyPricePaise: 10000 },
    { billingPeriod: 'MONTHLY' }, { charges: { commissionBps: 1000, platformFeePaise: 0,
      discountPolicy: { amountPaise: 50, fundedBy: 'SUPPLIER' },
    } });
  assert.equal(supplierFunded.breakdown.discountFundedBy, 'SUPPLIER');
  assert.equal(supplierFunded.breakdown.partnerGrossEarningsPaise, 900);
  assert.equal(supplierFunded.breakdown.partnerNetBeforeTaxPaise, 850);
  assert.equal(supplierFunded.breakdown.customerSubtotalBeforeTaxPaise, 950);
});

test('new commercial preview never invents provider cost or its bearer', () => {
  const result = preview('HOWDI_ACCOUNT', { kind: 'ACCOUNT_PLAN', planCode: 'HOWDI_MEMBER', monthlyPricePaise: 500, yearlyPricePaise: 5000 }, { billingPeriod: 'MONTHLY' });
  assert.equal(result.breakdown.gatewayCostPaise, null);
  assert.equal(result.breakdown.knownProviderCostPaise, null);
  assert.equal(result.breakdown.gatewayCostBearer, 'UNCONFIGURED');
  assert.equal(result.breakdown.providerCostStatus, 'UNCONFIGURED');
  assert.equal(result.breakdown.howdiMarginBeforeTaxPaise, null);
});

test('provider cost configuration requires both values and an explicit cost bearer', () => {
  const product = { kind: 'SPARK_SUBSCRIPTION', monthlyPricePaise: 100, yearlyPricePaise: 1000 };
  code('PROVIDER_COST_POLICY_INCOMPLETE', () => preview('SPARK_AI', product, { billingPeriod: 'MONTHLY' }, { charges: { gatewayFeeBps: 100 } }));
  code('INVALID_GATEWAY_BEARER', () => preview('SPARK_AI', product, { billingPeriod: 'MONTHLY' }, {
    charges: { commissionBps: 0, platformFeePaise: 0, gatewayFeeBps: 100, gatewayFixedPaise: 2 },
  }));
  code('INVALID_GATEWAY_BEARER', () => preview('SPARK_AI', product, { billingPeriod: 'MONTHLY' }, {
    charges: { commissionBps: 0, platformFeePaise: 0, gatewayFeeBps: 100, gatewayFixedPaise: 0, gatewayCostBearer: 'NONE' },
  }));
});

test('discount requires explicit funding and cannot exceed the previewed charge', () => {
  const plan = { kind: 'ACCOUNT_PLAN', planCode: 'HOWDI_MEMBER', monthlyPricePaise: 100, yearlyPricePaise: 1000 };
  code('INVALID_DISCOUNT_POLICY', () => preview('HOWDI_ACCOUNT', plan, { billingPeriod: 'MONTHLY' }, { charges: { discountPolicy: { amountPaise: 5 } } }));
  code('DISCOUNT_EXCEEDS_GROSS', () => preview('HOWDI_ACCOUNT', plan, { billingPeriod: 'MONTHLY' }, { charges: { discountPolicy: { amountPaise: 101, fundedBy: 'PLATFORM' } } }));
});

test('customer fee requires an explicit beneficiary reference', () => {
  const plan = { kind: 'ACCOUNT_PLAN', planCode: 'HOWDI_MEMBER', monthlyPricePaise: 100, yearlyPricePaise: 1000 };
  code('CUSTOMER_FEE_BENEFICIARY_REQUIRED', () => preview('HOWDI_ACCOUNT', plan, { billingPeriod: 'MONTHLY' }, { charges: { customerFeePaise: 5 } }));
});

