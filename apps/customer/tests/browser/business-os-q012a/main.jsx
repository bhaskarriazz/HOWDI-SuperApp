// Q-012A Business OS verification harness (contract double). Mounts the EXISTING Zen screens (SALES_WORK, BATCH16_WORK) and routes their
// requests through the REAL zenApi transport (offline tagging, 8 s read deadline, error envelope) into an in-memory double of the
// org-crm.cjs contract (capabilities, seller visibility, stage rules, response envelopes). Test-only: nothing reaches a server or storage.
import { createRoot } from "react-dom/client";
import { useMemo, useRef, useState } from "react";
import "../../../src/v8/zen/zen-kit.css";
import { zenApi } from "../../../src/v8/zen/zenApi.js";
import { SALES_WORK } from "../../../src/v8/zen/home/extra/orgSales.jsx";
import { BATCH16_WORK } from "../../../src/v8/zen/home/extra/orgBatch16.jsx";
import { STORE_WORK } from "../../../src/v8/zen/home/extra/orgStore.jsx";
import { WORK } from "../../../src/v8/zen/home/extra/orgWork.jsx";
import { claimAccountCaches, releaseAccountCaches } from "../../../src/howdiAccountCache.js";
import { useGet } from "../../../src/v8/zen/home/extra/org.jsx";

// Role grants as the migrations seed them (0003, 0007, 0008, 0009, 0010 at backend 136167f): there is no "seller" role; the sales role
// holds crm.sell only; only owner and manager hold any pos.* capability; catalog and packing hold stock.view only.
const CAPS = {
  owner: ["crm.view", "crm.manage", "crm.sell", "stock.view", "stock.manage", "pos.view", "pos.manage", "pos.sell", "pos.approve", "structure.view", "structure.manage", "members.view", "members.manage", "gro.view", "gro.manage", "gro.order", "gro.pick", "gro.deliver"],
  manager: ["crm.view", "crm.manage", "crm.sell", "stock.view", "stock.manage", "pos.view", "pos.manage", "pos.sell", "pos.approve", "structure.view", "members.view", "gro.view", "gro.manage", "gro.order", "gro.pick", "gro.deliver"],
  sales: ["crm.sell"], catalog: ["stock.view", "gro.view", "gro.manage"], packing: ["stock.view", "gro.view", "gro.pick"],
};
const ACCOUNTS = {
  101: { spaces: { "S-A": { role: "owner", handle: "owner_a" } } },
  404: { spaces: { "S-A": { role: "sales", handle: "seller_a" } } }, // the sales role (crm.sell only)
  202: { spaces: { "S-B": { role: "owner", handle: "owner_b" } } },
  303: { spaces: { "S-C": { role: "owner", handle: "owner_c" } } },
  505: { spaces: { "S-A": { role: "owner", handle: "owner_x" }, "S-B": { role: "owner", handle: "owner_x" } } },
  // 606 manager (all CRM, POS and stock capabilities, structure.view, no structure.manage); 707 catalog (stock.view only).
  606: { spaces: { "S-A": { role: "manager", handle: "manager_a" } } },
  707: { spaces: { "S-A": { role: "catalog", handle: "catalog_a" } } },
  808: { spaces: { "S-A": { role: "packing", handle: "packer_a" } } }, // gro.view + gro.pick + stock.view (0008, 0011)
  909: { handle: "visitor_v", spaces: {} }, 910: { handle: "visitor_w", spaces: {} }, // not members; they have asked to join S-A
};
const NEXT = { new: ["contacted", "qualified", "lost"], contacted: ["qualified", "lost"], qualified: ["proposal", "lost"], proposal: ["qualified", "won", "lost"], won: [], lost: [] };
const newDb = () => ({ n: 0, leads: {}, followups: {}, customers: {}, quotes: {}, orders: {}, catalogue: { WIDGET: 25000, BOLT: 1500 }, today: "2026-11-03", stock: [], low: [], batches: [], ledger: [], suppliers: [], counters: {}, shifts: [], shiftBy: {}, bills: {}, billSeq: 0, returns: [], receiptSeq: 0, items: {} });
const db = { "S-A": newDb(), "S-B": newDb(), "S-C": newDb() };
for (const sp of Object.keys(db)) db[sp].branches = ["MAIN"]; // branch codes, as the stock and transfer routes read them
// S-B has its own item and stock, so a result from S-A (Rice 1kg) can never be mistaken for S-B's.
db["S-B"].items = { TEA1: { sku: "TEA1", name: "Tea", unit: "pcs", price_paise: 1000, tracks_batches: false, barcode: null } };
db["S-B"].stock = [{ sku: "TEA1", name: "Tea", branch: "MAIN", on_hand: 5, unit: "pcs", low: false }];
// store (stock) and POS seed for S-A: one item below its reorder level, one batch, one ledger row, one counter, no shift yet
db["S-A"].stock = [{ sku: "RICE1", name: "Rice 1kg", branch: "MAIN", on_hand: 12, unit: "pcs", low: true }];
db["S-A"].low = [{ sku: "RICE1", name: "Rice 1kg", branch: "MAIN", on_hand: 12, reorder_level: 20 }];
db["S-A"].batches = [{ sku: "RICE1", name: "Rice 1kg", branch: "MAIN", batch_code: "B1", expiry_on: "2026-12-01", on_hand: 12 }];
db["S-A"].ledger = [{ id: 1, kind: "inward", name: "Rice 1kg", branch: "MAIN", created_at: "2026-11-02T10:00:00Z", ref: "GRN1", note: null }];
db["S-A"].suppliers = [{ code: "AGRO", name: "Agro Supplies", status: "active" }];
db["S-A"].counters = { C1: { code: "C1", name: "Front counter", branch: "MAIN", cashiers: 1, shift_open: false, status: "active" } };
db["S-A"].shifts = [];
db["S-A"].items = {
  RICE1: { sku: "RICE1", name: "Rice 1kg", unit: "pcs", price_paise: 4500, tracks_batches: false, barcode: null },
  SOAP1: { sku: "SOAP1", name: "Soap bar", unit: "pcs", price_paise: 2500, tracks_batches: false, barcode: null },
  MILK1: { sku: "MILK1", name: "Milk 500ml", unit: "pcs", price_paise: 3000, tracks_batches: true, barcode: null },
};
db["S-A"].stock.push({ sku: "SOAP1", name: "Soap bar", branch: "MAIN", on_hand: 20, unit: "pcs", low: false });
db["S-A"].stock.push({ sku: "SOAP1", name: "Soap bar", branch: "BACK", on_hand: 0, unit: "pcs", low: false });
db["S-A"].branches = ["MAIN", "BACK"];
db["S-A"].batches.push({ sku: "MILK1", name: "Milk 500ml", branch: "MAIN", batch_code: "M1", expiry_on: "2026-12-01", on_hand: 6 });
db["S-A"].batches.push({ sku: "MILK1", name: "Milk 500ml", branch: "MAIN", batch_code: "M0", expiry_on: "2026-10-01", on_hand: 4 });
db["S-A"].stock.push({ sku: "MILK1", name: "Milk 500ml", branch: "MAIN", on_hand: 10, unit: "pcs", low: false });
// seed: S-A has one lead assigned to the owner and one assigned to the seller; S-B has a lead that must never be visible to S-A
const seed = (space, rows) => rows.forEach((r) => { db[space].leads[r.code] = { ...r, activities: [] }; });
seed("S-A", [
  { code: "L1", name: "Asha Traders", phone: "9876500001", source: "walk-in", stage: "new", assigned: "owner_a", lost_reason: null, customer: null },
  { code: "L2", name: "Ravi Stores", phone: null, source: "web", stage: "qualified", assigned: "seller_a", lost_reason: null, customer: null },
]);
seed("S-B", [{ code: "L9", name: "Bharat Foods (other organisation)", phone: null, source: "web", stage: "new", assigned: "owner_b", lost_reason: null, customer: null }]);
db["S-A"].followups.F1 = { code: "F1", lead: "L1", name: "Asha Traders", kind: "call", due_on: "2026-11-02", note: "Call back", done: false, assigned: "owner_a" };
db["S-A"].territories = { NORTH: { code: "NORTH", name: "North zone", note: null, status: "active", sellers_list: [{ seller_handle: "owner_a" }] } };
db["S-A"].targets = { T1: { code: "T1", seller: "owner_a", metric: "leads_won", goal: 3, from: "2026-11-01", to: "2026-11-30", status: "active" } };
db["S-A"].customers.C1 = { code: "C1", name: "Existing Customer", phone: "9000000000", email: null };
db["S-A"].quotes.Q1 = { code: "Q1", lead: "L2", name: "Ravi Stores", status: "accepted", lines: [{ sku: "WIDGET", qty: 2 }], total_paise: 50000 };

// The backend error envelope (org-http.cjs): { status: "error", code, message }.
const fail = (status, code, message) => ({ status, body: { status: "error", code, message } });
const seeAll = (caps) => caps.includes("crm.view") || caps.includes("crm.manage");

function crmRoute(user, space, method, path, query, body) {
  const acct = ACCOUNTS[user]; const m = acct && acct.spaces[space];
  if (!m) return fail(403, "NOT_A_MEMBER", "You are not a member of this organisation.");
  const caps = CAPS[m.role]; const D = db[space]; const me = m.handle; const seesAll = seeAll(caps);
  const can = (...c) => c.some((x) => caps.includes(x));
  const need = (...c) => (can(...c) ? null : fail(403, "NOT_ALLOWED", "Your role cannot do this."));
  const visible = (lead) => seesAll || lead.assigned === me;
  const leadOr404 = (number) => { const l = D.leads[String(number || "").toUpperCase()]; return l && visible(l) ? l : null; };
  const view = (l) => ({ code: l.code, name: l.name, phone: l.phone, source: l.source, stage: l.stage, assigned_handle: l.assigned || null, lost_reason: l.lost_reason, customer: l.customer });
  const bad = (t) => fail(400, "INVALID_INPUT", t);
  const ok = (x) => ({ status: 200, body: x });
  const created = (x) => ({ status: 201, body: x });
  const s = `${method} ${path}`;
  // org-store (STR) — mirrors org-store.cjs capabilities and the stock envelopes ({ space, <key>: rows }). Bill flows are not in this double.
  if (s === "GET /api/v8/org/store/stock") { const e = need("stock.view"); if (e) return e; return ok({ stock: D.stock }); }
  if (s === "GET /api/v8/org/store/low") { const e = need("stock.view"); if (e) return e; return ok({ low: D.low }); }
  if (s === "GET /api/v8/org/store/batches") { const e = need("stock.view"); if (e) return e; return ok({ batches: D.batches }); }
  if (s === "GET /api/v8/org/store/ledger") { const e = need("stock.view"); if (e) return e; return ok({ ledger: D.ledger }); }
  if (s === "GET /api/v8/org/store/suppliers") { const e = need("stock.view"); if (e) return e; return ok({ suppliers: D.suppliers }); }
  if (s === "POST /api/v8/org/store/suppliers") { const e = need("stock.manage"); if (e) return e;
    const code = String(body.code || "").trim().toUpperCase(); if (!code || !String(body.name || "").trim()) return bad("Check the supplier details.");
    if (D.suppliers.some((x) => x.code === code)) return fail(409, "ALREADY_EXISTS", "A supplier with that code already exists.");
    D.suppliers.push({ code, name: String(body.name).trim(), status: "active" }); return created({ item: { code } }); }
  if (s === "POST /api/v8/org/store/reorder") { const e = need("stock.manage"); if (e) return e;
    const row = D.low.find((x) => x.sku === body.sku && x.branch === body.branch); if (!Number.isInteger(body.level) || body.level < 0) return bad("Check the level.");
    if (row) row.reorder_level = body.level; return ok({ result: { sku: body.sku, branch: body.branch, level: body.level } }); }
  if (s === "POST /api/v8/org/store/inward") { const e = need("stock.manage"); if (e) return e;
    const qty = Number(body.qty); if (!Number.isInteger(qty) || qty < 1) return bad("Check the quantity.");
    const row = D.stock.find((x) => x.sku === body.sku && x.branch === body.branch); if (!row) return fail(404, "NOT_FOUND", "There is no item with that SKU at that branch.");
    row.on_hand += qty; D.ledger.unshift({ id: D.ledger.length + 2, kind: "inward", name: row.name, branch: row.branch, created_at: "2026-11-03T10:00:00Z", ref: body.ref || null, note: null });
    return created({ item: { sku: row.sku, branch: row.branch, on_hand: row.on_hand } }); }
  if (s === "POST /api/v8/org/store/transfer") { const e = need("stock.manage"); if (e) return e;
    const qty = Number(body.qty); if (!Number.isInteger(qty) || qty < 1 || qty > 1000000) return bad("Check the quantity.");
    if (String(body.from || "").toUpperCase() === String(body.to || "").toUpperCase()) return bad("Choose two different branches.");
    const it = D.items[String(body.sku || "").toUpperCase()]; if (!it) return fail(404, "NOT_FOUND", "There is no item with that SKU.");
    for (const c of [body.from, body.to]) if (!(D.branches || []).includes(String(c).toUpperCase())) return fail(404, "NOT_FOUND", "There is no branch with that code.");
    const from = String(body.from).toUpperCase(), to = String(body.to).toUpperCase();
    const row = D.stock.find((x) => x.sku === it.sku && x.branch === from); const have = row ? row.on_hand : 0;
    if (have < qty) return fail(409, "NOT_ENOUGH_STOCK", `Only ${have} available at ${from}.`);
    row.on_hand -= qty; let dest = D.stock.find((x) => x.sku === it.sku && x.branch === to); if (!dest) { dest = { sku: it.sku, name: it.name, branch: to, on_hand: 0, unit: it.unit, low: false }; D.stock.push(dest); } dest.on_hand += qty;
    D.ledger.unshift({ id: D.ledger.length + 2, kind: "transfer_out", name: it.name, branch: from, created_at: "2026-11-03T11:00:00Z", ref: "TR-DEMO", note: null }, { id: D.ledger.length + 3, kind: "transfer_in", name: it.name, branch: to, created_at: "2026-11-03T11:00:00Z", ref: "TR-DEMO", note: null });
    return created({ item: { sku: it.sku, from, to, qty, ref: "TR-DEMO" } }); }
  if (s === "POST /api/v8/org/store/adjust") { const e = need("stock.manage"); if (e) return e;
    const delta = Number(body.delta); if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 1000000) return bad("Check the change.");
    const reason = String(body.reason || "").trim(); if (reason.length < 3 || reason.length > 200) return bad("Check the reason.");
    const it = D.items[String(body.sku || "").toUpperCase()]; if (!it) return fail(404, "NOT_FOUND", "There is no item with that SKU.");
    const branch = String(body.branch || "").toUpperCase(); if (!(D.branches || []).includes(branch)) return fail(404, "NOT_FOUND", "There is no branch with that code.");
    let row = D.stock.find((x) => x.sku === it.sku && x.branch === branch); const have = row ? row.on_hand : 0;
    if (have + delta < 0) return fail(409, "NOT_ENOUGH_STOCK", `Only ${have} on hand at ${branch}.`);
    if (!row) { row = { sku: it.sku, name: it.name, branch, on_hand: 0, unit: it.unit, low: false }; D.stock.push(row); }
    row.on_hand = have + delta; D.ledger.unshift({ id: D.ledger.length + 2, kind: "adjustment", name: it.name, branch, created_at: "2026-11-03T11:30:00Z", ref: null, note: reason });
    return created({ item: { sku: it.sku, branch, delta, on_hand: row.on_hand } }); }
  if (s === "GET /api/v8/org/store/items") { const e = need("stock.view"); if (e) return e;
    const rows = Object.values(D.items || {}).map((i) => ({ sku: i.sku, name: i.name, unit: i.unit, barcode: i.barcode, price_paise: i.price_paise, tracks_batches: i.tracks_batches, status: i.status || "active" }));
    return ok({ items: rows.sort((a, b) => a.status.localeCompare(b.status) || a.name.localeCompare(b.name)) }); }
  if (s === "POST /api/v8/org/store/items/archive") { const e = need("stock.manage"); if (e) return e;
    const it = D.items[String(body.sku || "").toUpperCase()]; if (!it) return fail(404, "NOT_FOUND", "There is no item with that SKU.");
    it.status = "archived"; return created({ item: { sku: it.sku, status: "archived" } }); }
  if (s === "POST /api/v8/org/store/items") { const e = need("stock.manage"); if (e) return e;
    if (!String(body.sku || "").trim() || !String(body.name || "").trim()) return bad("Check the item details.");
    const sku = String(body.sku).trim().toUpperCase();
    if (!D.items[sku]) D.items[sku] = { sku, name: String(body.name).trim(), unit: body.unit || "pcs", price_paise: Number.isInteger(body.price_paise) ? body.price_paise : 0, tracks_batches: !!body.tracks_batches, barcode: body.barcode || null, status: "active" };
    return created({ item: { sku, name: body.name } }); }
  // org-pos (POS): counters, cashiers, per-cashier shifts, summary and the bill flow. Mirrors org-pos.cjs rules and error codes.
  const today = "2026-11-03";
  const shiftOf = (h) => D.shiftBy[h] || null;
  const linePaise = (l) => l.qty * l.price_paise;
  const billView = (b) => { const sub = b.lines.reduce((a, l) => a + linePaise(l), 0);
    return { number: b.number, status: b.status, lines: b.lines.map((l) => ({ sku: l.sku, name: l.name, qty: l.qty, price_paise: l.price_paise, batch_code: l.batch_code, expiry_on: l.expiry_on, line_paise: linePaise(l) })),
      subtotal_paise: sub, discount_paise: b.discount_paise, discount_status: b.discount_status, discount_reason: b.discount_reason,
      total_paise: b.status === "finalised" ? b.total_paise : Math.max(0, sub - (b.discount_status === "approved" ? b.discount_paise : 0)), tender: b.tender, receipt_no: b.receipt_no }; };
  const billOr404 = (n) => D.bills[String(n || "").toUpperCase()] || null;
  const ownOrRefuse = (b) => (b.cashier === me ? null : fail(403, "NOT_YOUR_BILL", "This bill belongs to another cashier."));
  const editableOrRefuse = (b) => (b.status === "draft" ? null : fail(409, "BILL_NOT_EDITABLE", "Only a draft bill can be changed."));
  const stockRow = (sku, branch) => D.stock.find((x) => x.sku === sku && x.branch === branch);
  const batchRowOf = (sku, branch, code) => (D.batches || []).find((x) => x.sku === sku && x.branch === branch && x.batch_code === code);
  const itemOf = (key) => { const k = String(key || "").toUpperCase(); return Object.values(D.items).find((i) => i.status !== "archived" && (i.sku === k || i.barcode === key)) || null; };
  const billsOf = (filter) => Object.values(D.bills).filter(filter);
  if (s === "GET /api/v8/org/pos/counters") { const e = need("pos.view"); if (e) return e; return ok({ counters: Object.values(D.counters) }); }
  if (s === "GET /api/v8/org/pos/my-counters") { const e = need("pos.sell"); if (e) return e; return ok({ my_counters: [] }); }
  if (s === "POST /api/v8/org/pos/counters") { const e = need("pos.manage"); if (e) return e;
    const code = String(body.code || "").trim().toUpperCase(); if (!code || !String(body.name || "").trim()) return bad("Check the counter details.");
    if (D.counters[code]) return fail(409, "ALREADY_EXISTS", "A counter with that code already exists.");
    D.counters[code] = { code, name: body.name.trim(), branch: body.branch || "MAIN", cashiers: 0, shift_open: false, status: "active" }; return created({ result: { code } }); }
  if (s === "POST /api/v8/org/pos/assignments") { const e = need("pos.manage"); if (e) return e;
    const c = D.counters[String(body.counter || "").toUpperCase()]; if (!c) return fail(404, "NOT_FOUND", "There is no counter with that code.");
    c.cashiers += 1; return created({ result: { counter: c.code } }); }
  if (s === "GET /api/v8/org/pos/shift") { const e = need("pos.sell"); if (e) return e; const sh = shiftOf(me); return ok({ shift: sh ? { counter: sh.counter, branch: sh.branch, opening_float_paise: sh.opening_float_paise, opened_at: sh.opened_at } : null }); }
  if (s === "POST /api/v8/org/pos/shift/open") { const e = need("pos.sell"); if (e) return e;
    if (shiftOf(me)) return fail(409, "SHIFT_OPEN", "You already have an open shift.");
    const c = D.counters[String(body.counter || "").toUpperCase()]; if (!c) return fail(404, "NOT_FOUND", "There is no counter with that code.");
    if (!Number.isInteger(body.opening_float_paise) || body.opening_float_paise < 0) return bad("Check the opening float.");
    const sh = { counter: c.code, branch: c.branch, handle: me, opening_float_paise: body.opening_float_paise, opened_at: "2026-11-03T09:00:00Z", status: "open" };
    D.shiftBy[me] = sh; c.shift_open = true; return created({ shift: sh }); }
  if (s === "POST /api/v8/org/pos/shift/close") { const e = need("pos.sell"); if (e) return e;
    const sh = shiftOf(me); if (!sh) return fail(404, "NOT_FOUND", "You have no open shift.");
    const counted = Number(body.counted_cash_paise); if (!Number.isInteger(counted) || counted < 0) return bad("Check the counted cash.");
    const closed = { counter: sh.counter, handle: me, status: "closed", opened_at: sh.opened_at, counted_cash_paise: counted, expected_cash_paise: sh.opening_float_paise, variance_paise: counted - sh.opening_float_paise };
    D.shifts.push(closed); if (D.counters[sh.counter]) D.counters[sh.counter].shift_open = false; delete D.shiftBy[me]; return ok({ shift: closed }); }
  if (s === "GET /api/v8/org/pos/shifts") { const e = need("pos.view"); if (e) return e; return ok({ shifts: D.shifts }); }
  if (s === "GET /api/v8/org/pos/summary") { const e = need("pos.view"); if (e) return e;
    const fin = billsOf((b) => b.status === "finalised"); const ret = D.returns.reduce((a, r) => a + r.qty, 0);
    return ok({ summary: { bills: fin.length, total_paise: fin.reduce((a, b) => a + b.total_paise, 0), voided: billsOf((b) => b.status === "voided").length, held: billsOf((b) => b.status === "held").length, returned_units: ret } }); }
  if (s === "GET /api/v8/org/pos/lookup") { const e = need("pos.sell"); if (e) return e; if (!shiftOf(me)) return fail(409, "NO_OPEN_SHIFT", "Open a shift first.");
    const term = String(query.q || "").trim(); if (!term || term.length > 60) return bad("Check the search.");
    const rows = Object.values(D.items).filter((i) => i.status !== "archived").filter((i) => i.sku === term.toUpperCase() || (i.barcode && i.barcode === term) || i.name.toLowerCase().includes(term.toLowerCase())).map((i) => ({ sku: i.sku, name: i.name, unit: i.unit, price_paise: i.price_paise, tracks_batches: i.tracks_batches, on_hand: (stockRow(i.sku, shiftOf(me).branch) || { on_hand: 0 }).on_hand }));
    return ok({ lookup: rows }); }
  if (s === "GET /api/v8/org/pos/batches") { const e = need("pos.sell"); if (e) return e;
    const b = billOr404(query.number); if (!b) return fail(404, "NOT_FOUND", "There is no bill with that number."); const own = ownOrRefuse(b); if (own) return own;
    const it = itemOf(query.sku); if (!it) return fail(404, "NOT_FOUND", "No active item matches that SKU or barcode.");
    if (!it.tracks_batches) return ok({ batches: [] });
    const rows = (D.batches || []).filter((x) => x.sku === it.sku && x.branch === b.branch).sort((x, y) => x.expiry_on.localeCompare(y.expiry_on)).map((x) => ({ batch: x.batch_code, on_hand: x.on_hand, expiry_on: x.expiry_on, expired: x.expiry_on < today }));
    return ok({ batches: rows }); }
  if (s === "GET /api/v8/org/pos/bill") { const b = billOr404(query.number); if (!b) return fail(404, "NOT_FOUND", "There is no bill with that number.");
    if (!seesAll && !caps.includes("pos.view")) { const e = need("pos.sell"); if (e) return e; const own = ownOrRefuse(b); if (own) return own; }
    return ok({ bill: billView(b) }); }
  if (s === "GET /api/v8/org/pos/bills") { const all = caps.includes("pos.view"); if (!all) { const e = need("pos.sell"); if (e) return e; }
    const st = ["draft", "held", "finalised", "voided"].includes(query.status) ? query.status : null;
    const rows = billsOf((b) => (all || b.cashier === me) && (!st || b.status === st)).sort((x, y) => (y.seq - x.seq))
      .map((b) => ({ number: b.number, status: b.status, discount_status: b.discount_status, total_paise: b.total_paise, tender: b.tender, receipt_no: b.receipt_no, created_at: b.created_at, counter: b.counter }));
    return ok({ bills: rows }); }
  if (s === "GET /api/v8/org/pos/discounts") { const e = need("pos.approve"); if (e) return e;
    return ok({ discounts: billsOf((b) => b.discount_status === "pending" && ["draft", "held"].includes(b.status)).map((b) => ({ number: b.number, discount_paise: b.discount_paise, discount_reason: b.discount_reason })) }); }
  if (s === "POST /api/v8/org/pos/bill/new") { const e = need("pos.sell"); if (e) return e;
    const sh = shiftOf(me); if (!sh) return fail(409, "NO_OPEN_SHIFT", "Open a shift first.");
    D.billSeq += 1; const number = "B" + (100 + D.billSeq);
    D.bills[number] = { number, seq: D.billSeq, status: "draft", cashier: me, counter: sh.counter, branch: sh.branch, lines: [], discount_paise: 0, discount_status: "none", discount_reason: null, total_paise: 0, tender: null, receipt_no: null, created_at: "2026-11-03T09:30:00Z" };
    return created({ bill: billView(D.bills[number]) }); }
  if (s === "POST /api/v8/org/pos/bill/line") { const e = need("pos.sell"); if (e) return e;
    const b = billOr404(body.number); if (!b) return fail(404, "NOT_FOUND", "There is no bill with that number."); const own = ownOrRefuse(b); if (own) return own; const ed = editableOrRefuse(b); if (ed) return ed;
    const qty = body.qty == null ? 1 : Number(body.qty); if (!Number.isInteger(qty) || qty < 1 || qty > 100000) return bad("Check the quantity.");
    const it = itemOf(body.sku || body.barcode); if (!it) return fail(404, "NOT_FOUND", "No active item matches that SKU or barcode.");
    let batch = null, expiry = null;
    if (it.tracks_batches) {
      batch = String(body.batch || "").trim().toUpperCase(); if (!batch) return fail(409, "BATCH_SELECTION_REQUIRED", "Choose a batch for this item.");
      const bs = batchRowOf(it.sku, b.branch, batch); if (!bs) return fail(404, "NOT_FOUND", "That batch has no stock at this branch.");
      if (bs.expiry_on < today) return fail(409, "BATCH_EXPIRED", "That batch has expired and cannot be sold.");
      const already = b.lines.filter((l) => l.sku === it.sku && l.batch_code === batch).reduce((a, l) => a + l.qty, 0);
      if (already + qty > bs.on_hand) return fail(409, "NOT_ENOUGH_STOCK", `Only ${bs.on_hand} in batch ${batch}.`);
      expiry = bs.expiry_on;
    }
    b.lines.push({ sku: it.sku, name: it.name, qty, price_paise: it.price_paise, batch_code: batch, expiry_on: expiry });
    return created({ bill: billView(b) }); }
  if (s === "POST /api/v8/org/pos/bill/line/remove") { const e = need("pos.sell"); if (e) return e;
    const b = billOr404(body.number); if (!b) return fail(404, "NOT_FOUND", "There is no bill with that number."); const own = ownOrRefuse(b); if (own) return own; const ed = editableOrRefuse(b); if (ed) return ed;
    const pos = Number(body.position); if (!Number.isInteger(pos) || pos < 1) return bad("Check the line.");
    if (!b.lines[pos - 1]) return fail(404, "NOT_FOUND", "There is no such line.");
    b.lines.splice(pos - 1, 1); return ok({ bill: billView(b) }); }
  if (s === "POST /api/v8/org/pos/bill/hold") { const e = need("pos.sell"); if (e) return e;
    const b = billOr404(body.number); if (!b) return fail(404, "NOT_FOUND", "There is no bill with that number."); const own = ownOrRefuse(b); if (own) return own;
    const resume = body.resume === true; const from = resume ? "held" : "draft", to = resume ? "draft" : "held";
    if (b.status !== from) return fail(409, "BILL_NOT_EDITABLE", `Only a ${from} bill can be ${resume ? "resumed" : "held"}.`);
    if (!resume && !b.lines.length) return fail(409, "EMPTY_BILL", "Add an item before holding.");
    b.status = to; return ok({ bill: billView(b) }); }
  if (s === "POST /api/v8/org/pos/bill/discount") { const e = need("pos.sell"); if (e) return e;
    const b = billOr404(body.number); if (!b) return fail(404, "NOT_FOUND", "There is no bill with that number."); const own = ownOrRefuse(b); if (own) return own; const ed = editableOrRefuse(b); if (ed) return ed;
    const amt = Number(body.discount_paise); if (!Number.isInteger(amt) || amt < 0) return bad("Check the discount.");
    const reason = amt ? String(body.reason || "").trim() : null; if (amt && (reason.length < 3 || reason.length > 120)) return bad("Check the reason.");
    const sub = b.lines.reduce((a, l) => a + linePaise(l), 0); if (amt > sub) return fail(409, "DISCOUNT_TOO_LARGE", "A discount cannot exceed the bill subtotal.");
    b.discount_paise = amt; b.discount_status = amt ? "pending" : "none"; b.discount_reason = reason; return ok({ bill: billView(b) }); }
  if (s === "POST /api/v8/org/pos/bill/discount/decide") { const e = need("pos.approve"); if (e) return e;
    const b = billOr404(body.number); if (!b) return fail(404, "NOT_FOUND", "There is no bill with that number.");
    if (b.cashier === me) return fail(403, "SELF_APPROVAL", "Someone else must approve a discount on your own bill.");
    if (b.discount_status !== "pending") return fail(409, "NOT_PENDING", "That discount is not waiting for approval.");
    b.discount_status = body.approve === true ? "approved" : "rejected"; return ok({ bill: billView(b) }); }
  if (s === "POST /api/v8/org/pos/bill/finalise") { const e = need("pos.sell"); if (e) return e;
    const tender = ["cash", "upi", "card"].includes(body.tender) ? body.tender : null; if (!tender) return bad("Choose how the customer paid: cash, upi or card.");
    const b = billOr404(body.number); if (!b) return fail(404, "NOT_FOUND", "There is no bill with that number."); const own = ownOrRefuse(b); if (own) return own; const ed = editableOrRefuse(b); if (ed) return ed;
    if (b.discount_status === "pending" || b.discount_status === "rejected") return fail(409, "DISCOUNT_NOT_APPROVED", "The discount needs approval first, or remove it.");
    if (!b.lines.length) return fail(409, "EMPTY_BILL", "Add an item first.");
    const per = {}; for (const l of b.lines) { const k = l.sku + "|" + (l.batch_code || ""); per[k] = per[k] || { sku: l.sku, batch: l.batch_code, qty: 0 }; per[k].qty += l.qty; }
    for (const v of Object.values(per)) {
      if (v.batch) { const bs = batchRowOf(v.sku, b.branch, v.batch); if (!bs || bs.on_hand < v.qty) return fail(409, "NOT_ENOUGH_STOCK", `Only ${bs ? bs.on_hand : 0} of ${v.sku} in batch ${v.batch}.`); }
      else { const row = stockRow(v.sku, b.branch); const have = row ? row.on_hand : 0; if (have < v.qty) return fail(409, "NOT_ENOUGH_STOCK", `Only ${have} of ${v.sku} in stock at this branch.`); }
    }
    const sub = b.lines.reduce((a, l) => a + linePaise(l), 0); const total = Math.max(0, sub - (b.discount_status === "approved" ? b.discount_paise : 0));
    for (const v of Object.values(per)) { if (v.batch) batchRowOf(v.sku, b.branch, v.batch).on_hand -= v.qty; stockRow(v.sku, b.branch).on_hand -= v.qty; }
    D.receiptSeq += 1; b.status = "finalised"; b.total_paise = total; b.tender = tender; b.receipt_no = "R" + (100 + D.receiptSeq);
    return ok({ bill: billView(b) }); }
  if (s === "POST /api/v8/org/pos/bill/abandon") { const e = need("pos.sell"); if (e) return e;
    const b = billOr404(body.number); if (!b) return fail(404, "NOT_FOUND", "There is no bill with that number."); const own = ownOrRefuse(b); if (own) return own;
    const reason = String(body.reason || "").trim(); if (reason.length < 3 || reason.length > 200) return bad("Check the reason.");
    if (!["draft", "held"].includes(b.status)) return fail(409, "BILL_NOT_EDITABLE", "This bill is already finalised or void; use a void with approval.");
    b.status = "voided"; return ok({ bill: billView(b) }); }
  if (s === "POST /api/v8/org/pos/bill/void") { const e = need("pos.approve"); if (e) return e;
    const reason = String(body.reason || "").trim(); if (reason.length < 3 || reason.length > 200) return bad("Check the reason.");
    const b = billOr404(body.number); if (!b) return fail(404, "NOT_FOUND", "There is no bill with that number.");
    if (b.status !== "finalised") return fail(409, "BILL_NOT_FINAL", "Only a finalised bill needs a void with approval.");
    if (b.cashier === me) return fail(403, "SELF_APPROVAL", "Someone else must approve a void on your own bill.");
    if (D.returns.some((r) => r.bill === b.number)) return fail(409, "HAS_RETURNS", "This bill already has returns recorded.");
    for (const l of b.lines) { if (l.batch_code) batchRowOf(l.sku, b.branch, l.batch_code).on_hand += l.qty; stockRow(l.sku, b.branch).on_hand += l.qty; }
    b.status = "voided"; return ok({ bill: billView(b) }); }
  if (s === "POST /api/v8/org/pos/bill/return") { const e = need("pos.approve"); if (e) return e;
    const qty = Number(body.qty); if (!Number.isInteger(qty) || qty < 1) return bad("Check the quantity.");
    const reason = String(body.reason || "").trim(); if (reason.length < 3 || reason.length > 200) return bad("Check the reason.");
    const b = billOr404(body.number); if (!b) return fail(404, "NOT_FOUND", "There is no bill with that number.");
    if (b.status !== "finalised") return fail(409, "BILL_NOT_FINAL", "Returns can only be recorded against a finalised bill.");
    if (b.cashier === me) return fail(403, "SELF_APPROVAL", "Someone else must approve a return on your own bill.");
    const it = D.items[String(body.sku || "").toUpperCase()]; if (!it) return fail(404, "NOT_FOUND", "There is no item with that SKU.");
    const sold = b.lines.filter((l) => l.sku === it.sku).reduce((a, l) => a + l.qty, 0);
    const back = D.returns.filter((r) => r.bill === b.number && r.sku === it.sku).reduce((a, r) => a + r.qty, 0);
    if (qty > sold - back) return fail(409, "RETURN_TOO_LARGE", `Only ${sold - back} of ${it.sku} can still be returned on this bill.`);
    let rb = null;
    if (it.tracks_batches) { rb = String(body.batch || "").trim().toUpperCase(); if (!rb) return fail(409, "BATCH_SELECTION_REQUIRED", "Say which batch is being returned.");
      const soldB = b.lines.filter((l) => l.sku === it.sku && l.batch_code === rb).reduce((a, l) => a + l.qty, 0);
      const backB = D.returns.filter((r) => r.bill === b.number && r.sku === it.sku && r.batch === rb).reduce((a, r) => a + r.qty, 0);
      if (qty > soldB - backB) return fail(409, "RETURN_TOO_LARGE", `Only ${soldB - backB} of batch ${rb} can still be returned on this bill.`); }
    D.returns.push({ bill: b.number, sku: it.sku, qty, batch: rb, reason });
    if (rb) batchRowOf(it.sku, b.branch, rb).on_hand += qty; stockRow(it.sku, b.branch).on_hand += qty;
    return created({ number: b.number, sku: it.sku, qty, refund_status: "not_issued" }); }
  // org-crm2 reads (CRM013 territories, CRM014 targets). Mutations on these routes are not in this double.
  if (s === "GET /api/v8/org/crm2/territories") { const e = need("crm.view", "crm.manage", "crm.sell"); if (e) return e;
    return ok({ rows: Object.values(D.territories || {}).map((t) => ({ ...t, sellers: t.sellers_list.length, leads: Object.values(D.leads).filter((l) => l.territory === t.code).length, won: 0 })) }); }
  if (s === "GET /api/v8/org/crm2/territory-report") { const e = need("crm.view", "crm.manage"); if (e) return e;
    const ls = Object.values(D.leads); if (!ls.length) return ok({ rows: [] });
    return ok({ rows: [{ territory: "NONE", name: "No territory", leads: ls.length, won: ls.filter((l) => l.stage === "won").length, open: ls.filter((l) => !["won", "lost"].includes(l.stage)).length, unassigned: ls.filter((l) => !l.assigned && !["won", "lost"].includes(l.stage)).length, orders_paise: 0 }] }); }
  if (s === "GET /api/v8/org/crm2/targets") { const e = need("crm.view", "crm.manage", "crm.sell"); if (e) return e;
    return ok({ rows: Object.values(D.targets || {}).filter((t) => seesAll || t.seller === me).map((t) => ({ code: t.code, seller_handle: t.seller, metric: t.metric, goal: String(t.goal), actual: "0", percent: 0, from: t.from, to: t.to, status: t.status })) }); }
  // org-crm2 writes (CRM013 territories and routing, CRM014 targets). Mirrors org-crm2.cjs checks and messages; manage only.
  const memberByHandle = (h) => { const hh = String(h || "").replace(/^@/, ""); const a = Object.values(ACCOUNTS).find((x) => x.spaces[space] && x.spaces[space].handle === hh); return a ? a.spaces[space].handle : null; };
  const handleInput = (h) => { if (!/^[A-Za-z0-9_.]{2,40}$/.test(String(h || "").replace(/^@/, ""))) return null; return memberByHandle(h); };
  if (s === "POST /api/v8/org/crm2/territories") { const e = need("crm.manage"); if (e) return e;
    const name = String(body.name || "").trim(); if (!name || name.length > 60) return bad("Check the name.");
    if (Object.values(D.territories || {}).some((t) => t.name === name)) return fail(409, "ALREADY_EXISTS", "A territory with that name exists.");
    D.n += 1; const code = `TR${100 + D.n}`; D.territories = D.territories || {}; D.territories[code] = { code, name, note: body.note ? String(body.note).trim() : null, status: "active", sellers_list: [] };
    return created({ item: { code, name, status: "active" } }); }
  if (s === "POST /api/v8/org/crm2/territories/close") { const e = need("crm.manage"); if (e) return e;
    const t = (D.territories || {})[String(body.code || "").toUpperCase()]; if (!t) return fail(404, "NOT_FOUND", "There is no territory with that code.");
    if (t.status === "closed") return fail(409, "BAD_TRANSITION", "Already closed."); t.status = "closed"; return ok({ item: { code: t.code, status: "closed" } }); }
  if (s === "POST /api/v8/org/crm2/territories/seller") { const e = need("crm.manage"); if (e) return e;
    const t = (D.territories || {})[String(body.code || "").toUpperCase()]; if (!t) return fail(404, "NOT_FOUND", "There is no territory with that code.");
    if (t.status !== "active") return fail(409, "BAD_TRANSITION", "That territory is closed.");
    const h = handleInput(body.handle); if (!h) return fail(404, "PERSON_NOT_FOUND", "No HOWDI member has that @handle.");
    const on = body.active !== false;
    if (on && !t.sellers_list.some((x) => x.seller_handle === h)) t.sellers_list.push({ seller_handle: h });
    if (!on) t.sellers_list = t.sellers_list.filter((x) => x.seller_handle !== h);
    return created({ item: { code: t.code, seller_handle: h, active: on } }); }
  if (s === "POST /api/v8/org/crm2/territories/route") { const e = need("crm.manage"); if (e) return e;
    const t = (D.territories || {})[String(body.territory || "").toUpperCase()]; if (!t) return fail(404, "NOT_FOUND", "There is no territory with that code.");
    if (t.status !== "active") return fail(409, "BAD_TRANSITION", "That territory is closed.");
    const l = D.leads[String(body.number || "").toUpperCase()]; if (!l) return fail(404, "NOT_FOUND", "There is no lead with that number.");
    if (["won", "lost"].includes(l.stage)) return fail(409, "BAD_TRANSITION", "A closed lead cannot be moved.");
    l.territory = t.code;
    if (!l.assigned && t.sellers_list.length) {
      const open = (h) => Object.values(D.leads).filter((x) => x.assigned === h && !["won", "lost"].includes(x.stage)).length;
      l.assigned = t.sellers_list.map((x) => x.seller_handle).sort((a, b) => open(a) - open(b))[0];
    }
    return created({ item: { number: l.code, territory: t.code, assigned_handle: l.assigned || null } }); }
  if (s === "POST /api/v8/org/crm2/targets") { const e = need("crm.manage"); if (e) return e;
    const metric = ["orders_paise", "leads_won", "activities"].includes(body.metric) ? body.metric : null; if (!metric) return bad("Choose what the target measures.");
    const goal = Number(body.goal); if (!Number.isInteger(goal) || goal < 1 || goal > 1e11) return bad("Check the goal.");
    const a = String(body.from || ""), z = String(body.to || ""); if (!/^\d{4}-\d{2}-\d{2}$/.test(a) || !/^\d{4}-\d{2}-\d{2}$/.test(z)) return bad("Check the dates.");
    if (z < a) return bad("The end is before the start.");
    if ((Date.parse(z) - Date.parse(a)) / 86400000 > 366) return bad("A target period is at most a year.");
    const h = handleInput(body.handle); if (!h) return fail(404, "PERSON_NOT_FOUND", "No HOWDI member has that @handle.");
    if (Object.values(D.targets || {}).some((t) => t.seller === h && t.metric === metric && t.from === a && t.to === z && t.status === "active")) return fail(409, "ALREADY_EXISTS", "That person already has this target for the period. Cancel it first to replace it.");
    D.n += 1; const code = `TG${100 + D.n}`; D.targets = D.targets || {}; D.targets[code] = { code, seller: h, metric, goal, from: a, to: z, status: "active" };
    return created({ item: { code, metric, goal, from: a, to: z, status: "active" } }); }
  if (s === "POST /api/v8/org/crm2/targets/cancel") { const e = need("crm.manage"); if (e) return e;
    const t = (D.targets || {})[String(body.code || "").toUpperCase()]; if (!t) return fail(404, "NOT_FOUND", "There is no target with that code.");
    t.status = "cancelled"; return ok({ item: { code: t.code, status: "cancelled" } }); }
  if (s === "GET /api/v8/org/crm/report") { const e = need("crm.view", "crm.manage"); if (e) return e;
    const stages = {}; Object.values(D.leads).forEach((l) => { stages[l.stage] = (stages[l.stage] || 0) + 1; });
    return ok({ item: { stages: Object.entries(stages).map(([stage, n]) => ({ stage, n })), by_seller: [], followups_open: { n: Object.values(D.followups).filter((f) => !f.done).length, overdue: 0 },
      quotes: Object.values(D.quotes).map((q) => ({ status: q.status, n: 1 })), orders: { n: Object.keys(D.orders).length, total_paise: 0 }, activities_30d: [] } }); }
  if (s === "GET /api/v8/org/crm/leads") { const e = need("crm.view", "crm.manage", "crm.sell"); if (e) return e;
    return ok({ rows: Object.values(D.leads).filter(visible).map(view).reverse() }); }
  if (s === "GET /api/v8/org/crm/lead") { const e = need("crm.view", "crm.manage", "crm.sell"); if (e) return e;
    const l = leadOr404(query.number); if (!l) return fail(404, "NOT_FOUND", "There is no lead with that number.");
    return ok({ item: { ...view(l), activities: l.activities } }); }
  if (s === "POST /api/v8/org/crm/leads") { const e = need("crm.manage", "crm.sell"); if (e) return e;
    const name = String(body.name || "").trim(); if (!name || name.length > 100) return bad("Check the name.");
    D.n += 1; const code = `L${100 + D.n}`; D.leads[code] = { code, name, phone: body.phone || null, source: body.source || null, stage: "new", assigned: null, lost_reason: null, customer: null, activities: [] };
    return created({ item: view(D.leads[code]) }); }
  if (s === "POST /api/v8/org/crm/leads/import") { const e = need("crm.manage"); if (e) return e;
    if (!Array.isArray(body.rows) || !body.rows.length || body.rows.length > 200) return bad("Send between 1 and 200 rows.");
    let added = 0; const skipped = [];
    body.rows.forEach((r, i) => { const name = String((r && r.name) || "").trim(); if (!name) skipped.push({ row: i + 1, why: "Check the name." }); else { D.n += 1; const code = `L${100 + D.n}`; D.leads[code] = { code, name, phone: r.phone || null, source: "import", stage: "new", assigned: null, lost_reason: null, customer: null, activities: [] }; added++; } });
    return created({ item: { added, skipped } }); }
  if (s === "POST /api/v8/org/crm/leads/assign") { const e = need("crm.manage"); if (e) return e;
    const l = leadOr404(body.number); if (!l) return fail(404, "NOT_FOUND", "There is no lead with that number.");
    const target = Object.values(ACCOUNTS).find((a) => a.spaces[space] && a.spaces[space].handle === String(body.handle || "").replace(/^@/, ""));
    if (!target) return fail(404, "PERSON_NOT_FOUND", "No member of this organisation has that handle.");
    l.assigned = target.spaces[space].handle; return ok({ item: view(l) }); }
  if (s === "POST /api/v8/org/crm/leads/stage") { const e = need("crm.manage", "crm.sell"); if (e) return e;
    const l = leadOr404(body.number); if (!l) return fail(404, "NOT_FOUND", "There is no lead with that number.");
    if (!(NEXT[l.stage] || []).includes(body.stage)) return bad("That stage change is not allowed.");
    if (body.stage === "lost" && String(body.reason || "").trim().length < 2) return bad("Check the reason.");
    l.stage = body.stage; if (body.stage === "lost") l.lost_reason = String(body.reason).trim(); return ok({ item: view(l) }); }
  if (s === "POST /api/v8/org/crm/leads/activity") { const e = need("crm.manage", "crm.sell"); if (e) return e;
    const l = leadOr404(body.number); if (!l) return fail(404, "NOT_FOUND", "There is no lead with that number.");
    l.activities.push({ kind: body.kind, happened_on: D.today, summary: String(body.summary || "").trim() }); return created({ item: { lead: l.code } }); }
  if (s === "POST /api/v8/org/crm/leads/convert") { const e = need("crm.manage"); if (e) return e;
    const l = leadOr404(body.number); if (!l) return fail(404, "NOT_FOUND", "There is no lead with that number.");
    D.n += 1; const code = `C${100 + D.n}`; D.customers[code] = { code, name: l.name, phone: l.phone, email: null }; l.customer = code; return created({ item: { code } }); }
  if (s === "GET /api/v8/org/crm/followups") { const e = need("crm.view", "crm.manage", "crm.sell"); if (e) return e;
    return ok({ rows: Object.values(D.followups).filter((f) => !f.done && (seesAll || f.assigned === me)).map((f) => ({ code: f.code, name: f.name, kind: f.kind, due_on: f.due_on, note: f.note, overdue: f.due_on < D.today, assigned_handle: f.assigned })) }); }
  if (s === "POST /api/v8/org/crm/followups") { const e = need("crm.manage", "crm.sell"); if (e) return e;
    const l = leadOr404(body.number); if (!l) return fail(404, "NOT_FOUND", "There is no lead with that number.");
    D.n += 1; const code = `F${100 + D.n}`; D.followups[code] = { code, lead: l.code, name: l.name, kind: body.kind, due_on: body.due_on, note: body.note || null, done: false, assigned: l.assigned }; return created({ item: { code } }); }
  if (s === "POST /api/v8/org/crm/followups/close") { const e = need("crm.manage", "crm.sell"); if (e) return e;
    const f = D.followups[String(body.code || "")]; if (!f || !(seesAll || f.assigned === me)) return fail(404, "NOT_FOUND", "There is no follow-up with that code.");
    f.done = true; return ok({ item: { code: f.code } }); }
  if (s === "GET /api/v8/org/crm/customers") { const e = need("crm.view", "crm.manage"); if (e) return e; return ok({ rows: Object.values(D.customers) }); }
  if (s === "POST /api/v8/org/crm/customers") { const e = need("crm.manage"); if (e) return e;
    const name = String(body.name || "").trim(); if (!name) return bad("Check the name.");
    D.n += 1; const code = `C${100 + D.n}`; D.customers[code] = { code, name, phone: body.phone || null, email: body.email || null }; return created({ item: { code } }); }
  if (s === "GET /api/v8/org/crm/quotes") { const e = need("crm.view", "crm.manage", "crm.sell"); if (e) return e;
    return ok({ rows: Object.values(D.quotes).filter((q) => seesAll || (D.leads[q.lead] && D.leads[q.lead].assigned === me)).map((q) => ({ code: q.code, name: q.name, status: q.status, total_paise: q.total_paise })) }); }
  // org-crm2 salesReport, after the route layer: seller ids become @handles; bigint totals are text, as pg returns them.
  // Date filtering is the server's; the double records the period it was asked for and returns all-time numbers.
  if (s === "GET /api/v8/org/crm2/report") { const e = need("crm.view", "crm.manage"); if (e) return e;
    for (const [k, w] of [["from", "the start"], ["to", "the end"]]) if (query[k] && !/^\d{4}-\d{2}-\d{2}$/.test(query[k])) return bad(`Check ${w}.`);
    const leads = Object.values(D.leads); const conf = Object.values(D.orders).filter((o) => o.status === "confirmed");
    const quotes = Object.entries(Object.values(D.quotes).reduce((a, x) => ({ ...a, [x.status]: (a[x.status] || 0) + 1 }), {})).sort().map(([status, n]) => ({ status, n }));
    const sellers = [...new Set(leads.map((l) => l.assigned || null))];
    const by = sellers.map((h) => { const mine = leads.filter((l) => (l.assigned || null) === h); const paise = conf.filter((o) => mine.some((l) => l.code === (D.quotes[o.quote] || {}).lead)).reduce((a, o) => a + o.total_paise, 0);
      return { seller_handle: h, leads: mine.length, won: mine.filter((l) => l.stage === "won").length, orders_paise: String(paise) }; }).sort((a, b) => b.leads - a.leads);
    return ok({ item: { from: query.from || null, to: query.to || null, leads_created: leads.length, quotes, orders: { n: conf.length, total_paise: String(conf.reduce((a, o) => a + o.total_paise, 0)) }, by_seller: by, commission: "not_available" } }); }
  if (s === "GET /api/v8/org/crm/quote") { const e = need("crm.view", "crm.manage", "crm.sell"); if (e) return e;
    const q = D.quotes[String(query.code || "").toUpperCase()]; if (!q) return fail(404, "NOT_FOUND", "There is no quotation with that number.");
    if (!leadOr404(q.lead)) return fail(404, "NOT_FOUND", "There is no lead with that number.");
    const lines = q.lines.map((l) => ({ sku: l.sku, name: l.sku, qty: l.qty, price_paise: D.catalogue[l.sku], line_paise: D.catalogue[l.sku] * l.qty }));
    return ok({ item: { code: q.code, status: q.status, lines, total_paise: lines.reduce((a, l) => a + l.line_paise, 0) } }); }
  if (s === "POST /api/v8/org/crm/quotes") { const e = need("crm.manage", "crm.sell"); if (e) return e;
    const l = leadOr404(body.number); if (!l) return fail(404, "NOT_FOUND", "There is no lead with that number.");
    const lines = Array.isArray(body.lines) ? body.lines : []; if (!lines.length) return bad("Add at least one item.");
    let total = 0; for (const x of lines) { if (!(x.sku in D.catalogue)) return bad(`Unknown item ${x.sku}.`); if (!Number.isInteger(x.qty) || x.qty < 1) return bad("Check the quantity."); total += D.catalogue[x.sku] * x.qty; }
    D.n += 1; const code = `Q${100 + D.n}`; D.quotes[code] = { code, lead: l.code, name: l.name, status: "draft", lines, total_paise: total }; return created({ item: { code, total_paise: total } }); }
  if (s === "POST /api/v8/org/crm/quotes/status") { const e = need("crm.manage", "crm.sell"); if (e) return e;
    const q = D.quotes[String(body.code || "")]; if (!q || !(seesAll || (D.leads[q.lead] && D.leads[q.lead].assigned === me))) return fail(404, "NOT_FOUND", "There is no quotation with that code.");
    const allowed = { draft: ["sent", "rejected"], sent: ["accepted", "rejected"], accepted: [], rejected: [] };
    if (!allowed[q.status].includes(body.status)) return bad("That quotation status change is not allowed.");
    q.status = body.status; return ok({ item: { code: q.code, status: q.status } }); }
  // Mirrors org-crm.cjs confirmOrder / cancelOrder / listOrders (status, codes, 409 and 404 cases, proposal -> won)
  if (s === "GET /api/v8/org/crm/orders") { const e = need("crm.view", "crm.manage"); if (e) return e;
    return ok({ rows: Object.values(D.orders).map((o) => ({ code: o.code, name: o.name, status: o.status, total_paise: o.total_paise, quote: o.quote })) }); }
  if (s === "POST /api/v8/org/crm/orders") { const e = need("crm.manage"); if (e) return e;
    const q = D.quotes[String(body.code || "")]; if (!q) return fail(404, "NOT_FOUND", "There is no quotation with that code.");
    if (q.status !== "accepted") return fail(409, "QUOTE_NOT_ACCEPTED", "Only an accepted quotation can become a sales order.");
    if (Object.values(D.orders).some((o) => o.quote === q.code)) return fail(409, "ALREADY_EXISTS", "This quotation already has a sales order.");
    D.n += 1; const code = `SO${100 + D.n}`; D.orders[code] = { code, quote: q.code, name: q.name, status: "confirmed", total_paise: q.total_paise };
    const l = D.leads[q.lead]; if (l && l.stage === "proposal") l.stage = "won";
    return created({ item: { code, quote: q.code, status: "confirmed", total_paise: q.total_paise, payment_processing: "not_connected" } }); }
  if (s === "POST /api/v8/org/crm/orders/cancel") { const e = need("crm.manage"); if (e) return e;
    const o = D.orders[String(body.code || "").toUpperCase()]; if (!o || o.status !== "confirmed") return fail(404, "NOT_FOUND", "There is no confirmed sales order with that number.");
    o.status = "cancelled"; return ok({ item: { code: o.code, status: "cancelled" } }); }
  // org-grocery (GRO002-GRO010), mirroring org-grocery.cjs rules and messages. Arrays -> { rows }, objects -> { item }.
  if (s.startsWith("GET /api/v8/org/grocery/") || s.startsWith("POST /api/v8/org/grocery/")) {
    const G = (D.gro = D.gro || { cfg: {}, cats: {}, det: {}, slots: [], baskets: {}, orders: {}, seq: 0, slotSeq: 0 });
    const branches = (D.branches || ["MAIN"]); const det = (sku) => G.det[sku] || { sell_by: "unit", weight_step_g: 100, origin: null, shelf_life_days: null, organic: false, substitutable: true, category: null };
    const cust = (c) => D.customers[String(c || "").trim().toUpperCase()] || null;
    const stockOf = (sku, br) => (D.stock.find((x) => x.sku === sku && x.branch === br) || { on_hand: 0 }).on_hand;
    const linePaise = (l) => (l.by_weight ? Math.round((l.qty * l.price_paise) / 1000) : l.qty * l.price_paise);
    const oview = (o) => { const sl = G.slots.find((x) => x.slot === o.slot) || {}; const lines = o.lines.map((l, i) => ({ position: i + 1, sku: l.sku, name: l.name, qty: l.qty, unit: l.by_weight ? "g" : "pcs", picked_qty: l.picked_qty, line_status: l.line_status, substitute_sku: l.substitute_sku, price_paise: l.price_paise, line_paise: linePaise(l) }));
      return { code: o.code, status: o.status, mode: o.mode, substitution: o.substitution, note: o.note, picker_handle: o.picker || null, branch: o.branch, customer: o.customer, customer_name: (D.customers[o.customer] || {}).name, day: sl.day, starts_at: sl.starts_at, ends_at: sl.ends_at, delivery_address: null, address_shared: false, lines, total_paise: lines.reduce((a, l) => a + l.line_paise, 0), payment_processing: "not_connected" }; };
    const orderOr404 = (n) => G.orders[String(n || "").toUpperCase()] || null;
    const step = (o, ...okFrom) => (okFrom.includes(o.status) ? null : fail(409, "BAD_TRANSITION", `An order that is ${o.status.replace(/_/g, " ")} cannot do that.`));
    const ownPick = (o) => (o.picker !== me && !caps.includes("gro.manage") ? fail(403, "NOT_YOUR_ORDER", "Another picker has this order.") : null);
    if (s === "GET /api/v8/org/grocery/config") { const e = need("gro.view"); if (e) return e; return ok({ rows: branches.map((b) => ({ branch: b, name: b === "MAIN" ? "Main shop" : b, accepts_orders: !!(G.cfg[b] || {}).accepts_orders, delivery: !!(G.cfg[b] || {}).delivery, pickup: !!(G.cfg[b] || {}).pickup })) }); }
    if (s === "POST /api/v8/org/grocery/config") { const e = need("gro.manage"); if (e) return e; const b = String(body.branch || "").toUpperCase(); if (!branches.includes(b)) return fail(404, "NOT_FOUND", "There is no branch with that code.");
      G.cfg[b] = { accepts_orders: body.accepts_orders === true, delivery: body.delivery === true, pickup: body.pickup === true }; return created({ item: { branch: b, ...G.cfg[b] } }); }
    if (s === "GET /api/v8/org/grocery/categories") { const e = need("gro.view"); if (e) return e; return ok({ rows: Object.values(G.cats).sort((a, b) => a.name.localeCompare(b.name)).map((c) => ({ code: c.code, name: c.name, items: Object.values(G.det).filter((d) => d.category === c.code).length })) }); }
    if (s === "POST /api/v8/org/grocery/categories") { const e = need("gro.manage"); if (e) return e; const cd = String(body.code || "").trim().toUpperCase(); const name = String(body.name || "").trim();
      if (!/^[A-Z0-9_.-]{1,32}$/.test(cd)) return bad("Check the category code."); if (!name || name.length > 60) return bad("Check the name."); if (G.cats[cd]) return fail(409, "ALREADY_EXISTS", `A category with code ${cd} already exists.`);
      G.cats[cd] = { code: cd, name }; return created({ item: { code: cd, name } }); }
    if (s === "POST /api/v8/org/grocery/detail") { const e = need("gro.manage"); if (e) return e; const it = D.items[String(body.sku || "").toUpperCase()]; if (!it) return fail(404, "NOT_FOUND", "There is no item with that SKU.");
      const cat = body.category ? String(body.category).toUpperCase() : null; if (cat && !G.cats[cat]) return fail(404, "NOT_FOUND", "There is no category with that code.");
      const sell = body.sell_by === "weight" ? "weight" : "unit"; if (sell === "weight" && it.tracks_batches) return fail(409, "UNSUPPORTED", "Batch-tracked items cannot be sold by weight yet.");
      G.det[it.sku] = { sell_by: sell, weight_step_g: body.weight_step_g == null ? 100 : body.weight_step_g, origin: body.origin || null, shelf_life_days: body.shelf_life_days == null ? null : body.shelf_life_days, organic: body.organic === true, substitutable: body.substitutable !== false, category: cat };
      return created({ item: { sku: it.sku, sell_by: sell, weight_step_g: G.det[it.sku].weight_step_g } }); }
    if (s === "GET /api/v8/org/grocery/catalog") { const e = need("gro.view"); if (e) return e;
      return ok({ rows: Object.values(D.items).filter((i) => i.status !== "archived").sort((a, b) => a.name.localeCompare(b.name)).map((i) => { const d = det(i.sku); return { sku: i.sku, name: i.name, price_paise: i.price_paise, sell_by: d.sell_by, weight_step_g: d.weight_step_g, origin: d.origin, shelf_life_days: d.shelf_life_days, organic: d.organic, substitutable: d.substitutable, category: d.category, on_hand: D.stock.filter((x) => x.sku === i.sku).reduce((a, x) => a + x.on_hand, 0) }; }) }); }
    if (s === "GET /api/v8/org/grocery/slots") { const e = need("gro.view"); if (e) return e; return ok({ rows: G.slots.filter((x) => x.day >= D.today).map((x) => ({ ...x, booked: Object.values(G.orders).filter((o) => o.slot === x.slot && o.status !== "cancelled").length })) }); }
    if (s === "POST /api/v8/org/grocery/slots") { const e = need("gro.manage"); if (e) return e; const b = String(body.branch || "").toUpperCase(); const hm = /^([01]\d|2[0-3]):[0-5]\d$/;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(body.day || "")) return bad("Check the day."); if (!hm.test(body.starts_at || "")) return bad("Check the start time."); if (!hm.test(body.ends_at || "")) return bad("Check the end time.");
      const mode = body.mode === "pickup" ? "pickup" : body.mode === "delivery" ? "delivery" : null; if (!mode) return bad("Choose delivery or pickup."); if (body.ends_at <= body.starts_at) return bad("The slot must end after it starts.");
      if (body.day < D.today) return bad("The day cannot be in the past."); if (!Number.isInteger(body.capacity) || body.capacity < 1 || body.capacity > 1000) return bad("Check the capacity."); if (!branches.includes(b)) return fail(404, "NOT_FOUND", "There is no branch with that code.");
      if (G.slots.some((x) => x.branch === b && x.day === body.day && x.starts_at === body.starts_at && x.mode === mode)) return fail(409, "ALREADY_EXISTS", "That slot already exists.");
      G.slotSeq += 1; const sl = { slot: G.slotSeq, branch: b, day: body.day, starts_at: body.starts_at, ends_at: body.ends_at, mode, capacity: body.capacity, status: "open" }; G.slots.push(sl); return created({ item: sl }); }
    if (s === "POST /api/v8/org/grocery/slots/close") { const e = need("gro.manage"); if (e) return e; const sl = G.slots.find((x) => x.slot === Number(body.slot) && x.status === "open"); if (!sl) return fail(404, "NOT_FOUND", "There is no open slot with that number."); sl.status = "closed"; return created({ item: { slot: sl.slot, status: "closed" } }); }
    if (s === "GET /api/v8/org/grocery/baskets") { const e = need("gro.view"); if (e) return e; const c = cust(query.customer); if (!c) return fail(404, "NOT_FOUND", "There is no customer with that code. Add them in Sales first.");
      return ok({ rows: Object.entries(G.baskets[c.code] || {}).sort().map(([name, ls]) => ({ name, lines: Object.entries(ls).map(([sku, qty]) => ({ sku, name: (D.items[sku] || {}).name, qty })) })) }); }
    if (s === "POST /api/v8/org/grocery/baskets") { const e = need("gro.manage", "gro.order"); if (e) return e; const c = cust(body.customer); if (!c) return fail(404, "NOT_FOUND", "There is no customer with that code. Add them in Sales first.");
      const name = String(body.name || "").trim(); if (!name || name.length > 60) return bad("Check the basket name."); if (!Number.isInteger(body.qty) || body.qty < 0) return bad("Check the quantity."); const it = D.items[String(body.sku || "").toUpperCase()]; if (!it) return fail(404, "NOT_FOUND", "There is no item with that SKU.");
      const bk = ((G.baskets[c.code] = G.baskets[c.code] || {})[name] = G.baskets[c.code][name] || {}); if (body.qty === 0) delete bk[it.sku]; else bk[it.sku] = body.qty; return created({ item: { customer: c.code, basket: name, sku: it.sku, qty: body.qty } }); }
    if (s === "POST /api/v8/org/grocery/orders") { const e = need("gro.order"); if (e) return e; const c = cust(body.customer); if (!c) return fail(404, "NOT_FOUND", "There is no customer with that code. Add them in Sales first.");
      const b = String(body.branch || "").toUpperCase(); if (!branches.includes(b)) return fail(404, "NOT_FOUND", "There is no branch with that code."); const cfg = G.cfg[b];
      if (!cfg || !cfg.accepts_orders) return fail(409, "ORDERING_OFF", "This branch is not taking grocery orders.");
      const sl = G.slots.find((x) => x.slot === Number(body.slot)); if (!sl || sl.branch !== b) return fail(404, "NOT_FOUND", "There is no such slot at this branch.");
      if (sl.status !== "open" || sl.day < D.today) return fail(409, "SLOT_CLOSED", "That slot is closed."); if (!cfg[sl.mode]) return fail(409, "MODE_OFF", `This branch is not offering ${sl.mode}.`);
      if (Object.values(G.orders).filter((o) => o.slot === sl.slot && o.status !== "cancelled").length >= sl.capacity) return fail(409, "SLOT_FULL", "That slot is full.");
      let wanted = Array.isArray(body.lines) ? body.lines : []; if (body.basket) { const bk = (G.baskets[c.code] || {})[body.basket]; if (!bk) return fail(404, "NOT_FOUND", "That customer has no basket with that name."); wanted = Object.entries(bk).map(([sku, qty]) => ({ sku, qty })); }
      if (!wanted.length || wanted.length > 60) return bad("Add between 1 and 60 lines.");
      const lines = []; for (const w of wanted) { const it = D.items[String(w.sku || "").toUpperCase()]; if (!it || it.status === "archived") return fail(404, "NOT_FOUND", `No active item with SKU ${String(w.sku).slice(0, 32)}.`);
        if (it.tracks_batches) return fail(409, "BATCH_SELECTION_REQUIRED", `${it.sku} is batch-tracked and cannot be ordered yet.`); if (!Number.isInteger(w.qty) || w.qty < 1) return bad("Check the quantity.");
        const d = det(it.sku); if (d.sell_by === "weight" && w.qty % d.weight_step_g !== 0) return bad(`${it.sku} is sold in steps of ${d.weight_step_g} g.`);
        lines.push({ sku: it.sku, name: it.name, qty: w.qty, price_paise: it.price_paise, by_weight: d.sell_by === "weight", picked_qty: null, line_status: "pending", substitute_sku: null }); }
      G.seq += 1; const code = "G" + G.seq; const sub = ["allow", "none", "call"].includes(body.substitution) ? body.substitution : "none";
      G.orders[code] = { code, status: "placed", mode: sl.mode, substitution: sub, note: body.note || "", branch: b, customer: c.code, slot: sl.slot, picker: null, lines }; return created({ item: oview(G.orders[code]) }); }
    if (s === "GET /api/v8/org/grocery/orders") { const e = need("gro.view"); if (e) return e;
      return ok({ rows: Object.values(G.orders).sort((a, b) => b.code.localeCompare(a.code, undefined, { numeric: true })).map((o) => { const sl = G.slots.find((x) => x.slot === o.slot) || {}; return { code: o.code, status: o.status, mode: o.mode, branch: o.branch, customer: (D.customers[o.customer] || {}).name, day: sl.day, starts_at: sl.starts_at, picker_handle: o.picker || null }; }) }); }
    if (s === "GET /api/v8/org/grocery/order") { const e = need("gro.view"); if (e) return e; const o = orderOr404(query.number); if (!o) return fail(404, "NOT_FOUND", "There is no order with that number."); return ok({ item: oview(o) }); }
    const o = orderOr404(body.number);
    const act = { "orders/pick-start": "gro.pick", "orders/pick": "gro.pick", "orders/substitute": "gro.pick", "orders/pack": "gro.pick", "orders/ready": "gro.deliver", "orders/collected": "gro.deliver", "orders/dispatch": "gro.deliver", "orders/delivered": "gro.deliver" }[s.replace("POST /api/v8/org/grocery/", "")];
    if (s === "POST /api/v8/org/grocery/orders/cancel") { const e = need("gro.order", "gro.manage"); if (e) return e; const why = String(body.reason || "").trim(); if (why.length < 3 || why.length > 200) return bad("Check the reason.");
      if (!o) return fail(404, "NOT_FOUND", "There is no order with that number."); const t = step(o, "placed", "picking"); if (t) return t; o.status = "cancelled"; return created({ item: oview(o) }); }
    if (act) { const e = need(act); if (e) return e; if (!o) return fail(404, "NOT_FOUND", "There is no order with that number."); const k = s.replace("POST /api/v8/org/grocery/", "");
      if (k === "orders/pick-start") { const t = step(o, "placed"); if (t) return t; o.status = "picking"; o.picker = me; return created({ item: oview(o) }); }
      if (["orders/pick", "orders/substitute", "orders/pack"].includes(k)) { const t = step(o, "picking"); if (t) return t; const own = ownPick(o); if (own) return own; }
      if (k === "orders/pick") { const l = o.lines[Number(body.position) - 1]; if (!l) return fail(404, "NOT_FOUND", "There is no such line."); const got = Number(body.picked_qty); if (!Number.isInteger(got) || got < 0 || got > l.qty) return bad("Check the picked quantity.");
        l.picked_qty = got; l.line_status = got === l.qty ? "picked" : "short"; l.substitute_sku = null; return created({ item: oview(o) }); }
      if (k === "orders/substitute") { if (o.substitution === "none") return fail(409, "SUBSTITUTION_REFUSED", "The customer asked for no substitutions."); if (o.substitution === "call" && body.customer_agreed !== true) return fail(409, "CUSTOMER_CONFIRMATION_NEEDED", "The customer wants to be called first; confirm they agreed.");
        const l = o.lines[Number(body.position) - 1]; if (!l) return fail(404, "NOT_FOUND", "There is no such line."); if (!det(l.sku).substitutable) return fail(409, "SUBSTITUTION_REFUSED", "This item is marked as not substitutable.");
        const sb = D.items[String(body.substitute_sku || "").toUpperCase()]; if (!sb) return fail(404, "NOT_FOUND", "There is no item with that SKU."); if (sb.status === "archived" || sb.tracks_batches || sb.sku === l.sku) return fail(409, "SUBSTITUTION_REFUSED", "That item cannot be used as a substitute.");
        const got = Number(body.picked_qty); if (!Number.isInteger(got) || got < 1) return bad("Check the picked quantity."); l.picked_qty = got; l.line_status = "substituted"; l.substitute_sku = sb.sku; return created({ item: oview(o) }); }
      if (k === "orders/pack") { if (o.lines.some((l) => l.line_status === "pending")) return fail(409, "LINES_PENDING", "Pick every line, or mark it short, before packing.");
        const needQ = {}; for (const l of o.lines) { const sku = l.line_status === "substituted" ? l.substitute_sku : l.sku; if (l.picked_qty > 0) needQ[sku] = (needQ[sku] || 0) + l.picked_qty; }
        for (const [sku, q] of Object.entries(needQ)) { const have = stockOf(sku, o.branch); if (have < q) return fail(409, "NOT_ENOUGH_STOCK", `Only ${have} of ${sku} in stock at this branch.`); }
        for (const [sku, q] of Object.entries(needQ)) { const row = D.stock.find((x) => x.sku === sku && x.branch === o.branch); row.on_hand -= q; D.ledger.unshift({ id: D.ledger.length + 1000, kind: "sale", name: (D.items[sku] || {}).name, branch: o.branch, created_at: "2026-11-03T12:00:00Z", ref: o.code, note: "grocery order", qty: -q }); }
        o.status = "packed"; return created({ item: oview(o) }); }
      const flow = { "orders/ready": ["packed", "ready", "pickup"], "orders/collected": ["ready", "collected", "pickup"], "orders/dispatch": ["packed", "out_for_delivery", "delivery"], "orders/delivered": ["out_for_delivery", "delivered", "delivery"] }[k];
      const t = step(o, flow[0]); if (t) return t; if (o.mode !== flow[2]) return fail(409, "BAD_TRANSITION", `That step is only for ${flow[2]} orders.`); o.status = flow[1]; return created({ item: oview(o) }); }
  }
  return fail(404, "NOT_FOUND", "Not found");
}

// Branches, as Codex cbe509b serves them: GET needs structure.view; the response carries can_manage = holds structure.manage.
// A refused read carries no can_manage. window.__omitCanManage drops the field; window.__canManageOverride replaces its value
// (malformed values), to test that only an explicit true shows management.
function branchesRoute(user, space, method, body) {
  const acct = ACCOUNTS[user]; const m = acct && acct.spaces[space];
  if (!m) return fail(403, "NOT_A_MEMBER", "You are not a member of this organisation.");
  const D = db[space]; const caps = CAPS[m.role];
  const rows = D.branches.map((c) => ({ code: c, name: c === "MAIN" ? "Main shop" : c === "BACK" ? "Back shop" : c, status: "active" }));
  if (method === "GET") {
    if (!caps.includes("structure.view")) return fail(403, "NOT_ALLOWED", "Your role cannot do this.");
    const flag = window.__omitCanManage ? {} : { can_manage: "__canManageOverride" in window ? window.__canManageOverride : caps.includes("structure.manage") === true };
    return { status: 200, body: { space, ...flag, branches: rows } };
  }
  if (method === "POST") {
    if (!caps.includes("structure.manage")) return fail(403, "NOT_ALLOWED", "Your role cannot do this.");
    const code = String(body.code || "").trim().toUpperCase(); if (!code || !String(body.name || "").trim()) return fail(400, "INVALID_INPUT", "Check the branch details.");
    if (D.branches.includes(code)) return fail(409, "ALREADY_EXISTS", "A branch with that code already exists.");
    D.branches.push(code); return { status: 201, body: { space, item: { code } } };
  }
  return fail(404, "NOT_FOUND", "Not found");
}

// ORG009 / ORG010 (org-membership.cjs, org-tenants.cjs listMembers/listRoles). Seeded requests: a pending one from a non-member, one from
// the owner (self-decision), and a settled one; one open invitation. Ids become @handles as the route layer does.
const ROLE_LABEL = { owner: "Owner", manager: "Manager", sales: "Sales", catalog: "Catalogue", packing: "Packing" };
const orgJoin = { "S-A": [
  { id: "1", requester: 909, message: "I run the evening shift", status: "pending", created_at: "2026-11-02T09:00:00Z", decided_at: null, role_given: null },
  { id: "2", requester: 101, message: "Second role for me", status: "pending", created_at: "2026-11-02T10:00:00Z", decided_at: null, role_given: null },
  { id: "3", requester: 910, message: "Earlier request", status: "declined", created_at: "2026-11-01T10:00:00Z", decided_at: "2026-11-01T12:00:00Z", role_given: null } ] };
const orgInvited = { "S-A": [{ handle: "invitee_i", role: "packing", status: "invited" }] };
const handleOf = (uid, space) => (ACCOUNTS[uid] && ((ACCOUNTS[uid].spaces[space] || {}).handle || ACCOUNTS[uid].handle)) || null;
function orgMembersRoute(user, space, method, p, body) {
  const m = ACCOUNTS[user] && ACCOUNTS[user].spaces[space]; if (!m) return fail(403, "NOT_A_MEMBER", "You are not a member of this Space.");
  const caps = CAPS[m.role]; const can = (c) => caps.includes(c); const deny = fail(403, "NOT_ALLOWED", "Your role cannot do this."); const isOwner = m.role === "owner";
  const roleOk = (r) => { if (!ROLE_LABEL[r]) return fail(400, "INVALID_ROLE", "Choose a role that exists for this organisation."); if (r === "owner" && !isOwner) return fail(403, "NOT_ALLOWED", "Only an owner can give the owner role."); return null; };
  if (method === "GET" && p === "/api/v8/org/members") { if (!can("members.view")) return deny;
    const rows = Object.entries(ACCOUNTS).filter(([, a]) => a.spaces[space]).map(([, a]) => ({ handle: a.spaces[space].handle, role: a.spaces[space].role, role_label: ROLE_LABEL[a.spaces[space].role], status: "active" }));
    return { status: 200, body: { space, members: [...rows, ...(orgInvited[space] || []).map((i) => ({ ...i, role_label: ROLE_LABEL[i.role] }))] } }; }
  if (method === "GET" && p === "/api/v8/org/roles") { if (!can("members.view")) return deny;
    return { status: 200, body: { space, you: [m.role], capabilities: [...new Set(Object.values(CAPS).flat())].sort().map((c) => ({ code: c, description: c })), roles: Object.keys(ROLE_LABEL).map((code) => ({ code, label: ROLE_LABEL[code], capabilities: CAPS[code] })) } }; }
  if (method === "GET" && p === "/api/v8/org/membership/requests") { if (!can("members.manage")) return deny;
    return { status: 200, body: { space, rows: (orgJoin[space] || []).map((j) => ({ id: j.id, requester_handle: handleOf(j.requester, space), message: j.message, status: j.status, created_at: j.created_at, decided_at: j.decided_at, role_given: j.role_given })) } }; }
  if (method === "POST" && p === "/api/v8/org/membership/requests/decide") { if (!can("members.manage")) return deny; const approve = body.decision === "approve"; if (!approve && body.decision !== "decline") return fail(400, "INVALID_INPUT", "Choose approve or decline.");
    const j = (orgJoin[space] || []).find((x) => x.id === String(body.id || "")); if (!j) return fail(404, "NOT_FOUND", "There is no request with that number."); if (j.status !== "pending") return fail(409, "BAD_TRANSITION", "That request was already settled.");
    if (j.requester === user) return fail(403, "SELF_APPROVAL", "Someone else must decide your own request.");
    let role = null; if (approve) { const e = roleOk(body.role); if (e) return e; role = body.role; ACCOUNTS[j.requester].spaces[space] = { role, handle: ACCOUNTS[j.requester].handle }; }
    j.status = approve ? "approved" : "declined"; j.decided_at = "2026-11-03T12:00:00Z"; j.role_given = role;
    return { status: 201, body: { space, item: { id: j.id, status: j.status, role, requester_handle: handleOf(j.requester, space) } } }; }
  if (method === "POST" && p === "/api/v8/org/membership/role") { if (!can("members.manage")) return deny;
    const h = String(body.handle || "").trim().replace(/^@/, ""); const uid = Object.keys(ACCOUNTS).find((k) => handleOf(Number(k), space) === h); if (!uid) return fail(404, "PERSON_NOT_FOUND", "No HOWDI member has that @handle.");
    if (Number(uid) === user) return fail(422, "SELF_CHANGE", "You can’t change your own role here.");
    const cur = ACCOUNTS[uid].spaces[space]; if (!cur || cur.role !== body.from) return fail(404, "NOT_FOUND", "That person does not hold that role here.");
    if (cur.role === "owner" && !isOwner) return fail(403, "NOT_ALLOWED", "Only an owner can change an owner’s role.");
    const e = roleOk(body.to); if (e) return e; if (body.to === cur.role) return fail(409, "NO_CHANGE", "They already have that role.");
    if (cur.role === "owner" && !Object.entries(ACCOUNTS).some(([k, a]) => k !== uid && a.spaces[space] && a.spaces[space].role === "owner")) return fail(409, "LAST_OWNER", "An organisation must keep at least one owner.");
    const from = cur.role; cur.role = body.to; return { status: 201, body: { space, item: { member_handle: h, from, to: body.to } } }; }
  return fail(404, "NOT_FOUND", "Not found");
}

// ORG002-005 registration (org-routes-v8.cjs user routes, org-tenants.cjs applyForOrganisation/myApplications, org-verification.cjs
// validateDetails/addEvidence/resubmit). Store is the only active kind by default; at most 3 open applications; a verified phone code.
// The phone code the double accepts is 2468 (the server's contact service is outside the frontend). HOWDI's review decision is a
// server-side action with no Q-012A screen; tests set it with window.__appDecide(code, status, reason), which stands in for it.
const apps = {}; let appSeq = 0;
const REG_TYPES_B = ["gstin", "cin", "llpin", "udyam", "shop_establishment", "society", "trust", "school_udise", "other", "not_registered"];
const EV_TYPES_B = ["registration_certificate", "authorisation_letter", "board_resolution", "partnership_deed", "trust_deed", "gst_certificate", "other"];
const OPEN_ST = ["applied", "under_verification", "correction_requested"];
const appView = (a) => ({ code: a.code, kind: a.kind, name: a.name, status: a.status, created_at: "2026-11-03T10:00:00Z", updated_at: "2026-11-03T10:00:00Z",
  representative: { position_title: a.position, verification_status: "pending", contact_verified: true }, details: a.details, evidence: a.evidence.map(({ ref, description, file_name }) => ({ ref, description, file_name })),
  decision: a.reason ? { reason: a.reason } : null, can_add_evidence: ["applied", "correction_requested"].includes(a.status), can_resubmit: a.status === "correction_requested" });
const regDetails = (d) => {
  if (!d || typeof d !== "object" || Array.isArray(d)) return [fail(400, "DETAILS_REQUIRED", "Add the organisation details.")];
  const c = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, n);
  const o = { legal_name: c(d.legal_name, 160), registration_type: c(d.registration_type, 30).toLowerCase(), registration_number: d.registration_number == null || d.registration_number === "" ? null : c(d.registration_number, 40).toUpperCase().replace(/\s+/g, ""), address_line: c(d.address_line, 200), city: c(d.city, 80), state: c(d.state, 80), pincode: c(d.pincode, 6) };
  if (o.legal_name.length < 2) return [fail(400, "INVALID_LEGAL_NAME", "Enter the registered name (2–160 characters).")];
  if (!REG_TYPES_B.includes(o.registration_type)) return [fail(400, "INVALID_REGISTRATION_TYPE", "Choose a registration type.")];
  if (o.registration_type === "not_registered") o.registration_number = null; else if (!o.registration_number || !/^[A-Z0-9/-]{3,40}$/.test(o.registration_number)) return [fail(400, "INVALID_REGISTRATION_NUMBER", "Enter the registration number (letters, digits, / or -).")];
  if (o.address_line.length < 3) return [fail(400, "INVALID_ADDRESS", "Enter the organisation address.")]; if (o.city.length < 2) return [fail(400, "INVALID_CITY", "Enter the city.")]; if (o.state.length < 2) return [fail(400, "INVALID_STATE", "Enter the state.")];
  if (!/^[1-9][0-9]{5}$/.test(o.pincode)) return [fail(400, "INVALID_PINCODE", "Enter a 6-digit PIN code.")];
  return [null, o];
};
const codeOk = (c) => (String(c || "").replace(/\D/g, "") === "2468" ? null : fail(401, "CONTACT_CODE_INVALID", "That code didn't work. Check it, or request a new one."));
const sniff = (dataUrl) => { const m = typeof dataUrl === "string" ? dataUrl.match(/^data:([a-z/+.-]+);base64,([A-Za-z0-9+/=]+)$/i) : null; if (!m) return "type";
  const mime = m[1].toLowerCase(); if (!["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(mime)) return "type"; let raw; try { raw = atob(m[2]); } catch { return "type"; }
  if (!raw.length || raw.length > 4 * 1024 * 1024) return "size"; const ok_ = mime === "application/pdf" ? raw.slice(0, 5) === "%PDF-" : mime === "image/png" ? raw.slice(1, 4) === "PNG" : mime === "image/jpeg" ? raw.charCodeAt(0) === 0xff && raw.charCodeAt(1) === 0xd8 : raw.slice(0, 4) === "RIFF" && raw.slice(8, 12) === "WEBP"; return ok_ ? null : "content"; };
window.__appDecide = (code, status, reason) => { const a = Object.values(apps).flat().find((x) => x.code === code); if (a) { a.status = status; a.reason = reason || null; } return !!a; };
function applicationsRoute(user, method, p, body) {
  if (!user) return fail(401, "SIGN_IN_REQUIRED", "Sign in first.");
  const mine = (apps[user] = apps[user] || []); const okB = (b, st = 200) => ({ status: st, body: { status: "success", ...b } });
  const own = (c) => mine.find((a) => a.code === String(c || "").trim().toUpperCase()) || null;
  if (method === "GET" && p === "/api/v8/org/applications") return okB({ applications: mine.slice().reverse().map(appView), kinds: ["store"], catalogue: ["store", "school", "college", "startup", "other"].map((k) => ({ kind: k, label: k, available: k === "store" })), max_open: 3 });
  if (method === "POST" && p === "/api/v8/org/applications/contact-code") return okB({ sent: true, code_length: 4 });
  if (method === "POST" && p === "/api/v8/org/applications") {
    if (body.contact_code !== undefined) { const e = codeOk(body.contact_code); if (e) return e; }
    const kind = String(body.kind || "").trim().toLowerCase(); if (!["store", "school", "college", "startup", "other"].includes(kind)) return fail(400, "INVALID_KIND", "Choose a valid organisation type.");
    if (kind !== "store") return fail(400, "KIND_NOT_AVAILABLE", "Only store organisations can apply at the moment.");
    const name = String(body.name || "").trim(); if (name.length < 2 || name.length > 120) return fail(400, "INVALID_NAME", "Enter an organisation name of 2–120 characters.");
    const position = String(body.position_title || "").trim(); if (position.length < 2 || position.length > 80) return fail(400, "INVALID_POSITION", "Enter your position in the organisation (2–80 characters).");
    if (body.authority_declared !== true) return fail(400, "AUTHORITY_DECLARATION_REQUIRED", "Confirm that you are authorised to represent this organisation.");
    const [de, det] = regDetails(body.details); if (de) return de; if (body.contact_code === undefined) return fail(400, "CONTACT_NOT_VERIFIED", "Verify your phone number with the code we sent.");
    if (mine.filter((a) => OPEN_ST.includes(a.status)).length >= 3) return fail(409, "TOO_MANY_OPEN_APPLICATIONS", "You already have 3 applications waiting for review.");
    appSeq += 1; const a = { code: `ORG-${String(appSeq).padStart(3, "0")}ABC`.slice(0, 10), kind, name, position, details: det, status: "applied", evidence: [], reason: null }; mine.push(a);
    return okB({ application: appView(a) }, 201); }
  if (method === "POST" && p === "/api/v8/org/applications/evidence") {
    const type = String(body.evidence_type || "").trim().toLowerCase(); if (!EV_TYPES_B.includes(type)) return fail(400, "INVALID_EVIDENCE_TYPE", "Choose what kind of document this is.");
    const desc = String(body.description || "").trim(); if (desc.length < 3 || desc.length > 200) return fail(400, "INVALID_DESCRIPTION", "Say what the document shows (3–200 characters).");
    const sv = sniff(body.file && body.file.dataUrl); if (sv === "type") return fail(400, "FILE_TYPE", "Upload a PDF, JPG, PNG or WEBP file."); if (sv === "size") return fail(400, "FILE_SIZE", "The file must be 4 MB or smaller."); if (sv === "content") return fail(400, "FILE_CONTENT", "The file does not match its type. Upload the original document.");
    const a = own(body.code); if (!a) return fail(404, "NOT_FOUND", "There is no application with that code.");
    if (!["applied", "correction_requested"].includes(a.status)) return fail(409, "NOT_EDITABLE", "Documents can be added only while the application is open to you.");
    const ref = `E${a.evidence.length + 1}`; a.evidence.push({ ref, description: desc, file_name: String((body.file && body.file.name) || "document").replace(/[\\/]/g, "_") }); return okB({ evidence: { ref } }, 201); }
  if (method === "POST" && p === "/api/v8/org/applications/resubmit") {
    const e = codeOk(body.contact_code); if (e) return e; const [de, det] = regDetails(body.details); if (de) return de;
    const position = String(body.position_title || "").trim(); if (position.length < 2 || position.length > 80) return fail(400, "INVALID_POSITION", "Enter your position in the organisation (2–80 characters).");
    const a = own(body.code); if (!a) return fail(404, "NOT_FOUND", "There is no application with that code.");
    if (a.status !== "correction_requested") return fail(409, "NOT_EDITABLE", "Only an application with a correction request can be resubmitted.");
    if (a.evidence.length < 1) return fail(409, "EVIDENCE_REQUIRED", "Add evidence of your authority before resubmitting.");
    a.details = det; a.position = position; a.status = "applied"; a.reason = null; return okB({ application: appView(a) }); }
  return fail(404, "NOT_FOUND", "Not found");
}

// ORG001 membership reads and the join request (org-membership.cjs shapes as the screen reads them). Requests are per account.
const joinRequests = {};
function membershipRoute(user, method, p, body) {
  if (method === "GET" && p === "/api/v8/org/invitations") return { status: 200, body: { invitations: [] } };
  if (method === "GET" && p === "/api/v8/org/join/mine") return { status: 200, body: { requests: (joinRequests[user] || []).slice() } };
  if (method === "POST" && p === "/api/v8/org/join") {
    const space = String(body.space || "").trim().toUpperCase();
    if (!/^ORG-[A-Z0-9]{6}$/.test(space)) return fail(400, "INVALID_INPUT", "Check the organisation code.");
    const list = (joinRequests[user] = joinRequests[user] || []);
    const r = { id: `J${list.length + 1}`, space, status: "pending", role_given: null, created_at: "2026-11-03T10:00:00Z" }; list.push(r);
    return { status: 201, body: { request: r } };
  }
  return fail(404, "NOT_FOUND", "Not found");
}

// The fetch the real zenApi uses (and, for screens that call the global fetch directly, window.fetch below). Test controls: window.__failNext = {match, status}; window.__delayMs for reads.
const calls = [];
async function mockFetch(url, init = {}) {
  const u = new URL(url, "http://h"); const method = String(init.method || "GET").toUpperCase();
  const h = init.headers || {}; const space = h["X-HOWDI-Space"]; const user = window.__user;
  const entry = { method, path: u.pathname, space: space || null, user: user || null, test: !!h["X-Test-Raw"] };
  calls.push(entry); window.__calls = calls;

  const dp = window.__delayPath;
  if (dp && u.pathname === dp.path && (!dp.method || dp.method === method)) { window.__delayPath = null; await new Promise((r) => setTimeout(r, dp.ms)); }
  if (window.__failNext && u.pathname.includes(window.__failNext.match)) { const f = window.__failNext; window.__failNext = null; return new Response(JSON.stringify({ status: "error", code: "INTERNAL", message: "Something went wrong on our side." }), { status: f.status, headers: { "content-type": "application/json" } }); }
  if (method === "GET" && window.__delayMs) await new Promise((r) => setTimeout(r, window.__delayMs));
  let out;
  if (u.pathname === "/api/v8/org/spaces") { const spaces = Object.keys((ACCOUNTS[user] || { spaces: {} }).spaces).map((code) => ({ code, name: `Organisation ${code}` })); out = { status: 200, body: { spaces } }; }
  else if (!user) out = fail(401, "AUTH_REQUIRED", "Sign in");
  else if (/^\/api\/v8\/org\/(crm2?|store|pos|grocery)\//.test(u.pathname)) {
    const q = Object.fromEntries(u.searchParams);
    let body = {}; if (init.body) { try { body = JSON.parse(init.body); } catch { body = {}; } }
    out = crmRoute(user, space, method, u.pathname, q, body);
  } else if (u.pathname === "/api/v8/org/branches") {
    let body = {}; if (init.body) { try { body = JSON.parse(init.body); } catch { body = {}; } }
    out = branchesRoute(user, space, method, body);
  } else if (u.pathname === "/api/v8/org/applications" || u.pathname.startsWith("/api/v8/org/applications/")) {
    let body = {}; if (init.body) { try { body = JSON.parse(init.body); } catch { body = {}; } }
    out = applicationsRoute(user, method, u.pathname, body);
  } else if (["/api/v8/org/members", "/api/v8/org/roles"].includes(u.pathname) || u.pathname.startsWith("/api/v8/org/membership/")) {
    let body = {}; if (init.body) { try { body = JSON.parse(init.body); } catch { body = {}; } }
    out = orgMembersRoute(user, space, method, u.pathname, body);
  } else if (["/api/v8/org/invitations", "/api/v8/org/join/mine", "/api/v8/org/join"].includes(u.pathname)) {
    let body = {}; if (init.body) { try { body = JSON.parse(init.body); } catch { body = {}; } }
    out = membershipRoute(user, method, u.pathname, body);
  } else out = fail(404, "NOT_FOUND", "Not found");
  return new Response(JSON.stringify(out.body), { status: out.status, headers: { "content-type": "application/json" } });
}

// Render-level probe for useGet. Each render records which organisation was asked for and whether the data it is handed came from
// another organisation (here, S-A's stock contains "Rice 1kg"). A correct hook never hands S-A's rows to a render for S-B.
function UseGetProbe({ params, ctx }) {
  const space = params && params.space ? params.space : null;
  const [st] = useGet("/api/v8/org/store/stock", space, { ctx });
  window.__probeSpace = space;
  const text = JSON.stringify(st.data || null);
  (window.__probe = window.__probe || []).push({ space, status: st.status, hasRice: text.includes("Rice 1kg"), hasTea: text.includes("Tea") });
  // Paints what the hook handed over, so a frame sampler can see stale data as well as the render probe.
  return <div data-testid="PROBE">{st.data ? JSON.stringify(st.data) : st.status}</div>;
}

// Registration (orgRegister.jsx) calls the global fetch directly; send its /api/v8/ calls to the same double so they are recorded too.
{ const realFetch = window.fetch.bind(window); window.fetch = (url, init) => (String(url).includes("/api/v8/") ? mockFetch(String(url), init || {}) : realFetch(url, init)); }

function App() {
  const [user, setUser] = useState(101);
  const [nav, setNav] = useState({ id: "CRM001", params: {} });
  window.__user = user;
  const api = useMemo(() => (path, opts = {}) => zenApi({ apiBase: "", getAuthHeaders: () => ({}), fetchImpl: mockFetch }, path, opts), []);
  const ctx = { user: user ? { id: user } : null, api, requireLogin: () => {}, headers: () => ({}), apiBase: "" };
  const go = (id, params = {}) => setNav({ id, params });
  window.__go = go; window.__setUser = setUser;
  // Mirrors App: a sign-in claims the device for the account (boundary event on a change of account) before the session switches.
  window.__signInAs = (id) => { claimAccountCaches(String(id)); setUser(id); }; window.__raw = (method, path, space, body) => mockFetch(path, { method, headers: { "X-HOWDI-Space": space, "X-Test-Raw": "1" }, body: body ? JSON.stringify(body) : undefined }).then((r) => r.json().then((j) => ({ status: r.status, body: j })));
  const ALL = { ...SALES_WORK, ...BATCH16_WORK, ...STORE_WORK, ...WORK, PROBE: UseGetProbe };
  const Screen = ALL[nav.id];
  return (
    <div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, padding: 6, position: "fixed", bottom: 0, left: 0, right: 0, zIndex: 10000, background: "#fff", fontSize: 12 }}>
        <button id="to-101" onClick={() => setUser(101)}>Owner A</button><button id="to-404" onClick={() => setUser(404)}>Seller A</button>
        <button id="to-202" onClick={() => setUser(202)}>Owner B</button><button id="to-303" onClick={() => setUser(303)}>Owner C (empty)</button><button id="to-505" onClick={() => setUser(505)}>Owner X (two orgs)</button>
        <button id="out" onClick={() => { releaseAccountCaches(); setUser(null); }}>Sign out</button>
      </div>
      <div className="zk" data-testid="biz" style={{ paddingBottom: 150 }}>
        {Screen ? <Screen back={() => {}} go={go} params={nav.params} ctx={ctx} /> : <p>Unknown screen</p>}
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);
