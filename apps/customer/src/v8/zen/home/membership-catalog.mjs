const PLANS = Object.freeze([
  ["HOWDI_MEMBER", "HOWDI Member"],
  ["HOWDI_PLUS", "HOWDI Plus"],
  ["HOWDI_PREMIUM", "HOWDI Premium"],
]);

const STATUS_LABELS = Object.freeze({
  AVAILABLE: "Catalog information",
  UNAVAILABLE: "Not available",
  PRICING_NOT_FINAL: "Pricing not finalized",
});

function safeText(value, max) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

// Fail closed on legacy plan responses: they may contain the old Free/Plus/Pro
// catalog and live prices, while the current contract is informational only.
export function normalizeMembershipCatalog(payload) {
  if (!payload || payload.status !== "success" || payload.billing_available !== false || payload.organisation_access !== false || !Array.isArray(payload.plans)) return null;
  if (payload.plans.length !== PLANS.length) return null;

  const byCode = new Map();
  for (const row of payload.plans) {
    if (!row || typeof row !== "object" || byCode.has(row.plan_code)) return null;
    const code = PLANS.find(([candidate]) => candidate === row.plan_code)?.[0];
    if (!code || row.purchase_enabled !== false || !Object.hasOwn(STATUS_LABELS, row.catalog_status)) return null;
    if (code === "HOWDI_MEMBER" ? row.price !== 0 : row.price !== null) return null;
    if (code !== "HOWDI_MEMBER" && row.catalog_status !== "PRICING_NOT_FINAL") return null;
    byCode.set(code, row);
  }

  if (PLANS.some(([code]) => !byCode.has(code))) return null;
  return {
    plans: PLANS.map(([code, name]) => {
      const row = byCode.get(code);
      return {
        code,
        name,
        description: safeText(row.description, 500),
        benefits: Array.isArray(row.benefits) ? row.benefits.slice(0, 20).map((item) => safeText(item, 200)).filter(Boolean) : [],
        statusLabel: STATUS_LABELS[row.catalog_status],
      };
    }),
  };
}
