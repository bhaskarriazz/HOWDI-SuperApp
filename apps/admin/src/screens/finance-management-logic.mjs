export const COUPON_MEMBERSHIPS = Object.freeze(["HOWDI_MEMBER", "HOWDI_PLUS", "HOWDI_PREMIUM"]);
export const COUPON_DOMAINS = Object.freeze([
  "SHOP_PRODUCT", "SHOP_CATEGORY", "SHOP_VENDOR", "WORK", "RIDE", "DELIVERY", "MOVE_FREIGHT", "MOVE_RENTAL",
  "LEARN_COURSE", "LEARN_CLASS", "LEARN_BATCH", "LEARN_SUBSCRIPTION", "SCHOOL", "ORGANISATION",
  "CONNECT_CREATOR", "SPARK_AI", "STUDIO", "BOOST",
]);
// F07 domain choices normalize to the canonical transaction vertical allowlist
// enforced by backend/finance-charge-coupon-domain.cjs. Product/service refs
// remain separate eligibility filters; contract tests keep both sides aligned.
export const COUPON_DOMAIN_VERTICAL = Object.freeze({
  SHOP_PRODUCT: "SHOP", SHOP_CATEGORY: "SHOP", SHOP_VENDOR: "SHOP",
  WORK: "WORK", RIDE: "MOVE", DELIVERY: "MOVE", MOVE_FREIGHT: "MOVE", MOVE_RENTAL: "MOVE",
  LEARN_COURSE: "LEARN", LEARN_CLASS: "LEARN", LEARN_BATCH: "LEARN", LEARN_SUBSCRIPTION: "LEARN", SCHOOL: "LEARN",
  ORGANISATION: "ORGANISATION", CONNECT_CREATOR: "CONNECT", SPARK_AI: "SPARK", STUDIO: "STUDIO", BOOST: "BOOST",
});
export const COUPON_FEE_CODES = Object.freeze(["HOWDI_PLATFORM_SERVICE_FEE", "BOOKING_FEE", "CONVENIENCE_FEE"]);
export const CHARGE_CATEGORIES = Object.freeze([
  "STATUTORY_TAX", "GATEWAY_PROCESSING", "THIRD_PARTY_COST", "PLATFORM_COMMISSION", "PLATFORM_SERVICE_FEE",
  "BOOKING_FEE", "CONVENIENCE_FEE", "PARTNER_COMMISSION", "CANCELLATION_FEE", "RESCHEDULING_FEE", "REFUND_FEE",
]);
export const CHARGE_METHODS = Object.freeze(["FIXED", "PERCENTAGE", "TIERED"]);
export const CHARGE_BASES = Object.freeze(["ORDER_SUBTOTAL", "SERVICE_SUBTOTAL", "PARTNER_GROSS", "CUSTOMER_GROSS", "PER_UNIT", "PER_BOOKING", "PER_HOUR", "PER_DAY", "PER_WEEK"]);
export const CHARGE_BEARERS = Object.freeze(["CUSTOMER", "PARTNER", "PLATFORM", "MERCHANT"]);
export const TAX_STATUSES = Object.freeze(["NOT_CONFIGURED", "PROFILE_REQUIRED", "REFERENCE_UNVERIFIED"]);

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
const optionalInteger = (value) => value === "" || value == null ? null : Number.isSafeInteger(Number(value)) && Number(value) >= 0 ? Number(value) : NaN;
const csv = (value) => String(value || "").split(",").map((item) => item.trim()).filter(Boolean);
const PUBLIC_REF = /^[A-Za-z][A-Za-z0-9._:-]{2,119}$/;
const publicRefOk = (value) => typeof value === "string" && PUBLIC_REF.test(value) && !/^\d+$/.test(value) && !/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(value);

export function validTimeZone(zone) {
  try { new Intl.DateTimeFormat("en", { timeZone: zone }).format(0); return true; }
  catch { return false; }
}

function partsAt(timestamp, formatter) {
  const entries = Object.fromEntries(formatter.formatToParts(new Date(timestamp)).map(({ type, value }) => [type, value]));
  return { year: Number(entries.year), month: Number(entries.month), day: Number(entries.day), hour: Number(entries.hour), minute: Number(entries.minute), second: Number(entries.second) };
}
function sameWallTime(a, b) {
  return a.year === b.year && a.month === b.month && a.day === b.day && a.hour === b.hour && a.minute === b.minute && a.second === b.second;
}

// Convert an explicit wall-clock input to UTC without assuming the browser zone.
// Ambiguous/nonexistent DST local times are rejected instead of guessed.
export function localDateTimeToUtcIso(value, timeZone) {
  const match = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::(\d\d))?$/.exec(String(value || ""));
  if (!match || !validTimeZone(timeZone)) return null;
  const target = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]), hour: Number(match[4]), minute: Number(match[5]), second: Number(match[6] || 0) };
  const targetEpoch = Date.UTC(target.year, target.month - 1, target.day, target.hour, target.minute, target.second);
  const normalized = new Date(targetEpoch);
  if (normalized.getUTCFullYear() !== target.year || normalized.getUTCMonth() + 1 !== target.month || normalized.getUTCDate() !== target.day || target.hour > 23 || target.minute > 59 || target.second > 59) return null;
  const formatter = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
  let candidate = targetEpoch;
  for (let i = 0; i < 5; i += 1) {
    const current = partsAt(candidate, formatter);
    const represented = Date.UTC(current.year, current.month - 1, current.day, current.hour, current.minute, current.second);
    const shift = targetEpoch - represented;
    candidate += shift;
    if (shift === 0) break;
  }
  const matches = [];
  for (let delta = -240; delta <= 240; delta += 15) {
    const instant = candidate + delta * 60_000;
    if (sameWallTime(partsAt(instant, formatter), target)) matches.push(instant);
  }
  const unique = [...new Set(matches)];
  return unique.length === 1 ? new Date(unique[0]).toISOString() : null;
}

function addRefErrors(errors, field, value, { required = false, list = false } = {}) {
  const values = list ? (Array.isArray(value) ? value : csv(value)) : (String(value || "").trim() ? [String(value).trim()] : []);
  if (required && values.length === 0) errors.push({ field, message: "A reference is required." });
  if (values.some((item) => !publicRefOk(item))) errors.push({ field, message: "Use a server-compatible public reference (3–120 characters; no numeric or UUID internal ID)." });
  if (new Set(values).size !== values.length) errors.push({ field, message: "References must not be duplicated." });
}

function validateCouponWindow(draft, errors, now) {
  if (!present(draft.startAt)) errors.push({ field: "startAt", message: "Choose a start date and time." });
  if (!present(draft.endAt)) errors.push({ field: "endAt", message: "Choose an end date and time." });
  if (!validTimeZone(draft.timeZone)) errors.push({ field: "timeZone", message: "Enter a valid IANA time zone, such as Asia/Kolkata." });
  const start = localDateTimeToUtcIso(draft.startAt, draft.timeZone);
  const end = localDateTimeToUtcIso(draft.endAt, draft.timeZone);
  if (present(draft.startAt) && !start) errors.push({ field: "startAt", message: "This local time is invalid or ambiguous in the selected time zone." });
  if (present(draft.endAt) && !end) errors.push({ field: "endAt", message: "This local time is invalid or ambiguous in the selected time zone." });
  if (start && Date.parse(start) < new Date(now).getTime()) errors.push({ field: "startAt", message: "A coupon proposal cannot start in the past." });
  if (start && end && Date.parse(start) >= Date.parse(end)) errors.push({ field: "endAt", message: "End must be later than start." });
}

export function validateCouponDraft(draft = {}, { now = new Date() } = {}) {
  const errors = [];
  const code = String(draft.code || "").trim().toUpperCase();
  if (!/^[A-Z0-9](?:[A-Z0-9_-]{2,38})[A-Z0-9]$/.test(code)) errors.push({ field: "code", message: "Use 4–40 letters, numbers, hyphens or underscores; begin and end with a letter or number." });
  if (!present(draft.name) || String(draft.name).trim().length < 3 || String(draft.name).trim().length > 120) errors.push({ field: "name", message: "Enter a coupon name between 3 and 120 characters." });
  if (String(draft.currency || "").trim().toUpperCase() !== "INR") errors.push({ field: "currency", message: "The current Finance API contract supports INR only; amounts are paise." });
  if (!["FIXED", "PERCENT", "FEE_WAIVER"].includes(draft.discountType)) errors.push({ field: "discountType", message: "Choose a supported discount type." });

  const value = draft.discountType === "PERCENT" ? Number(draft.discountValue) : optionalInteger(draft.discountValue);
  if (draft.discountType === "FIXED" && (!Number.isSafeInteger(value) || value <= 0)) errors.push({ field: "discountValue", message: "Enter a positive whole amount in paise." });
  if (draft.discountType === "PERCENT" && (!Number.isFinite(value) || value <= 0 || value > 100 || Math.round(value * 100) !== value * 100)) errors.push({ field: "discountValue", message: "Enter a percentage greater than 0 and up to 100, with at most two decimal places." });
  if (draft.discountType === "FEE_WAIVER" && present(draft.discountValue)) errors.push({ field: "discountValue", message: "Fee waiver proposals do not take a discount amount." });
  if (draft.discountType === "FEE_WAIVER") {
    const codes = Array.isArray(draft.waivableChargeCodes) ? draft.waivableChargeCodes : [];
    if (!codes.length || codes.some((item) => !COUPON_FEE_CODES.includes(item)) || new Set(codes).size !== codes.length) errors.push({ field: "waivableChargeCodes", message: "Choose one or more supported HOWDI platform, booking, or convenience fee codes." });
  }

  const maxDiscount = optionalInteger(draft.maxDiscountMinor);
  if (Number.isNaN(maxDiscount)) errors.push({ field: "maxDiscountMinor", message: "Maximum discount must be a non-negative whole number of paise." });
  if (draft.discountType === "PERCENT" && maxDiscount === null) errors.push({ field: "maxDiscountMinor", message: "Set a maximum discount for percentage proposals." });
  const minOrder = optionalInteger(draft.minimumOrderMinor);
  if (Number.isNaN(minOrder)) errors.push({ field: "minimumOrderMinor", message: "Minimum order must be a non-negative whole number of paise." });

  for (const field of ["maxRedemptions", "maxPerUser", "maxPerOrder"]) {
    const n = optionalInteger(draft[field]);
    if (Number.isNaN(n) || (n !== null && n < 1)) errors.push({ field, message: field === "maxPerOrder" ? "Enter a positive whole-number limit from 1 to 100." : "Enter a positive whole-number limit, or leave blank." });
    if (field === "maxPerOrder" && n === null) errors.push({ field, message: "The Codex contract requires a positive per-order limit." });
    if (field === "maxPerOrder" && n !== null && n > 100) errors.push({ field, message: "The API accepts a per-order limit up to 100." });
  }
  const budget = optionalInteger(draft.campaignBudgetMinor);
  if (!Number.isSafeInteger(budget) || budget < 1) errors.push({ field: "campaignBudgetMinor", message: "Enter a positive campaign budget in paise; the server contract requires it." });
  if (maxDiscount != null && Number.isFinite(maxDiscount) && Number.isFinite(budget) && maxDiscount > budget) errors.push({ field: "maxDiscountMinor", message: "Maximum discount cannot exceed the proposed campaign budget." });

  validateCouponWindow(draft, errors, now);
  if (!["HOWDI", "VENDOR", "ORGANISATION", "CAMPAIGN_SPONSOR"].includes(draft.fundingOwner)) errors.push({ field: "fundingOwner", message: "Choose who is proposed to fund the discount." });
  if (draft.fundingOwner !== "HOWDI") addRefErrors(errors, "fundingReference", draft.fundingReference, { required: true });

  const domains = Array.isArray(draft.domains) ? draft.domains : csv(draft.domains);
  if (!domains.length) errors.push({ field: "domains", message: "Select at least one business or product domain." });
  if (domains.some((domain) => !COUPON_DOMAINS.includes(domain))) errors.push({ field: "domains", message: "One or more business domains are not recognized." });
  if (new Set(domains).size !== domains.length) errors.push({ field: "domains", message: "Eligibility domains must not be duplicated." });
  const memberships = Array.isArray(draft.memberships) ? draft.memberships : csv(draft.memberships);
  if (memberships.some((membership) => !COUPON_MEMBERSHIPS.includes(membership)) || new Set(memberships).size !== memberships.length) errors.push({ field: "memberships", message: "Membership criteria must use distinct canonical HOWDI plan identifiers." });
  if (!["ANY", "NEW", "EXISTING"].includes(draft.customerEligibility)) errors.push({ field: "customerEligibility", message: "Choose ANY, NEW, or EXISTING customer eligibility." });
  for (const [field, value] of [
    ["customerSegments", draft.customerSegments], ["userGroups", draft.userGroups], ["productReferences", draft.productReferences],
    ["categoryReferences", draft.categoryReferences], ["partnerReferences", draft.partnerReferences], ["campaignReferences", draft.campaignReferences],
    ["serviceAreaReferences", draft.serviceAreaReferences], ["paymentMethods", draft.paymentMethods],
    ["excludedProductReferences", draft.excludedProductReferences], ["excludedServiceReferences", draft.excludedServiceReferences],
    ["mutuallyExclusiveWith", draft.mutuallyExclusiveWith],
  ]) {
    const values = Array.isArray(value) ? value : csv(value);
    if (field === "paymentMethods") {
      if (values.some((item) => !/^[A-Z][A-Z0-9_]{1,39}$/.test(item.toUpperCase()))) errors.push({ field, message: "Use uppercase provider-approved payment method identifiers." });
    } else addRefErrors(errors, field, value, { list: true });
  }
  if (draft.country && !/^[A-Z]{2}$/.test(draft.country)) errors.push({ field: "country", message: "Use a two-letter country code." });
  for (const field of ["state", "city"]) addRefErrors(errors, field, draft[field]);
  if (draft.allowStacking) addRefErrors(errors, "stackingPolicyReference", draft.stackingPolicyReference, { required: true });
  if (draft.scopeReference) addRefErrors(errors, "scopeReference", draft.scopeReference);
  return errors;
}

function refs(value) { return Array.isArray(value) ? [...value] : csv(value); }
function numberOrNull(value) { const number = optionalInteger(value); return Number.isFinite(number) ? number : null; }

// Produces a contract-shaped candidate only. The current backend branch has no
// HTTP CRUD route, so this DTO must never be sent or described as saved.
export function toCouponDraftDto(draft, { version = 1 } = {}) {
  const errors = validateCouponDraft(draft);
  if (errors.length) throw new TypeError("Coupon draft does not match the Codex contract: " + errors[0].field);
  const percentage = Number(draft.discountValue);
  const verticals = [...new Set(draft.domains.map((domain) => COUPON_DOMAIN_VERTICAL[domain]))];
  const segments = [...new Set([...refs(draft.customerSegments), ...refs(draft.userGroups)])];
  return {
    code: String(draft.code).trim().toUpperCase(), name: String(draft.name).trim(), currency: "INR",
    discount: {
      type: draft.discountType === "PERCENT" ? "PERCENTAGE" : draft.discountType,
      ...(draft.discountType === "FIXED" ? { valuePaise: Number(draft.discountValue) } : {}),
      ...(draft.discountType === "PERCENT" ? { rateBps: Math.round(percentage * 100) } : {}),
      ...(draft.discountType === "FEE_WAIVER" ? { waivableChargeCodes: [...draft.waivableChargeCodes] } : {}),
      maximumDiscountPaise: numberOrNull(draft.maxDiscountMinor),
    },
    funding: { kind: draft.fundingOwner, publicRef: draft.fundingOwner === "HOWDI" ? null : String(draft.fundingReference).trim() },
    eligibility: {
      customerType: draft.customerEligibility, firstQualifyingOrder: draft.firstQualifyingTransaction === true,
      membershipPlans: [...draft.memberships], segmentRefs: segments, verticals,
      serviceRefs: refs(draft.serviceAreaReferences), productRefs: refs(draft.productReferences),
      categoryRefs: refs(draft.categoryReferences), partnerRefs: refs(draft.partnerReferences), campaignRefs: refs(draft.campaignReferences),
      location: { countryCode: draft.country || null, stateRefs: draft.state ? [draft.state.trim()] : [], cityRefs: draft.city ? [draft.city.trim()] : [] },
      paymentMethods: refs(draft.paymentMethods).map((method) => method.toUpperCase()),
      minimumOrderPaise: numberOrNull(draft.minimumOrderMinor) ?? 0,
      excludedServiceRefs: refs(draft.excludedServiceReferences), excludedProductRefs: refs(draft.excludedProductReferences),
      institutionFeeOnly: draft.institutionFeeOnly === true,
    },
    limits: { totalRedemptions: numberOrNull(draft.maxRedemptions), perCustomer: numberOrNull(draft.maxPerUser), perOrder: numberOrNull(draft.maxPerOrder), budgetPaise: Number(draft.campaignBudgetMinor) },
    stacking: { allowed: draft.allowStacking === true, groupRef: draft.allowStacking ? String(draft.stackingPolicyReference).trim() : null, mutuallyExclusiveWith: refs(draft.mutuallyExclusiveWith) },
    startsAt: localDateTimeToUtcIso(draft.startAt, draft.timeZone), endsAt: localDateTimeToUtcIso(draft.endAt, draft.timeZone),
    timezone: draft.timeZone, version, status: "DRAFT", approvalState: "PENDING",
    scopeRef: present(draft.scopeReference) ? String(draft.scopeReference).trim() : null, notes: String(draft.notes || "").trim(),
  };
}

export function validateChargeDraft(draft = {}, { now = new Date() } = {}) {
  const errors = [];
  if (!present(draft.name) || String(draft.name).trim().length < 3 || String(draft.name).trim().length > 120) errors.push({ field: "name", message: "Enter a charge name between 3 and 120 characters." });
  if (!/^[A-Z0-9][A-Z0-9_-]{2,39}$/.test(String(draft.code || "").trim().toUpperCase())) errors.push({ field: "code", message: "Use a 3–40 character code with letters, numbers, hyphens or underscores." });
  if (!CHARGE_CATEGORIES.includes(draft.category)) errors.push({ field: "category", message: "Choose a Codex-supported charge category." });
  if (!CHARGE_METHODS.includes(draft.method)) errors.push({ field: "method", message: "Choose FIXED, PERCENTAGE, or TIERED." });
  if (String(draft.currency || "").trim().toUpperCase() !== "INR") errors.push({ field: "currency", message: "The current Finance API contract supports INR only; amounts are paise." });
  if (!CHARGE_BASES.includes(draft.calculationBasis)) errors.push({ field: "calculationBasis", message: "Choose a calculation basis supported by the Codex contract." });
  if (!CHARGE_BEARERS.includes(draft.responsibleParty)) errors.push({ field: "responsibleParty", message: "Choose a supported charge bearer." });
  const fixed = optionalInteger(draft.fixedAmountMinor);
  const percent = Number(draft.percentage);
  if (draft.method === "FIXED" && (!Number.isSafeInteger(fixed) || fixed < 0)) errors.push({ field: "fixedAmountMinor", message: "Enter a non-negative whole amount in paise." });
  if (draft.method === "PERCENTAGE" && (!Number.isFinite(percent) || percent < 0 || percent > 100 || Math.round(percent * 100) !== percent * 100)) errors.push({ field: "percentage", message: "Enter a percentage from 0 to 100 with at most two decimal places." });
  if (draft.method === "TIERED") {
    const tiers = Array.isArray(draft.tiers) ? draft.tiers : [];
    if (tiers.length < 1 || tiers.length > 50) errors.push({ field: "tiers", message: "Add between 1 and 50 contiguous tiers." });
    let expectedFrom = 0;
    tiers.forEach((tier, index) => {
      const from = optionalInteger(tier.fromPaise);
      const to = tier.toPaiseExclusive === "" || tier.toPaiseExclusive == null ? null : optionalInteger(tier.toPaiseExclusive);
      if (from !== expectedFrom) errors.push({ field: "tiers", message: "Tier ranges must be contiguous and start at 0 paise." });
      if ((index < tiers.length - 1 && (to == null || Number.isNaN(to))) || (index === tiers.length - 1 && to !== null)) errors.push({ field: "tiers", message: "Only the final tier may be open-ended." });
      if (to !== null && (!Number.isSafeInteger(to) || to <= from)) errors.push({ field: "tiers", message: "Each bounded tier end must be greater than its start." });
      const tierFixed = optionalInteger(tier.fixedPaise);
      const tierPercent = Number(tier.percentage);
      const isFixed = tier.method === "FIXED" && Number.isSafeInteger(tierFixed) && tierFixed >= 0 && !present(tier.percentage);
      const isPercent = tier.method === "PERCENTAGE" && Number.isFinite(tierPercent) && tierPercent >= 0 && tierPercent <= 100 && Math.round(tierPercent * 100) === tierPercent * 100 && !present(tier.fixedPaise);
      if (!isFixed && !isPercent) errors.push({ field: "tiers", message: "Each tier needs exactly one fixed-paise or percentage value." });
      if (to !== null && Number.isSafeInteger(to)) expectedFrom = to;
    });
  }
  for (const field of ["minimumMinor", "maximumMinor"]) {
    const amount = optionalInteger(draft[field]);
    if (Number.isNaN(amount)) errors.push({ field, message: "Use a non-negative whole amount in paise, or leave blank." });
  }
  const minimum = optionalInteger(draft.minimumMinor), maximum = optionalInteger(draft.maximumMinor);
  if (minimum !== null && maximum !== null && Number.isFinite(minimum) && Number.isFinite(maximum) && maximum < minimum) errors.push({ field: "maximumMinor", message: "Maximum must be at least the minimum." });
  if (!/^[A-Z]{2}$/.test(String(draft.country || "").trim().toUpperCase())) errors.push({ field: "country", message: "Enter the required two-letter country code." });
  const verticals = Array.isArray(draft.businessDomain) ? draft.businessDomain : csv(draft.businessDomain);
  if (!verticals.length) errors.push({ field: "businessDomain", message: "Choose at least one vertical scope." });
  addRefErrors(errors, "businessDomain", verticals, { list: true });
  for (const [field, value] of [["serviceCategory", draft.serviceCategory], ["partnerScope", draft.partnerScope], ["productReferences", draft.productReferences], ["state", draft.state], ["city", draft.city]]) {
    addRefErrors(errors, field, value, { list: ["serviceCategory", "partnerScope", "productReferences"].includes(field) });
  }
  if (!TAX_STATUSES.includes(draft.taxStatus)) errors.push({ field: "taxStatus", message: "Choose a tax status supported for an unverified proposal." });
  if (draft.category === "STATUTORY_TAX" && draft.taxStatus === "NOT_CONFIGURED") errors.push({ field: "taxStatus", message: "Statutory tax requires a configured legal/tax profile state." });
  if (draft.taxStatus === "REFERENCE_UNVERIFIED" || draft.category === "STATUTORY_TAX") addRefErrors(errors, "legalReference", draft.legalReference, { required: true });
  if (["GATEWAY_PROCESSING", "THIRD_PARTY_COST"].includes(draft.category)) addRefErrors(errors, "providerReference", draft.providerReference, { required: true });
  if (["PARTNER", "MERCHANT"].includes(draft.responsibleParty)) {
    addRefErrors(errors, "merchantReference", draft.merchantReference, { required: true });
    addRefErrors(errors, "settlementOwnerReference", draft.settlementOwnerReference, { required: true });
  }
  for (const [field, value] of [["legalReference", draft.legalReference], ["providerReference", draft.providerReference], ["merchantReference", draft.merchantReference], ["settlementOwnerReference", draft.settlementOwnerReference]]) {
    if (present(value) && !publicRefOk(String(value).trim())) errors.push({ field, message: "Use a server-compatible public reference; internal IDs are not accepted." });
  }
  if (!present(draft.effectiveStart)) errors.push({ field: "effectiveStart", message: "Choose an effective start date and time." });
  const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const start = localDateTimeToUtcIso(draft.effectiveStart, browserZone);
  const end = present(draft.effectiveEnd) ? localDateTimeToUtcIso(draft.effectiveEnd, browserZone) : null;
  if (present(draft.effectiveStart) && !start) errors.push({ field: "effectiveStart", message: "The browser-local effective time is invalid or ambiguous." });
  if (present(draft.effectiveEnd) && !end) errors.push({ field: "effectiveEnd", message: "The browser-local effective time is invalid or ambiguous." });
  if (start && Date.parse(start) < new Date(now).getTime()) errors.push({ field: "effectiveStart", message: "A policy proposal cannot start in the past." });
  if (start && end && Date.parse(start) >= Date.parse(end)) errors.push({ field: "effectiveEnd", message: "End must be later than start." });
  if (String(draft.notes || "").length > 1000) errors.push({ field: "notes", message: "Notes must be 1000 characters or fewer." });
  return errors;
}

// Contract-shaped proposal only; no protected write route exists in the Codex source.
export function toChargePolicyDraftDto(draft, { version = 1 } = {}) {
  const errors = validateChargeDraft(draft);
  if (errors.length) throw new TypeError("Charge draft does not match the Codex contract: " + errors[0].field);
  const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const dto = {
    name: String(draft.name).trim(), code: String(draft.code).trim().toUpperCase(), category: draft.category,
    calculationMethod: draft.method,
    minimumPaise: numberOrNull(draft.minimumMinor), maximumPaise: numberOrNull(draft.maximumMinor), currency: "INR",
    calculationBasis: draft.calculationBasis,
    scope: {
      countryCode: String(draft.country).trim().toUpperCase(), stateRefs: draft.state ? [String(draft.state).trim()] : [], cityRefs: draft.city ? [String(draft.city).trim()] : [],
      verticals: Array.isArray(draft.businessDomain) ? [...draft.businessDomain] : csv(draft.businessDomain),
      serviceRefs: refs(draft.serviceCategory), partnerRefs: refs(draft.partnerScope), productRefs: refs(draft.productReferences),
    },
    chargeBearer: draft.responsibleParty,
    merchantRef: present(draft.merchantReference) ? String(draft.merchantReference).trim() : null,
    settlementOwnerRef: present(draft.settlementOwnerReference) ? String(draft.settlementOwnerReference).trim() : null,
    taxStatus: draft.taxStatus, legalReference: present(draft.legalReference) ? String(draft.legalReference).trim() : null,
    providerReference: present(draft.providerReference) ? String(draft.providerReference).trim() : null,
    effectiveFrom: localDateTimeToUtcIso(draft.effectiveStart, browserZone),
    effectiveTo: present(draft.effectiveEnd) ? localDateTimeToUtcIso(draft.effectiveEnd, browserZone) : null,
    version, notes: String(draft.notes || "").trim(),
  };
  if (draft.method === "FIXED") dto.fixedPaise = Number(draft.fixedAmountMinor);
  if (draft.method === "PERCENTAGE") dto.rateBps = Math.round(Number(draft.percentage) * 100);
  if (draft.method === "TIERED") dto.tiers = draft.tiers.map((tier) => ({
    fromPaise: Number(tier.fromPaise), toPaiseExclusive: present(tier.toPaiseExclusive) ? Number(tier.toPaiseExclusive) : null,
    ...(tier.method === "FIXED" ? { fixedPaise: Number(tier.fixedPaise) } : { rateBps: Math.round(Number(tier.percentage) * 100) }),
  }));
  return dto;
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
