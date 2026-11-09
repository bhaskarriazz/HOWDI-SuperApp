// Q-012 Organisation verification, Priority 2 — Grocery against a synthetic, capability-aware API (BROWSER-MOCK).
// Rows: GRO002 Local store selection · GRO003 Grocery categories · GRO004 Weight and unit selection · GRO005 Fresh produce detail · GRO006 Repeat basket ·
// GRO007 Delivery slot · GRO008 Substitution preferences (place an order) · GRO009 Picking and packing · GRO010 Delivery or pickup confirmation.
// Plan of record: docs/handover/q012-b2-correction/HOWDI-ORG-VERIFICATION-PLAN-CORRECTED-20261108.md. Five synthetic roles, each with gro.view plus at most
// one of gro.manage / gro.order / gro.pick / gro.deliver. Honesty rows: no payment is taken, no courier is booked — asserted in words and by absent controls.
// Mocked-API evidence only; not acceptance against the real backend, RLS or HTTP layer; no visual comparison with an approved frame.
//   npm run build && PLAYWRIGHT=<playwright>/index.mjs WIDTHS=<w> DIST=<dist> SHOTS=<dir> node apps/customer/tests/zen-org-grocery.browser.mjs
import { WIDTHS, open, text, shot, ok, noErrors, noHScroll, json, err, finish } from "./zen-journey.harness.mjs";
import { SPACE_A, SPACE_B, USER_B, orgApi, headerReport, switchAccount, pickSpace, openScreen, scr, fld, formOf, row, press, fill } from "./zen-org.harness.mjs";

const A = SPACE_A.code, B = SPACE_B.code;
const O = (code, customer, status, mode, extra = {}) => ({ code, customer, status, mode, day: "2026-11-12", starts_at: "10:00", ...extra });
const DA = {
  "/grocery/config": { rows: [{ branch: "MAIN", name: "Main shop", accepts_orders: true, delivery: true, pickup: false }, { branch: "EAST", name: "East shop", accepts_orders: false, delivery: false, pickup: false }] },
  "/grocery/categories": { rows: [{ code: "VEG", name: "Vegetables", items: 2 }, { code: "DAIRY", name: "Dairy", items: 1 }] },
  "/grocery/catalog": { rows: [{ sku: "TOM-1", name: "Tomato", category: "VEG", origin: "Madanapalle", shelf_life_days: 5, organic: true, price_paise: 4000, sell_by: "weight", on_hand: 12000 }, { sku: "MILK-1", name: "Milk 1 L", category: "DAIRY", price_paise: 6000, sell_by: "unit", on_hand: 40 }] },
  "/grocery/baskets": { rows: [{ name: "Weekly", lines: [{ sku: "TOM-1", name: "Tomato", qty: 1000 }, { sku: "MILK-1", name: "Milk 1 L", qty: 2 }] }] },
  "/grocery/slots": { rows: [{ slot: 11, day: "2026-11-12", starts_at: "10:00", ends_at: "12:00", branch: "MAIN", mode: "delivery", booked: 1, capacity: 8, status: "open" }, { slot: 12, day: "2026-11-12", starts_at: "16:00", ends_at: "18:00", branch: "MAIN", mode: "pickup", booked: 4, capacity: 4, status: "closed" }] },
  "/grocery/orders": { rows: [O("G1", "C1", "placed", "delivery"), O("G2", "C2", "picking", "pickup", { picker_handle: "@ravi" }), O("G3", "C3", "packed", "delivery"), O("G4", "C4", "ready", "pickup"), O("G5", "C5", "out_for_delivery", "delivery"), O("G6", "C6", "delivered", "delivery")] },
  "/grocery/order": { item: { substitution: "allow", total_paise: 16000, lines: [{ position: 1, name: "Tomato", qty: 1000, unit: "g", line_status: "pending", picked_qty: null }, { position: 2, name: "Milk 1 L", qty: 2, unit: "pcs", line_status: "picked", picked_qty: 2 }] } },
};
const DB = { "/grocery/catalog": { rows: [{ sku: "IDLI-1", name: "Idli batter", category: "FRESH", price_paise: 9000, sell_by: "unit", on_hand: 15 }] } };
// foreignPicker: the order being picked belongs to another picker and the member lacks gro.manage (base ownPick → 403 NOT_YOUR_ORDER)
const mk = (posts = [], { foreignPicker = false } = {}) => ({ rel, method, body, space }) => {
  if (method === "GET") return json((space === B ? DB : DA)[rel] || { rows: [] });
  posts.push({ rel, body });
  if (foreignPicker && ["/grocery/orders/pick", "/grocery/orders/substitute", "/grocery/orders/pack"].includes(rel)) return err(403, "NOT_YOUR_ORDER", "Another picker has this order.");
  if (rel === "/grocery/orders") return json({ item: { code: "G7", total_paise: 14000 } }, 201);
  return json({ item: { ok: true } }, 201);
};
const VIEW = ["gro.view"], MANAGE = ["gro.view", "gro.manage"], ORDER = ["gro.view", "gro.order"], PICK = ["gro.view", "gro.pick"], DELIVER = ["gro.view", "gro.deliver"];
const PAY_WORDS = /\b(pay now|collect payment|refund|checkout|book courier|track courier)\b/i;
const org = openScreen;
const buttons = async (page, id) => (await scr(page, id).locator("button").allInnerTexts()).join(" | ");
const refused = (t) => /Your role cannot do this/.test(t);
const n = (writes, tail) => writes.filter((x) => x.endsWith(tail)).length;
const card = (page, id, txt) => scr(page, id).locator(".zk-card", { hasText: txt }).first();
const has = (posts, rel, test = () => true) => posts.some((p) => p.rel === rel && test(p.body || {}));

for (const W of WIDTHS) {
  // ---- viewer (gro.view): every read; every write refused in words
  { const seen = []; const { ctx, page, errs, writes, calls } = await open({ width: W, api: orgApi({ seen, caps: VIEW, data: mk() }) });
    await org(page, "GRO002"); let t = await text(page, "GRO002");
    ok(W, "GRO002 gro.view: 'Main shop (MAIN)' Orders on · delivery on · pickup off; 'East shop (EAST)' Orders off; 8 grocery screen links; note 'nothing is paid or dispatched automatically'", /Main shop \(MAIN\)/.test(t) && /Orders on · delivery on · pickup off/.test(t) && /East shop \(EAST\)/.test(t) && /Orders off · delivery off · pickup off/.test(t) && (await scr(page, "GRO002").locator("button.zk-row").count()) === 8 && /nothing is paid or dispatched automatically/.test(t));
    await press(row(page, "GRO002", "MAIN"), "Stop orders");
    ok(W, "GRO002 gro.view pressing 'Stop orders': 403 NOT_ALLOWED in words, one refused write", refused(await text(page, "GRO002")) && n(writes, "/grocery/config") === 1);
    await noHScroll(page, W, "GRO002"); await shot(page, W, "GRO002-viewer");
    await org(page, "GRO003"); t = await text(page, "GRO003");
    ok(W, "GRO003 categories: Vegetables 'VEG · 2 items', Dairy 'DAIRY · 1 item' (singular)", /Vegetables/.test(t) && /VEG · 2 items/.test(t) && /DAIRY · 1 item(?!s)/.test(t));
    await org(page, "GRO005"); t = await text(page, "GRO005");
    ok(W, "GRO005 produce: Tomato 'TOM-1 · VEG · Madanapalle · 5 days shelf life · Organic' ₹40/kg · 12000 g; Milk 1 L 'MILK-1 · DAIRY' ₹60 · 40", /TOM-1 · VEG · Madanapalle · 5 days shelf life · Organic/.test(t) && /₹40\/kg · 12000 g/.test(t) && /MILK-1 · DAIRY/.test(t) && /₹60 · 40/.test(t));
    ok(W, "GRO005 honesty: no pay/checkout/courier control among the buttons", !PAY_WORDS.test(await buttons(page, "GRO005")));
    await noHScroll(page, W, "GRO005"); await shot(page, W, "GRO005-viewer");
    await org(page, "GRO006"); let f = formOf(page, "GRO006", "Show baskets"); await fld(f, "Customer code").fill("c1"); await press(f, "Show baskets", 700); t = await text(page, "GRO006");
    ok(W, "GRO006 baskets of C1 (code upper-cased in the request): 'Weekly' Tomato 1000, Milk 1 L 2; shield 'Customers are your organisation's CRM records'", /Weekly/.test(t) && /Tomato/.test(t) && /1000/.test(t) && /Customers are your organisation's CRM records/.test(t) && calls.some((c) => c.includes("/grocery/baskets?customer=C1")));
    f = formOf(page, "GRO006", "Add to a basket"); await fill(f, [["Basket name", "Weekly"], ["Item SKU", "MILK-1"], ["Quantity (grams for weight items)", "3"]]); await press(f, "Save");
    ok(W, "GRO006 gro.view saving a basket line: refused in words (gro.manage or gro.order needed), one refused write", refused(await text(page, "GRO006")) && n(writes, "/grocery/baskets") === 1);
    await noHScroll(page, W, "GRO006");
    await org(page, "GRO007"); t = await text(page, "GRO007");
    ok(W, "GRO007 slots: '2026-11-12 · 10:00–12:00' MAIN · Delivery · 1/8 booked · slot 11 with Close; the 16:00 pickup slot shows a Closed pill and no Close link", /2026-11-12 · 10:00–12:00/.test(t) && /MAIN · Delivery · 1\/8 booked · slot 11/.test(t) && /MAIN · Pickup · 4\/4 booked · slot 12/.test(t) && (await row(page, "GRO007", "slot 12").getByRole("button").count()) === 0);
    await press(row(page, "GRO007", "slot 11"), "Close");
    ok(W, "GRO007 gro.view pressing 'Close': refused in words, one refused write", refused(await text(page, "GRO007")) && n(writes, "/grocery/slots/close") === 1);
    await noHScroll(page, W, "GRO007");
    await org(page, "GRO009"); t = await text(page, "GRO009");
    ok(W, "GRO009 picking: only placed and picking orders (G1 · C1 Placed · Delivery; G2 · C2 Picking · Pickup · picker @ravi); packed G3 is not listed; note 'no courier is booked and no payment is taken'", /G1 · C1/.test(t) && /Placed · Delivery · 2026-11-12 10:00/.test(t) && /Picking · Pickup · 2026-11-12 10:00 · picker @ravi/.test(t) && !/G3/.test(t) && /no courier is booked and no payment is taken/.test(t));
    await press(card(page, "GRO009", "G2 · C2"), "Show lines", 700); t = await text(page, "GRO009");
    ok(W, "GRO009 'Show lines' on G2: '1. Tomato × 1000 g' Pending, '2. Milk 1 L × 2' Picked · picked 2, Total ₹160, Substitutions: Allow", /1\. Tomato × 1000 g/.test(t) && /Pending/.test(t) && /2\. Milk 1 L × 2/.test(t) && /Picked · picked 2/.test(t) && /Total ₹160/.test(t) && /Substitutions: Allow/.test(t));
    await press(card(page, "GRO009", "G1 · C1"), "Start picking");
    ok(W, "GRO009 gro.view pressing 'Start picking': refused in words (gro.pick needed), one refused write", refused(await text(page, "GRO009")) && n(writes, "/grocery/orders/pick-start") === 1);
    await noHScroll(page, W, "GRO009"); await shot(page, W, "GRO009-viewer");
    await org(page, "GRO010"); t = await text(page, "GRO010");
    ok(W, "GRO010 handover: packed, ready, out-for-delivery and delivered orders (G3–G6) are listed; placed G1 is not; delivered G6 has no action beyond 'Show lines'", /G3 · C3/.test(t) && /G4 · C4/.test(t) && /Out for delivery · Delivery/.test(t) && /G6 · C6/.test(t) && !/G1 · C1/.test(t) && (await card(page, "GRO010", "G6 · C6").getByRole("button").count()) === 1);
    await press(card(page, "GRO010", "G3 · C3"), "Out for delivery");
    ok(W, "GRO010 gro.view pressing 'Out for delivery': refused in words (gro.deliver needed), one refused write", refused(await text(page, "GRO010")) && n(writes, "/grocery/orders/dispatch") === 1);
    ok(W, "GRO010 honesty: no pay/refund/courier control among the buttons", !PAY_WORDS.test(await buttons(page, "GRO010")));
    await noHScroll(page, W, "GRO010");
    const h = headerReport(seen, A);
    ok(W, "every Space-scoped call carried X-HOWDI-Space = ORG-AAA111; /spaces carried none", h.scopedOk && h.acctOk, [...h.scopedBad, ...h.acctBad].join(","));
    noErrors(W, errs); await ctx.close(); }

  // ---- manager (gro.view + gro.manage): set-up writes pass; placing an order is NOT a manager right
  { const posts = []; const { ctx, page, errs, writes } = await open({ width: W, api: orgApi({ caps: MANAGE, data: mk(posts) }) });
    await org(page, "GRO002"); await press(row(page, "GRO002", "MAIN"), "Stop orders");
    ok(W, "GRO002 gro.manage 'Stop orders': POST /grocery/config {branch:MAIN, accepts_orders:false, delivery:true, pickup:false} → 'Saved.'", /Saved\./.test(await text(page, "GRO002")) && has(posts, "/grocery/config", (b) => b.branch === "MAIN" && b.accepts_orders === false && b.delivery === true && b.pickup === false));
    await org(page, "GRO003"); let f = formOf(page, "GRO003", "Add a category"); await fill(f, [["Short code", "FRUIT"], ["Name", "Fruit"]]); await press(f, "Save");
    ok(W, "GRO003 gro.manage: POST /grocery/categories {code:FRUIT, name:Fruit} → 'Category added.'", /Category added\./.test(await text(page, "GRO003")) && has(posts, "/grocery/categories", (b) => b.code === "FRUIT" && b.name === "Fruit"));
    await noHScroll(page, W, "GRO003");
    await org(page, "GRO004"); f = formOf(page, "GRO004", "Set weight, unit and produce details");
    ok(W, "GRO004: 'Save' disabled until the SKU is typed; note 'The item must already exist in Store Operations; stock and price are managed there.'", (await f.getByRole("button", { name: "Save" }).isDisabled()) && /must already exist in Store Operations; stock and price are managed there/.test(await text(page, "GRO004")));
    await fill(f, [["Item SKU", "TOM-1"], ["Sold by", "weight"], ["Weight step in grams (optional)", "250"], ["Organic?", "yes"]]); await press(f, "Save");
    ok(W, "GRO004 gro.manage: POST /grocery/detail {sku:TOM-1, sell_by:weight, weight_step_g:250, organic:true, substitutable:true} → 'Saved.'", /Saved\./.test(await text(page, "GRO004")) && has(posts, "/grocery/detail", (b) => b.sku === "TOM-1" && b.sell_by === "weight" && b.weight_step_g === 250 && b.organic === true && b.substitutable === true));
    await noHScroll(page, W, "GRO004"); await shot(page, W, "GRO004-manager");
    await org(page, "GRO007"); f = formOf(page, "GRO007", "Add a slot"); await fill(f, [["Branch code", "MAIN"], ["Day", "2026-11-13"], ["From (HH:MM)", "10:00"], ["To (HH:MM)", "12:00"], ["Orders it can take", "6"]]); await press(f, "Save");
    ok(W, "GRO007 gro.manage: POST /grocery/slots {branch:MAIN, day:2026-11-13, starts_at:10:00, ends_at:12:00, mode:delivery (default), capacity:6} → 'Slot added.'", /Slot added\./.test(await text(page, "GRO007")) && has(posts, "/grocery/slots", (b) => b.day === "2026-11-13" && b.mode === "delivery" && b.capacity === 6 && b.starts_at === "10:00"));
    await press(row(page, "GRO007", "slot 11"), "Close");
    ok(W, "GRO007 gro.manage 'Close': POST /grocery/slots/close {slot:11} → 'Slot closed.'", /Slot closed\./.test(await text(page, "GRO007")) && has(posts, "/grocery/slots/close", (b) => b.slot === 11));
    await org(page, "GRO008"); const p = scr(page, "GRO008"); await fld(p, "Customer code").fill("C1"); await fld(p, "Branch code").fill("MAIN"); await fld(p, "Slot number (from Delivery slots)").fill("11"); await fld(p, "Items, one per line: SKU quantity (grams for weight items)").fill("MILK-1 2"); await press(p, "Place order");
    ok(W, "GRO008 gro.manage pressing 'Place order': refused in words (placing needs gro.order; managing does not include it), one refused write", refused(await text(page, "GRO008")) && n(writes, "/grocery/orders") === 1);
    await org(page, "GRO009"); page.once("dialog", (d) => d.accept("Customer asked to cancel")); await press(card(page, "GRO009", "G1 · C1"), "Cancel");
    ok(W, "GRO009 gro.manage 'Cancel' with a reason: POST /grocery/orders/cancel {number:G1, reason} → 'Order cancelled.'", /Order cancelled\./.test(await text(page, "GRO009")) && has(posts, "/grocery/orders/cancel", (b) => b.number === "G1" && b.reason === "Customer asked to cancel"));
    page.once("dialog", (d) => d.dismiss()); await press(card(page, "GRO009", "G1 · C1"), "Cancel");
    ok(W, "GRO009 'Cancel' with the reason prompt dismissed: no second cancel request is sent", posts.filter((x) => x.rel === "/grocery/orders/cancel").length === 1);
    noErrors(W, errs); await ctx.close(); }

  // ---- order desk (gro.view + gro.order)
  { const posts = []; const { ctx, page, errs, writes } = await open({ width: W, api: orgApi({ caps: ORDER, data: mk(posts) }) });
    await org(page, "GRO008"); const p = scr(page, "GRO008");
    ok(W, "GRO008: 'Place order' disabled until customer, branch, slot and items (or a basket) are given; note 'No payment is collected here…'", (await p.getByRole("button", { name: "Place order" }).isDisabled()) && /No payment is collected here and no refund or commission is created/.test(await text(page, "GRO008")));
    await fld(p, "Customer code").fill("C1"); await fld(p, "Branch code").fill("MAIN"); await fld(p, "Slot number (from Delivery slots)").fill("11"); await fld(p, "Items, one per line: SKU quantity (grams for weight items)").fill("TOM-1"); await press(p, "Place order");
    ok(W, "GRO008 malformed line 'TOM-1': 'Write each line as SKU quantity.' and no request is sent", /Write each line as SKU quantity\./.test(await text(page, "GRO008")) && n(writes, "/grocery/orders") === 0);
    await fld(p, "Items, one per line: SKU quantity (grams for weight items)").fill("TOM-1 500\nMILK-1 2"); await fld(p, "If something is out of stock").selectOption("call"); await press(p, "Place order");
    ok(W, "GRO008 gro.order: POST /grocery/orders {customer:C1, branch:MAIN, slot:11, substitution:call, lines:[TOM-1×500, MILK-1×2]} → 'Order G7 placed, ₹140. Nothing has been paid.'", /Order G7 placed, ₹140\. Nothing has been paid\./.test(await text(page, "GRO008")) && has(posts, "/grocery/orders", (b) => b.customer === "C1" && b.slot === 11 && b.substitution === "call" && b.lines?.length === 2 && b.lines[0].qty === 500));
    ok(W, "GRO008 honesty: no pay/checkout/courier control among the buttons", !PAY_WORDS.test(await buttons(page, "GRO008")));
    await noHScroll(page, W, "GRO008"); await shot(page, W, "GRO008-order-desk");
    await org(page, "GRO006"); let f = formOf(page, "GRO006", "Show baskets"); await fld(f, "Customer code").fill("C1"); await press(f, "Show baskets", 700);
    f = formOf(page, "GRO006", "Add to a basket"); await fill(f, [["Basket name", "Weekly"], ["Item SKU", "MILK-1"], ["Quantity (grams for weight items)", "3"]]); await press(f, "Save");
    ok(W, "GRO006 gro.order: POST /grocery/baskets {customer:C1, name:Weekly, sku:MILK-1, qty:3} → 'Basket saved.'", /Basket saved\./.test(await text(page, "GRO006")) && has(posts, "/grocery/baskets", (b) => b.customer === "C1" && b.sku === "MILK-1" && b.qty === 3));
    await org(page, "GRO007"); await press(row(page, "GRO007", "slot 11"), "Close");
    ok(W, "GRO007 gro.order pressing 'Close': refused in words (gro.manage needed)", refused(await text(page, "GRO007")));
    await org(page, "GRO009"); await press(card(page, "GRO009", "G1 · C1"), "Start picking");
    ok(W, "GRO009 gro.order pressing 'Start picking': refused in words (gro.pick needed)", refused(await text(page, "GRO009")));
    noErrors(W, errs); await ctx.close(); }

  // ---- picker (gro.view + gro.pick)
  { const posts = []; const { ctx, page, errs } = await open({ width: W, api: orgApi({ caps: PICK, data: mk(posts) }) });
    await org(page, "GRO009"); await press(card(page, "GRO009", "G1 · C1"), "Start picking");
    ok(W, "GRO009 gro.pick 'Start picking': POST /grocery/orders/pick-start {number:G1} → 'Picking started.'", /Picking started\./.test(await text(page, "GRO009")) && has(posts, "/grocery/orders/pick-start", (b) => b.number === "G1"));
    const c = card(page, "GRO009", "G2 · C2"); await press(c, "Show lines", 700);
    await c.locator('input[placeholder="qty"]').first().fill("900"); await press(c, "Picked", 700);
    ok(W, "GRO009 gro.pick 'Picked' with 900 typed on line 1: POST /grocery/orders/pick {number:G2, position:1, picked_qty:900} → 'Line updated.'", /Line updated\./.test(await text(page, "GRO009")) && has(posts, "/grocery/orders/pick", (b) => b.number === "G2" && b.position === 1 && b.picked_qty === 900));
    await page.waitForTimeout(600);
    ok(W, "OBS-ORG-03 GRO009 after a successful line action the order list reloads and the opened lines collapse: the card shows 'Show lines' again and the pick inputs are gone (recorded base behaviour, not an acceptance of it)", (await c.getByRole("button", { name: "Show lines", exact: true }).count()) === 1 && (await c.locator('input[placeholder="qty"]').count()) === 0);
    await shot(page, W, "GRO009-lines-collapsed");
    await press(c, "Show lines", 700);
    await c.locator('input[placeholder="substitute SKU"]').first().fill("TOM-2"); await press(c, "Substitute", 700);
    await page.waitForTimeout(600);
    ok(W, "GRO009 gro.pick 'Substitute' (order allows substitutes, so no customer question): POST /grocery/orders/substitute {number:G2, position:1, substitute_sku:TOM-2} → 'Substituted.'", /Substituted\./.test(await text(page, "GRO009")) && has(posts, "/grocery/orders/substitute", (b) => b.number === "G2" && b.substitute_sku === "TOM-2" && b.customer_agreed === undefined));
    await press(c, "Pack", 700);
    ok(W, "GRO009 gro.pick 'Pack': POST /grocery/orders/pack {number:G2} → 'Packed. Stock updated.'", /Packed\. Stock updated\./.test(await text(page, "GRO009")) && has(posts, "/grocery/orders/pack", (b) => b.number === "G2"));
    await noHScroll(page, W, "GRO009"); await shot(page, W, "GRO009-picker");
    await org(page, "GRO010"); await press(card(page, "GRO010", "G4 · C4"), "Collected");
    ok(W, "GRO010 gro.pick pressing 'Collected': refused in words (gro.deliver needed)", refused(await text(page, "GRO010")));
    noErrors(W, errs); await ctx.close(); }
  { const posts = []; const { ctx, page, errs } = await open({ width: W, api: orgApi({ caps: PICK, data: mk(posts, { foreignPicker: true }) }) });
    await org(page, "GRO009"); await press(card(page, "GRO009", "G2 · C2"), "Pack", 700);
    ok(W, "GRO009 a picker packing an order another picker holds: 403 NOT_YOUR_ORDER shown in words 'Another picker has this order.'", /Another picker has this order\./.test(await text(page, "GRO009")) && has(posts, "/grocery/orders/pack"));
    noErrors(W, errs); await ctx.close(); }

  // ---- handover (gro.view + gro.deliver)
  { const posts = []; const { ctx, page, errs } = await open({ width: W, api: orgApi({ caps: DELIVER, data: mk(posts) }) });
    await org(page, "GRO010"); await press(card(page, "GRO010", "G3 · C3"), "Out for delivery");
    ok(W, "GRO010 gro.deliver 'Out for delivery': POST /grocery/orders/dispatch {number:G3} → 'Marked out for delivery.'", /Marked out for delivery\./.test(await text(page, "GRO010")) && has(posts, "/grocery/orders/dispatch", (b) => b.number === "G3"));
    await press(card(page, "GRO010", "G4 · C4"), "Collected");
    ok(W, "GRO010 gro.deliver 'Collected': POST /grocery/orders/collected {number:G4} → 'Marked collected.'", /Marked collected\./.test(await text(page, "GRO010")) && has(posts, "/grocery/orders/collected", (b) => b.number === "G4"));
    await press(card(page, "GRO010", "G5 · C5"), "Delivered");
    ok(W, "GRO010 gro.deliver 'Delivered': POST /grocery/orders/delivered {number:G5} → 'Marked delivered.'", /Marked delivered\./.test(await text(page, "GRO010")) && has(posts, "/grocery/orders/delivered", (b) => b.number === "G5"));
    await noHScroll(page, W, "GRO010"); await shot(page, W, "GRO010-handover");
    await org(page, "GRO009"); await press(card(page, "GRO009", "G2 · C2"), "Pack");
    ok(W, "GRO009 gro.deliver pressing 'Pack': refused in words (gro.pick needed)", refused(await text(page, "GRO009")));
    noErrors(W, errs); await ctx.close(); }

  // ---- no grocery capability; not a member
  { const { ctx, page, errs } = await open({ width: W, api: orgApi({ caps: ["crm.view"], data: mk() }) });
    await org(page, "GRO002"); ok(W, "GRO002 without gro.view: 403 → 'Your role here doesn't include branches'", /doesn't include branches/.test(await text(page, "GRO002")));
    await org(page, "GRO005"); ok(W, "GRO005 without gro.view: 403 → 'Your role here doesn't include the catalogue'", /doesn't include the catalogue/.test(await text(page, "GRO005")));
    await org(page, "GRO009"); ok(W, "GRO009 without gro.view: 403 → 'Your role here doesn't include orders to pick'", /doesn't include orders to pick/.test(await text(page, "GRO009")));
    noErrors(W, errs); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width: W, api: orgApi({ state: "notmember", data: mk() }) });
    await org(page, "GRO010"); const t = await text(page, "GRO010");
    ok(W, "GRO010 when the server answers 403 NOT_A_MEMBER: no order of the Space is rendered", !/G3 · C3|G4 · C4/.test(t) && /doesn't include orders for handover/.test(t));
    noErrors(W, errs); await ctx.close(); }

  // ---- account switch in the SAME browser context, and a stale response after a Space switch
  { let who = "A"; const seen = []; const { ctx, page, errs } = await open({ width: W, api: orgApi({ seen, spaces: (w) => (w === "B" ? [SPACE_B] : [SPACE_A]), who: () => who, caps: VIEW, data: mk() }) });
    await org(page, "GRO005"); const tA = await text(page, "GRO005");
    who = "B"; await switchAccount(page, USER_B); await org(page, "GRO005"); const tB = await text(page, "GRO005"); const after = seen.filter((s) => s.who === "B");
    ok(W, "account switch A→B in one context: A saw Tomato/Milk; B sees Idli batter and nothing of A", /Tomato/.test(tA) && /Idli batter/.test(tB) && !/Tomato|Milk 1 L/.test(tB));
    ok(W, "after the switch /spaces was re-fetched and every Space-scoped call carries B's code", after.some((s) => s.path.endsWith("/spaces")) && after.filter((s) => !s.path.endsWith("/spaces")).every((s) => s.header === B));
    noErrors(W, errs); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width: W, api: orgApi({ spaces: [SPACE_A, SPACE_B], caps: VIEW, data: mk() }) });
    await org(page, "GRO005");
    await page.route(/\/api\/v8\/org\/grocery\/catalog/, async (route) => { if (route.request().headers()["x-howdi-space"] === A) await new Promise((r) => setTimeout(r, 1500)); return route.fallback(); });
    await pickSpace(page, "Sample Stores"); await page.waitForTimeout(150); await pickSpace(page, "Sample Residency"); await page.waitForTimeout(2500); const t = await text(page, "GRO005");
    ok(W, "stale response discarded: after switching to Sample Residency the late Sample Stores catalogue (Tomato) is not rendered; Idli batter is", /Idli batter/.test(t) && !/Tomato/.test(t));
    noErrors(W, errs); await ctx.close(); }
}

await finish();
