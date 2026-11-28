import test from "node:test";
import assert from "node:assert/strict";
import backend from "../../../backend/finance-charge-coupon-domain.cjs";
import {
  COUPON_DOMAIN_VERTICAL,
  COUPON_DOMAINS,
  toCouponDraftDto,
  toChargePolicyDraftDto,
} from "../src/screens/finance-management-logic.mjs";

const NOW = new Date("2026-11-28T00:00:00.000Z");

function couponForm(domains = ["SHOP_PRODUCT", "SHOP_VENDOR"]) {
  return {
    code: "WELCOME10", name: "Welcome promotion", discountType: "PERCENT", discountValue: "10.25",
    maxDiscountMinor: "5000", currency: "INR", minimumOrderMinor: "1000",
    startAt: "2027-01-01T09:00", endAt: "2027-01-31T18:00", timeZone: "Asia/Kolkata",
    maxRedemptions: "100", maxPerUser: "1", maxPerOrder: "1", campaignBudgetMinor: "100000",
    allowStacking: false, stackingPolicyReference: "", fundingOwner: "HOWDI", fundingReference: "",
    customerEligibility: "NEW", firstQualifyingTransaction: true, memberships: ["HOWDI_PLUS"],
    customerSegments: "SEGMENT-NEW", userGroups: "", domains, productReferences: "PRODUCT-001",
    categoryReferences: "CATEGORY-001", partnerReferences: "VENDOR-001", campaignReferences: "CAMPAIGN-001",
    country: "IN", state: "STATE-TS", city: "CITY-KHM", serviceAreaReferences: "SERVICE-001",
    paymentMethods: "UPI", excludedProductReferences: "PRODUCT-OLD", excludedServiceReferences: "SERVICE-OLD",
    waivableChargeCodes: [], mutuallyExclusiveWith: "", institutionFeeOnly: false, scopeReference: "SCOPE-01",
    notes: "Synthetic proposal",
  };
}

function chargeForm() {
  return {
    name: "Example service fee proposal", code: "EXAMPLE-FEE", category: "PLATFORM_SERVICE_FEE", method: "FIXED",
    fixedAmountMinor: "250", percentage: "", minimumMinor: "0", maximumMinor: "2500", currency: "INR",
    calculationBasis: "SERVICE_SUBTOTAL", businessDomain: "WORK", serviceCategory: "SERVICE-001",
    productReferences: "", country: "IN", state: "STATE-TS", city: "CITY-KHM", partnerScope: "PARTNER-01",
    merchantReference: "", settlementOwnerReference: "", responsibleParty: "CUSTOMER", taxStatus: "PROFILE_REQUIRED",
    legalReference: "LEGAL-REF-1", providerReference: "", effectiveStart: "2027-01-01T00:00",
    effectiveEnd: "2027-02-01T00:00", tiers: [{ fromPaise: "0", toPaiseExclusive: "", method: "FIXED", fixedPaise: "50", percentage: "" }],
    notes: "Synthetic proposal",
  };
}

test("F07 vertical mapping and coupon DTO pass the backend contract, with unknown verticals rejected", () => {
  const mapped = [...new Set(Object.values(COUPON_DOMAIN_VERTICAL))].sort();
  assert.deepEqual(mapped, [...backend.COUPON_VERTICALS].sort());
  assert.equal(Object.keys(COUPON_DOMAIN_VERTICAL).length, COUPON_DOMAINS.length);

  const dto = toCouponDraftDto(couponForm(), { version: 1 });
  const validated = backend.validateCouponDraft(dto, { now: NOW });
  assert.equal(validated.coupon.status, "DRAFT");
  assert.equal(validated.activationEligible, false);
  assert.ok(validated.blockers.includes("ACTIVATION_NOT_MOUNTED"));

  const invalid = { ...dto, eligibility: { ...dto.eligibility, verticals: ["UNMAPPED_VERTICAL"] } };
  assert.throws(() => backend.validateCouponDraft(invalid, { now: NOW }), (error) => error.code === "INVALID_VERTICAL");
});

test("F08 charge DTO passes the backend validator without making a rate active", () => {
  const dto = toChargePolicyDraftDto(chargeForm(), { version: 1 });
  const validated = backend.validateChargePolicyDraft(dto, { now: NOW });
  assert.equal(validated.policy.status, "DRAFT");
  assert.equal(validated.activationEligible, false);
  const preview = backend.previewChargePolicy(validated, 10000);
  assert.equal(preview.state, "PREVIEW_ONLY");
  assert.equal(preview.payable, false);
  assert.equal(preview.finalTotalPaise, null);
});
