// Q-012 Organisation verification, Priority 1 — Admin operations screens against a synthetic, capability-aware API (BROWSER-MOCK).
// Rows: OAD008 Org settings · ORG014 Service catalog · EMP008 Expense claim (records only) · STR009 Barcode labels · STRPO1 Purchase orders ·
// GRORET1 Return requests · HOTHK1 Housekeeping · HOTRS1 Room service.  Plan of record: docs/handover/q012-b2-correction/
// HOWDI-ORG-VERIFICATION-PLAN-CORRECTED-20261108.md (§2 rows, §3.2 mandatory cases, COR-2 housekeeping cases).
// Every result is mocked-API evidence of the screen's handling of the base contract; it is not acceptance against the real backend,
// and no visual comparison against approved frames is made (the Organisation screens carry the "Proposal" pill).
//   npm run build && PLAYWRIGHT=<playwright>/index.mjs WIDTHS=<w> DIST=<dist> SHOTS=<dir> node apps/customer/tests/zen-org-admin-ops.browser.mjs
import { WIDTHS, open, deep, text, visible, shot, ok, noErrors, noHScroll, json, finish, USER } from "./zen-journey.harness.mjs";
import { SPACE_A, SPACE_B, USER_B, orgApi, headerReport, switchAccount, pickSpace, link } from "./zen-org.harness.mjs";

const A = SPACE_A.code, B = SPACE_B.code;
const settings = (space) => ({ name: space === B ? "Sample Residency" : "Sample Stores", city: space === B ? "Khammam" : "Warangal", about: "Family-run.", notice: "Closed on Sundays", updated_at: "2026-11-01T05:00:00.000Z" });
const services = { rows: [{ code: "SV1", name: "Haircut", description: "30 minutes", duration_minutes: 30, list_price_paise: 15000, status: "active" }, { code: "SV2", name: "Old service", description: "", status: "archived" }] };
const mine = { rows: [{ code: "EX1", amount_paise: 45000, category: "travel", incurred_on: "2026-11-03", description: "Auto to supplier", status: "submitted" }] };
const toReview = { rows: [{ code: "EX7", user_handle: "@ravi", amount_paise: 120000, category: "supplies", incurred_on: "2026-11-02", description: "Printer paper" }] };
const labels = { rows: [{ sku: "TEA-001", name: "Tea 250 g", barcode: "8901234567890" }, { sku: "RICE-5", name: "Rice 5 kg" }] };
const pos = { rows: [{ code: "PO1", status: "draft", supplier_name: "Sample Traders", branch: "MAIN", qty_received: 0, qty_ordered: 20 }, { code: "PO2", status: "ordered", supplier_name: "Sample Mills", branch: "MAIN", qty_received: 5, qty_ordered: 10 }] };
const poDetail = (code) => ({ code, status: code === "PO1" ? "draft" : "ordered", supplier_name: "Sample Traders", branch: "MAIN", note: "", lines: [{ sku: "TEA-001", name: "Tea 250 g", qty_received: 0, qty_ordered: 20, tracks_batches: false, qty_outstanding: 20 }], receipts: [] });
const returns = { rows: [{ code: "RT1", order_code: "GO-55", reason: "damaged", units: 2, created_at: "2026-11-05T04:00:00.000Z", restocked: false }] };
const retDetail = { code: "RT1", status: "requested", reason: "damaged", note: "", review_note: "", lines: [{ sku: "RICE-5", name: "Rice 5 kg", qty_requested: 2, qty_received: null, resellable: false }], restocked: false };
const hk = { rows: [{ code: "HK12", room: "204", kind: "clean", priority: "urgent", status: "open", branch: "MAIN", auto: true }, { code: "HK13", room: "301", kind: "inspect", priority: "normal", status: "in_progress", branch: "MAIN", auto: false }] };
const orders = { rows: [{ code: "RS1", status: "ready", kind: "room_service", items: "DOSA ×2", room: "204" }, { code: "RS2", status: "placed", kind: "dine_in", items: "IDLI ×1" }] };

// Space-scoped answers once the capability check has passed.
const data = ({ rel, method, space, body }) => {
  if (method === "GET") {
    if (rel === "/ops/settings") return json(settings(space));
    if (rel === "/ops/services") return json(services);
    if (rel === "/ops/expenses/mine") return json(mine);
    if (rel === "/ops/expenses") return json(toReview);
    if (rel === "/ops/labels") return json(labels);
    if (rel === "/ops/po") return json(pos);
    if (rel === "/ops/po/detail") return json(poDetail("PO1"));
    if (rel === "/grocery/returns") return json(returns);
    if (rel === "/grocery/returns/detail") return json(retDetail);
    if (rel === "/hospitality/housekeeping") return json(hk);
    if (rel === "/hospitality/orders") return json(orders);
    if (rel === "/branches") return json({ branches: [{ code: "MAIN", name: "Main shop", status: "active" }] });
    return json({ rows: [] });
  }
  if (rel === "/ops/expenses/decide") return json({ code: body?.code, status: body?.decision === "approve" ? "approved" : "rejected" });
  if (rel === "/hospitality/housekeeping/cancel") return json({ code: body?.code, status: "cancelled" });
  if (rel === "/hospitality/housekeeping/start") return json({ code: body?.code, status: "in_progress" });
  if (rel === "/ops/services/update") return json({ code: body?.code, status: body?.status });
  return json({ ok: true }, 201);
};
// `can_edit` on settings is computed by the server from structure.manage; the mock mirrors that.
const withEdit = (caps) => ({ rel, ...r }) => (rel === "/ops/settings" && r.method === "GET" ? json({ ...settings(r.space), can_edit: caps.includes("structure.manage") }) : data({ rel, ...r }));

const VIEWER = ["structure.view", "stock.view", "gro.view", "hot.view", "self.work"];
const MANAGER = ["structure.view", "structure.manage", "stock.view", "stock.manage", "gro.view", "gro.manage", "hot.view", "hot.manage", "hot.front", "self.work", "hr.manage"];
const FRONT = ["hot.view", "hot.front"]; const HOUSEKEEP = ["hot.view", "hot.housekeep"];
const spacesFor = (who) => (who === "B" ? [SPACE_B] : [SPACE_A]);
const org = (page, id) => deep(page, `zenmod=home&zen=${id}`, id);

for (const W of WIDTHS) {
  // ---- OAD008 gate states (Frame): signed out · unavailable · no Space · not a member · ready
  { const seen = []; const { ctx, page, errs } = await open({ width: W, user: null, api: orgApi({ seen }) });
    await org(page, "OAD008"); const t = await text(page, "OAD008");
    ok(W, "OAD008 signed out: 'Sign in to see your organisation', and no org request is made", /Sign in to see your organisation/.test(t) && seen.length === 0);
    noErrors(W, errs); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width: W, api: orgApi({ state: "unavailable" }) });
    await org(page, "OAD008"); const t = await text(page, "OAD008");
    ok(W, "OAD008 with 503 ORG_NOT_READY on /spaces: the UI shows the no-organisation copy (recorded as the base behaviour, not an acceptance of it)", /don't belong to an organisation yet/.test(t));
    noErrors(W, errs); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width: W, api: orgApi({ state: "none" }) });
    await org(page, "OAD008"); ok(W, "OAD008 with no Spaces: 'You don't belong to an organisation yet'", /don't belong to an organisation yet/.test(await text(page, "OAD008")));
    noErrors(W, errs); await ctx.close(); }
  { const seen = []; const { ctx, page, errs, writes } = await open({ width: W, api: orgApi({ state: "notmember", seen }) });
    await org(page, "OAD008"); const t = await text(page, "OAD008");
    ok(W, "OAD008 not a member (403 NOT_A_MEMBER on the read): shown as 'Your role here doesn't include organisation settings', no retry loop", /doesn't include organisation settings/.test(t) && seen.filter((s) => s.path.endsWith("/ops/settings")).length === 1);
    ok(W, "not-a-member read sends no write", writes.length === 0); noErrors(W, errs); await ctx.close(); }

  // ---- OAD008 / ORG014 view-only vs edit (ORG-02): viewer, manager, neither
  { const seen = []; const { ctx, page, errs, writes } = await open({ width: W, api: orgApi({ seen, caps: VIEWER, data: withEdit(VIEWER) }) });
    await org(page, "OAD008"); const t = await text(page, "OAD008");
    ok(W, "OAD008 viewer (structure.view only): settings rows render (city Warangal) with 'Only roles that manage the organisation structure can edit' and no Edit form", /Warangal/.test(t) && /Only roles that manage the organisation structure/.test(t) && !/Edit details/.test(t));
    ok(W, "OAD008 shows the Proposal pill and footer (pending visual acceptance, not approved)", /Proposal/.test(t) && /awaiting final visual acceptance/.test(t));
    await noHScroll(page, W, "OAD008"); await shot(page, W, "OAD008-viewer");
    await org(page, "ORG014"); const s = await text(page, "ORG014");
    ok(W, "ORG014 viewer: catalogue lists Haircut (SV1) active and 'Old service' archived, list-price honesty note present", /Haircut \(SV1\)/.test(s) && /Archived/.test(s) && /list price is a reference only/.test(s));
    await link(page, "ORG014", "Archive").click(); await page.waitForTimeout(500);
    ok(W, "ORG014 viewer pressing Archive: server 403 NOT_ALLOWED shown in words ('Your role cannot do this.'), one refused write, nothing marked done", /Your role cannot do this/.test(await text(page, "ORG014")) && writes.filter((x) => x.endsWith("/ops/services/update")).length === 1);
    const h = headerReport(seen, A);
    ok(W, "every Space-scoped call carried X-HOWDI-Space = ORG-AAA111; /spaces carried none", h.scopedOk && h.acctOk, [...h.scopedBad, ...h.acctBad].join(","));
    noErrors(W, errs); await ctx.close(); }
  { const { ctx, page, errs, writes } = await open({ width: W, api: orgApi({ caps: MANAGER, data: withEdit(MANAGER) }) });
    await org(page, "OAD008"); const t = await text(page, "OAD008");
    ok(W, "OAD008 manager (structure.manage): 'Edit details' form present; name/type change note; reading sends no write", /Edit details/.test(t) && /changed through HOWDI support/.test(t) && writes.length === 0);
    await org(page, "ORG014"); ok(W, "ORG014 manager: 'Add a service' form present; reading sends no write", /Add a service/.test(await text(page, "ORG014")) && writes.length === 0);
    await shot(page, W, "ORG014-manager"); noErrors(W, errs); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width: W, api: orgApi({ caps: ["self.work"] }) });
    await org(page, "OAD008"); ok(W, "OAD008 neither capability: 403 → 'Your role here doesn't include organisation settings'", /doesn't include organisation settings/.test(await text(page, "OAD008")));
    await org(page, "ORG014"); ok(W, "ORG014 neither capability: 403 → 'Your role here doesn't include the service catalogue'", /doesn't include the service catalogue/.test(await text(page, "ORG014")));
    noErrors(W, errs); await ctx.close(); }

  // ---- EMP008 Expense claim: self vs HR boundary, records only (ORG-01)
  { const { ctx, page, errs, writes } = await open({ width: W, api: orgApi({ caps: ["self.work"], data }) });
    await org(page, "EMP008"); const t = await text(page, "EMP008");
    ok(W, "EMP008 self.work: shield 'A claim is a record only' (no reimbursement), 'My claims' lists EX1 ₹450 travel, claim form present", /record only/.test(t) && /does not reimburse or pay/.test(t) && /₹450/.test(t) && /Record an expense claim/.test(t));
    ok(W, "EMP008 self.work: 'Claims waiting for review' is hidden when /ops/expenses is refused (403) and nothing is written", !/Claims waiting for review/.test(t) && writes.length === 0);
    await noHScroll(page, W, "EMP008"); await shot(page, W, "EMP008-self"); noErrors(W, errs); await ctx.close(); }
  { const { ctx, page, errs, writes } = await open({ width: W, api: orgApi({ caps: ["self.work", "hr.manage"], data }) });
    await org(page, "EMP008"); const t = await text(page, "EMP008");
    ok(W, "EMP008 hr.manage: 'Claims waiting for review' shows @ravi ₹1,200 supplies", /Claims waiting for review/.test(t) && /@ravi/.test(t) && /₹1,200/.test(t));
    await link(page, "EMP008", "Approve").click(); await page.waitForTimeout(500);
    ok(W, "EMP008 Approve posts /ops/expenses/decide {code, decision:approve} and renders 'Approved (record only).'", writes.filter((x) => x.endsWith("/ops/expenses/decide")).length === 1 && /Approved \(record only\)/.test(await text(page, "EMP008")));
    noErrors(W, errs); await ctx.close(); }

  // ---- STR009 labels, STRPO1 purchase orders (viewer vs manager)
  { const { ctx, page, errs, writes } = await open({ width: W, api: orgApi({ caps: VIEWER, data }) });
    await org(page, "STR009"); const t = await text(page, "STR009");
    ok(W, "STR009 viewer: two labels render from the server (Tea 250 g, Rice 5 kg) with a barcode image each; 'Nothing is changed on the item'", /Tea 250 g/.test(t) && /Rice 5 kg/.test(t) && (await page.locator('[data-testid="STR009"] svg[role="img"]').count()) === 2 && /Nothing is changed on the item/.test(t));
    await org(page, "STRPO1"); const p = await text(page, "STRPO1");
    ok(W, "STRPO1 viewer: PO1 Draft and PO2 Ordered listed with received/ordered counts; no-payment shield note", /PO1 · Draft/.test(p) && /PO2 · Ordered/.test(p) && /5 of 10 received/.test(p) && /No supplier payment or invoice is created/.test(p));
    await page.locator('[data-testid="STRPO1"]').getByText("PO1 · Draft").first().click(); await page.waitForTimeout(600);
    await link(page, "STRPO1", "Mark as ordered").click(); await page.waitForTimeout(500);
    ok(W, "STRPO1 viewer pressing 'Mark as ordered': refused 403 in words, one refused write", /Your role cannot do this/.test(await text(page, "STRPO1")) && writes.filter((x) => x.endsWith("/ops/po/place")).length === 1);
    await noHScroll(page, W, "STRPO1"); await shot(page, W, "STRPO1-viewer"); noErrors(W, errs); await ctx.close(); }

  // ---- GRORET1 returns (gro.view read; gro.manage decide), HOTHK1 housekeeping COR-2 cases, HOTRS1 room service
  { const { ctx, page, errs, writes } = await open({ width: W, api: orgApi({ caps: VIEWER, data }) });
    await org(page, "GRORET1"); const t = await text(page, "GRORET1");
    ok(W, "GRORET1 viewer: Waiting/Approved/Received/Rejected chips, RT1 for order GO-55 (damaged, 2 units), 'No refund is ever issued here'", /Waiting/.test(t) && /Rejected/.test(t) && /RT1 · order GO-55/.test(t) && /No refund is ever issued here/.test(t));
    await page.locator('[data-testid="GRORET1"]').getByText("RT1 · order GO-55").first().click(); await page.waitForTimeout(600);
    ok(W, "GRORET1 detail opens: RT1 · Requested, Rice 5 kg asked 2, Approve/Reject links (exact 'Approve', not the 'Approved' chip)", /RT1 · Requested/.test(await text(page, "GRORET1")) && /Rice 5 kg/.test(await text(page, "GRORET1")) && (await link(page, "GRORET1", "Approve", true).count()) === 1);
    await link(page, "GRORET1", "Approve", true).click(); await page.waitForTimeout(500);
    ok(W, "GRORET1 viewer pressing Approve: 403 shown in words; reading sent no write before that", /Your role cannot do this/.test(await text(page, "GRORET1")) && writes.length === 1);
    await org(page, "HOTHK1"); const k = await text(page, "HOTHK1");
    ok(W, "HOTHK1 viewer (hot.view): Room 204 urgent clean and Room 301 inspect listed; 'Tasks never change a room's reservation status'", /Room 204 · Clean · urgent/.test(k) && /Room 301 · Inspect/.test(k) && /never change a room's reservation status/.test(k));
    await link(page, "HOTHK1", "Cancel").click(); await page.waitForTimeout(500);
    ok(W, "HOTHK1 viewer pressing Cancel: 403 NOT_ALLOWED shown", /Your role cannot do this/.test(await text(page, "HOTHK1")));
    noErrors(W, errs); await ctx.close(); }
  { const { ctx, page, errs, writes } = await open({ width: W, api: orgApi({ caps: FRONT, data }) });
    await org(page, "HOTHK1"); await link(page, "HOTHK1", "Start").click(); await page.waitForTimeout(500);
    ok(W, "HOTHK1 front-only (hot.front): Start succeeds ('Started.')", /Started\./.test(await text(page, "HOTHK1")) && writes.filter((x) => x.endsWith("/housekeeping/start")).length === 1);
    await link(page, "HOTHK1", "Cancel").click(); await page.waitForTimeout(500);
    ok(W, "HOTHK1 front-only pressing Cancel: refused 403 (cancel needs hot.manage, COR-2), shown in words", /Your role cannot do this/.test(await text(page, "HOTHK1")) && writes.filter((x) => x.endsWith("/housekeeping/cancel")).length === 1);
    noErrors(W, errs); await ctx.close(); }
  { const { ctx, page, errs, writes } = await open({ width: W, api: orgApi({ caps: HOUSEKEEP, data }) });
    await org(page, "HOTHK1"); await link(page, "HOTHK1", "Done").click(); await page.waitForTimeout(500);
    ok(W, "HOTHK1 housekeep-only (hot.housekeep): Done succeeds", /Done\./.test(await text(page, "HOTHK1")) && writes.filter((x) => x.endsWith("/housekeeping/done")).length === 1);
    await link(page, "HOTHK1", "Cancel").click(); await page.waitForTimeout(500);
    ok(W, "HOTHK1 housekeep-only pressing Cancel: refused 403 (COR-2)", /Your role cannot do this/.test(await text(page, "HOTHK1")));
    noErrors(W, errs); await ctx.close(); }
  { const { ctx, page, errs, writes } = await open({ width: W, api: orgApi({ caps: MANAGER, data }) });
    await org(page, "HOTHK1"); await link(page, "HOTHK1", "Cancel").click(); await page.waitForTimeout(500);
    ok(W, "HOTHK1 manager (hot.manage): Cancel succeeds ('Cancelled.') with POST /hospitality/housekeeping/cancel {code}", /Cancelled\./.test(await text(page, "HOTHK1")) && writes.filter((x) => x.endsWith("/housekeeping/cancel")).length === 1);
    ok(W, "HOTHK1 manager: 'Add a task' and 'Assign a task to a staff member' forms present", /Add a task/.test(await text(page, "HOTHK1")) && /Assign a task to a staff member/.test(await text(page, "HOTHK1")));
    await shot(page, W, "HOTHK1-manager");
    await org(page, "HOTRS1"); const r = await text(page, "HOTRS1");
    ok(W, "HOTRS1: only room-service orders in flight are listed (RS1 Ready; dine-in RS2 hidden), 'Send to kitchen' disabled until filled, 'No payment is taken'", /RS1 · Ready/.test(r) && !/RS2/.test(r) && (await link(page, "HOTRS1", "Send to kitchen").isDisabled()) && /No payment is taken/.test(r));
    await noHScroll(page, W, "HOTRS1"); noErrors(W, errs); await ctx.close(); }

  // ---- §3.2 case 3: account switch in the SAME browser context (A → B) re-reads Spaces and leaves nothing of A behind
  { let who = "A"; const seen = []; const { ctx, page, errs } = await open({ width: W, api: orgApi({ seen, spaces: spacesFor, who: () => who, data: withEdit(MANAGER) }) });
    await org(page, "OAD008"); const tA = await text(page, "OAD008");
    who = "B"; await switchAccount(page, USER_B); await org(page, "OAD008"); const tB = await text(page, "OAD008");
    const afterSwitch = seen.filter((s) => s.who === "B");
    ok(W, "account switch A→B in one context: A saw Sample Stores/Warangal; B sees Sample Residency/Khammam and nothing of A", /Sample Stores/.test(tA) && /Warangal/.test(tA) && /Sample Residency/.test(tB) && /Khammam/.test(tB) && !/Sample Stores|Warangal/.test(tB));
    ok(W, "after the switch every Space-scoped call carries B's code and /spaces was re-fetched", afterSwitch.some((s) => s.path.endsWith("/spaces")) && afterSwitch.filter((s) => !s.path.endsWith("/spaces")).every((s) => s.header === B));
    noErrors(W, errs); await ctx.close(); }

  // ---- §3.2 case 4: stale response — A's settings read is held back and resolves after the user switches to B
  { const seen = []; const { ctx, page, errs } = await open({ width: W, api: orgApi({ seen, spaces: [SPACE_A, SPACE_B], delay: { "/ops/settings": 0 }, data: withEdit(MANAGER) }) });
    await org(page, "OAD008");
    ok(W, "two Spaces: picker chips for both and 'Choose an organisation above.' until one is chosen", (await page.locator('[data-testid="OAD008"] .zh-chips button').count()) === 2 && /Choose an organisation above/.test(await text(page, "OAD008")));
    // hold A's read for 1.5 s, switch to B at once, then wait for both to have resolved
    await page.route(/\/api\/v8\/org\/ops\/settings/, async (route) => { const h = route.request().headers()["x-howdi-space"]; if (h === A) await new Promise((r) => setTimeout(r, 1500)); return route.fallback(); });
    await pickSpace(page, "Sample Stores"); await page.waitForTimeout(150); await pickSpace(page, "Sample Residency"); await page.waitForTimeout(2500);
    const t = await text(page, "OAD008");
    ok(W, "stale response discarded: after switching to Sample Residency the late Sample Stores answer (Warangal) is not rendered; Khammam is", /Khammam/.test(t) && !/Warangal/.test(t));
    noErrors(W, errs); await ctx.close(); }
}

await finish();
