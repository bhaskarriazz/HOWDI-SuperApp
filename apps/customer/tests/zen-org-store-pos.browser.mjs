// Q-012 Organisation verification, Priority 2 — Store operations and POS against a synthetic, capability-aware API (BROWSER-MOCK).
// Rows: STR003 Stock inward · STR004 Suppliers · STR005 Stock transfer · STR006 Adjustment / damage · STR007 Low stock & reorder · STR008 Batch & expiry ·
// STR010 Movement ledger · POS001 Counters & cashiers · POS003 Open shift · POS004 New sale · POS005 Item search · POS006 Discount approval ·
// POS007 Payment method · POS008 Receipt · POS009 Returns · POS010 Void with approval · POS011 Held bills · POS013 Close shift & cash count · POS014 Daily summary.
// Plan of record: docs/handover/q012-b2-correction/HOWDI-ORG-VERIFICATION-PLAN-CORRECTED-20261108.md (POS ownership rules, COR-1). The mock reproduces, with the
// base messages read from backend/org/org-pos.cjs at 86a17a7: pos.sell + own bill (403 NOT_YOUR_BILL), own open shift (409 NO_OPEN_SHIFT), pos.approve and
// never on one's own bill (403 SELF_APPROVAL), batch choice (409 BATCH_SELECTION_REQUIRED), pending discount (409 DISCOUNT_NOT_APPROVED), 409 BILL_NOT_FINAL.
// Honesty rows: tender is a label; no money is collected and no refund is issued — asserted in words and by absent controls.
// Mocked-API evidence only; not acceptance against the real backend, RLS or HTTP layer; no visual comparison with an approved frame.
//   npm run build && PLAYWRIGHT=<playwright>/index.mjs WIDTHS=<w> DIST=<dist> SHOTS=<dir> node apps/customer/tests/zen-org-store-pos.browser.mjs
import { WIDTHS, open, text, shot, ok, noErrors, noHScroll, json, err, finish } from "./zen-journey.harness.mjs";
import { SPACE_A, SPACE_B, USER_B, orgApi, headerReport, switchAccount, pickSpace, openScreen, scr, fld, formOf, row, press, fill } from "./zen-org.harness.mjs";

const A = SPACE_A.code, B = SPACE_B.code, T0 = "2026-11-08T05:00:00.000Z";
const STORE = {
  "/store/suppliers": { suppliers: [{ code: "AGRO", name: "Agro Traders", status: "active" }, { code: "OLD", name: "Old Mills", status: "archived" }] },
  "/store/low": { low: [{ sku: "RICE1", name: "Rice 25 kg", branch: "MAIN", reorder_level: 10, on_hand: 4 }] },
  "/store/batches": { batches: [{ sku: "MILK-1", name: "Milk 1 L", branch: "MAIN", batch_code: "B7", expiry_on: "2026-11-20", on_hand: 40 }, { sku: "SALT1", name: "Salt 1 kg", branch: "MAIN", batch_code: "S2", expiry_on: null, on_hand: 9 }] },
  "/store/ledger": { ledger: [{ id: 1, kind: "inward", name: "Rice 25 kg", branch: "MAIN", created_at: T0, ref: "INV-9", qty: 20 }, { id: 2, kind: "adjust", name: "Rice 25 kg", branch: "MAIN", created_at: T0, note: "Damaged bag", qty: -1 }] },
};
const STORE_B = { "/store/suppliers": { suppliers: [{ code: "LINEN", name: "Linen House", status: "active" }] }, "/store/ledger": { ledger: [{ id: 9, kind: "inward", name: "Bath towels", branch: "HTL", created_at: T0, qty: 30 }] } };
const RICE = { name: "Rice 25 kg", qty: 1, line_paise: 120000 }, MILK = { name: "Milk 1 L", qty: 1, line_paise: 6000, batch_code: "B7" };
const bill = (number, status, lines, extra = {}) => ({ number, status, lines, discount_paise: 0, discount_status: null, total_paise: lines.reduce((a, l) => a + l.line_paise, 0), ...extra });
const NOT_YOURS = () => err(403, "NOT_YOUR_BILL", "This bill belongs to another cashier."), NO_SHIFT = () => err(409, "NO_OPEN_SHIFT", "Open a shift first.");
// S: the synthetic member's POS situation. view = holds pos.view; shift = has an open shift; mine = bill numbers the member rang up; self = bills on which approval would be self-approval.
const mk = (S = {}, posts = []) => { S.lines = S.lines || []; S.mine = S.mine || ["B12", "B8"]; return ({ rel, method, body, space, query }) => {
  const own = (num) => S.mine.includes(num);
  if (method === "GET") {
    if (rel.startsWith("/store/")) return json((space === B ? STORE_B : STORE)[rel] || {});
    if (rel === "/pos/counters") return json({ counters: [{ code: "C1", name: "Front counter", branch: "MAIN", cashiers: 2, shift_open: true, status: "active" }, { code: "C2", name: "Back counter", branch: "MAIN", cashiers: 1, shift_open: false, status: "closed" }] });
    if (rel === "/pos/my-counters") return json({ my_counters: [{ code: "C1", name: "Front counter", branch: "MAIN", shift_open: !!S.shift }] });
    if (rel === "/pos/shift") return json({ shift: S.shift ? { counter: "C1", branch: "MAIN", opening_float_paise: 50000, opened_at: T0 } : null });
    if (rel === "/pos/lookup") return S.shift ? json({ lookup: [{ sku: "RICE1", name: "Rice 25 kg", price_paise: 120000, on_hand: 16 }, { sku: "MILK-1", name: "Milk 1 L", price_paise: 6000, on_hand: 40, tracks_batches: true }] }) : NO_SHIFT();
    if (rel === "/pos/bill") { const num = query.get("number"); if (!S.view && !own(num)) return NOT_YOURS();
      return json({ bill: num === "B12" ? bill("B12", "draft", S.lines, S.disc ? { discount_paise: 5000, discount_status: S.disc } : {}) : bill(num, "finalised", [{ name: "Milk 1 L", qty: 1, line_paise: 6000 }], { receipt_no: "R-" + num.slice(1), tender: "cash" }) }); }
    if (rel === "/pos/bills") { const st = query.get("status"); const all = st === "held" ? [{ number: "B11", counter: "C2", created_at: T0, mine: false }, { number: "B14", counter: "C1", created_at: T0, mine: true }] : [{ number: "B9", receipt_no: "R-9", total_paise: 6000, counter: "C2", created_at: T0, mine: false }, { number: "B8", receipt_no: "R-8", total_paise: 120000, counter: "C1", created_at: T0, mine: true }];
      return json({ bills: S.view ? all : all.filter((b) => b.mine) }); }
    if (rel === "/pos/batches") return own(query.get("number")) ? json({ batches: [{ batch: "B7", on_hand: 40, expiry_on: "2026-11-20" }, { batch: "B1", on_hand: 3, expiry_on: "2026-10-01", expired: true }] }) : NOT_YOURS();
    if (rel === "/pos/discounts") return json({ discounts: [{ number: "B10", discount_paise: 5000, discount_reason: "Damaged pack" }, { number: "B13", discount_paise: 2000, discount_reason: "Regular customer" }] });
    if (rel === "/pos/summary") return json({ summary: { bills: 3, total_paise: 132000, voided: 1, held: 1, returned_units: 2 } });
    if (rel === "/pos/shifts") return json({ shifts: [{ counter: "C1", handle: "@ravi", status: "open", opened_at: T0 }, { counter: "C2", handle: "@sita", status: "closed", counted_cash_paise: 99000, expected_cash_paise: 100000, variance_paise: -1000 }] });
    return json({});
  }
  posts.push({ rel, body });
  if (rel.startsWith("/store/")) return json({ ok: true }, 201);
  if (rel === "/pos/shift/open") { S.shift = true; return json({ shift: { counter: body?.counter } }, 201); }
  if (rel === "/pos/shift/close") return S.shift ? json({ shift: { expected_cash_paise: 170000, counted_cash_paise: body?.counted_cash_paise, variance_paise: (body?.counted_cash_paise || 0) - 170000 } }) : NO_SHIFT();
  if (rel === "/pos/bill/new") { if (!S.shift) return NO_SHIFT(); S.lines = []; S.disc = null; return json({ bill: bill("B12", "draft", []) }, 201); }
  if (["/pos/bill/line", "/pos/bill/line/remove", "/pos/bill/hold", "/pos/bill/discount", "/pos/bill/finalise", "/pos/bill/abandon"].includes(rel) && !own(body?.number)) return NOT_YOURS();
  if (rel === "/pos/bill/line") { if (body.sku === "MILK-1" && !body.batch) return err(409, "BATCH_SELECTION_REQUIRED", "Choose a batch for this item."); S.lines = [...S.lines, body.sku === "MILK-1" ? MILK : RICE]; return json({ bill: bill("B12", "draft", S.lines) }); }
  if (rel === "/pos/bill/line/remove") { S.lines = S.lines.slice(0, -1); return json({ bill: bill("B12", "draft", S.lines) }); }
  if (rel === "/pos/bill/discount") { S.disc = "pending"; return json({ bill: bill("B12", "draft", S.lines, { discount_paise: 5000, discount_status: "pending" }) }); }
  if (rel === "/pos/bill/hold") return json({ bill: bill(body.number, body.resume ? "draft" : "held", S.lines) });
  if (rel === "/pos/bill/finalise") { if (S.disc === "pending") return err(409, "DISCOUNT_NOT_APPROVED", "The discount needs approval first, or remove it."); return json({ bill: bill("B12", "finalised", S.lines, { receipt_no: "R-12", tender: body.tender }) }); }
  if (rel === "/pos/bill/discount/decide") return (S.self || []).includes(body?.number) ? err(403, "SELF_APPROVAL", "Someone else must approve a discount on your own bill.") : json({ ok: true });
  if (rel === "/pos/bill/void") return (S.self || []).includes(body?.number) ? err(403, "SELF_APPROVAL", "Someone else must approve a void on your own bill.") : body?.number === "B11" ? err(409, "BILL_NOT_FINAL", "Only a finalised bill needs a void with approval.") : json({ ok: true });
  if (rel === "/pos/bill/return") return (S.self || []).includes(body?.number) ? err(403, "SELF_APPROVAL", "Someone else must approve a return on your own bill.") : json({ ok: true });
  return json({ ok: true }, 201);
}; };
const SVIEW = ["stock.view"], SMANAGE = ["stock.view", "stock.manage"], PVIEW = ["pos.view"], PSELL = ["pos.sell"], PAPPROVE = ["pos.view", "pos.approve"], PMANAGE = ["pos.view", "pos.manage"], PLEAD = ["pos.view", "pos.sell"];
const PAY_WORDS = /\b(pay now|collect payment|issue refund|refund now|charge card|settle|bank deposit)\b/i;
const org = openScreen;
const buttons = async (page, id) => (await scr(page, id).locator("button").allInnerTexts()).join(" | ");
const refused = (t) => /Your role cannot do this/.test(t);
const n = (writes, tail) => writes.filter((x) => x.endsWith(tail)).length;
const has = (posts, rel, test = () => true) => posts.some((p) => p.rel === rel && test(p.body || {}));

for (const W of WIDTHS) {
  // ================= Store operations
  { const seen = []; const { ctx, page, errs, writes, calls } = await open({ width: W, api: orgApi({ seen, caps: SVIEW, data: mk() }) });
    await org(page, "STR004"); let t = await text(page, "STR004");
    ok(W, "STR004 stock.view: Agro Traders (AGRO); Old Mills (OLD) with an Archived pill; shield 'No bank or payment details are kept for suppliers.'", /Agro Traders/.test(t) && /AGRO/.test(t) && /Old Mills/.test(t) && /Archived/.test(t) && /No bank or payment details are kept for suppliers/.test(t));
    let f = formOf(page, "STR004", "Add a supplier"); await fill(f, [["Short code", "DAIRY"], ["Name", "Dairy Co-op"]]); await press(f, "Save");
    ok(W, "STR004 stock.view saving a supplier: 403 NOT_ALLOWED in words, one refused write", refused(await text(page, "STR004")) && n(writes, "/store/suppliers") === 1);
    await noHScroll(page, W, "STR004"); await shot(page, W, "STR004-viewer");
    await org(page, "STR007"); t = await text(page, "STR007");
    ok(W, "STR007 low stock: Rice 25 kg 'MAIN · reorder at 10' with 4 on hand", /Rice 25 kg/.test(t) && /MAIN · reorder at 10/.test(t) && /\b4\b/.test(t));
    f = formOf(page, "STR007", "Set a reorder level"); await fill(f, [["Item SKU", "RICE1"], ["Branch code", "MAIN"], ["Reorder at or below", "12"]]); await press(f, "Save");
    ok(W, "STR007 stock.view saving a reorder level: refused in words, one refused write", refused(await text(page, "STR007")) && n(writes, "/store/reorder") === 1);
    await noHScroll(page, W, "STR007");
    await org(page, "STR008"); t = await text(page, "STR008");
    ok(W, "STR008 batches: 'Milk 1 L · B7' MAIN · expires 2026-11-20 (40); 'Salt 1 kg · S2' MAIN · no expiry set (9)", /Milk 1 L · B7/.test(t) && /MAIN · expires 2026-11-20/.test(t) && /Salt 1 kg · S2/.test(t) && /MAIN · no expiry set/.test(t));
    await fld(scr(page, "STR008"), "Expiring within (days, optional)").fill("30x"); await page.waitForTimeout(700);
    ok(W, "STR008 'Expiring within' accepts digits only (30x → 30) and re-reads /store/batches?within_days=30", (await fld(scr(page, "STR008"), "Expiring within (days, optional)").inputValue()) === "30" && calls.some((c) => c.includes("/store/batches?within_days=30")));
    await noHScroll(page, W, "STR008");
    await org(page, "STR010"); t = await text(page, "STR010");
    ok(W, "STR010 ledger: 'Inward · Rice 25 kg' +20 with ref INV-9; 'Adjust · Rice 25 kg' -1 with note 'Damaged bag'; the screen has no edit or delete control", /Inward · Rice 25 kg/.test(t) && /\+20/.test(t) && /INV-9/.test(t) && /Adjust · Rice 25 kg/.test(t) && /-1/.test(t) && /Damaged bag/.test(t) && !/\b(edit|delete|remove)\b/i.test(await buttons(page, "STR010")));
    await noHScroll(page, W, "STR010"); await shot(page, W, "STR010-viewer");
    await org(page, "STR003"); f = formOf(page, "STR003", "Record stock inward"); await fill(f, [["Item SKU", "RICE1"], ["Branch code", "MAIN"], ["Quantity", "5"]]); await press(f, "Save");
    ok(W, "STR003 stock.view recording inward: refused in words, one refused write; note 'cannot be edited later; correct mistakes with an adjustment'", refused(await text(page, "STR003")) && n(writes, "/store/inward") === 1 && /cannot be edited later; correct mistakes with an adjustment/.test(await text(page, "STR003")));
    await org(page, "STR005"); f = formOf(page, "STR005", "Transfer stock between branches"); await fill(f, [["Item SKU", "RICE1"], ["From branch", "MAIN"], ["To branch", "EAST"], ["Quantity", "2"]]); await press(f, "Save");
    ok(W, "STR005 stock.view recording a transfer: refused in words, one refused write", refused(await text(page, "STR005")) && n(writes, "/store/transfer") === 1);
    await org(page, "STR006"); f = formOf(page, "STR006", "Adjust stock"); await fill(f, [["Item SKU", "RICE1"], ["Branch code", "MAIN"], ["Change (use − for damage or loss)", "-3"], ["Reason", "Torn bags"]]); await press(f, "Save");
    ok(W, "STR006 stock.view recording an adjustment: refused in words, one refused write; note 'Stock can't go below zero. The reason and your name go into the audit trail.'", refused(await text(page, "STR006")) && n(writes, "/store/adjust") === 1 && /Stock can't go below zero\. The reason and your name go into the audit trail/.test(await text(page, "STR006")));
    const h = headerReport(seen, A);
    ok(W, "store: every Space-scoped call carried X-HOWDI-Space = ORG-AAA111; /spaces carried none", h.scopedOk && h.acctOk, [...h.scopedBad, ...h.acctBad].join(","));
    noErrors(W, errs); await ctx.close(); }
  { const posts = []; const { ctx, page, errs } = await open({ width: W, api: orgApi({ caps: SMANAGE, data: mk({}, posts) }) });
    await org(page, "STR003"); let f = formOf(page, "STR003", "Record stock inward");
    ok(W, "STR003: 'Save' disabled until SKU, branch and quantity are typed", await f.getByRole("button", { name: "Save" }).isDisabled());
    await fill(f, [["Item SKU", "MILK-1"], ["Branch code", "MAIN"], ["Quantity", "24"], ["Supplier code (optional)", "AGRO"], ["Batch (if the item tracks batches)", "B8"], ["Expiry (if tracked)", "2026-12-01"]]); await press(f, "Save");
    ok(W, "STR003 stock.manage: POST /store/inward {sku:MILK-1, branch:MAIN, qty:24, supplier:AGRO, batch:B8, expiry_on:2026-12-01} → 'Stock recorded.'", /Stock recorded\./.test(await text(page, "STR003")) && has(posts, "/store/inward", (b) => b.sku === "MILK-1" && b.qty === 24 && b.supplier === "AGRO" && b.batch === "B8" && b.expiry_on === "2026-12-01"));
    await noHScroll(page, W, "STR003"); await shot(page, W, "STR003-manager");
    await org(page, "STR004"); f = formOf(page, "STR004", "Add a supplier"); await fill(f, [["Short code", "DAIRY"], ["Name", "Dairy Co-op"]]); await press(f, "Save");
    ok(W, "STR004 stock.manage: POST /store/suppliers {code:DAIRY, name} → 'Supplier added.'", /Supplier added\./.test(await text(page, "STR004")) && has(posts, "/store/suppliers", (b) => b.code === "DAIRY"));
    await org(page, "STR005"); f = formOf(page, "STR005", "Transfer stock between branches"); await fill(f, [["Item SKU", "RICE1"], ["From branch", "MAIN"], ["To branch", "EAST"], ["Quantity", "2"]]); await press(f, "Save");
    ok(W, "STR005 stock.manage: POST /store/transfer {sku:RICE1, from:MAIN, to:EAST, qty:2} → 'Transfer recorded.'", /Transfer recorded\./.test(await text(page, "STR005")) && has(posts, "/store/transfer", (b) => b.from === "MAIN" && b.to === "EAST" && b.qty === 2));
    await noHScroll(page, W, "STR005");
    await org(page, "STR006"); f = formOf(page, "STR006", "Adjust stock"); await fill(f, [["Item SKU", "RICE1"], ["Branch code", "MAIN"], ["Change (use − for damage or loss)", "-3"], ["Reason", "Torn bags"]]); await press(f, "Save");
    ok(W, "STR006 stock.manage: POST /store/adjust {sku:RICE1, branch:MAIN, delta:-3, reason} → 'Adjustment recorded.'", /Adjustment recorded\./.test(await text(page, "STR006")) && has(posts, "/store/adjust", (b) => b.delta === -3 && b.reason === "Torn bags"));
    await noHScroll(page, W, "STR006");
    await org(page, "STR007"); f = formOf(page, "STR007", "Set a reorder level"); await fill(f, [["Item SKU", "RICE1"], ["Branch code", "MAIN"], ["Reorder at or below", "12"]]); await press(f, "Save");
    ok(W, "STR007 stock.manage: POST /store/reorder {sku:RICE1, branch:MAIN, level:12} → 'Reorder level saved.'", /Reorder level saved\./.test(await text(page, "STR007")) && has(posts, "/store/reorder", (b) => b.level === 12));
    noErrors(W, errs); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width: W, api: orgApi({ caps: PVIEW, data: mk() }) });
    await org(page, "STR004"); ok(W, "STR004 without stock.view: 403 → 'Your role here doesn't include suppliers'", /doesn't include suppliers/.test(await text(page, "STR004")));
    await org(page, "STR010"); ok(W, "STR010 without stock.view: 403 → 'Your role here doesn't include the ledger'", /doesn't include the ledger/.test(await text(page, "STR010")));
    noErrors(W, errs); await ctx.close(); }

  // ================= POS — supervisor (pos.view only): reads everything, cannot sell, approve or manage
  { const seen = []; const { ctx, page, errs, writes } = await open({ width: W, api: orgApi({ seen, caps: PVIEW, data: mk({ view: true }) }) });
    await org(page, "POS001"); let t = await text(page, "POS001");
    ok(W, "POS001 pos.view: 'Front counter (C1)' MAIN · 2 cashiers · shift open; 'Back counter (C2)' MAIN · 1 cashier with a Closed pill; 'Your counters' 403 → 'doesn't include your counters'; note 'a separate cashier PIN isn't built yet'", /Front counter \(C1\)/.test(t) && /MAIN · 2 cashiers · shift open/.test(t) && /MAIN · 1 cashier(?!s)/.test(t) && /Closed/.test(t) && /doesn't include your counters/.test(t) && /a separate cashier PIN isn't built yet/.test(t));
    let f = formOf(page, "POS001", "Add a counter"); await fill(f, [["Counter code", "C3"], ["Name", "Side counter"], ["Branch code", "MAIN"]]); await press(f, "Save");
    ok(W, "POS001 pos.view saving a counter: refused in words (pos.manage needed), one refused write", refused(await text(page, "POS001")) && n(writes, "/pos/counters") === 1);
    await noHScroll(page, W, "POS001"); await shot(page, W, "POS001-supervisor");
    await org(page, "POS014"); t = await text(page, "POS014");
    ok(W, "POS014 summary: '3 bills · ₹1,320' with 1 voided · 1 held · 2 unit(s) returned; shifts 'C1 · @ravi' open, 'C2 · @sita' Counted ₹990 vs expected ₹1,000 with a ₹-10 pill", /3 bills · ₹1,320/.test(t) && /1 voided · 1 held · 2 unit\(s\) returned/.test(t) && /C1 · @ravi/.test(t) && /Open since/.test(t) && /Counted ₹990 vs expected ₹1,000/.test(t) && /₹-10/.test(t));
    ok(W, "POS014 honesty: no pay/refund/settle/bank control among the buttons", !PAY_WORDS.test(await buttons(page, "POS014")));
    await noHScroll(page, W, "POS014"); await shot(page, W, "POS014-supervisor");
    await org(page, "POS008"); t = await text(page, "POS008");
    ok(W, "POS008 pos.view: receipts of every cashier are listed (R-9 · ₹60 from C2, R-8 · ₹1,200 from C1)", /R-9 · ₹60/.test(t) && /R-8 · ₹1,200/.test(t));
    await press(row(page, "POS008", "R-9"), "View", 700);
    ok(W, "POS008 pos.view 'View' on another cashier's bill B9: bill shown ('B9 · Finalised', Milk 1 L × 1, Total ₹60, Receipt R-9 · paid by cash)", /B9 · Finalised/.test(await text(page, "POS008")) && /Receipt R-9 · paid by cash/.test(await text(page, "POS008")));
    await noHScroll(page, W, "POS008");
    await org(page, "POS003"); ok(W, "POS003 pos.view without pos.sell: 403 → 'Your role here doesn't include your shift'", /doesn't include your shift/.test(await text(page, "POS003")));
    await org(page, "POS006"); ok(W, "POS006 pos.view without pos.approve: the privileged list is refused, 403 → 'Your role here doesn't include discount requests'", /doesn't include discount requests/.test(await text(page, "POS006")) && !/B10|B13/.test(await text(page, "POS006")));
    await org(page, "POS004"); await press(scr(page, "POS004"), "New bill");
    ok(W, "POS004 pos.view pressing 'New bill': refused in words (pos.sell needed), one refused write", refused(await text(page, "POS004")) && n(writes, "/pos/bill/new") === 1);
    await org(page, "POS010"); f = formOf(page, "POS010", "Void a finalised bill"); await fill(f, [["Bill number", "B9"], ["Reason", "Wrong item"]]); await press(f, "Save");
    ok(W, "POS010 pos.view voiding a bill: refused in words (pos.approve needed), one refused write", refused(await text(page, "POS010")) && n(writes, "/pos/bill/void") === 1);
    await org(page, "POS009"); f = formOf(page, "POS009", "Record a return"); await fill(f, [["Bill number", "B9"], ["Item SKU", "MILK-1"], ["Quantity", "1"], ["Reason", "Leaking"]]); await press(f, "Save");
    ok(W, "POS009 pos.view recording a return: refused in words (pos.approve needed), one refused write", refused(await text(page, "POS009")) && n(writes, "/pos/bill/return") === 1);
    const h = headerReport(seen, A);
    ok(W, "POS: every Space-scoped call carried X-HOWDI-Space = ORG-AAA111; /spaces carried none", h.scopedOk && h.acctOk, [...h.scopedBad, ...h.acctBad].join(","));
    noErrors(W, errs); await ctx.close(); }

  // ================= POS — cashier (pos.sell) with NO open shift
  { const posts = []; const S = { shift: false }; const { ctx, page, errs } = await open({ width: W, api: orgApi({ caps: PSELL, data: mk(S, posts) }) });
    await org(page, "POS001"); let t = await text(page, "POS001");
    ok(W, "POS001 pos.sell: counters list 403 → 'doesn't include counters'; 'Your counters' shows Front counter 'MAIN · no shift open' with 'Open shift'", /doesn't include counters/.test(t) && /MAIN · no shift open/.test(t) && (await row(page, "POS001", "no shift open").getByRole("button", { name: "Open shift" }).count()) === 1);
    await org(page, "POS014"); t = await text(page, "POS014");
    ok(W, "POS014 pos.sell without pos.view: 403 → 'doesn't include today's summary' and 'doesn't include shifts'", /doesn't include today's summary/.test(t) && /doesn't include shifts/.test(t));
    await org(page, "POS004"); await press(scr(page, "POS004"), "New bill");
    ok(W, "POS004 cashier without an open shift pressing 'New bill': 409 NO_OPEN_SHIFT in words 'Open a shift first.'", /Open a shift first\./.test(await text(page, "POS004")));
    await org(page, "POS005"); let f = scr(page, "POS005"); await fld(f, "Name, SKU or barcode").fill("rice"); await press(f, "Search");
    ok(W, "POS005 cashier without an open shift searching: 'Open a shift first.' and no result list", /Open a shift first\./.test(await text(page, "POS005")) && !/Rice 25 kg/.test(await text(page, "POS005")));
    await org(page, "POS013"); f = formOf(page, "POS013", "Count the drawer and close"); await fill(f, [["Cash counted, ₹", "1690"]]); await press(f, "Save");
    ok(W, "POS013 cashier without an open shift closing: 'Open a shift first.'; note 'Held and draft bills must be finished first. Nothing is banked or settled.'", /Open a shift first\./.test(await text(page, "POS013")) && /Nothing is banked or settled/.test(await text(page, "POS013")));
    await org(page, "POS003"); f = formOf(page, "POS003", "Open a shift"); await fill(f, [["Counter code", "C1"], ["Cash in the drawer, ₹", "500"]]); await press(f, "Save", 900); t = await text(page, "POS003");
    ok(W, "POS003 pos.sell: POST /pos/shift/open {counter:C1, opening_float_paise:50000} → the screen re-reads and shows 'Shift open on C1' MAIN · float ₹500 with 'Start selling'", /Shift open on C1/.test(t) && /MAIN · float ₹500/.test(t) && has(posts, "/pos/shift/open", (b) => b.counter === "C1" && b.opening_float_paise === 50000) && (await scr(page, "POS003").getByRole("button", { name: "Start selling" }).count()) === 1);
    await noHScroll(page, W, "POS003"); await shot(page, W, "POS003-shift-open");
    noErrors(W, errs); await ctx.close(); }

  // ================= POS — cashier (pos.sell) with an open shift: a full sale
  { const posts = []; const S = { shift: true }; const { ctx, page, errs } = await open({ width: W, api: orgApi({ caps: PSELL, data: mk(S, posts) }) });
    await org(page, "POS007"); ok(W, "POS007 with no bill in hand: 'No bill is open. Start one on the New sale screen.'", /No bill is open\. Start one on the New sale screen\./.test(await text(page, "POS007")));
    await org(page, "POS004"); const s = scr(page, "POS004"); await press(s, "New bill");
    ok(W, "POS004 'New bill': POST /pos/bill/new → 'B12 · Draft', Total ₹0; note 'HOWDI does not collect money here. Tender is only a record…returns restore stock without issuing a refund.'", /B12 · Draft/.test(await text(page, "POS004")) && /HOWDI does not collect money here/.test(await text(page, "POS004")) && /without issuing a refund/.test(await text(page, "POS004")));
    await fld(s, "Scan or type SKU / barcode").fill("RICE1"); await press(s, "Add");
    ok(W, "POS004 adding RICE1: POST /pos/bill/line {number:B12, sku:RICE1, qty:1} → '1. Rice 25 kg × 1' ₹1,200, Total ₹1,200", /1\. Rice 25 kg × 1/.test(await text(page, "POS004")) && /Total ₹1,200/.test(await text(page, "POS004")) && has(posts, "/pos/bill/line", (b) => b.number === "B12" && b.sku === "RICE1" && b.qty === 1));
    await fld(s, "Scan or type SKU / barcode").fill("MILK-1"); await press(s, "Add", 800); let t = await text(page, "POS004");
    ok(W, "POS004 adding a batch-tracked item: 409 'Choose a batch' opens the batch chooser — 'Batch B7' 40 in stock · expires 2026-11-20 with 'Sell from this batch'; expired 'Batch B1' shows an Expired pill and no sell link", /This item is batch-tracked\. Choose the batch being sold\./.test(t) && /Batch B7/.test(t) && /40 in stock · expires 2026-11-20/.test(t) && /EXPIRED/.test(t) && (await row(page, "POS004", "Batch B1").getByRole("button").count()) === 0);
    await noHScroll(page, W, "POS004"); await shot(page, W, "POS004-batch-chooser");
    await press(row(page, "POS004", "Batch B7"), "Sell from this batch", 700); t = await text(page, "POS004");
    ok(W, "POS004 'Sell from this batch': POST /pos/bill/line {sku:MILK-1, batch:B7} → '2. Milk 1 L × 1 (batch B7)', Total ₹1,260", /2\. Milk 1 L × 1 \(batch B7\)/.test(t) && /Total ₹1,260/.test(t) && has(posts, "/pos/bill/line", (b) => b.sku === "MILK-1" && b.batch === "B7"));
    await fld(s, "Discount in ₹ (needs approval)").fill("50"); await fld(s, "Reason").fill("Damaged pack"); await press(s, "Ask for approval"); t = await text(page, "POS004");
    ok(W, "POS004 'Ask for approval': POST /pos/bill/discount {number:B12, discount_paise:5000, reason} → 'Discount ₹50 · Pending'; the total is unchanged (₹1,260) while pending", /Discount ₹50 · Pending/.test(t) && /Total ₹1,260/.test(t) && has(posts, "/pos/bill/discount", (b) => b.discount_paise === 5000 && b.reason === "Damaged pack"));
    ok(W, "POS004 honesty: no pay/refund/charge control among the buttons", !PAY_WORDS.test(await buttons(page, "POS004")));
    await shot(page, W, "POS004-discount-pending");
    await org(page, "POS005"); const q = scr(page, "POS005"); await fld(q, "Name, SKU or barcode").fill("rice"); await press(q, "Search", 700); t = await text(page, "POS005");
    ok(W, "POS005 search: Rice 25 kg 'RICE1 · ₹1,200 · 16 in stock' with Add; Milk 1 L '… · batch item' with a 'Not sellable yet' pill and no Add", /RICE1 · ₹1,200 · 16 in stock/.test(t) && /40 in stock · batch item/.test(t) && /Not sellable yet/.test(t) && (await row(page, "POS005", "MILK-1").getByRole("button").count()) === 0);
    await press(row(page, "POS005", "RICE1"), "Add");
    ok(W, "POS005 'Add' while bill B12 is in hand: POST /pos/bill/line {number:B12, sku:RICE1, qty:1} → 'Added to B12.'", /Added to B12\./.test(await text(page, "POS005")) && posts.filter((p) => p.rel === "/pos/bill/line" && p.body?.sku === "RICE1").length === 2);
    await noHScroll(page, W, "POS005");
    await org(page, "POS007"); t = await text(page, "POS007");
    ok(W, "POS007: the bill in hand (B12 · Draft, 3 lines) with 'How did the customer pay?' CASH / UPI / CARD", /B12 · Draft/.test(t) && /3\. Rice 25 kg × 1/.test(t) && /How did the customer pay\?/.test(t) && ["CASH", "UPI", "CARD"].every((x) => t.includes(x)));
    await press(scr(page, "POS007"), "CASH");
    ok(W, "POS007 tender while the discount is still pending: 409 DISCOUNT_NOT_APPROVED in words 'The discount needs approval first, or remove it.'; no receipt", /The discount needs approval first, or remove it\./.test(await text(page, "POS007")) && !/Receipt recorded/.test(await text(page, "POS007")));
    S.disc = null; await press(scr(page, "POS007"), "UPI", 700); t = await text(page, "POS007");
    ok(W, "POS007 'UPI' once nothing is pending: POST /pos/bill/finalise {number:B12, tender:upi} → 'B12 · Finalised', 'Receipt R-12 · paid by upi', 'Receipt recorded.' — a tender label, not a payment", /B12 · Finalised/.test(t) && /Receipt R-12 · paid by upi/.test(t) && /Receipt recorded\./.test(t) && has(posts, "/pos/bill/finalise", (b) => b.number === "B12" && b.tender === "upi") && /HOWDI does not collect money here/.test(t));
    ok(W, "POS007 honesty: no pay/refund/charge control among the buttons", !PAY_WORDS.test(await buttons(page, "POS007")));
    await noHScroll(page, W, "POS007"); await shot(page, W, "POS007-receipt");
    await org(page, "POS008"); t = await text(page, "POS008");
    ok(W, "POS008 pos.sell: only the cashier's own receipts are listed (R-8); another cashier's R-9 is not", /R-8 · ₹1,200/.test(t) && !/R-9/.test(t));
    await org(page, "POS011"); t = await text(page, "POS011");
    ok(W, "POS011 pos.sell: only the cashier's own held bill (B14) is listed; another cashier's B11 is not", /B14/.test(t) && !/B11/.test(t));
    S.mine.push("B14"); await press(row(page, "POS011", "B14"), "Resume");
    ok(W, "POS011 'Resume': POST /pos/bill/hold {number:B14, resume:true} → 'Resumed. Continue it on New sale.'", /Resumed\. Continue it on New sale\./.test(await text(page, "POS011")) && has(posts, "/pos/bill/hold", (b) => b.number === "B14" && b.resume === true));
    await press(row(page, "POS011", "B14"), "Cancel");
    ok(W, "POS011 'Cancel': POST /pos/bill/abandon {number:B14, reason:'Abandoned from held list'} → 'Bill cancelled.'", /Bill cancelled\./.test(await text(page, "POS011")) && has(posts, "/pos/bill/abandon", (b) => b.number === "B14" && b.reason === "Abandoned from held list"));
    await noHScroll(page, W, "POS011");
    await org(page, "POS013"); const f = formOf(page, "POS013", "Count the drawer and close"); await fill(f, [["Cash counted, ₹", "1690"]]); await press(f, "Save", 700); t = await text(page, "POS013");
    ok(W, "POS013 close shift: POST /pos/shift/close {counted_cash_paise:169000} → 'Shift closed' Expected ₹1,700 · counted ₹1,690 · difference ₹-10", /Shift closed/.test(t) && /Expected ₹1,700 · counted ₹1,690 · difference ₹-10/.test(t) && has(posts, "/pos/shift/close", (b) => b.counted_cash_paise === 169000));
    await noHScroll(page, W, "POS013"); await shot(page, W, "POS013-closed");
    await org(page, "POS006"); ok(W, "POS006 pos.sell without pos.approve: 403 → 'doesn't include discount requests'", /doesn't include discount requests/.test(await text(page, "POS006")));
    noErrors(W, errs); await ctx.close(); }

  // ================= POS — lead cashier (pos.view + pos.sell) touching ANOTHER cashier's bill
  { const posts = []; const S = { view: true, shift: true, mine: ["B14"] }; const { ctx, page, errs } = await open({ width: W, api: orgApi({ caps: PLEAD, data: mk(S, posts) }) });
    await org(page, "POS011"); let t = await text(page, "POS011");
    ok(W, "POS011 pos.view + pos.sell: every held bill is listed, including another cashier's B11", /B11/.test(t) && /B14/.test(t));
    await press(row(page, "POS011", "B11"), "Resume");
    ok(W, "POS011 'Resume' on another cashier's bill: 403 NOT_YOUR_BILL in words 'This bill belongs to another cashier.'", /This bill belongs to another cashier\./.test(await text(page, "POS011")) && has(posts, "/pos/bill/hold", (b) => b.number === "B11"));
    await press(row(page, "POS011", "B11"), "Cancel");
    ok(W, "POS011 'Cancel' on another cashier's bill: 403 NOT_YOUR_BILL in words", /This bill belongs to another cashier\./.test(await text(page, "POS011")) && has(posts, "/pos/bill/abandon", (b) => b.number === "B11"));
    await noHScroll(page, W, "POS011"); await shot(page, W, "POS011-not-your-bill");
    noErrors(W, errs); await ctx.close(); }

  // ================= POS — approver (pos.view + pos.approve): approval, and never on one's own bill
  { const posts = []; const S = { view: true, self: ["B13", "B8"] }; const { ctx, page, errs } = await open({ width: W, api: orgApi({ caps: PAPPROVE, data: mk(S, posts) }) });
    await org(page, "POS006"); let t = await text(page, "POS006");
    ok(W, "POS006 pos.approve: 'B10 · ₹50 off' Damaged pack and 'B13 · ₹20 off' Regular customer, each with Approve / Reject; shield 'You can't approve a discount on your own bill.'", /B10 · ₹50 off/.test(t) && /Damaged pack/.test(t) && /B13 · ₹20 off/.test(t) && /You can't approve a discount on your own bill/.test(t));
    await press(row(page, "POS006", "B10"), "Approve");
    ok(W, "POS006 'Approve' on B10: POST /pos/bill/discount/decide {number:B10, approve:true} → 'Approved.'", /Approved\./.test(await text(page, "POS006")) && has(posts, "/pos/bill/discount/decide", (b) => b.number === "B10" && b.approve === true));
    await press(row(page, "POS006", "B10"), "Reject");
    ok(W, "POS006 'Reject' on B10: POST /pos/bill/discount/decide {number:B10, approve:false} → 'Rejected.'", /Rejected\./.test(await text(page, "POS006")) && has(posts, "/pos/bill/discount/decide", (b) => b.number === "B10" && b.approve === false));
    await press(row(page, "POS006", "B13"), "Approve");
    ok(W, "POS006 'Approve' on the approver's own bill B13: 403 SELF_APPROVAL in words 'Someone else must approve a discount on your own bill.'", /Someone else must approve a discount on your own bill\./.test(await text(page, "POS006")));
    await noHScroll(page, W, "POS006"); await shot(page, W, "POS006-self-approval");
    await org(page, "POS010"); let f = formOf(page, "POS010", "Void a finalised bill"); await fill(f, [["Bill number", "B9"], ["Reason", "Wrong item"]]); await press(f, "Save");
    ok(W, "POS010 pos.approve: POST /pos/bill/void {number:B9, reason} → 'Bill voided and stock restored.'; shield 'Voiding does not refund anyone.'", /Bill voided and stock restored\./.test(await text(page, "POS010")) && /Voiding does not refund anyone/.test(await text(page, "POS010")) && has(posts, "/pos/bill/void", (b) => b.number === "B9" && b.reason === "Wrong item"));
    await fill(f, [["Bill number", "B8"], ["Reason", "Wrong item"]]); await press(f, "Save");
    ok(W, "POS010 voiding the approver's own bill B8: 403 SELF_APPROVAL in words 'Someone else must approve a void on your own bill.'", /Someone else must approve a void on your own bill\./.test(await text(page, "POS010")));
    await fill(f, [["Bill number", "B11"], ["Reason", "Wrong item"]]); await press(f, "Save");
    ok(W, "POS010 voiding a held bill B11: 409 BILL_NOT_FINAL in words 'Only a finalised bill needs a void with approval.'", /Only a finalised bill needs a void with approval\./.test(await text(page, "POS010")));
    await noHScroll(page, W, "POS010");
    await org(page, "POS009"); f = formOf(page, "POS009", "Record a return"); await fill(f, [["Bill number", "B9"], ["Item SKU", "MILK-1"], ["Quantity", "1"], ["Batch (for batch-tracked items)", "B7"], ["Reason", "Leaking"]]); await press(f, "Save"); t = await text(page, "POS009");
    ok(W, "POS009 pos.approve: POST /pos/bill/return {number:B9, sku:MILK-1, qty:1, batch:B7, reason} → 'Return recorded. No refund has been issued.'; shield 'Needs approval rights, and not on your own bill.'", /Return recorded\. No refund has been issued\./.test(t) && /Needs approval rights, and not on your own bill/.test(t) && has(posts, "/pos/bill/return", (b) => b.number === "B9" && b.qty === 1 && b.batch === "B7"));
    await fill(f, [["Bill number", "B8"], ["Item SKU", "RICE1"], ["Quantity", "1"], ["Reason", "Torn"]]); await press(f, "Save");
    ok(W, "POS009 return on the approver's own bill B8: 403 SELF_APPROVAL in words 'Someone else must approve a return on your own bill.'", /Someone else must approve a return on your own bill\./.test(await text(page, "POS009")));
    ok(W, "POS009 honesty: no pay/refund-now/charge control among the buttons", !PAY_WORDS.test(await buttons(page, "POS009")));
    await noHScroll(page, W, "POS009"); await shot(page, W, "POS009-approver");
    noErrors(W, errs); await ctx.close(); }

  // ================= POS — manager (pos.view + pos.manage); no POS capability; not a member
  { const posts = []; const { ctx, page, errs } = await open({ width: W, api: orgApi({ caps: PMANAGE, data: mk({ view: true }, posts) }) });
    await org(page, "POS001"); let f = formOf(page, "POS001", "Add a counter"); await fill(f, [["Counter code", "C3"], ["Name", "Side counter"], ["Branch code", "MAIN"]]); await press(f, "Save");
    ok(W, "POS001 pos.manage: POST /pos/counters {code:C3, name, branch:MAIN} → 'Counter added.'", /Counter added\./.test(await text(page, "POS001")) && has(posts, "/pos/counters", (b) => b.code === "C3" && b.branch === "MAIN"));
    f = formOf(page, "POS001", "Assign a cashier"); await fill(f, [["Counter code", "C3"], ["Member's @handle", "@ravi"]]); await press(f, "Save");
    ok(W, "POS001 pos.manage: POST /pos/assignments {counter:C3, handle:@ravi} → 'Cashier assigned.'", /Cashier assigned\./.test(await text(page, "POS001")) && has(posts, "/pos/assignments", (b) => b.counter === "C3" && b.handle === "@ravi"));
    noErrors(W, errs); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width: W, api: orgApi({ caps: SVIEW, data: mk() }) });
    await org(page, "POS001"); ok(W, "POS001 without any pos capability: 'doesn't include counters' and 'doesn't include your counters'", /doesn't include counters/.test(await text(page, "POS001")) && /doesn't include your counters/.test(await text(page, "POS001")));
    await org(page, "POS008"); ok(W, "POS008 without any pos capability: 403 → 'Your role here doesn't include receipts'", /doesn't include receipts/.test(await text(page, "POS008")));
    noErrors(W, errs); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width: W, api: orgApi({ state: "notmember", data: mk({ view: true }) }) });
    await org(page, "POS014"); const t = await text(page, "POS014");
    ok(W, "POS014 when the server answers 403 NOT_A_MEMBER: no summary or shift of the Space is rendered", !/3 bills|@ravi|@sita/.test(t) && /doesn't include today's summary/.test(t));
    noErrors(W, errs); await ctx.close(); }

  // ================= account switch in the SAME browser context, and a stale response after a Space switch
  { let who = "A"; const seen = []; const { ctx, page, errs } = await open({ width: W, api: orgApi({ seen, spaces: (w) => (w === "B" ? [SPACE_B] : [SPACE_A]), who: () => who, caps: SVIEW, data: mk() }) });
    await org(page, "STR004"); const tA = await text(page, "STR004");
    who = "B"; await switchAccount(page, USER_B); await org(page, "STR004"); const tB = await text(page, "STR004"); const after = seen.filter((s) => s.who === "B");
    ok(W, "account switch A→B in one context: A saw Agro Traders/Old Mills; B sees Linen House and nothing of A", /Agro Traders/.test(tA) && /Linen House/.test(tB) && !/Agro Traders|Old Mills/.test(tB));
    ok(W, "after the switch /spaces was re-fetched and every Space-scoped call carries B's code", after.some((s) => s.path.endsWith("/spaces")) && after.filter((s) => !s.path.endsWith("/spaces")).every((s) => s.header === B));
    noErrors(W, errs); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width: W, api: orgApi({ spaces: [SPACE_A, SPACE_B], caps: SVIEW, data: mk() }) });
    await org(page, "STR010");
    await page.route(/\/api\/v8\/org\/store\/ledger/, async (route) => { if (route.request().headers()["x-howdi-space"] === A) await new Promise((r) => setTimeout(r, 1500)); return route.fallback(); });
    await pickSpace(page, "Sample Stores"); await page.waitForTimeout(150); await pickSpace(page, "Sample Residency"); await page.waitForTimeout(2500); const t = await text(page, "STR010");
    ok(W, "stale response discarded: after switching to Sample Residency the late Sample Stores ledger (Rice 25 kg) is not rendered; Bath towels is", /Bath towels/.test(t) && !/Rice 25 kg/.test(t));
    noErrors(W, errs); await ctx.close(); }
}

await finish();
