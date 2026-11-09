// Q-012 Organisation verification, Priority 2 — Sales (CRM) against a synthetic, capability-aware API (BROWSER-MOCK).
// Rows: CRM001 Sales workspace · CRM002 Lead capture · CRM003 Lead import · CRM004 Lead assignment · CRM005 Lead pipeline · CRM006 Customer profile ·
// CRM007 Call activity · CRM008 Visit planning · CRM009 Product demonstration · CRM010 Quotation creation · CRM011 Sales order · CRM012 Follow-up scheduler ·
// CRM013 Territory dashboard · CRM014 Sales targets · CRM016 Sales reporting.
// Plan of record: docs/handover/q012-b2-correction/HOWDI-ORG-VERIFICATION-PLAN-CORRECTED-20261108.md. Three synthetic roles: viewer (crm.view),
// seller (crm.sell), manager (crm.view + crm.manage). Honesty rows: no payment, refund or commission control exists — asserted absent.
// Mocked-API evidence only; not acceptance against the real backend, RLS or HTTP layer; no visual comparison with an approved frame.
//   npm run build && PLAYWRIGHT=<playwright>/index.mjs WIDTHS=<w> DIST=<dist> SHOTS=<dir> node apps/customer/tests/zen-org-sales.browser.mjs
import { WIDTHS, open, text, shot, ok, noErrors, noHScroll, json, err, finish } from "./zen-journey.harness.mjs";
import { SPACE_A, SPACE_B, USER_B, orgApi, headerReport, switchAccount, pickSpace, openScreen, scr, fld, formOf, row, press, fill } from "./zen-org.harness.mjs";

const A = SPACE_A.code, B = SPACE_B.code;
const DA = {
  "/crm/report": { item: { stages: [{ stage: "new", n: 2 }, { stage: "won", n: 1 }], by_seller: [{ assigned_handle: "@ravi", leads: 2, won: 1 }], followups_open: { n: 2, overdue: 1 }, quotes: [{ n: 1, status: "draft" }, { n: 1, status: "accepted" }], orders: { n: 1, total_paise: 450000 }, activities_30d: [{ n: 3, kind: "call" }] } },
  "/crm/followups": { rows: [{ code: "F1", name: "Kiran Traders", kind: "call", due_on: "2026-11-10", note: "Price list", overdue: true, assigned_handle: "@ravi" }, { code: "F2", name: "Meena Mart", kind: "visit", due_on: "2026-11-12" }] },
  "/crm/leads": { rows: [{ code: "L1", name: "Kiran Traders", stage: "new", assigned_handle: "@ravi" }, { code: "L2", name: "Meena Mart", stage: "proposal", assigned_handle: null }] },
  "/crm/lead": { item: { name: "Kiran Traders", stage: "new", assigned_handle: "@ravi", activities: [{ kind: "call", happened_on: "2026-11-05", summary: "Asked for a price list" }] } },
  "/crm/customers": { rows: [{ code: "C1", name: "Kiran Traders", phone: "9000000001" }] },
  "/crm/quotes": { rows: [{ code: "Q1", name: "Kiran Traders", status: "draft", total_paise: 120000 }, { code: "Q2", name: "Meena Mart", status: "accepted", total_paise: 450000 }] },
  "/crm/orders": { rows: [{ code: "SO1", name: "Meena Mart", status: "confirmed", total_paise: 450000, quote: "Q2" }] },
  "/crm2/territories": { rows: [{ code: "T1", name: "North", status: "active", sellers: 1, sellers_list: [{ seller_handle: "@ravi" }], leads: 2, won: 1 }] },
  "/crm2/territory-report": { rows: [{ territory: "T1", name: "North", leads: 2, open: 1, won: 1, unassigned: 0, orders_paise: 450000 }] },
  "/crm2/targets": { rows: [{ code: "TG1", seller_handle: "@ravi", metric: "leads_won", actual: 1, goal: 4, percent: 25, from: "2026-11-01", to: "2026-11-30", status: "active" }] },
};
const DB = { "/crm/leads": { rows: [{ code: "L9", name: "Lakshmi Foods", stage: "qualified", assigned_handle: "@bala" }] } };
const mk = (posts = []) => ({ rel, method, body, space }) => {
  if (method === "GET") return json((space === B ? DB : DA)[rel] || { rows: [] });
  posts.push({ rel, body });
  if (rel === "/crm/quotes") return json({ item: { code: "Q3", total_paise: 80000 } }, 201);
  if (rel === "/crm/leads/import") return json({ item: { added: 2, skipped: [{ row: 3, why: "Check the name." }] } }, 201);
  if (rel === "/crm2/targets" && !["orders_paise", "leads_won", "activities"].includes(body?.metric)) return err(400, "INVALID_INPUT", "Choose what the target measures.");
  return json({ item: { ok: true } }, 201);
};
const VIEW = ["crm.view"], SELL = ["crm.sell"], MANAGE = ["crm.view", "crm.manage"];
const PAY_WORDS = /\b(pay now|collect payment|refund|commission payout|checkout|settle)\b/i;
const org = openScreen;
const buttons = async (page, id) => (await scr(page, id).locator("button").allInnerTexts()).join(" | ");
const refused = (t) => /Your role cannot do this/.test(t);
const n = (writes, tail) => writes.filter((x) => x.endsWith(tail)).length;

for (const W of WIDTHS) {
  // ---- viewer (crm.view): every read; every write refused in words
  { const seen = []; const { ctx, page, errs, writes } = await open({ width: W, api: orgApi({ seen, caps: VIEW, data: mk() }) });
    await org(page, "CRM001"); let t = await text(page, "CRM001");
    ok(W, "CRM001 crm.view: follow-ups due (Kiran Traders · Call, 2026-11-10 · Price list, Overdue), Pipeline New 2 / Won 1, 12 'Open' links", /Kiran Traders · Call/.test(t) && /2026-11-10 · Price list/.test(t) && /Overdue/.test(t) && /Pipeline/.test(t) && /Won/.test(t) && (await scr(page, "CRM001").locator("button.zk-row").count()) === 12);
    await noHScroll(page, W, "CRM001"); await shot(page, W, "CRM001-viewer");
    await org(page, "CRM016"); t = await text(page, "CRM016");
    ok(W, "CRM016 report: by seller '@ravi 2 leads · 1 won', open follow-ups '2 (1 overdue)', quotations '1 draft · 1 accepted', confirmed orders '1 · ₹4,500', activity '3 call'", /@ravi/.test(t) && /2 leads · 1 won/.test(t) && /2 \(1 overdue\)/.test(t) && /1 draft · 1 accepted/.test(t) && /1 · ₹4,500/.test(t) && /3 call/.test(t));
    ok(W, "CRM016 honesty: no pay/refund/commission control among the buttons", !PAY_WORDS.test(await buttons(page, "CRM016")));
    await noHScroll(page, W, "CRM016"); await shot(page, W, "CRM016-viewer");
    await org(page, "CRM005"); t = await text(page, "CRM005");
    ok(W, "CRM005 pipeline: 'Kiran Traders · L1' New · @ravi with Contacted/Qualified; 'Meena Mart · L2' Proposal with Qualified/Won", /Kiran Traders · L1/.test(t) && /New · @ravi/.test(t) && /Meena Mart · L2/.test(t) && (await row(page, "CRM005", "L1").getByRole("button").count()) === 2 && (await row(page, "CRM005", "L2").getByRole("button", { name: "Won", exact: true }).count()) === 1);
    await press(row(page, "CRM005", "L1"), "Contacted");
    ok(W, "CRM005 crm.view pressing 'Contacted': 403 NOT_ALLOWED in words, one refused write", refused(await text(page, "CRM005")) && n(writes, "/crm/leads/stage") === 1);
    await noHScroll(page, W, "CRM005");
    await org(page, "CRM010"); t = await text(page, "CRM010");
    ok(W, "CRM010 quotations: 'Q1 · Kiran Traders' Draft · ₹1,200 with 'Sent'; Q2 Accepted · ₹4,500; note 'No payment is collected here…'", /Q1 · Kiran Traders/.test(t) && /Draft · ₹1,200/.test(t) && /Accepted · ₹4,500/.test(t) && /No payment is collected here and no refund or commission is created/.test(t));
    await press(row(page, "CRM010", "Q1"), "Sent");
    ok(W, "CRM010 crm.view pressing 'Sent': refused in words, one refused write; no pay control among the buttons", refused(await text(page, "CRM010")) && n(writes, "/crm/quotes/status") === 1 && !PAY_WORDS.test(await buttons(page, "CRM010")));
    await org(page, "CRM011"); t = await text(page, "CRM011");
    ok(W, "CRM011: accepted quotation Q2 ₹4,500 with 'Confirm order'; sales order 'SO1 · Meena Mart' Confirmed · ₹4,500 · from Q2", /Q2 · Meena Mart/.test(t) && /SO1 · Meena Mart/.test(t) && /Confirmed · ₹4,500 · from Q2/.test(t));
    await press(scr(page, "CRM011"), "Confirm order");
    ok(W, "CRM011 crm.view pressing 'Confirm order': refused in words (crm.manage needed), one refused write", refused(await text(page, "CRM011")) && n(writes, "/crm/orders") === 1);
    await noHScroll(page, W, "CRM011");
    await org(page, "CRM006"); t = await text(page, "CRM006");
    ok(W, "CRM006 customers: Kiran Traders 'C1 · 9000000001'; shield 'your organisation's own records … aren't linked to anyone's HOWDI account'", /Kiran Traders/.test(t) && /C1 · 9000000001/.test(t) && /aren't linked to anyone's HOWDI account/.test(t));
    await org(page, "CRM013"); t = await text(page, "CRM013");
    ok(W, "CRM013 territories: 'North (T1)' Active · 1 sellers (@ravi) · 2 leads · 1 won; by territory '2 leads · 1 open · 1 won · 0 unassigned · ₹4,500 confirmed orders'", /North \(T1\)/.test(t) && /Active · 1 sellers \(@ravi\) · 2 leads · 1 won/.test(t) && /2 leads · 1 open · 1 won · 0 unassigned · ₹4,500 confirmed orders/.test(t));
    await press(row(page, "CRM013", "T1"), "Close");
    ok(W, "CRM013 crm.view pressing 'Close': refused in words, one refused write", refused(await text(page, "CRM013")) && n(writes, "/crm2/territories/close") === 1);
    await noHScroll(page, W, "CRM013"); await shot(page, W, "CRM013-viewer");
    await org(page, "CRM014"); t = await text(page, "CRM014");
    ok(W, "CRM014 targets: '@ravi · Leads won' 1 of 4 (25%) · 2026-11-01 → 2026-11-30; shield 'Commissions and incentives are not available and nothing is paid out'", /@ravi · Leads won/.test(t) && /1 of 4 \(25%\) · 2026-11-01 → 2026-11-30/.test(t) && /Commissions and incentives are not available and nothing is paid out/.test(t));
    await press(row(page, "CRM014", "@ravi"), "Cancel");
    ok(W, "CRM014 crm.view pressing 'Cancel': refused in words, one refused write", refused(await text(page, "CRM014")) && n(writes, "/crm2/targets/cancel") === 1);
    await noHScroll(page, W, "CRM014");
    const h = headerReport(seen, A);
    ok(W, "every Space-scoped call carried X-HOWDI-Space = ORG-AAA111; /spaces carried none", h.scopedOk && h.acctOk, [...h.scopedBad, ...h.acctBad].join(","));
    noErrors(W, errs); await ctx.close(); }

  // ---- seller (crm.sell): own-work writes pass; manager-only reads and writes are refused
  { const posts = []; const { ctx, page, errs, writes } = await open({ width: W, api: orgApi({ caps: SELL, data: mk(posts) }) });
    await org(page, "CRM001"); let t = await text(page, "CRM001");
    ok(W, "CRM001 crm.sell: follow-ups are shown; the Pipeline card is absent because /crm/report is refused (no stage counts rendered)", /Kiran Traders · Call/.test(t) && !/\bWon\b/.test(t));
    await org(page, "CRM016"); ok(W, "CRM016 crm.sell: 403 → 'Your role here doesn't include the sales report'", /doesn't include the sales report/.test(await text(page, "CRM016")));
    await org(page, "CRM006"); ok(W, "CRM006 crm.sell: 403 → 'Your role here doesn't include customers'", /doesn't include customers/.test(await text(page, "CRM006")));
    await org(page, "CRM011"); t = await text(page, "CRM011");
    ok(W, "CRM011 crm.sell: quotations readable, sales orders 403 → 'doesn't include sales orders'", /Q2 · Meena Mart/.test(t) && /doesn't include sales orders/.test(t));
    await org(page, "CRM002"); let f = formOf(page, "CRM002", "Capture a lead");
    ok(W, "CRM002: 'Save' disabled until the name is typed", await f.getByRole("button", { name: "Save" }).isDisabled());
    await fill(f, [["Name", "Suresh Agencies"], ["Phone (optional)", "9000000002"]]); await press(f, "Save");
    ok(W, "CRM002 crm.sell: POST /crm/leads {name, phone} → 'Lead saved.'", /Lead saved\./.test(await text(page, "CRM002")) && posts.some((p) => p.rel === "/crm/leads" && p.body?.name === "Suresh Agencies" && p.body?.phone === "9000000002"));
    await noHScroll(page, W, "CRM002");
    await org(page, "CRM005"); await press(row(page, "CRM005", "L1"), "Contacted");
    ok(W, "CRM005 crm.sell 'Contacted': POST /crm/leads/stage {number:L1, stage:contacted} → 'Moved to contacted.'", /Moved to contacted\./.test(await text(page, "CRM005")) && posts.some((p) => p.rel === "/crm/leads/stage" && p.body?.number === "L1" && p.body?.stage === "contacted"));
    await org(page, "CRM007"); f = formOf(page, "CRM007", "Log a call"); await fill(f, [["Lead number", "L1"], ["What happened", "Called about the price list"]]); await press(f, "Save");
    ok(W, "CRM007 crm.sell: POST /crm/leads/activity {number:L1, kind:call} → 'Logged.'", /Logged\./.test(await text(page, "CRM007")) && posts.some((p) => p.rel === "/crm/leads/activity" && p.body?.kind === "call" && p.body?.number === "L1"));
    f = formOf(page, "CRM007", "Show history"); await fld(f, "Lead number").fill("l1"); await press(f, "Show history", 700); t = await text(page, "CRM007");
    ok(W, "CRM007 history of L1 (number upper-cased): 'Kiran Traders · New' @ravi; Call · 2026-11-05 · Asked for a price list", /Kiran Traders · New/.test(t) && /2026-11-05 · Asked for a price list/.test(t));
    await noHScroll(page, W, "CRM007"); await shot(page, W, "CRM007-seller");
    await org(page, "CRM009"); f = formOf(page, "CRM009", "Log a demonstration"); await fill(f, [["Lead number", "L2"], ["What happened", "Showed the billing screen"]]); await press(f, "Save");
    ok(W, "CRM009 crm.sell: POST /crm/leads/activity {kind:demo} → 'Logged.'", /Logged\./.test(await text(page, "CRM009")) && posts.some((p) => p.rel === "/crm/leads/activity" && p.body?.kind === "demo"));
    await org(page, "CRM008"); t = await text(page, "CRM008");
    ok(W, "CRM008 visit planning: only visit follow-ups (Meena Mart · Visit); the call follow-up is filtered out; no 'Type' chooser in the form", /Meena Mart · Visit/.test(t) && !/Kiran Traders/.test(t) && (await fld(scr(page, "CRM008"), "Type").count()) === 0);
    await press(row(page, "CRM008", "Meena Mart"), "Done");
    ok(W, "CRM008 crm.sell 'Done': POST /crm/followups/close {code:F2} → 'Marked done.'", /Marked done\./.test(await text(page, "CRM008")) && posts.some((p) => p.rel === "/crm/followups/close" && p.body?.code === "F2" && !p.body?.cancel));
    await org(page, "CRM012"); t = await text(page, "CRM012");
    ok(W, "CRM012 scheduler: both follow-ups with Done/Cancel, Overdue pill on Kiran Traders, 'Schedule one' form with a Type chooser", /Kiran Traders · Call/.test(t) && /Meena Mart · Visit/.test(t) && /Overdue/.test(t) && (await fld(scr(page, "CRM012"), "Type").count()) === 1);
    f = formOf(page, "CRM012", "Schedule one"); await fill(f, [["Lead number", "L1"], ["Due on", "2026-11-20"]]); await press(f, "Save");
    ok(W, "CRM012 crm.sell: POST /crm/followups {number:L1, due_on:2026-11-20, kind:call (default)} → 'Scheduled.'", /Scheduled\./.test(await text(page, "CRM012")) && posts.some((p) => p.rel === "/crm/followups" && p.body?.due_on === "2026-11-20" && p.body?.kind === "call"));
    await noHScroll(page, W, "CRM012");
    await org(page, "CRM010"); const q = scr(page, "CRM010");
    await fld(q, "Lead number").fill("L1"); await fld(q, "Items, one per line: SKU quantity").fill("WIDGET"); await press(q, "Create");
    ok(W, "CRM010 malformed line 'WIDGET': 'Write each line as SKU quantity, e.g. WIDGET 4.' and no request is sent", /Write each line as SKU quantity, e\.g\. WIDGET 4\./.test(await text(page, "CRM010")) && n(writes, "/crm/quotes") === 0);
    await fld(q, "Items, one per line: SKU quantity").fill("WIDGET 4"); await press(q, "Create");
    ok(W, "CRM010 crm.sell: POST /crm/quotes {number:L1, lines:[{sku:WIDGET, qty:4}]} → 'Quotation Q3 drafted, ₹800 at today's catalogue prices.'", /Quotation Q3 drafted, ₹800 at today's catalogue prices\./.test(await text(page, "CRM010")) && posts.some((p) => p.rel === "/crm/quotes" && p.body?.lines?.[0]?.sku === "WIDGET" && p.body?.lines?.[0]?.qty === 4));
    await noHScroll(page, W, "CRM010"); await shot(page, W, "CRM010-seller");
    await org(page, "CRM003"); await scr(page, "CRM003").locator("textarea").fill("Ravi Stores, 9000000003"); await press(scr(page, "CRM003"), "Import");
    ok(W, "CRM003 crm.sell 'Import': refused in words (crm.manage needed), one refused write", refused(await text(page, "CRM003")) && n(writes, "/crm/leads/import") === 1);
    await org(page, "CRM004"); f = formOf(page, "CRM004", "Assign a lead"); await fill(f, [["Lead number", "L2"], ["Member's @handle", "@ravi"]]); await press(f, "Save");
    ok(W, "CRM004 crm.sell 'Assign a lead': refused in words (crm.manage needed), one refused write", refused(await text(page, "CRM004")) && n(writes, "/crm/leads/assign") === 1);
    await org(page, "CRM013"); t = await text(page, "CRM013");
    ok(W, "CRM013 crm.sell: territories readable; the territory report 403 → 'doesn't include the territory report'", /North \(T1\)/.test(t) && /doesn't include the territory report/.test(t));
    noErrors(W, errs); await ctx.close(); }

  // ---- manager (crm.view + crm.manage)
  { const posts = []; const { ctx, page, errs } = await open({ width: W, api: orgApi({ caps: MANAGE, data: mk(posts) }) });
    await org(page, "CRM003"); await scr(page, "CRM003").locator("textarea").fill("Ravi Stores, 9000000003\nGita Mart\n,"); await press(scr(page, "CRM003"), "Import"); let t = await text(page, "CRM003");
    ok(W, "CRM003 crm.manage: POST /crm/leads/import {rows:[3], source:import} → '2 added, 1 skipped (row 3: Check the name.).'; 'File upload isn't built yet.'", /2 added, 1 skipped \(row 3: Check the name\.\)\./.test(t) && /File upload isn't built yet/.test(t) && posts.some((p) => p.rel === "/crm/leads/import" && p.body?.rows?.length === 3 && p.body?.rows?.[0]?.phone === "9000000003" && p.body?.source === "import"));
    await noHScroll(page, W, "CRM003");
    await org(page, "CRM004"); t = await text(page, "CRM004");
    ok(W, "CRM004: leads listed with the assignee, 'Meena Mart · L2' Proposal · Unassigned", /Meena Mart · L2/.test(t) && /Proposal · Unassigned/.test(t));
    let f = formOf(page, "CRM004", "Assign a lead"); await fill(f, [["Lead number", "L2"], ["Member's @handle", "@ravi"]]); await press(f, "Save");
    ok(W, "CRM004 crm.manage: POST /crm/leads/assign {number:L2, handle:@ravi} → 'Lead assigned.'", /Lead assigned\./.test(await text(page, "CRM004")) && posts.some((p) => p.rel === "/crm/leads/assign" && p.body?.number === "L2" && p.body?.handle === "@ravi"));
    await noHScroll(page, W, "CRM004"); await shot(page, W, "CRM004-manager");
    await org(page, "CRM005"); f = formOf(page, "CRM005", "Mark a lead lost"); await fill(f, [["Lead number", "L2"], ["Reason", "Chose another supplier"]]); await press(f, "Save");
    ok(W, "CRM005 crm.manage 'Mark a lead lost': POST /crm/leads/stage {stage:lost, reason} → 'Lead marked lost.'", /Lead marked lost\./.test(await text(page, "CRM005")) && posts.some((p) => p.rel === "/crm/leads/stage" && p.body?.stage === "lost" && p.body?.reason === "Chose another supplier"));
    await org(page, "CRM006"); f = formOf(page, "CRM006", "Turn a lead into a customer"); await fill(f, [["Lead number", "L1"]]); await press(f, "Save");
    ok(W, "CRM006 crm.manage: POST /crm/leads/convert {number:L1} → 'Customer record linked.'", /Customer record linked\./.test(await text(page, "CRM006")) && posts.some((p) => p.rel === "/crm/leads/convert" && p.body?.number === "L1"));
    await noHScroll(page, W, "CRM006");
    await org(page, "CRM011"); await press(scr(page, "CRM011"), "Confirm order");
    ok(W, "CRM011 crm.manage 'Confirm order': POST /crm/orders {code:Q2} → 'Sales order confirmed.'", /Sales order confirmed\./.test(await text(page, "CRM011")) && posts.some((p) => p.rel === "/crm/orders" && p.body?.code === "Q2"));
    await press(row(page, "CRM011", "SO1"), "Cancel");
    ok(W, "CRM011 crm.manage 'Cancel' on SO1: POST /crm/orders/cancel {code:SO1} → 'Order cancelled.'", /Order cancelled\./.test(await text(page, "CRM011")) && posts.some((p) => p.rel === "/crm/orders/cancel" && p.body?.code === "SO1"));
    await shot(page, W, "CRM011-manager");
    await org(page, "CRM013"); f = formOf(page, "CRM013", "Add a territory"); await fill(f, [["Name", "South"]]); await press(f, "Save");
    ok(W, "CRM013 crm.manage: POST /crm2/territories {name:South} → 'Territory added.'", /Territory added\./.test(await text(page, "CRM013")) && posts.some((p) => p.rel === "/crm2/territories" && p.body?.name === "South"));
    f = formOf(page, "CRM013", "Put a lead in a territory"); await fill(f, [["Lead number", "l2"], ["Territory code", "t1"]]); await press(f, "Save");
    ok(W, "CRM013 crm.manage route a lead: POST /crm2/territories/route {number:L2, territory:T1} (upper-cased) → 'Lead routed.'", /Lead routed\./.test(await text(page, "CRM013")) && posts.some((p) => p.rel === "/crm2/territories/route" && p.body?.number === "L2" && p.body?.territory === "T1"));
    await org(page, "CRM014"); f = formOf(page, "CRM014", "Set a target"); await fill(f, [["Seller @handle", "@ravi"], ["Goal (₹ for order value, else a count)", "5"], ["From", "2026-12-01"], ["To", "2026-12-31"]]); await press(f, "Save");
    const first = posts.filter((p) => p.rel === "/crm2/targets")[0];
    ok(W, "OBS-ORG-02 CRM014 'Set a target' with the Measure chooser left on its shown default: the request carries no metric and the base rule answers 400 'Choose what the target measures.' (recorded base behaviour, not an acceptance of it)", first && first.body?.metric === undefined && /Choose what the target measures/.test(await text(page, "CRM014")), JSON.stringify(first?.body || {}));
    await shot(page, W, "CRM014-default-measure");
    await fill(f, [["Measure", "leads_won"]]); await press(f, "Save");
    ok(W, "CRM014 crm.manage after choosing 'Leads won': POST /crm2/targets {handle:@ravi, metric:leads_won, goal:5, from, to} → 'Target set.'", /Target set\./.test(await text(page, "CRM014")) && posts.some((p) => p.rel === "/crm2/targets" && p.body?.metric === "leads_won" && p.body?.goal === 5 && p.body?.from === "2026-12-01"));
    await noHScroll(page, W, "CRM014");
    noErrors(W, errs); await ctx.close(); }

  // ---- no CRM capability; not a member; organisation service not ready
  { const { ctx, page, errs } = await open({ width: W, api: orgApi({ caps: ["web.view"], data: mk() }) });
    await org(page, "CRM005"); ok(W, "CRM005 without any crm capability: 403 → 'Your role here doesn't include the pipeline'", /doesn't include the pipeline/.test(await text(page, "CRM005")));
    await org(page, "CRM014"); ok(W, "CRM014 without any crm capability: 403 → 'Your role here doesn't include targets'", /doesn't include targets/.test(await text(page, "CRM014")));
    noErrors(W, errs); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width: W, api: orgApi({ state: "notmember", data: mk() }) });
    await org(page, "CRM005"); const t = await text(page, "CRM005");
    ok(W, "CRM005 when the server answers 403 NOT_A_MEMBER: no lead of the Space is rendered (the screen shows the role-refusal copy)", !/Kiran Traders|Meena Mart/.test(t) && /doesn't include the pipeline/.test(t));
    noErrors(W, errs); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width: W, api: orgApi({ state: "unavailable", data: mk() }) });
    await org(page, "CRM001"); const t = await text(page, "CRM001");
    ok(W, "CRM001 with 503 ORG_NOT_READY on /spaces: no sales data is rendered; the UI shows the no-organisation copy (OBS-ORG-01, recorded base behaviour)", !/Kiran Traders/.test(t) && /don't belong to an organisation yet/.test(t));
    noErrors(W, errs); await ctx.close(); }

  // ---- account switch in the SAME browser context, and a stale response after a Space switch
  { let who = "A"; const seen = []; const { ctx, page, errs } = await open({ width: W, api: orgApi({ seen, spaces: (w) => (w === "B" ? [SPACE_B] : [SPACE_A]), who: () => who, caps: MANAGE, data: mk() }) });
    await org(page, "CRM005"); const tA = await text(page, "CRM005");
    who = "B"; await switchAccount(page, USER_B); await org(page, "CRM005"); const tB = await text(page, "CRM005"); const after = seen.filter((s) => s.who === "B");
    ok(W, "account switch A→B in one context: A saw Kiran Traders/Meena Mart; B sees Lakshmi Foods (L9) and nothing of A", /Kiran Traders/.test(tA) && /Lakshmi Foods · L9/.test(tB) && !/Kiran Traders|Meena Mart/.test(tB));
    ok(W, "after the switch /spaces was re-fetched and every Space-scoped call carries B's code", after.some((s) => s.path.endsWith("/spaces")) && after.filter((s) => !s.path.endsWith("/spaces")).every((s) => s.header === B));
    noErrors(W, errs); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width: W, api: orgApi({ spaces: [SPACE_A, SPACE_B], caps: MANAGE, data: mk() }) });
    await org(page, "CRM005");
    ok(W, "two Spaces: picker chips for both and 'Choose an organisation above.' until one is chosen", (await scr(page, "CRM005").locator(".zh-chips button").count()) === 2 && /Choose an organisation above/.test(await text(page, "CRM005")));
    await page.route(/\/api\/v8\/org\/crm\/leads$/, async (route) => { if (route.request().headers()["x-howdi-space"] === A) await new Promise((r) => setTimeout(r, 1500)); return route.fallback(); });
    await pickSpace(page, "Sample Stores"); await page.waitForTimeout(150); await pickSpace(page, "Sample Residency"); await page.waitForTimeout(2500); const t = await text(page, "CRM005");
    ok(W, "stale response discarded: after switching to Sample Residency the late Sample Stores leads (Kiran Traders) are not rendered; Lakshmi Foods is", /Lakshmi Foods/.test(t) && !/Kiran Traders/.test(t));
    await shot(page, W, "CRM005-space-switch"); noErrors(W, errs); await ctx.close(); }
}

await finish();
