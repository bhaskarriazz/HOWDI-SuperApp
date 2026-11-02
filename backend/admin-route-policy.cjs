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
  // Q-010-REV2-R1 C: teacher KYC verify / fail need an individual staff session too; the legacy shared session is refused (routeGate staffOnly).
  // The teacher rules match case-insensitively because the handlers do (/i): a case-variant path must not fall through to the generic
  // learn-earn rule (shared-reachable, learn.manage). KYC and review are platformOnly: teacher profiles carry no organisation, so an
  // organisation-scoped grant never passes by naming its own organisation in the query or body.
  R(/^\/api\/admin\/learn-earn\/teachers\/[^/]+\/kyc(\/|$)/i, { kind: "action", action: "learn.teacher.kyc", readAction: "learn.teacher.kyc", staffOnly: true, platformOnly: true }),
  // Q-010-REV1-R1 C: teacher review decisions and the teacher directory need an individual staff session; the legacy shared session is refused
  // whatever it holds (routeGate staffOnly). The directory keeps its learn.read / learn.manage actions; field grants are applied in the handler.
  R(/^\/api\/admin\/learn-earn\/teachers\/[^/]+\/(review|approve|changes-required|reject|suspend)$/i, { kind: "action", action: "learn.teacher.review", readAction: "learn.teacher.review", staffOnly: true, platformOnly: true }),
  R(/^\/api\/admin\/learn-earn\/teachers$/i, { kind: "action", action: "learn.manage", readAction: "learn.read", staffOnly: true }),
  R(/^\/api\/admin\/learn-earn(\/|$)/, { kind: "action", action: "learn.manage", readAction: "learn.read" }),
  R(/^\/api\/admin\/users(\/|$)/, { kind: "action", action: "users.manage", readAction: "users.read.masked" }),
  // Q001-04B Step A (emergency tenant-isolation containment): these handlers have no per-organisation data filter and the marketplace order tables carry no organisation link,
  // so only a PLATFORM-scope grant may reach them. An organisation-scoped grant never satisfies this family, whatever organisation id the caller supplies.
  R(/^\/api\/admin\/(orders|returns|shipments|logistics|warehouses|delivery-rates)(\/|$)/, { kind: "action", action: "orders.manage", readAction: "orders.read", platformOnly: true }),
  R(/^\/api\/admin\/vendors\/applications(\/|$)/, { kind: "action", action: "vendors.review", readAction: "vendors.review" }),
  R(/^\/api\/admin\/(categories|subcategories|products|offers|bulk-supply|vendors|commercial)(\/|$)/, { kind: "action", action: "catalog.write", readAction: "catalog.read" }),
  R(/^\/api\/admin\/(works|v8\/works)(\/|$)/, { kind: "action", action: "works.manage", readAction: "works.read" }),
  R(/^\/api\/admin\/v8\/rides(\/|$)/, { kind: "action", action: "rides.manage", readAction: "rides.read" }),
  R(/^\/api\/admin\/v8\/roles(\/|$)/, { kind: "action", action: "roles.review", readAction: "roles.review" }),
  R(/^\/api\/admin\/v8\/reviews(\/|$)/, { kind: "action", action: "content.moderate", readAction: "content.moderate" }),
  R(/^\/api\/admin\/connect\/profile-verifications(\/|$)/, { kind: "action", action: "verification.review", readAction: "verification.review", staffOnly: true }),
  R(/^\/api\/admin\/connect(\/|$)/, { kind: "action", action: "content.moderate", readAction: "content.moderate" }),
  R(/^\/api\/admin\/v165c\/moderation(\/|$)/, { kind: "action", action: "content.moderate", readAction: "content.moderate" }),
  R(/^\/api\/admin\/support-access(\/|$)/, { kind: "action", action: "support.access.request", readAction: "support.access.read", staffOnly: true }),
  R(/^\/api\/admin\/v165c\/support(\/|$)/, { kind: "action", action: "support.case.update", readAction: "support.case.read" }),
  R(/^\/api\/admin\/v165c\/verification(\/|$)/, { kind: "action", action: "verification.review", readAction: "verification.review" }),
  R(/^\/api\/admin\/v165c\/audit(\/|$)/, { kind: "action", action: "audit.read", readAction: "audit.read" }),
  R(/^\/api\/admin\/v165c\/(module-controls|feature-flags|control-center|capabilities)(\/|$)/, { kind: "action", action: "platform.config.write", readAction: "platform.config.read" }),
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
// Q-010-REV3-R1 P1-01: every rule is matched CASE-INSENSITIVELY. Many handlers match their routes with /i (e.g. the teacher
// compliance handler accepts /PAYOUT/ready), so a case-sensitive classifier let a case variant skip a restrictive rule (money)
// and fall through to a generic one (learn.manage). Matching case-insensitively gives every spelling a handler accepts the same
// decision as its canonical spelling; a spelling no handler accepts gains nothing.
const CI_RULES = RULES.map((r) => ({ r, re: new RegExp(r.re.source, r.re.flags.includes("i") ? r.re.flags : r.re.flags + "i") }));
// Q-010-REV3-R1 P1-02: ambiguous, encoded or malformed admin paths are refused for every session before classification:
// empty segments (//), backslashes, control / non-ASCII characters, dot segments, and percent-encoded bytes that would change
// how the path is matched (encoded letters, digits, - . _ ~, slash, backslash, NUL / control characters).
const AMBIGUOUS_ENCODING = /%(?:[01][0-9a-f]|2[def]|3[0-9]|[46][1-9a-f]|[57][0-9a]|5[cf]|7[ef])/i;
function ambiguousPath(pathname) {
  const p = String(pathname == null ? "" : pathname);
  if (!p.startsWith("/")) return true;
  if (/[\u0000-\u001f\u007f-\uffff\\]/.test(p)) return true;
  if (p.includes("//")) return true;
  if (/(^|\/)\.{1,2}(\/|$)/.test(p)) return true;
  return AMBIGUOUS_ENCODING.test(p);
}
// Q-010-REV3-R1 P1-02: the approved Q-004 shared-session allowlist. A legacy shared Admin session may perform exactly these
// operations and nothing else, whatever generic permissions a route rule or handler would otherwise allow. Exact method and
// exact path spelling (no trailing slash, no case variant, no encoding); everything else is refused centrally.
const SHARED_SESSION_ALLOWLIST = Object.freeze(["GET /api/admin/staff/me", "GET /api/admin/categories", "POST /api/admin/staff/logout"]);
const SHARED_SET = new Set(SHARED_SESSION_ALLOWLIST);
function sharedSessionAllowed(method, pathname) {
  return SHARED_SET.has(`${String(method || "").toUpperCase()} ${String(pathname == null ? "" : pathname)}`);
}
function classify(method, pathname) {
  const p = strip(pathname); const m = String(method || "GET").toUpperCase(); const read = m === "GET" || m === "HEAD";
  for (const { r, re } of CI_RULES) if (re.test(p)) {
    if (r.kind === "action") return { kind: "action", action: read ? r.readAction : r.action, ...(r.anyOf ? { anyOf: r.anyOf } : read && r.readAnyOf ? { anyOf: r.readAnyOf } : {}), staffOnly: Boolean(r.staffOnly), platformOnly: Boolean(r.platformOnly), family: String(r.re) };
    return { kind: r.kind, read };
  }
  return { kind: "unclassified" };
}
module.exports = { classify, RULES, ambiguousPath, sharedSessionAllowed, SHARED_SESSION_ALLOWLIST };
