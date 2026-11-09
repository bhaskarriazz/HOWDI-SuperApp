// Q-012 Organisation verification — shared Space fixtures and a capability-aware synthetic API for the zen-org-*.browser.mjs suites.
// Test only: no product file is imported. Builds on zen-journey.harness.mjs (built app from DIST, every API mocked by page.route).
// The mock reproduces the BASE contract read from backend/org/*.cjs at 86a17a7 (see docs/handover/q012-b2-correction/
// HOWDI-ORG-VERIFICATION-PLAN-CORRECTED-20261108.md §1–§2): a synthetic member holds a set of capabilities; a call is refused with
// 403 NOT_ALLOWED when none of the capabilities the base requires for that path is held; a Space the account is not in is refused
// with 403 NOT_A_MEMBER; readiness failure is 503 ORG_NOT_READY. Mocked evidence only — never acceptance against the real server.
import { json, err } from "./zen-journey.harness.mjs";

export const SPACE_A = { code: "ORG-AAA111", kind: "store", name: "Sample Stores", role: "owner", role_label: "Owner" };
export const SPACE_B = { code: "ORG-BBB222", kind: "hotel", name: "Sample Residency", role: "manager", role_label: "Manager" };
export const USER_B = { full_name: "Bala Devi", name: "Bala Devi", public_username: "bala", username: "bala", id: 8 };

// Account-scoped paths (family b) and the public catalogue (family c): no Space header, no membership check.
export const ACCOUNT_SCOPED = /^\/api\/v8\/org\/(spaces|kinds|applications|invitations|invites|join|contexts|guardians|guest|shop|events\/(mine|lookup|join|leave|respond))(\/|$|\?)/;

// Base capability contract: "METHOD path" (path relative to /api/v8/org, no query) -> capabilities, any of which suffices.
export const CONTRACT = {
  // ops
  "GET /ops/settings": ["structure.view", "structure.manage"], "POST /ops/settings": ["structure.manage"],
  "GET /ops/services": ["structure.view", "structure.manage"], "POST /ops/services": ["structure.manage"], "POST /ops/services/update": ["structure.manage"],
  "GET /ops/expenses/mine": ["self.work"], "GET /ops/expenses": ["hr.manage"], "POST /ops/expenses": ["self.work"], "POST /ops/expenses/withdraw": ["self.work"], "POST /ops/expenses/decide": ["hr.manage"],
  "GET /ops/labels": ["stock.view", "stock.manage"],
  "GET /ops/po": ["stock.view", "stock.manage"], "GET /ops/po/detail": ["stock.view", "stock.manage"], "POST /ops/po": ["stock.manage"], "POST /ops/po/place": ["stock.manage"], "POST /ops/po/cancel": ["stock.manage"], "POST /ops/po/receive": ["stock.manage"],
  // grocery returns
  "GET /grocery/returns": ["gro.view"], "GET /grocery/returns/detail": ["gro.view"], "POST /grocery/returns/decide": ["gro.manage"], "POST /grocery/returns/receive": ["gro.manage"], "POST /grocery/returns/restock": ["gro.manage", "stock.manage"],
  // hospitality housekeeping / room service
  "GET /hospitality/housekeeping": ["hot.view", "hot.housekeep"], "POST /hospitality/housekeeping": ["hot.front", "hot.manage"], "POST /hospitality/housekeeping/assign": ["hot.manage"],
  "POST /hospitality/housekeeping/start": ["hot.front", "hot.manage", "hot.housekeep"], "POST /hospitality/housekeeping/done": ["hot.front", "hot.manage", "hot.housekeep"], "POST /hospitality/housekeeping/cancel": ["hot.manage"],
  "GET /hospitality/orders": ["hot.view", "hot.kitchen"], "POST /hospitality/orders": ["hot.front"], "POST /hospitality/orders/serve": ["hot.front", "hot.kitchen"],
  // hr2
  "GET /hr2/requisitions": ["hr.recruit", "hr.view"], "POST /hr2/requisitions": ["hr.recruit"], "POST /hr2/requisitions/status": ["hr.recruit"],
  "GET /hr2/candidates": ["hr.recruit"], "POST /hr2/candidates": ["hr.recruit"], "POST /hr2/candidates/stage": ["hr.recruit"],
  "GET /hr2/interviews": ["hr.recruit", "self.work"], "POST /hr2/interviews": ["hr.recruit"], "POST /hr2/interviews/cancel": ["hr.recruit"], "POST /hr2/interviews/record": ["hr.recruit", "self.work"],
  "GET /hr2/offers": ["hr.recruit"], "POST /hr2/offers": ["hr.recruit"], "POST /hr2/offers/status": ["hr.recruit"],
  "GET /hr2/onboarding": ["hr.view", "self.work"], "POST /hr2/onboarding": ["hr.roster"], "POST /hr2/onboarding/done": ["hr.roster", "self.work"],
  "GET /hr2/roster": ["hr.roster", "hr.view"], "POST /hr2/shifts": ["hr.roster"], "POST /hr2/shifts/cancel": ["hr.roster"], "GET /hr2/tasks": ["hr.roster", "hr.view"], "POST /hr2/tasks": ["hr.roster"],
  "GET /hr2/my-shifts": ["self.work"], "GET /hr2/my-tasks": ["self.work"], "POST /hr2/tasks/finish": ["hr.roster", "self.work"],
  "GET /hr2/policies": ["self.work", "hr.view", "hr.docs"], "POST /hr2/policies": ["hr.docs"], "POST /hr2/policies/ack": ["self.work"],
  "GET /hr2/documents": ["self.work", "hr.docs"], "GET /hr2/document": ["self.work", "hr.docs"], "POST /hr2/documents": ["hr.docs"],
  "GET /hr2/reviews": ["hr.review", "self.work"], "POST /hr2/reviews": ["hr.review"], "POST /hr2/reviews/submit": ["hr.review"], "POST /hr2/reviews/ack": ["self.work"], "POST /hr2/reviews/update": ["hr.review"],
  "GET /hr2/exits": ["hr.review", "self.work"], "POST /hr2/exits": ["hr.review", "self.work"], "POST /hr2/exits/approve": ["hr.review"], "POST /hr2/exits/cancel": ["hr.review"], "POST /hr2/exits/complete": ["hr.review"],
  // pharmacy / website
  "GET /pharmacy/settings": ["pharm.view"], "POST /pharmacy/settings": ["pharm.manage"], "GET /pharmacy/products": ["pharm.view"], "POST /pharmacy/products": ["pharm.manage"], "GET /pharmacy/product": ["pharm.view"], "GET /pharmacy/expiry": ["pharm.view"],
  "GET /web/sites": ["web.view"], "POST /web/sites": ["web.edit"], "POST /web/look": ["web.edit"], "POST /web/seo": ["web.edit"], "POST /web/pages": ["web.edit"], "POST /web/pages/update": ["web.edit"], "POST /web/pages/remove": ["web.edit"],
  "POST /web/sections": ["web.edit"], "GET /web/preview": ["web.view"], "GET /web/versions": ["web.view"], "POST /web/versions": ["web.edit"], "POST /web/versions/restore": ["web.edit"],
};

// P2 extension (Sales, Grocery, Store, POS, Hospitality). Same any-of rule. Each entry is the base need() call in backend/org/org-{crm,crm2,grocery,store,pos,hospitality}.cjs.
Object.assign(CONTRACT, {
  "GET /crm/leads": ["crm.view","crm.manage","crm.sell"], "POST /crm/leads": ["crm.manage","crm.sell"], "POST /crm/leads/import": ["crm.manage"], "GET /crm/lead": ["crm.view","crm.manage","crm.sell"],
  "POST /crm/leads/assign": ["crm.manage"], "POST /crm/leads/stage": ["crm.manage","crm.sell"], "POST /crm/leads/activity": ["crm.manage","crm.sell"], "POST /crm/leads/convert": ["crm.manage"],
  "GET /crm/followups": ["crm.view","crm.manage","crm.sell"], "POST /crm/followups": ["crm.manage","crm.sell"], "POST /crm/followups/close": ["crm.manage","crm.sell"],
  "GET /crm/customers": ["crm.view","crm.manage"], "POST /crm/customers": ["crm.manage"],
  "GET /crm/quotes": ["crm.view","crm.manage","crm.sell"], "GET /crm/quote": ["crm.view","crm.manage","crm.sell"], "POST /crm/quotes": ["crm.manage","crm.sell"], "POST /crm/quotes/status": ["crm.manage","crm.sell"],
  "GET /crm/orders": ["crm.view","crm.manage"], "POST /crm/orders": ["crm.manage"], "POST /crm/orders/cancel": ["crm.manage"], "GET /crm/report": ["crm.view","crm.manage"],
  "GET /crm2/territories": ["crm.view","crm.manage","crm.sell"], "POST /crm2/territories": ["crm.manage"], "POST /crm2/territories/close": ["crm.manage"], "POST /crm2/territories/seller": ["crm.manage"], "POST /crm2/territories/route": ["crm.manage"],
  "GET /crm2/territory-report": ["crm.view","crm.manage"], "GET /crm2/targets": ["crm.view","crm.manage","crm.sell"], "POST /crm2/targets": ["crm.manage"], "POST /crm2/targets/cancel": ["crm.manage"],
  "GET /grocery/config": ["gro.view"], "POST /grocery/config": ["gro.manage"], "GET /grocery/categories": ["gro.view"], "POST /grocery/categories": ["gro.manage"], "POST /grocery/detail": ["gro.manage"],
  "GET /grocery/catalog": ["gro.view"], "GET /grocery/baskets": ["gro.view"], "POST /grocery/baskets": ["gro.manage","gro.order"], "GET /grocery/slots": ["gro.view"], "POST /grocery/slots": ["gro.manage"], "POST /grocery/slots/close": ["gro.manage"],
  "GET /grocery/orders": ["gro.view"], "GET /grocery/order": ["gro.view"], "POST /grocery/orders": ["gro.order"], "POST /grocery/orders/pick-start": ["gro.pick"], "POST /grocery/orders/pick": ["gro.pick"], "POST /grocery/orders/substitute": ["gro.pick"], "POST /grocery/orders/pack": ["gro.pick"],
  "POST /grocery/orders/ready": ["gro.deliver"], "POST /grocery/orders/collected": ["gro.deliver"], "POST /grocery/orders/dispatch": ["gro.deliver"], "POST /grocery/orders/delivered": ["gro.deliver"], "POST /grocery/orders/cancel": ["gro.order","gro.manage"],
  "GET /store/items": ["stock.view"], "POST /store/items": ["stock.manage"], "POST /store/items/archive": ["stock.manage"], "GET /store/suppliers": ["stock.view"], "POST /store/suppliers": ["stock.manage"],
  "GET /store/stock": ["stock.view"], "GET /store/low": ["stock.view"], "POST /store/reorder": ["stock.manage"], "POST /store/inward": ["stock.manage"], "POST /store/transfer": ["stock.manage"], "POST /store/adjust": ["stock.manage"],
  "GET /store/ledger": ["stock.view"], "GET /store/batches": ["stock.view"],
  "GET /pos/counters": ["pos.view"], "POST /pos/counters": ["pos.manage"], "GET /pos/assignments": ["pos.manage"], "POST /pos/assignments": ["pos.manage"], "GET /pos/my-counters": ["pos.sell"],
  "GET /pos/shift": ["pos.sell"], "POST /pos/shift/open": ["pos.sell"], "POST /pos/shift/close": ["pos.sell"], "GET /pos/shifts": ["pos.view"], "GET /pos/lookup": ["pos.sell"],
  "GET /pos/bill": ["pos.view","pos.sell"], "GET /pos/bills": ["pos.view","pos.sell"], "GET /pos/batches": ["pos.sell"], "POST /pos/bill/new": ["pos.sell"], "POST /pos/bill/line": ["pos.sell"], "POST /pos/bill/line/remove": ["pos.sell"],
  "POST /pos/bill/hold": ["pos.sell"], "POST /pos/bill/discount": ["pos.sell"], "POST /pos/bill/finalise": ["pos.sell"], "POST /pos/bill/abandon": ["pos.sell"],
  "GET /pos/discounts": ["pos.approve"], "POST /pos/bill/discount/decide": ["pos.approve"], "POST /pos/bill/void": ["pos.approve"], "POST /pos/bill/return": ["pos.approve"], "GET /pos/summary": ["pos.view"],
  "GET /hospitality/settings": ["hot.view"], "POST /hospitality/settings": ["hot.manage"], "GET /hospitality/room-types": ["hot.view"], "POST /hospitality/room-types": ["hot.manage"], "GET /hospitality/rooms": ["hot.view"], "POST /hospitality/rooms": ["hot.manage"], "POST /hospitality/rooms/status": ["hot.manage"],
  "GET /hospitality/hours": ["hot.view"], "POST /hospitality/hours": ["hot.manage"], "GET /hospitality/availability": ["hot.view"], "GET /hospitality/reservations": ["hot.view"],
  "POST /hospitality/reservations": ["hot.front"], "POST /hospitality/reservations/cancel": ["hot.front"], "POST /hospitality/reservations/no-show": ["hot.front"], "POST /hospitality/reservations/check-in": ["hot.front"], "POST /hospitality/reservations/check-out": ["hot.front"],
  "GET /hospitality/bill": ["hot.view"], "GET /hospitality/bills": ["hot.view"], "POST /hospitality/bills/order": ["hot.front"], "POST /hospitality/bills/room": ["hot.front"], "POST /hospitality/bills/charge": ["hot.front"], "POST /hospitality/bills/finalise": ["hot.manage"], "POST /hospitality/bills/void": ["hot.manage"],
  "GET /hospitality/menu": ["hot.view"], "POST /hospitality/menu": ["hot.manage"], "POST /hospitality/menu/availability": ["hot.manage","hot.kitchen"], "GET /hospitality/tables": ["hot.view"], "POST /hospitality/tables": ["hot.manage"],
  "GET /hospitality/table-bookings": ["hot.view"], "POST /hospitality/table-bookings": ["hot.front"], "POST /hospitality/table-bookings/seat": ["hot.front"], "POST /hospitality/table-bookings/cancel": ["hot.front"], "POST /hospitality/table-bookings/no-show": ["hot.front"], "POST /hospitality/table-bookings/complete": ["hot.front"],
  "GET /hospitality/orders": ["hot.view","hot.kitchen"], "POST /hospitality/orders": ["hot.front"], "POST /hospitality/orders/start": ["hot.kitchen"], "POST /hospitality/orders/ready": ["hot.kitchen"], "POST /hospitality/orders/serve": ["hot.front","hot.kitchen"], "POST /hospitality/orders/collect": ["hot.front"], "POST /hospitality/orders/cancel": ["hot.front"],
  "GET /hospitality/dashboard": ["hot.view"],
});

const NOT_ALLOWED = () => err(403, "NOT_ALLOWED", "Your role cannot do this.");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// orgApi(opts) -> api(req). opts:
//   state: "ready" | "none" (no Spaces) | "unavailable" (503 on /spaces) | "notmember" (every Space-scoped call 403 NOT_A_MEMBER)
//   spaces: Space list for /spaces (default [SPACE_A]);  caps: capabilities of the synthetic member (default: everything in CONTRACT)
//   data: (req, rel) => response for a Space-scoped read/write once the capability check passed (rel = path relative to /api/v8/org)
//   seen: array that receives { path, header } for every /api/v8/org/* call (header spoof check);  delay: { [rel]: ms } to hold a response
//   who: () => current account marker, passed to data() so an account switch can change the answers
export const orgApi = ({ state = "ready", spaces = [SPACE_A], caps, data, seen = [], delay = {}, who = () => "A" } = {}) => async (req) => {
  const { path, method, headers } = req;
  if (!path.startsWith("/api/v8/org/")) return undefined;
  const header = headers["x-howdi-space"] || "(none)";
  seen.push({ path, method, header, who: who() });
  if (state === "unavailable") return err(503, "ORG_NOT_READY", "Organisation features are not available yet.");
  if (path === "/api/v8/org/spaces") return json({ spaces: state === "none" ? [] : typeof spaces === "function" ? spaces(who()) : spaces });
  if (ACCOUNT_SCOPED.test(path)) return json({ rows: [] });
  // Space-scoped member endpoint
  if (header === "(none)") return err(400, "SPACE_REQUIRED", "Choose a Space first.");
  const known = (typeof spaces === "function" ? spaces(who()) : spaces).some((s) => s.code === header);
  if (state === "notmember" || !known) return err(403, "NOT_A_MEMBER", "You are not a member of this Space.");
  const rel = path.replace("/api/v8/org", "");
  const need = CONTRACT[`${method} ${rel}`];
  const held = caps || Object.values(CONTRACT).flat();
  if (need && !need.some((c) => held.includes(c))) return NOT_ALLOWED();
  if (delay[rel]) await sleep(delay[rel]);
  const out = data ? data({ ...req, rel, space: header, who: who() }) : undefined;
  return out === undefined ? json({ rows: [] }) : out;
};

// Header-spoof assertions (plan §3.2 cases 1–2, COR-3): every Space-scoped call carried the chosen code; account-scoped calls carried none.
export const headerReport = (seen, code) => {
  const scoped = seen.filter((s) => !ACCOUNT_SCOPED.test(s.path));
  const acct = seen.filter((s) => ACCOUNT_SCOPED.test(s.path));
  return {
    scopedOk: scoped.length > 0 && scoped.every((s) => s.header === code), scopedBad: scoped.filter((s) => s.header !== code).map((s) => `${s.path}:${s.header}`),
    acctOk: acct.length > 0 && acct.every((s) => s.header === "(none)"), acctBad: acct.filter((s) => s.header !== "(none)").map((s) => `${s.path}:${s.header}`),
  };
};

// Switch the signed-in account inside the SAME browser context (plan §3.2 case 3): the harness seeds localStorage only on first load.
export const switchAccount = async (page, user) => {
  await page.evaluate((u) => { localStorage.setItem("howdiUser", JSON.stringify(u)); localStorage.setItem("howdiSessionToken", "t2"); }, user);
  await page.reload(); await page.locator(".howdi-dock-v2").waitFor({ timeout: 20000 });
};

// Click a Space chip (Frame picker) by its name.
export const pickSpace = async (page, name) => { await page.locator(".zh-chips button", { hasText: name }).first().click(); await page.waitForTimeout(400); };
export const link = (page, id, label, exact = false) => page.locator(`[data-testid="${id}"]`).getByRole("button", { name: label, exact }).first();
export const rupeesText = (paise) => "₹" + (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: paise % 100 ? 2 : 0 });

// P2 helpers (additive). scr = the screen root; fld = the input/select/textarea under the field whose label is exactly `label` (n-th such field
// inside `scope`); formOf = the <form> whose text contains `title`; row = the list row containing `txt`; press = click a button by name inside a locator.
const exactly = (s) => new RegExp("^\\s*" + s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*$");
export const scr = (page, id) => page.locator(`[data-testid="${id}"]`);
export const fld = (scope, label, n = 0) => scope.locator("label.zk-field").filter({ has: scope.page().locator(".zk-fl", { hasText: exactly(label) }) }).nth(n).locator("input, select, textarea").first();
export const formOf = (page, id, title) => scr(page, id).locator("form", { hasText: title }).first();
export const row = (page, id, txt) => scr(page, id).locator(".zk-row", { hasText: txt }).first();
export const press = async (scope, name, wait = 500) => { await scope.getByRole("button", { name, exact: true }).first().click(); await scope.page().waitForTimeout(wait); };
export const fill = async (scope, pairs) => { for (const [label, value] of pairs) { const f = fld(scope, label); if ((await f.evaluate((e) => e.tagName)) === "SELECT") await f.selectOption(value); else await f.fill(value); } };
// Open a home-extra screen by deep link. zen-journey's deep() waits for the screen root to be VISIBLE, which never happens for these roots (the Page wrapper
// has no box of its own), so every navigation costs its full 15 s allowance. Waiting for the root to be ATTACHED gives the same result in about a second.
export const openScreen = async (page, id) => { await page.evaluate((h) => { window.location.hash = h; }, `zenmod=home&zen=${id}`); await scr(page, id).first().waitFor({ state: "attached", timeout: 15000 }).catch(() => {}); await page.waitForTimeout(1000); };
