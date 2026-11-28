import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  COUPON_DOMAINS, COUPON_DOMAIN_VERTICAL, COUPON_MEMBERSHIPS, COUPON_FEE_CODES, CHARGE_CATEGORIES, CHARGE_METHODS, CHARGE_BASES,
  CHARGE_BEARERS, globalFinancePermissions, localDateTimeToUtcIso, toCouponDraftDto, toChargePolicyDraftDto,
  validateCouponDraft, validateChargeDraft, generateUniqueCouponCodes, localDraftRecord,
} from "../src/screens/finance-management-logic.mjs";

const NOW = "2026-11-28T00:00:00.000Z";
const coupon = (patch = {}) => ({
  code: "WELCOME10", name: "Welcome promotion", discountType: "PERCENT", discountValue: "10.25", maxDiscountMinor: "5000", currency: "INR",
  minimumOrderMinor: "1000", startAt: "2027-01-01T09:00", endAt: "2027-01-31T18:00", timeZone: "Asia/Kolkata",
  maxRedemptions: "100", maxPerUser: "1", maxPerOrder: "1", campaignBudgetMinor: "100000", allowStacking: false, stackingPolicyReference: "",
  fundingOwner: "HOWDI", fundingReference: "", customerEligibility: "NEW", firstQualifyingTransaction: true,
  memberships: ["HOWDI_PLUS"], customerSegments: "SEGMENT-NEW", userGroups: "", domains: ["SHOP_VENDOR", "SHOP_PRODUCT"],
  productReferences: "PRODUCT-001", categoryReferences: "CATEGORY-001", partnerReferences: "VENDOR-001", campaignReferences: "CAMPAIGN-001",
  country: "IN", state: "STATE-TS", city: "CITY-KHM", serviceAreaReferences: "SERVICE-001", paymentMethods: "UPI",
  excludedProductReferences: "PRODUCT-OLD", excludedServiceReferences: "SERVICE-OLD", waivableChargeCodes: [],
  mutuallyExclusiveWith: "", institutionFeeOnly: false, scopeReference: "SCOPE-01", notes: "Synthetic test proposal",
  ...patch,
});
const charge = (patch = {}) => ({
  name: "Example service fee proposal", code: "EXAMPLE-FEE", category: "PLATFORM_SERVICE_FEE", method: "FIXED", fixedAmountMinor: "250",
  percentage: "", minimumMinor: "0", maximumMinor: "2500", currency: "INR", calculationBasis: "SERVICE_SUBTOTAL",
  businessDomain: "WORK", serviceCategory: "SERVICE-001", productReferences: "", country: "IN", state: "STATE-TS", city: "CITY-KHM",
  partnerScope: "PARTNER-01", merchantReference: "", settlementOwnerReference: "", responsibleParty: "CUSTOMER",
  taxStatus: "PROFILE_REQUIRED", legalReference: "LEGAL-REF-1", providerReference: "", effectiveStart: "2027-01-01T00:00",
  effectiveEnd: "2027-02-01T00:00", tiers: [{ fromPaise: "0", toPaiseExclusive: "", method: "FIXED", fixedPaise: "50", percentage: "" }],
  notes: "Synthetic charge proposal",
  ...patch,
});

test("finance permission evaluation is explicit, global-only and default-deny", () => {
  const none = globalFinancePermissions([{ action: "finance.coupon.create", scope: "org:9" }, { action: "finance.pricing.read", scope: "global" }]);
  assert.equal(none["finance.coupon.read"], false);
  assert.equal(none["finance.coupon.create"], false);
  assert.equal(none["finance.pricing.read"], true);
  const granted = globalFinancePermissions([{ action: "finance.coupon.create", scope: "global" }]);
  assert.equal(granted["finance.coupon.create"], true);
  assert.equal(granted["finance.coupon.approve"], false);
  assert.equal(granted["finance.pricing.approve"], false);
});

test("coupon DTO matches Codex fields and converts eligibility, discount, limits and time zone", () => {
  const form = coupon();
  assert.deepEqual(validateCouponDraft(form, { now: NOW }), []);
  const dto = toCouponDraftDto(form, { version: 1 });
  assert.deepEqual(Object.keys(dto).sort(), ["approvalState", "code", "currency", "discount", "eligibility", "endsAt", "funding", "limits", "name", "notes", "scopeRef", "stacking", "startsAt", "status", "timezone", "version"].sort());
  assert.deepEqual(dto.discount, { type: "PERCENTAGE", rateBps: 1025, maximumDiscountPaise: 5000 });
  assert.deepEqual(dto.funding, { kind: "HOWDI", publicRef: null });
  assert.equal(dto.eligibility.customerType, "NEW");
  assert.equal(dto.eligibility.firstQualifyingOrder, true);
  assert.deepEqual(dto.eligibility.verticals, ["SHOP"]);
  assert.ok(dto.eligibility.verticals.every((vertical) => Object.values(COUPON_DOMAIN_VERTICAL).includes(vertical)));
  assert.deepEqual(dto.eligibility.segmentRefs, ["SEGMENT-NEW"]);
  assert.deepEqual(dto.eligibility.location, { countryCode: "IN", stateRefs: ["STATE-TS"], cityRefs: ["CITY-KHM"] });
  assert.equal(dto.limits.budgetPaise, 100000);
  assert.equal(dto.startsAt, "2027-01-01T03:30:00.000Z");
  assert.equal(dto.status, "DRAFT");
  assert.equal(dto.approvalState, "PENDING");
});

test("coupon draft rejects unsupported values and enforces Codex API constraints", () => {
  assert.ok(validateCouponDraft(coupon({ discountValue: "100.001" }), { now: NOW }).some((error) => error.field === "discountValue"));
  assert.ok(validateCouponDraft(coupon({ currency: "USD" }), { now: NOW }).some((error) => error.field === "currency"));
  assert.ok(validateCouponDraft(coupon({ campaignBudgetMinor: "" }), { now: NOW }).some((error) => error.field === "campaignBudgetMinor"));
  assert.ok(validateCouponDraft(coupon({ fundingOwner: "VENDOR", fundingReference: "42" }), { now: NOW }).some((error) => error.field === "fundingReference"));
  assert.ok(validateCouponDraft(coupon({ allowStacking: true, stackingPolicyReference: "" }), { now: NOW }).some((error) => error.field === "stackingPolicyReference"));
  assert.ok(validateCouponDraft(coupon({ domains: ["SHOP_VENDOR", "MADE_UP"] }), { now: NOW }).some((error) => error.field === "domains"));
  assert.ok(validateCouponDraft(coupon({ maxPerOrder: "" }), { now: NOW }).some((error) => error.field === "maxPerOrder"));
  assert.ok(validateCouponDraft(coupon({ maxPerOrder: "101" }), { now: NOW }).some((error) => error.field === "maxPerOrder"));
});

test("fee-waiver coupons expose only Codex allowlisted fee codes", () => {
  assert.deepEqual(COUPON_FEE_CODES, ["HOWDI_PLATFORM_SERVICE_FEE", "BOOKING_FEE", "CONVENIENCE_FEE"]);
  const form = coupon({ discountType: "FEE_WAIVER", discountValue: "", waivableChargeCodes: ["BOOKING_FEE"] });
  assert.deepEqual(validateCouponDraft(form, { now: NOW }), []);
  assert.deepEqual(toCouponDraftDto(form).discount, { type: "FEE_WAIVER", waivableChargeCodes: ["BOOKING_FEE"], maximumDiscountPaise: 5000 });
  assert.ok(validateCouponDraft(coupon({ discountType: "FEE_WAIVER", discountValue: "", waivableChargeCodes: ["GATEWAY_PROCESSING"] }), { now: NOW }).some((error) => error.field === "waivableChargeCodes"));
});

test("local date conversion is zone-correct and rejects DST gaps and ambiguous times", () => {
  assert.equal(localDateTimeToUtcIso("2027-01-01T09:00", "Asia/Kolkata"), "2027-01-01T03:30:00.000Z");
  assert.equal(localDateTimeToUtcIso("2026-03-08T02:30", "America/New_York"), null);
  assert.equal(localDateTimeToUtcIso("2026-11-01T01:30", "America/New_York"), null);
});

test("charge DTO uses exact Codex category, method, basis, ownership and scope keys", () => {
  const form = charge();
  assert.deepEqual(validateChargeDraft(form, { now: NOW }), []);
  const dto = toChargePolicyDraftDto(form, { version: 2 });
  assert.deepEqual(Object.keys(dto).sort(), ["calculationBasis", "calculationMethod", "category", "chargeBearer", "code", "currency", "effectiveFrom", "effectiveTo", "fixedPaise", "legalReference", "maximumPaise", "merchantRef", "minimumPaise", "name", "notes", "providerReference", "scope", "settlementOwnerRef", "taxStatus", "version"].sort());
  assert.equal(dto.calculationMethod, "FIXED");
  assert.equal(dto.fixedPaise, 250);
  assert.deepEqual(dto.scope, { countryCode: "IN", stateRefs: ["STATE-TS"], cityRefs: ["CITY-KHM"], verticals: ["WORK"], serviceRefs: ["SERVICE-001"], partnerRefs: ["PARTNER-01"], productRefs: [] });
  assert.equal(dto.chargeBearer, "CUSTOMER");
  assert.equal(dto.effectiveFrom.endsWith("Z"), true);
  assert.equal(Object.hasOwn(dto, "status"), false);
});

test("charge percentage and contiguous tier methods map to integer basis points", () => {
  const percentage = toChargePolicyDraftDto(charge({ method: "PERCENTAGE", fixedAmountMinor: "", percentage: "12.34" }));
  assert.equal(percentage.rateBps, 1234);
  const tiered = toChargePolicyDraftDto(charge({
    method: "TIERED", fixedAmountMinor: "", percentage: "",
    tiers: [
      { fromPaise: "0", toPaiseExclusive: "1000", method: "FIXED", fixedPaise: "50", percentage: "" },
      { fromPaise: "1000", toPaiseExclusive: "", method: "PERCENTAGE", fixedPaise: "", percentage: "2.5" },
    ],
  }));
  assert.deepEqual(tiered.tiers, [{ fromPaise: 0, toPaiseExclusive: 1000, fixedPaise: 50 }, { fromPaise: 1000, toPaiseExclusive: null, rateBps: 250 }]);
  assert.ok(validateChargeDraft(charge({ category: "STATUTORY_TAX", taxStatus: "NOT_CONFIGURED" }), { now: NOW }).some((error) => error.field === "taxStatus"));
  assert.ok(validateChargeDraft(charge({ category: "GATEWAY_PROCESSING", providerReference: "" }), { now: NOW }).some((error) => error.field === "providerReference"));
});

test("merchant charge bearer requires both public merchant and settlement owner references", () => {
  assert.ok(validateChargeDraft(charge({ responsibleParty: "MERCHANT" }), { now: NOW }).some((error) => error.field === "merchantReference"));
  assert.ok(validateChargeDraft(charge({ responsibleParty: "MERCHANT", merchantReference: "MERCHANT-01", settlementOwnerReference: "SCHOOL-01" }), { now: NOW }).length === 0);
});

test("coupon batch codes remain local, unique and visibly non-redeemable", () => {
  const values = ["ABCDEF12", "ABCDEF34", "AAAABBBB"];
  const codes = generateUniqueCouponCodes(2, ["LOCAL-ABCDEF12"], () => values.shift());
  assert.deepEqual(codes, ["LOCAL-ABCDEF34", "LOCAL-AAAABBBB"]);
  assert.ok(codes.every((value) => value.startsWith("LOCAL-")));
  assert.throws(() => generateUniqueCouponCodes(101), RangeError);
});

test("local workbench stays session-only with no fake API, activation, or money write", async () => {
  const record = localDraftRecord("COUPON", coupon(), { id: "test-1", now: NOW });
  assert.equal(record.state, "LOCAL_SESSION_DRAFT");
  assert.equal(record.persisted, false);
  assert.equal(record.id, "test-1");
  assert.equal(record.localVersion, 1);
  assert.throws(() => localDraftRecord("UNKNOWN", {}), TypeError);
  const ui = await readFile(new URL("../src/screens/FinanceManagement.jsx", import.meta.url), "utf8");
  const control = await readFile(new URL("../src/screens/FinanceControlStudio.jsx", import.meta.url), "utf8");
  assert.doesNotMatch(ui, /\bfetch\s*\(/);
  assert.doesNotMatch(ui, /\bcall\s*\(/);
  assert.match(ui, /finance\.coupon\.read/);
  assert.match(ui, /finance\.coupon\.pause/);
  assert.match(ui, /Codex contract-shaped coupon proposal · not sent/);
  assert.match(ui, /No server save occurred/);
  assert.match(ui, /Submit for review · unavailable/);
  assert.match(ui, /No staff identity is assigned as maker or checker/);
  assert.match(ui, /LOCAL v\$\{record\.localVersion/);
  assert.doesNotMatch(ui, /localStorage|sessionStorage/);
  assert.match(control, /\["F07", "Coupon & promotion manager"\]/);
  assert.match(control, /\["F08", "Charges & fee configuration"\]/);
  assert.deepEqual(COUPON_MEMBERSHIPS, ["HOWDI_MEMBER", "HOWDI_PLUS", "HOWDI_PREMIUM"]);
  assert.ok(COUPON_DOMAINS.includes("CONNECT_CREATOR"));
  assert.ok(CHARGE_CATEGORIES.includes("THIRD_PARTY_COST"));
  assert.deepEqual(CHARGE_METHODS, ["FIXED", "PERCENTAGE", "TIERED"]);
  assert.ok(CHARGE_BASES.includes("SERVICE_SUBTOTAL"));
  assert.deepEqual(CHARGE_BEARERS, ["CUSTOMER", "PARTNER", "PLATFORM", "MERCHANT"]);
});
