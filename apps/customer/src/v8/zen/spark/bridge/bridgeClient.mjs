// Customer ↔ Admin bridge client (Batch 7). Pure functions over the Zen `ctx.api(path, opts)` transport, so it is unit-testable.
// Server contract: backend/customer-bridge.cjs (identity = bearer session only; nothing here sends a user id).
// Nothing in this module starts a promotion, charges anything, or switches SmartView enforcement on.

// ---- errors -> a small set of states every component renders the same way
export function describeError(e) {
  const status = e && e.status, code = e && e.code, msg = (e && e.message) || "";
  if (status === 401) return { kind: "signin", code, message: "Please sign in again to continue." };
  if (status === 403) return { kind: "denied", code, message: msg || "You can't do this with this account." };
  if (status === 404) return { kind: "missing", code, message: msg || "That wasn't found on your account." };
  if (status === 409) return { kind: "duplicate", code, message: msg || "You already have this.", existing: e && e.body && e.body.existing };
  if (status === 429) return { kind: "limit", code, message: msg || "Too many tries. Please wait a little." };
  if (status === 400) return { kind: "invalid", code, message: msg || "Please check what you entered." };
  if (e && (e.timedOut || e.offlineBeforeSend || e.sent === false || (!status && /network|fetch|offline|failed/i.test(msg)))) return { kind: "unavailable", code, message: "We couldn't reach HOWDI. Check your connection and try again." };
  return { kind: "error", code, message: msg || "Something went wrong. Please try again." };
}
// The zenApi transport drops extra JSON keys from errors, so we also keep `existing` when present.
export const call = async (api, path, opts) => {
  try { return await api(path, opts); }
  catch (e) { throw e; }
};

// ---- Boost
export const BOOST_PILL = {
  pending: ["In review", "plain"], changes_requested: ["Changes needed", "warn"], approved: ["Approved — Not Active", "plain"],
  rejected: ["Not approved", "warn"], paused: ["Paused", "plain"], stopped: ["Closed", "plain"],
};
export const boostGroup = (r) => (["pending", "changes_requested"].includes(r.status) ? "review" : ["approved", "paused"].includes(r.status) ? "approved" : "finished");
const stripLinks = (t) => String(t || "").replace(/(https?:\/\/|www\.)\S+/gi, "").replace(/\s+/g, " ").trim();

export function buildBoostPayload(draft, who) {
  const store = draft.kind === "store";
  const post = draft.post || {};
  const caption = stripLinks(post.caption);
  const out = {
    type: store ? "Store" : "Vibe",
    name: (store ? `${String(who || "My").trim()} store` : (caption || "My Vibe")).slice(0, 80),
    headline: store ? "" : caption.slice(0, 90),
    sub: "",
    preferences: {
      goal: store ? (draft.storeGoal === "followers" ? "followers" : "visits") : draft.goal,
      days: draft.days, mode: draft.mode, locations: draft.mode === "custom" ? draft.locs : [], interests: draft.mode === "custom" ? draft.interests : [],
      radius_km: draft.radius, age_min: draft.ageMin, age_max: draft.ageMax,
    },
  };
  if (!store) out.target = post.vibe_code || post.vibeCode || "";
  else if (draft.target) out.target = typeof draft.target === "string" ? draft.target : draft.target.public_username || "";
  if (out.name.length < 3) out.name = "My boost";
  return out;
}
export const canSubmitBoost = (draft) => draft.kind === "store" || Boolean(draft.post && !draft.post.sample && (draft.post.vibe_code || draft.post.vibeCode));

export const boostApi = (api) => ({
  eligibility: () => api("/api/v8/boost/eligibility"),
  list: () => api("/api/v8/boost/requests"),
  get: (code) => api(`/api/v8/boost/requests/${encodeURIComponent(code)}`),
  submit: (payload) => api("/api/v8/boost/requests", { method: "POST", body: payload }),
  withdraw: (code) => api(`/api/v8/boost/requests/${encodeURIComponent(code)}/withdraw`, { method: "POST", body: {} }),
  resubmit: (code, payload) => api(`/api/v8/boost/requests/${encodeURIComponent(code)}/resubmit`, { method: "POST", body: payload }),
});

// ---- SmartView reports
const PRIV = /^(localhost|.*\.local|.*\.internal)$|^\[?::1\]?$|^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;
// Returns { ok, origin, host } or { ok:false, message }. Only the origin ever leaves the device: paths and query strings can carry tokens.
export function reportTarget(input) {
  const s = String(input || "").trim().slice(0, 500);
  if (!s) return { ok: false, message: "Enter the link you want to report." };
  let u; try { u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`); } catch { return { ok: false, message: "That doesn't look like a web link." }; }
  if (!/^https?:$/.test(u.protocol)) return { ok: false, message: "Only web links (http or https) can be reported." };
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  if (!/^([a-z0-9-]{1,63}\.)+[a-z][a-z0-9-]{1,62}$/.test(host) || PRIV.test(host)) return { ok: false, message: "That isn't a public website address." };
  if (host === "howdi.in" || host.endsWith(".howdi.in")) return { ok: false, message: "That's an official HOWDI address." };
  return { ok: true, host, origin: `https://${host}` };
}
export const reportApi = (api) => ({
  list: () => api("/api/v8/smartview/reports"),
  submit: (url, note) => api("/api/v8/smartview/reports", { method: "POST", body: { url, ...(note ? { note } : {}) } }),
});
export const REPORT_TONE = { open: "plain", blocked: "plain", dismissed: "plain" };

// ---- Plans (read-only)
export const plansApi = (api) => ({ get: async () => {
  const d = await api("/api/memberships/plans");
  if (d?.status && d.status !== "success") throw new Error(d.message || "Membership catalog unavailable.");
  return d;
} });
export const ACCESS_TEXT = { listed: "Listed benefit", not_listed: "Not listed" };
export const GLOBAL_MEMBERSHIP_CODES = Object.freeze(["HOWDI_MEMBER", "HOWDI_PLUS", "HOWDI_PREMIUM"]);
const GLOBAL_MEMBERSHIP_NAMES = Object.freeze({
  HOWDI_MEMBER: "HOWDI Member",
  HOWDI_PLUS: "HOWDI Plus",
  HOWDI_PREMIUM: "HOWDI Premium",
});

// Read-only catalog presentation. Only Codex's three canonical global membership codes are shown.
// The current API does not expose a verified checkout, entitlement, cancellation or receipt contract.
export function planRows(data) {
  const source = Array.isArray(data?.plans) ? data.plans : [];
  const byCode = new Map(source.filter((p) => p && GLOBAL_MEMBERSHIP_CODES.includes(p.plan_code)).map((p) => [p.plan_code, p]));
  const plans = GLOBAL_MEMBERSHIP_CODES.flatMap((code) => {
    const p = byCode.get(code);
    if (!p) return [];
    const status = typeof p.catalog_status === "string" ? p.catalog_status : "";
    const price = status === "AVAILABLE" && p.price === 0 ? "Included"
      : status === "UNAVAILABLE" ? "Unavailable"
        : status === "PRICING_NOT_FINAL" ? "Price to be announced"
          : "Availability not confirmed";
    return [{
      slug: code,
      name: GLOBAL_MEMBERSHIP_NAMES[code],
      description: typeof p.description === "string" ? p.description.trim().slice(0, 500) : "",
      catalogStatus: status || "UNKNOWN",
      price,
      benefits: Array.isArray(p.benefits) ? [...new Set(p.benefits.filter((b) => typeof b === "string" && b.trim()).map((b) => b.trim().slice(0, 200)))].slice(0, 20) : [],
      // The catalog is informational and there is no customer checkout API in this contract.
      purchaseEnabled: false,
    }];
  });
  const benefits = [...new Set(plans.flatMap((plan) => Array.isArray(plan.benefits) ? plan.benefits : []))];
  return {
    plans,
    rows: benefits.map((benefit, index) => ({ key: `${index}:${benefit}`, label: benefit,
      cells: plans.map((p) => { const listed = (p.benefits || []).includes(benefit); return { plan: p.slug, text: ACCESS_TEXT[listed ? "listed" : "not_listed"], on: listed }; }) })),
    billingAvailable: data?.billing_available === true,
    missingPlans: GLOBAL_MEMBERSHIP_CODES.filter((code) => !byCode.has(code)),
    organisationAccess: data?.organisation_access === true,
  };
}

const GLOBAL_PLAN_LABEL = Object.freeze({
  HOWDI_MEMBER: "HOWDI Member",
  HOWDI_PLUS: "HOWDI Plus",
  HOWDI_PREMIUM: "HOWDI Premium",
});
const SUBSCRIPTION_STATUSES = new Set(["ACTIVE", "CANCELLED", "CANCELED", "EXPIRED", "PAST_DUE", "PAUSED", "PENDING", "TRIALING"]);

// A subscription row is a server-reported record, not a separate paid-entitlement proof.
export function membershipRecordView(record) {
  if (!record) return { kind: "none", planLabel: "No membership record", statusLabel: "No record returned", entitlementConfirmed: false };
  const code = String(record.plan_code || "").trim().toUpperCase();
  const rawStatus = String(record.status || "").trim().toUpperCase();
  return {
    kind: GLOBAL_PLAN_LABEL[code] ? "known" : "unknown",
    planLabel: GLOBAL_PLAN_LABEL[code] || "Membership not confirmed",
    statusLabel: SUBSCRIPTION_STATUSES.has(rawStatus) ? rawStatus.replaceAll("_", " ") : (rawStatus ? "Unrecognized status" : "Status not provided"),
    entitlementConfirmed: false,
  };
}
