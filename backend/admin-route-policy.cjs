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
  R(/^\/api\/admin\/shop\/reviews(?:\/|$)/, { kind: "action", action: "shop.moderate", readAction: "shop.moderate", platformOnly: true, staffOnly: true }),
  R(/^\/api\/admin\/login$/, { kind: "self" }),
  R(/^\/api\/admin\/(staff|authz)(\/|$)/, { kind: "self" }),
  // ---- MONEY (and alternate access paths) -------------------------------------------------------------------------------
  // Fixed-fixture reconciliation rehearsal only: no ledger/provider access or financial side effect.
  R(/^\/api\/admin\/hpay\/sandbox\/reconciliation$/, { kind: "action", action: "finance.read", readAction: "finance.read", staffOnly: true, platformOnly: true }),
  // Transaction and refund-control records here are platform data, without a tenant filter.
  R(/^\/api\/admin\/payments\/transactions(?:\/|$)/, { kind: "money", platformOnly: true }),
  R(/^\/api\/admin\/(hpay|payments|payout-batches|settlements)(\/|$)/, { kind: "money" }),
  R(/^\/api\/admin\/commercial\/(platform-charges|billing|reconciliation)(\/|$)/, { kind: "money" }),
  // FIN-CTRL-02 Finance Studio draft APIs are non-monetary, platform-only and
  // require exact method/route grants. They remain unmounted until Admin MFA
  // and disposable-database gates pass.
  R(/^\/api\/admin\/finance\/pricing\/drafts$/, { methods: ["GET", "HEAD"], kind: "action", action: "finance.pricing.read", readAction: "finance.pricing.read", staffOnly: true, platformOnly: true }),
  R(/^\/api\/admin\/finance\/pricing\/drafts\/[^/]+$/, { methods: ["GET", "HEAD"], kind: "action", action: "finance.pricing.read", readAction: "finance.pricing.read", staffOnly: true, platformOnly: true }),
  R(/^\/api\/admin\/finance\/pricing\/drafts$/, { methods: ["POST"], kind: "action", action: "finance.pricing.draft", readAction: "finance.pricing.read", staffOnly: true, platformOnly: true }),
  R(/^\/api\/admin\/finance\/pricing\/drafts\/[^/]+$/, { methods: ["PUT"], kind: "action", action: "finance.pricing.draft", readAction: "finance.pricing.read", staffOnly: true, platformOnly: true }),
  R(/^\/api\/admin\/finance\/pricing\/drafts\/[^/]+\/submit$/, { methods: ["POST"], kind: "action", action: "finance.pricing.draft", readAction: "finance.pricing.read", staffOnly: true, platformOnly: true }),
  R(/^\/api\/admin\/finance\/pricing\/drafts\/[^/]+\/resubmit$/, { methods: ["POST"], kind: "action", action: "finance.pricing.draft", readAction: "finance.pricing.read", staffOnly: true, platformOnly: true }),
  R(/^\/api\/admin\/finance\/pricing\/drafts\/[^/]+\/review$/, { methods: ["POST"], kind: "action", action: "finance.pricing.review", readAction: "finance.pricing.read", staffOnly: true, platformOnly: true }),
  R(/^\/api\/admin\/finance\/pricing\/drafts\/[^/]+\/approve$/, { methods: ["POST"], kind: "action", action: "finance.pricing.approve", readAction: "finance.pricing.read", staffOnly: true, platformOnly: true }),
  R(/^\/api\/admin\/finance\/coupons\/drafts$/, { methods: ["GET", "HEAD"], kind: "action", action: "finance.coupon.read", readAction: "finance.coupon.read", staffOnly: true, platformOnly: true }),
  R(/^\/api\/admin\/finance\/coupons\/drafts\/[^/]+$/, { methods: ["GET", "HEAD"], kind: "action", action: "finance.coupon.read", readAction: "finance.coupon.read", staffOnly: true, platformOnly: true }),
  R(/^\/api\/admin\/finance\/coupons\/drafts$/, { methods: ["POST"], kind: "action", action: "finance.coupon.create", readAction: "finance.coupon.read", staffOnly: true, platformOnly: true }),
  R(/^\/api\/admin\/finance\/coupons\/drafts\/[^/]+$/, { methods: ["PUT"], kind: "action", action: "finance.coupon.edit", readAction: "finance.coupon.read", staffOnly: true, platformOnly: true }),
  R(/^\/api\/admin\/finance\/coupons\/drafts\/[^/]+\/submit$/, { methods: ["POST"], kind: "action", action: "finance.coupon.create", anyOf: ["finance.coupon.create", "finance.coupon.edit"], readAction: "finance.coupon.read", staffOnly: true, platformOnly: true }),
  R(/^\/api\/admin\/finance\/coupons\/drafts\/[^/]+\/resubmit$/, { methods: ["POST"], kind: "action", action: "finance.coupon.edit", readAction: "finance.coupon.read", staffOnly: true, platformOnly: true }),
  R(/^\/api\/admin\/finance\/coupons\/drafts\/[^/]+\/review$/, { methods: ["POST"], kind: "action", action: "finance.coupon.review", readAction: "finance.coupon.read", staffOnly: true, platformOnly: true }),
  R(/^\/api\/admin\/finance\/coupons\/drafts\/[^/]+\/approve$/, { methods: ["POST"], kind: "action", action: "finance.coupon.approve", readAction: "finance.coupon.read", staffOnly: true, platformOnly: true }),
  R(/^\/api\/admin\/finance\/coupons\/drafts\/[^/]+\/pause$/, { methods: ["POST"], kind: "action", action: "finance.coupon.pause", readAction: "finance.coupon.read", staffOnly: true, platformOnly: true }),
  R(/^\/api\/admin\/learn-earn\/(teacher-compensation|teacher-payouts|teacher-settlements|teacher-payout-reconciliation|teacher-dispute-adjustments|settlement-exceptions|hpay-economy|commerce|access-plans|dual-control)(\/|$)/, { kind: "money" }),
  R(/^\/api\/admin\/learn-earn\/teachers\/[^/]+\/payout(\/|$)/, { kind: "money" }),
  R(/^\/api\/admin\/v165c\/finance(\/|$)/, { kind: "money" }),
  R(/^\/api\/hpay\/v164a\/escrow\/[^/]+\/status$/, { kind: "money" }),
  R(/^\/api\/hpay\/v164b\/(payouts|chargebacks)$/, { kind: "money" }),
  R(/^\/api\/hpay\/v164a\/admin\/review-queue$/, { kind: "money" }),
  R(/^\/api\/shop\/v162d\/admin(\/|$)/, { kind: "money" }),   // disputes + risk queues
  // any other admin path that names a money verb is treated as money too (refunds, escrow, wallet, ledger …)
  R(/^\/api\/admin\/.*\/(refunds?|payouts?|settlements?|escrow|chargebacks?|wallet|ledger|reconcile-payments?)(\/|$)/, { kind: "money" }),
  // Provider capability records are sensitive platform configuration. The registry view is read-only; every mutation remains fail-closed.
  R(/^\/api\/admin\/logistics\/providers(?:\/|$)/, { kind: "action", action: "platform.config.write", readAction: "platform.config.read", staffOnly: true, platformOnly: true }),
  // ---- Batch 5 admin services (staff sessions only: the legacy shared session is never extended to new surfaces)
  R(/^\/api\/admin\/boosts\/BST-\d+\/state$/, { kind: "action", action: "boost.manage", readAction: "boost.read", staffOnly: true }),
  R(/^\/api\/admin\/boosts(\/|$)/, { kind: "action", action: "boost.review", readAction: "boost.read", staffOnly: true }),
  R(/^\/api\/admin\/subscriptions(\/|$)/, { kind: "action", action: "subscriptions.change.initiate", readAction: "subscriptions.read", staffOnly: true }),
  R(/^\/api\/admin\/smartview(\/|$)/, { kind: "action", action: "safety.manage", readAction: "safety.read", staffOnly: true }),
  R(/^\/api\/admin\/moderation\/reports\/MOD-\d+\/assign$/, { kind: "action", action: "moderation.assign", readAction: "moderation.read", staffOnly: true }),
  R(/^\/api\/admin\/moderation(\/|$)/, { kind: "action", action: "moderation.manage", readAction: "moderation.read", staffOnly: true }),
  // ---- non-money families -----------------------------------------------------------------------------------------------
  // Organisation review: staff sessions only. Changes need verification.review (approval also needs org.admin, checked inside the API);
  // reading needs verification.review OR audit.read (auditor capability). The API applies its own role and independence checks.
  R(/^\/api\/admin\/v1\/org(\/|$)/, { kind: "action", action: "verification.review", readAction: "verification.review", readAnyOf: ["verification.review", "audit.read"], staffOnly: true }),
  // Managing reviewer identities and links (verify identity, approve / reject / release links): staff.grant; never about yourself (checked in the module).
  R(/^\/api\/admin\/reviewer\/(links|identities)(\/|$)/, { kind: "action", action: "staff.grant", readAction: "staff.grant", staffOnly: true }),
  // Linking one's own HOWDI account: anyone with an Organisation review capability (reviewer or auditor).
  R(/^\/api\/admin\/reviewer\/link(\/|$)/, { kind: "action", action: "verification.review", readAction: "verification.review", anyOf: ["verification.review", "audit.read"], staffOnly: true }),
  R(/^\/api\/admin\/learn-earn\/teachers\/[^/]+\/kyc\//, { kind: "action", action: "learn.teacher.kyc", readAction: "learn.teacher.kyc" }),
  R(/^\/api\/admin\/learn-earn\/teachers\/[^/]+\/(review|approve|changes-required|reject|suspend)$/, { kind: "action", action: "learn.teacher.review", readAction: "learn.teacher.review", platformOnly: true }),
  R(/^\/api\/admin\/learn-earn\/teachers$/, { kind: "action", action: "learn.manage", readAction: "learn.read", platformOnly: true }),
  R(/^\/api\/admin\/learn-earn\/incidents(\/|$)/, { kind: "action", action: "support.case.update", readAction: "support.case.read", staffOnly: true, platformOnly: true }),
  R(/^\/api\/admin\/learn-earn\/overview\/?$/, { kind: "action", action: "learn.manage", readAction: "learn.read", staffOnly: true, platformOnly: true }),
  R(/^\/api\/admin\/learn-earn\/ai-studio(\/|$)/, { kind: "action", action: "learn.manage", readAction: "learn.read", staffOnly: true, platformOnly: true }),
  R(/^\/api\/admin\/v165c\/support(\/|$)/, { kind: "action", action: "support.case.update", readAction: "support.case.read", staffOnly: true, platformOnly: true }),
  R(/^\/api\/admin\/learn-earn(\/|$)/, { kind: "action", action: "learn.manage", readAction: "learn.read" }),
  // User identity/status is platform-wide and contains sensitive account state. Require native staff sessions and a global grant.
  R(/^\/api\/admin\/users(\/|$)/, { kind: "action", action: "users.manage", readAction: "users.read.masked", staffOnly: true, platformOnly: true }),
  // Q001-04B Step A (emergency tenant-isolation containment): these handlers have no per-organisation data filter and the marketplace order tables carry no organisation link,
  // so only a PLATFORM-scope grant may reach them. An organisation-scoped grant never satisfies this family, whatever organisation id the caller supplies.
  R(/^\/api\/admin\/(orders|returns|shipments|logistics|warehouses|delivery-rates)(\/|$)/, { kind: "action", action: "orders.manage", readAction: "orders.read", platformOnly: true }),
  R(/^\/api\/admin\/vendors\/applications(\/|$)/, { kind: "action", action: "vendors.review", readAction: "vendors.review", staffOnly: true, platformOnly: true }),
  // Legacy Worker application aliases are unscoped marketplace data, like the V8 review API.
  R(/^\/api\/admin\/works\/applications(\/|$)/, { kind: "action", action: "works.manage", readAction: "works.read", staffOnly: true, platformOnly: true }),
  // The legacy catalogue handlers operate on shared lists, regardless of caller-supplied organisation.
  R(/^\/api\/admin\/(categories|subcategories|products)(?:\/|$)/, { kind: "action", action: "catalog.write", readAction: "catalog.read", platformOnly: true }),
  R(/^\/api\/admin\/(offers|bulk-supply|vendors|commercial)(\/|$)/, { kind: "action", action: "catalog.write", readAction: "catalog.read" }),
  R(/^\/api\/admin\/v8\/works\/oversight$/, { kind: "action", action: "works.manage", readAction: "works.read", staffOnly: true, platformOnly: true }),
  // Worker applications, documents and decisions use the shared marketplace
  // application store. The handlers have no organisation ownership predicate.
  R(/^\/api\/admin\/v8\/works\/applications(?:\/|$)/, { kind: "action", action: "works.manage", readAction: "works.read", staffOnly: true, platformOnly: true }),
  R(/^\/api\/admin\/(works|v8\/works)(\/|$)/, { kind: "action", action: "works.manage", readAction: "works.read" }),
  R(/^\/api\/admin\/v8\/rides\/oversight$/, { kind: "action", action: "rides.manage", readAction: "rides.read", staffOnly: true, platformOnly: true }),
  // Application, rider and ride records are global marketplace data with no organisation ownership predicate.
  R(/^\/api\/admin\/v8\/rides(\/|$)/, { kind: "action", action: "rides.manage", readAction: "rides.read", staffOnly: true, platformOnly: true }),
  R(/^\/api\/admin\/v8\/roles(\/|$)/, { kind: "action", action: "roles.review", readAction: "roles.review" }),
  R(/^\/api\/admin\/v8\/reviews(\/|$)/, { kind: "action", action: "content.moderate", readAction: "content.moderate" }),
  R(/^\/api\/admin\/connect\/profile-verifications(\/|$)/, { kind: "action", action: "verification.review", readAction: "verification.review", staffOnly: true }),
  R(/^\/api\/admin\/connect(\/|$)/, { kind: "action", action: "content.moderate", readAction: "content.moderate" }),
  R(/^\/api\/admin\/v165c\/moderation(\/|$)/, { kind: "action", action: "content.moderate", readAction: "content.moderate" }),
  R(/^\/api\/admin\/support-access(\/|$)/, { kind: "action", action: "support.access.request", readAction: "support.access.read", staffOnly: true }),
  // Support-case workflow is a global staff operation; it never replaces the separate read-only support queue.
  R(/^\/api\/admin\/support-cases(\/|$)/, { kind: "action", action: "support.case.update", readAction: "support.case.read", staffOnly: true, platformOnly: true }),
  R(/^\/api\/admin\/v165c\/verification(\/|$)/, { kind: "action", action: "verification.review", readAction: "verification.review" }),
  // Runtime incident feed registers GET only and enforces named-staff audit.read itself.
  R(/^\/api\/admin\/runtime-incidents$/, { methods: ["GET"], kind: "action", action: "audit.read", readAction: "audit.read", staffOnly: true, platformOnly: true }),
  R(/^\/api\/admin\/v165c\/audit(\/|$)/, { kind: "action", action: "audit.read", readAction: "audit.read", staffOnly: true, platformOnly: true }),
  R(/^\/api\/admin\/v165c\/(module-controls|feature-flags|control-center|capabilities)(\/|$)/, { kind: "action", action: "platform.config.write", readAction: "platform.config.read", staffOnly: true, platformOnly: true }),
  R(/^\/api\/howdi\/v165a\/integration-health$/, { kind: "action", action: "platform.config.read", readAction: "platform.config.read" }),
  // Vibe admin (ADM-S0) — the six commerce routes keep their session check and now also need these actions
  // Vibe admin money-adjacent routes (settlements, payouts, refunds, credit notes, invoices, commission, payment reconciliation, finance exceptions)
  // SR-02 F3: payout-request status (could mark creator payouts PAID), settlement-dispute resolution, campaign budget ledger
  // entries and return-item refunds are financial operations too, so they are held by MONEY_DISABLED like the rest.
  R(/^\/api\/v1\/vibes\/admin\/(commerce\/(payout-batch|payout-request|settlement-adjustment|settlement-dispute|settlements|credit-note|commission-rule|issue-invoices|document-reconcile|payment-conversion\/reconcile|campaign\/[^/]+\/budget-entry)|campaign-refunds(\/|$)|returns\/(finance-exceptions|items\/[^/]+\/refund))/, { kind: "money" }),
  // SHOP-SEC-01 P1 (Vibes Admin commerce scope): the integrity cases, case counts, reconciliation and creator earnings are GLOBAL order-linked data
  // (vibe_commerce_integrity_cases.order_id / creator / viewer, vibe_order_attribution, vibe_creator_earnings_ledger). No organisation ownership exists for them,
  // so only a PLATFORM-scope grant may reach them; an organisation id in the query, header or body never elevates, and shared sessions are refused.
  R(/^\/api\/v1\/vibes\/admin\/commerce-integrity\/(dashboard|health)$/, { kind: "action", action: "vibes.admin.read", readAction: "vibes.admin.read", platformOnly: true }),
  R(/^\/api\/v1\/vibes\/admin\/commerce\/cart-abandonment-scan$/, { kind: "action", action: "vibes.admin.manage", readAction: "vibes.admin.read" }),
  R(/^\/api\/v1\/vibes\/admin\/(commerce\/reconcile-orders|commerce-integrity\/(scan|cases(\/[^/]+)?))$/, { kind: "action", action: "vibes.admin.manage", readAction: "vibes.admin.read", platformOnly: true }),
  R(/^\/api\/v1\/vibes\/admin\/commerce\/(creator-earnings|creator-leaderboard|payment-conversion\/dashboard)$/, { kind: "action", action: "vibes.admin.read", readAction: "vibes.admin.read", platformOnly: true }),
  // every other Vibe admin route: moderation / dashboards / diagnostics (read vs manage by method)
  R(/^\/api\/v1\/vibes\/admin(\/|$)/, { kind: "action", action: "vibes.admin.manage", readAction: "vibes.admin.read" }),
];
function classify(method, pathname) {
  const p = strip(pathname); const m = String(method || "GET").toUpperCase(); const read = m === "GET" || m === "HEAD";
  for (const r of RULES) if ((!r.methods || r.methods.includes(m)) && r.re.test(p)) {
    if (r.kind === "action") return { kind: "action", action: read ? r.readAction : r.action, ...(r.anyOf ? { anyOf: r.anyOf } : read && r.readAnyOf ? { anyOf: r.readAnyOf } : {}), staffOnly: Boolean(r.staffOnly), platformOnly: Boolean(r.platformOnly), family: String(r.re) };
    return { kind: r.kind, read, ...(r.platformOnly ? { platformOnly: true } : {}) };
  }
  return { kind: "unclassified" };
}
module.exports = { classify, RULES };
