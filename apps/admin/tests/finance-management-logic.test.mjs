import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { COUPON_DOMAINS, COUPON_MEMBERSHIPS, globalFinancePermissions, validateCouponDraft, validateChargeDraft, generateUniqueCouponCodes, localDraftRecord } from "../src/screens/finance-management-logic.mjs";

const coupon = (patch = {}) => ({
  code: "WELCOME10", discountType: "PERCENT", discountValue: "10", maxDiscountMinor: "5000", currency: "INR",
  minimumOrderMinor: "10000", startAt: "2026-11-28T09:00", endAt: "2026-12-01T18:00", timeZone: "Asia/Kolkata",
  maxRedemptions: "100", maxPerUser: "1", maxPerOrder: "1", campaignBudgetMinor: "100000", allowStacking: false,
  fundingOwner: "HOWDI", fundingReference: "", customerEligibility: "ALL_CUSTOMERS", firstQualifyingTransaction: false,
  memberships: ["HOWDI_MEMBER"], customerSegments: "", userGroups: "", domains: ["SHOP_VENDOR"], productReferences: "",
  categoryReferences: "", partnerReferences: "", campaignReferences: "", country: "IN", state: "TG", city: "KHM",
  serviceAreaReferences: "", paymentMethods: "", excludedProductsOrFees: "", discountAuthorityReference: "",
  ...patch,
});
const charge = (patch = {}) => ({
  name: "Example service fee proposal", code: "EXAMPLE-FEE", category: "SERVICE_FEE", method: "FIXED", fixedAmountMinor: "250",
  percentage: "", minimumMinor: "0", maximumMinor: "2500", currency: "INR", calculationBasis: "One confirmed service unit",
  businessDomain: "WORK", serviceCategory: "Home repair", country: "IN", state: "TG", city: "KHM", partnerScope: "verified-partner-ref",
  legalEntity: "proposed platform entity", responsibleParty: "CUSTOMER", taxApplicable: false, legalReference: "", providerReference: "",
  effectiveStart: "2026-12-01T00:00", effectiveEnd: "2027-01-01T00:00", ...patch,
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

test("coupon proposal validates fixed and percentage constraints without trusting client eligibility", () => {
  assert.deepEqual(validateCouponDraft(coupon()), []);
  assert.ok(validateCouponDraft(coupon({ discountValue: "101" })).some((error) => error.field === "discountValue"));
  assert.ok(validateCouponDraft(coupon({ maxDiscountMinor: "" })).some((error) => error.field === "maxDiscountMinor"));
  assert.ok(validateCouponDraft(coupon({ discountType: "FIXED", discountValue: "0" })).some((error) => error.field === "discountValue"));
  assert.ok(validateCouponDraft(coupon({ memberships: ["PREMIUM"] })).some((error) => error.field === "memberships"));
  assert.deepEqual(COUPON_MEMBERSHIPS, ["HOWDI_MEMBER", "HOWDI_PLUS", "HOWDI_PREMIUM"]);
});

test("coupon proposal enforces time-zone, dates, limits, funding and no implied stacking", () => {
  assert.ok(validateCouponDraft(coupon({ timeZone: "Mars/Phobos" })).some((error) => error.field === "timeZone"));
  assert.ok(validateCouponDraft(coupon({ endAt: "2026-11-28T08:00" })).some((error) => error.field === "endAt"));
  assert.ok(validateCouponDraft(coupon({ maxPerUser: "0" })).some((error) => error.field === "maxPerUser"));
  assert.ok(validateCouponDraft(coupon({ fundingOwner: "VENDOR", fundingReference: "" })).some((error) => error.field === "fundingReference"));
  assert.ok(validateCouponDraft(coupon({ allowStacking: true, stackingPolicyReference: "" })).some((error) => error.field === "stackingPolicyReference"));
  assert.ok(validateCouponDraft(coupon({ domains: ["SHOP_VENDOR", "MADE_UP"] })).some((error) => error.field === "domains"));
});

test("school and organisation coupon proposals require separately referenced authority", () => {
  const blocked = validateCouponDraft(coupon({ domains: ["SCHOOL"], fundingOwner: "HOWDI" }));
  assert.ok(blocked.some((error) => error.field === "discountAuthorityReference"));
  assert.ok(validateCouponDraft(coupon({ domains: ["ORGANISATION"], fundingOwner: "ORGANISATION", fundingReference: "ORG-1", discountAuthorityReference: "AUTH-1" })).length === 0);
  assert.ok(COUPON_DOMAINS.includes("SCHOOL"));
});

test("charge policy form validates legal and provider references and distinct limits", () => {
  assert.deepEqual(validateChargeDraft(charge()), []);
  assert.ok(validateChargeDraft(charge({ category: "STATUTORY_TAX", legalReference: "" })).some((error) => error.field === "legalReference"));
  assert.ok(validateChargeDraft(charge({ category: "GATEWAY_PROCESSING", providerReference: "" })).some((error) => error.field === "providerReference"));
  assert.ok(validateChargeDraft(charge({ taxApplicable: true, legalReference: "" })).some((error) => error.field === "legalReference"));
  assert.ok(validateChargeDraft(charge({ maximumMinor: "100", minimumMinor: "200" })).some((error) => error.field === "maximumMinor"));
  assert.ok(validateChargeDraft(charge({ method: "PERCENT", percentage: "101" })).some((error) => error.field === "percentage"));
});

test("batch codes are unique, bounded and visibly non-redeemable local proposals", () => {
  const values = ["ABCDEF12", "ABCDEF34", "AAAABBBB"];
  const codes = generateUniqueCouponCodes(2, ["LOCAL-ABCDEF12"], () => values.shift());
  assert.deepEqual(codes, ["LOCAL-ABCDEF34", "LOCAL-AAAABBBB"]);
  assert.ok(codes.every((value) => value.startsWith("LOCAL-")));
  assert.throws(() => generateUniqueCouponCodes(101), RangeError);
});

test("local workbench records are explicitly non-persistent and UI has no protected API write", async () => {
  const record = localDraftRecord("COUPON", coupon(), { id: "test-1", now: "2026-11-28T00:00:00.000Z" });
  assert.equal(record.state, "LOCAL_SESSION_DRAFT");
  assert.equal(record.persisted, false);
  assert.equal(record.id, "test-1");
  assert.equal(record.localVersion, 1);
  assert.equal(record.createdAt, "2026-11-28T00:00:00.000Z");
  assert.throws(() => localDraftRecord("UNKNOWN", {}), TypeError);
  const ui = await readFile(new URL("../src/screens/FinanceManagement.jsx", import.meta.url), "utf8");
  const control = await readFile(new URL("../src/screens/FinanceControlStudio.jsx", import.meta.url), "utf8");
  assert.doesNotMatch(ui, /\bfetch\s*\(/);
  assert.doesNotMatch(ui, /\bcall\s*\(/);
  assert.match(ui, /finance\.coupon\.read/);
  assert.match(ui, /finance\.coupon\.pause/);
  assert.match(ui, /No server save occurred/);
  assert.match(ui, /Submit for review · unavailable/);
  assert.match(ui, /Compare to active version/);
  assert.match(ui, /Schedule · unavailable/);
  assert.match(ui, /Pause · unavailable/);
  assert.match(ui, /Retire · unavailable/);
  assert.match(ui, /Approve · unavailable/);
  assert.match(ui, /Expire · unavailable/);
  assert.match(ui, /Revoke · unavailable/);
  assert.match(ui, /No staff identity is assigned as maker or checker/);
  assert.match(ui, /LOCAL v\$\{record\.localVersion/);
  assert.doesNotMatch(ui, /localStorage|sessionStorage/);
  assert.match(control, /\["F07", "Coupon & promotion manager"\]/);
  assert.match(control, /\["F08", "Charges & fee configuration"\]/);
});
