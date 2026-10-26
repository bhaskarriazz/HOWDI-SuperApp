"use strict";
// ADM-SEC-002 Batch 3 — fail-closed route policy for the Admin API.
// classify(method, pathname) -> { kind: 'self' | 'money' | 'action' | 'unclassified', action?, readAction? }
//   self         handled (and authorised) by admin-staff.cjs itself (login, /staff*, /authz/*)
//   money        a money-affecting route: every non-read call is refused (MONEY_DISABLED), whatever the caller holds; reads need finance.read
//   action       needs that catalogue action, at PLATFORM scope (no organisation): organisation-scoped grants never satisfy platform data routes
//   unclassified anything not listed here is refused — an authenticated session alone is no longer enough
// Rules are ordered; first match wins. Path families come from the current code (377 route sites) and the 33 MONEY rows of the V19 matrix.
const strip = (p) => String(p || "").split("?")[0].replace(/\/+$/, "") || "/";
const R = (re, o) => ({ re, ...o });
const RULES = [
  R(/^\/api\/admin\/login$/, { kind: "self" }),
  R(/^\/api\/admin\/(staff|authz)(\/|$)/, { kind: "self" }),
  // ---- MONEY (and alternate access paths) -------------------------------------------------------------------------------
  R(/^\/api\/admin\/(hpay|payments|payout-batches|settlements)(\/|$)/, { kind: "money" }),
  R(/^\/api\/admin\/commercial\/(platform-charges|billing|reconciliation)(\/|$)/, { kind: "money" }),
  R(/^\/api\/admin\/learn-earn\/(teacher-compensation|teacher-payouts|teacher-settlements|teacher-payout-reconciliation|teacher-dispute-adjustments|settlement-exceptions|hpay-economy|commerce|access-plans|dual-control)(\/|$)/, { kind: "money" }),
  R(/^\/api\/admin\/learn-earn\/teachers\/[^/]+\/payout(\/|$)/, { kind: "money" }),
  R(/^\/api\/admin\/v165c\/finance(\/|$)/, { kind: "money" }),
  R(/^\/api\/hpay\/v164a\/escrow\/[^/]+\/status$/, { kind: "money" }),
  R(/^\/api\/hpay\/v164b\/(payouts|chargebacks)$/, { kind: "money" }),
  R(/^\/api\/hpay\/v164a\/admin\/review-queue$/, { kind: "money" }),
  R(/^\/api\/shop\/v162d\/admin(\/|$)/, { kind: "money" }),   // disputes + risk queues
  // any other admin path that names a money verb is treated as money too (refunds, escrow, wallet, ledger …)
  R(/^\/api\/admin\/.*\/(refunds?|payouts?|settlements?|escrow|chargebacks?|wallet|ledger|reconcile-payments?)(\/|$)/, { kind: "money" }),
  R(/^\/api\/admin\/v8\/rides\/cases(\/|$)/, { kind: "money" }),
  // ---- non-money families -----------------------------------------------------------------------------------------------
  R(/^\/api\/admin\/v1\/org\/tenants\/[^/]+\/audit$/, { kind: "action", action: "org.admin", readAction: "audit.read" }),
  R(/^\/api\/admin\/v1\/org(\/|$)/, { kind: "action", action: "org.admin", readAction: "verification.review" }),
  R(/^\/api\/admin\/learn-earn\/teachers\/[^/]+\/kyc\//, { kind: "action", action: "learn.teacher.kyc", readAction: "learn.teacher.kyc" }),
  R(/^\/api\/admin\/learn-earn\/teachers\/[^/]+\/(review|approve|changes-required|reject|suspend)$/, { kind: "action", action: "learn.teacher.review", readAction: "learn.teacher.review" }),
  R(/^\/api\/admin\/learn-earn(\/|$)/, { kind: "action", action: "learn.manage", readAction: "learn.read" }),
  R(/^\/api\/admin\/users(\/|$)/, { kind: "action", action: "users.manage", readAction: "users.read.masked" }),
  R(/^\/api\/admin\/(orders|returns|shipments|logistics|warehouses|delivery-rates)(\/|$)/, { kind: "action", action: "orders.manage", readAction: "orders.read" }),
  R(/^\/api\/admin\/vendors\/applications(\/|$)/, { kind: "action", action: "vendors.review", readAction: "vendors.review" }),
  R(/^\/api\/admin\/batch-b\/shop\/products(\/|$)/, { kind: "action", action: "catalog.write", readAction: "catalog.read" }),
  R(/^\/api\/admin\/batch-b\/shop\/orders(\/|$)/, { kind: "action", action: "orders.manage", readAction: "orders.read" }),
  R(/^\/api\/admin\/batch-b\/shop\/support(\/|$)/, { kind: "action", action: "support.case.update", readAction: "support.case.read" }),
  R(/^\/api\/admin\/batch-b\/work\/(applications|jobs)(\/|$)/, { kind: "action", action: "works.manage", readAction: "works.read" }),
  // Legacy booking reads include operational contact and booking details. Keep them off
  // shared/support/reviewer sessions; the Batch B jobs feed is the privacy-limited UI API.
  R(/^\/api\/admin\/works\/bookings(?:\/HOWDI-WORK-\d+)?$/, { kind: "action", action: "works.manage", readAction: "works.manage", staffOnly: true }),
  R(/^\/api\/shop\/v162c\/products\/[^/]+\/moderation$/, { kind: "action", action: "catalog.write", readAction: "catalog.read" }),
  R(/^\/api\/admin\/(categories|subcategories|products|offers|bulk-supply|vendors|commercial)(\/|$)/, { kind: "action", action: "catalog.write", readAction: "catalog.read" }),
  R(/^\/api\/admin\/works\/applications$/, { kind: "action", action: "works.manage", readAction: "works.manage" }),
  R(/^\/api\/admin\/(works|v8\/works)(\/|$)/, { kind: "action", action: "works.manage", readAction: "works.read" }),
  R(/^\/api\/admin\/v8\/rides(\/|$)/, { kind: "action", action: "rides.manage", readAction: "rides.read" }),
  R(/^\/api\/admin\/v8\/roles(\/|$)/, { kind: "action", action: "roles.review", readAction: "roles.review" }),
  R(/^\/api\/admin\/v8\/reviews(\/|$)/, { kind: "action", action: "content.moderate", readAction: "content.moderate" }),
  R(/^\/api\/admin\/connect(\/|$)/, { kind: "action", action: "content.moderate", readAction: "content.moderate" }),
  R(/^\/api\/admin\/v165c\/moderation(\/|$)/, { kind: "action", action: "content.moderate", readAction: "content.moderate" }),
  R(/^\/api\/admin\/v165c\/support(\/|$)/, { kind: "action", action: "support.case.update", readAction: "support.case.read" }),
  R(/^\/api\/admin\/v165c\/verification(\/|$)/, { kind: "action", action: "verification.review", readAction: "verification.review" }),
  R(/^\/api\/admin\/v165c\/audit(\/|$)/, { kind: "action", action: "audit.read", readAction: "audit.read" }),
  R(/^\/api\/admin\/v165c\/(module-controls|feature-flags|control-center|capabilities)(\/|$)/, { kind: "action", action: "platform.config.write", readAction: "platform.config.read" }),
  R(/^\/api\/howdi\/v165a\/integration-health$/, { kind: "action", action: "platform.config.read", readAction: "platform.config.read" }),
  // Vibe admin (ADM-S0) — the six commerce routes keep their session check and now also need these actions
  // Vibe admin money-adjacent routes (settlements, payouts, refunds, credit notes, invoices, commission, payment reconciliation, finance exceptions)
  R(/^\/api\/v1\/vibes\/admin\/(commerce\/(payout-batch|settlement-adjustment|settlements|credit-note|commission-rule|issue-invoices|document-reconcile|payment-conversion\/reconcile)|campaign-refunds(\/|$)|returns\/finance-exceptions)/, { kind: "money" }),
  R(/^\/api\/v1\/vibes\/admin\/commerce-integrity\/(dashboard|health)$/, { kind: "action", action: "vibes.admin.read", readAction: "vibes.admin.read" }),
  R(/^\/api\/v1\/vibes\/admin\/(commerce\/(cart-abandonment-scan|reconcile-orders)|commerce-integrity\/(scan|cases(\/[^/]+)?))$/, { kind: "action", action: "vibes.admin.manage", readAction: "vibes.admin.read" }),
  // every other Vibe admin route: moderation / dashboards / diagnostics (read vs manage by method)
  R(/^\/api\/v1\/vibes\/admin(\/|$)/, { kind: "action", action: "vibes.admin.manage", readAction: "vibes.admin.read" }),
];
function classify(method, pathname) {
  const p = strip(pathname); const m = String(method || "GET").toUpperCase(); const read = m === "GET" || m === "HEAD";
  for (const r of RULES) if (r.re.test(p)) {
    if (r.kind === "action") return { kind: "action", action: read ? r.readAction : r.action, staffOnly: r.staffOnly === true, family: String(r.re) };
    return { kind: r.kind, read };
  }
  return { kind: "unclassified" };
}
module.exports = { classify, RULES };
