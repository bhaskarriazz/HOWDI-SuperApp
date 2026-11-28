export const COUPON_MEMBERSHIPS = Object.freeze(["HOWDI_MEMBER", "HOWDI_PLUS", "HOWDI_PREMIUM"]);
export const COUPON_DOMAINS = Object.freeze([
  "SHOP_PRODUCT", "SHOP_CATEGORY", "SHOP_VENDOR", "WORK", "RIDE", "DELIVERY", "MOVE_FREIGHT", "MOVE_RENTAL",
  "LEARN_COURSE", "LEARN_CLASS", "LEARN_BATCH", "LEARN_SUBSCRIPTION", "SCHOOL", "ORGANISATION",
  "CONNECT_CREATOR", "SPARK_AI", "STUDIO", "BOOST",
]);
export const CHARGE_CATEGORIES = Object.freeze([
  "STATUTORY_TAX", "GATEWAY_PROCESSING", "THIRD_PARTY_PROVIDER", "HOWDI_COMMISSION", "SERVICE_FEE",
  "BOOKING_FEE", "CONVENIENCE_FEE", "PARTNER_COMMISSION", "CANCELLATION", "RESCHEDULING", "REFUND", "OTHER",
]);

const GLOBAL_ACTIONS = new Set([
  "finance.pricing.read", "finance.pricing.draft", "finance.pricing.review", "finance.pricing.approve",
  "finance.coupon.read", "finance.coupon.create", "finance.coupon.edit", "finance.coupon.review",
  "finance.coupon.approve", "finance.coupon.pause",
]);

export function globalFinancePermissions(grants = []) {
  const granted = new Set((Array.isArray(grants) ? grants : [])
    .filter((grant) => grant && grant.scope === "global" && GLOBAL_ACTIONS.has(grant.action))
    .map((grant) => grant.action));
  return Object.freeze(Object.fromEntries([...GLOBAL_ACTIONS].map((action) => [action, granted.has(action)])));
}

const present = (value) => String(value ?? "").trim().length > 0;
const validCurrency = (value) => /^[A-Z]{3}$/.test(String(value || "").trim().toUpperCase());
const optionalInteger = (value) => value === "" || value == null ? null : Number.isSafeInteger(Number(value)) && Number(value) >= 0 ? Number(value) : NaN;
const csv = (value) => String(value || "").split(",").map((item) => item.trim()).filter(Boolean);

export function validTimeZone(zone) {
  try { new Intl.DateTimeFormat("en", { timeZone: zone }).format(0); return true; }
  catch { return false; }
}

function validateWindow(startAt, endAt, errors) {
  if (!present(startAt)) errors.push({ field: "startAt", message: "Choose a start date and time." });
  if (!present(endAt)) errors.push({ field: "endAt", message: "Choose an end date and time." });
  if (present(startAt) && !Number.isFinite(Date.parse(startAt))) errors.push({ field: "startAt", message: "Enter a valid start date and time." });
  if (present(endAt) && !Number.isFinite(Date.parse(endAt))) errors.push({ field: "endAt", message: "Enter a valid end date and time." });
  // Datetime-local values are compared as the same wall-clock format; the selected
  // IANA zone is retained separately and is not converted by the browser.
  if (present(startAt) && present(endAt) && startAt >= endAt) errors.push({ field: "endAt", message: "End must be later than start in the selected time zone." });
}

export function validateCouponDraft(draft = {}) {
  const errors = [];
  const code = String(draft.code || "").trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9_-]{2,39}$/.test(code)) errors.push({ field: "code", message: "Use 3–40 letters, numbers, hyphens or underscores." });
  if (!validCurrency(draft.currency)) errors.push({ field: "currency", message: "Enter a three-letter currency code." });
  if (!["FIXED", "PERCENT", "FEE_WAIVER"].includes(draft.discountType)) errors.push({ field: "discountType", message: "Choose a supported discount type." });

  const value = draft.discountType === "PERCENT" ? Number(draft.discountValue) : optionalInteger(draft.discountValue);
  if (draft.discountType === "FIXED" && (!Number.isSafeInteger(value) || value <= 0)) errors.push({ field: "discountValue", message: "Enter a positive amount in minor currency units." });
  if (draft.discountType === "PERCENT" && (!Number.isFinite(value) || value <= 0 || value > 100)) errors.push({ field: "discountValue", message: "Enter a percentage greater than 0 and up to 100." });
  if (draft.discountType === "FEE_WAIVER" && present(draft.discountValue)) errors.push({ field: "discountValue", message: "Fee waiver proposals do not take a discount amount." });

  const maxDiscount = optionalInteger(draft.maxDiscountMinor);
  if (Number.isNaN(maxDiscount)) errors.push({ field: "maxDiscountMinor", message: "Maximum discount must be a non-negative whole amount." });
  if (draft.discountType === "PERCENT" && maxDiscount === null) errors.push({ field: "maxDiscountMinor", message: "Set a maximum discount for percentage proposals." });
  const minOrder = optionalInteger(draft.minimumOrderMinor);
  if (Number.isNaN(minOrder)) errors.push({ field: "minimumOrderMinor", message: "Minimum order must be a non-negative whole amount." });

  for (const field of ["maxRedemptions", "maxPerUser", "maxPerOrder"]) {
    const n = optionalInteger(draft[field]);
    if (Number.isNaN(n) || (n !== null && n < 1)) errors.push({ field, message: "Enter a positive whole-number limit, or leave blank." });
  }
  const budget = optionalInteger(draft.campaignBudgetMinor);
  if (Number.isNaN(budget) || (budget !== null && budget < 1)) errors.push({ field: "campaignBudgetMinor", message: "Campaign budget must be a positive whole amount, or left blank." });

  if (!validTimeZone(draft.timeZone)) errors.push({ field: "timeZone", message: "Enter a valid IANA time zone, such as Asia/Kolkata." });
  validateWindow(draft.startAt, draft.endAt, errors);
  if (!["HOWDI", "VENDOR", "ORGANISATION", "CAMPAIGN_SPONSOR"].includes(draft.fundingOwner)) errors.push({ field: "fundingOwner", message: "Choose who is proposed to fund the discount." });
  if (draft.fundingOwner !== "HOWDI" && !present(draft.fundingReference)) errors.push({ field: "fundingReference", message: "Add the proposed funding party or campaign reference." });

  const domains = Array.isArray(draft.domains) ? draft.domains : csv(draft.domains);
  if (!domains.length) errors.push({ field: "domains", message: "Select at least one business or product domain." });
  if (domains.some((domain) => !COUPON_DOMAINS.includes(domain))) errors.push({ field: "domains", message: "One or more business domains are not recognized." });
  const memberships = Array.isArray(draft.memberships) ? draft.memberships : csv(draft.memberships);
  if (memberships.some((membership) => !COUPON_MEMBERSHIPS.includes(membership))) errors.push({ field: "memberships", message: "Membership eligibility must use a canonical HOWDI plan identifier." });
  const schoolOrOrg = domains.some((domain) => domain === "SCHOOL" || domain === "ORGANISATION");
  if (schoolOrOrg && (draft.fundingOwner !== "ORGANISATION" || !present(draft.discountAuthorityReference))) {
    errors.push({ field: "discountAuthorityReference", message: "School and organisation discounts remain blocked until institution ownership and discount authority are verified by the server." });
  }
  if (!present(draft.customerEligibility)) errors.push({ field: "customerEligibility", message: "Choose the proposed customer group." });
  if (draft.allowStacking === true && !present(draft.stackingPolicyReference)) errors.push({ field: "stackingPolicyReference", message: "Stacking requires an approved policy reference; server validation remains required." });
  return errors;
}

export function validateChargeDraft(draft = {}) {
  const errors = [];
  if (!present(draft.name)) errors.push({ field: "name", message: "Enter a charge name." });
  if (!/^[A-Z0-9][A-Z0-9_.-]{2,59}$/.test(String(draft.code || "").trim().toUpperCase())) errors.push({ field: "code", message: "Use a unique 3–60 character code." });
  if (!CHARGE_CATEGORIES.includes(draft.category)) errors.push({ field: "category", message: "Choose a charge category." });
  if (!["FIXED", "PERCENT", "FIXED_PLUS_PERCENT", "PER_UNIT"].includes(draft.method)) errors.push({ field: "method", message: "Choose a supported calculation method." });
  if (!validCurrency(draft.currency)) errors.push({ field: "currency", message: "Enter a three-letter currency code." });
  const fixed = optionalInteger(draft.fixedAmountMinor);
  const pct = Number(draft.percentage);
  if (["FIXED", "FIXED_PLUS_PERCENT", "PER_UNIT"].includes(draft.method) && (!Number.isSafeInteger(fixed) || fixed < 0)) errors.push({ field: "fixedAmountMinor", message: "Enter a non-negative whole amount in minor currency units." });
  if (["PERCENT", "FIXED_PLUS_PERCENT"].includes(draft.method) && (!Number.isFinite(pct) || pct < 0 || pct > 100)) errors.push({ field: "percentage", message: "Enter a percentage from 0 to 100." });
  for (const field of ["minimumMinor", "maximumMinor"]) {
    const value = optionalInteger(draft[field]);
    if (Number.isNaN(value)) errors.push({ field, message: "Use a non-negative whole amount or leave blank." });
  }
  const minimum = optionalInteger(draft.minimumMinor), maximum = optionalInteger(draft.maximumMinor);
  if (minimum !== null && maximum !== null && Number.isFinite(minimum) && Number.isFinite(maximum) && maximum < minimum) errors.push({ field: "maximumMinor", message: "Maximum must be at least the minimum." });
  if (!present(draft.calculationBasis)) errors.push({ field: "calculationBasis", message: "Describe the approved calculation basis." });
  if (!present(draft.businessDomain)) errors.push({ field: "businessDomain", message: "Choose a business or service domain." });
  if (!present(draft.responsibleParty)) errors.push({ field: "responsibleParty", message: "Choose who is proposed to bear the charge." });
  if (!present(draft.legalEntity)) errors.push({ field: "legalEntity", message: "Enter the proposed legal entity or merchant owner." });
  if (draft.category === "STATUTORY_TAX" && !present(draft.legalReference)) errors.push({ field: "legalReference", message: "Statutory tax requires an approved legal/tax profile reference." });
  if (["GATEWAY_PROCESSING", "THIRD_PARTY_PROVIDER"].includes(draft.category) && !present(draft.providerReference)) errors.push({ field: "providerReference", message: "Provider costs require a verified provider contract/reference." });
  if (draft.taxApplicable === true && !present(draft.legalReference)) errors.push({ field: "legalReference", message: "Tax applicability requires an approved legal/tax reference." });
  validateWindow(draft.effectiveStart, draft.effectiveEnd, errors);
  return errors;
}

export function generateUniqueCouponCodes(count, existingCodes = [], randomPart = () => Math.random().toString(36).slice(2, 10).toUpperCase()) {
  if (!Number.isInteger(count) || count < 1 || count > 100) throw new RangeError("Generate between 1 and 100 local draft codes.");
  const used = new Set(existingCodes.map((code) => String(code).toUpperCase()));
  const codes = [];
  let attempts = 0;
  while (codes.length < count && attempts < count * 20) {
    attempts += 1;
    const candidate = `LOCAL-${String(randomPart()).replace(/[^A-Z0-9]/gi, "").toUpperCase().slice(0, 10)}`;
    if (candidate.length < 9 || used.has(candidate)) continue;
    used.add(candidate);
    codes.push(candidate);
  }
  if (codes.length !== count) throw new Error("Could not generate unique local draft codes.");
  return codes;
}

export function localDraftRecord(kind, values, { id, now = new Date().toISOString() } = {}) {
  if (kind !== "COUPON" && kind !== "CHARGE") throw new TypeError("Unknown local draft type.");
  return Object.freeze({
    id: id || `${kind.toLowerCase()}-${Math.random().toString(36).slice(2, 10)}`,
    kind,
    state: "LOCAL_SESSION_DRAFT",
    persisted: false,
    values: Object.freeze({ ...values }),
    localVersion: 1,
    createdAt: now,
    changedAt: now,
  });
}
