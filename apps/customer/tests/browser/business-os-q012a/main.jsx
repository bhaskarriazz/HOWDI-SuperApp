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

const CAPS = { owner: ["crm.view", "crm.manage", "crm.sell", "stock.view", "stock.manage", "pos.view", "pos.manage", "pos.sell", "pos.approve"], seller: ["crm.sell", "stock.view", "pos.sell"] };
const ACCOUNTS = {
  101: { spaces: { "S-A": { role: "owner", handle: "owner-a" } } },
  404: { spaces: { "S-A": { role: "seller", handle: "seller-a" } } },
  202: { spaces: { "S-B": { role: "owner", handle: "owner-b" } } },
  303: { spaces: { "S-C": { role: "owner", handle: "owner-c" } } },
};
const NEXT = { new: ["contacted", "qualified", "lost"], contacted: ["qualified", "lost"], qualified: ["proposal", "lost"], proposal: ["qualified", "won", "lost"], won: [], lost: [] };
const newDb = () => ({ n: 0, leads: {}, followups: {}, customers: {}, quotes: {}, orders: {}, catalogue: { WIDGET: 25000, BOLT: 1500 }, today: "2026-11-03", stock: [], low: [], batches: [], ledger: [], suppliers: [], counters: {}, shifts: [], shift: null });
const db = { "S-A": newDb(), "S-B": newDb(), "S-C": newDb() };
// store (stock) and POS seed for S-A: one item below its reorder level, one batch, one ledger row, one counter, no shift yet
db["S-A"].stock = [{ sku: "RICE1", name: "Rice 1kg", branch: "MAIN", on_hand: 12, unit: "pcs", low: true }];
db["S-A"].low = [{ sku: "RICE1", name: "Rice 1kg", branch: "MAIN", on_hand: 12, reorder_level: 20 }];
db["S-A"].batches = [{ sku: "RICE1", name: "Rice 1kg", branch: "MAIN", batch_code: "B1", expiry_on: "2026-12-01", on_hand: 12 }];
db["S-A"].ledger = [{ id: 1, kind: "inward", name: "Rice 1kg", branch: "MAIN", created_at: "2026-11-02T10:00:00Z", ref: "GRN1", note: null }];
db["S-A"].suppliers = [{ code: "AGRO", name: "Agro Supplies", status: "active" }];
db["S-A"].counters = { C1: { code: "C1", name: "Front counter", branch: "MAIN", cashiers: 1, shift_open: false, status: "active" } };
db["S-A"].shifts = [];
db["S-A"].shift = null;
// seed: S-A has one lead assigned to the owner and one assigned to the seller; S-B has a lead that must never be visible to S-A
const seed = (space, rows) => rows.forEach((r) => { db[space].leads[r.code] = { ...r, activities: [] }; });
seed("S-A", [
  { code: "L1", name: "Asha Traders", phone: "9876500001", source: "walk-in", stage: "new", assigned: "owner-a", lost_reason: null, customer: null },
  { code: "L2", name: "Ravi Stores", phone: null, source: "web", stage: "qualified", assigned: "seller-a", lost_reason: null, customer: null },
]);
seed("S-B", [{ code: "L9", name: "Bharat Foods (other organisation)", phone: null, source: "web", stage: "new", assigned: "owner-b", lost_reason: null, customer: null }]);
db["S-A"].followups.F1 = { code: "F1", lead: "L1", name: "Asha Traders", kind: "call", due_on: "2026-11-02", note: "Call back", done: false, assigned: "owner-a" };
db["S-A"].territories = { NORTH: { code: "NORTH", name: "North zone", note: null, status: "active", sellers_list: [{ seller_handle: "owner-a" }] } };
db["S-A"].targets = { T1: { code: "T1", seller: "owner-a", metric: "leads_won", goal: 3, from: "2026-11-01", to: "2026-11-30", status: "active" } };
db["S-A"].customers.C1 = { code: "C1", name: "Existing Customer", phone: "9000000000", email: null };
db["S-A"].quotes.Q1 = { code: "Q1", lead: "L2", name: "Ravi Stores", status: "accepted", lines: [{ sku: "WIDGET", qty: 2 }], total_paise: 50000 };

const fail = (status, code, message) => ({ status, body: { error: message, code } });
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
  if (s === "POST /api/v8/org/store/items") { const e = need("stock.manage"); if (e) return e;
    if (!String(body.sku || "").trim() || !String(body.name || "").trim()) return bad("Check the item details.");
    return created({ item: { sku: body.sku, name: body.name } }); }
  // org-pos (POS foundation: counters, cashiers, shifts, summary). Bill flows are not in this double.
  if (s === "GET /api/v8/org/pos/counters") { const e = need("pos.view"); if (e) return e; return ok({ counters: Object.values(D.counters) }); }
  if (s === "GET /api/v8/org/pos/my-counters") { const e = need("pos.sell"); if (e) return e; return ok({ my_counters: [] }); }
  if (s === "POST /api/v8/org/pos/counters") { const e = need("pos.manage"); if (e) return e;
    const code = String(body.code || "").trim().toUpperCase(); if (!code || !String(body.name || "").trim()) return bad("Check the counter details.");
    if (D.counters[code]) return fail(409, "ALREADY_EXISTS", "A counter with that code already exists.");
    D.counters[code] = { code, name: body.name.trim(), branch: body.branch || "MAIN", cashiers: 0, shift_open: false, status: "active" }; return created({ result: { code } }); }
  if (s === "POST /api/v8/org/pos/assignments") { const e = need("pos.manage"); if (e) return e;
    const c = D.counters[String(body.counter || "").toUpperCase()]; if (!c) return fail(404, "NOT_FOUND", "There is no counter with that code.");
    c.cashiers += 1; return created({ result: { counter: c.code } }); }
  if (s === "GET /api/v8/org/pos/shift") { const e = need("pos.sell"); if (e) return e; return ok({ shift: D.shift }); }
  if (s === "POST /api/v8/org/pos/shift/open") { const e = need("pos.sell"); if (e) return e;
    if (D.shift) return fail(409, "SHIFT_OPEN", "You already have an open shift.");
    const c = D.counters[String(body.counter || "").toUpperCase()]; if (!c) return fail(404, "NOT_FOUND", "There is no counter with that code.");
    if (!Number.isInteger(body.opening_float_paise) || body.opening_float_paise < 0) return bad("Check the opening float.");
    D.shift = { counter: c.code, branch: c.branch, handle: me, opening_float_paise: body.opening_float_paise, opened_at: "2026-11-03T09:00:00Z", status: "open" }; c.shift_open = true;
    return created({ shift: D.shift }); }
  if (s === "POST /api/v8/org/pos/shift/close") { const e = need("pos.sell"); if (e) return e;
    if (!D.shift) return fail(404, "NOT_FOUND", "You have no open shift.");
    const expected = D.shift.opening_float_paise; const counted = Number(body.counted_cash_paise);
    if (!Number.isInteger(counted) || counted < 0) return bad("Check the counted cash.");
    const closed = { counter: D.shift.counter, handle: me, status: "closed", opened_at: D.shift.opened_at, counted_cash_paise: counted, expected_cash_paise: expected, variance_paise: counted - expected };
    D.shifts.push(closed); if (D.counters[D.shift.counter]) D.counters[D.shift.counter].shift_open = false; D.shift = null; return ok({ shift: closed }); }
  if (s === "GET /api/v8/org/pos/shifts") { const e = need("pos.view"); if (e) return e; return ok({ shifts: D.shifts }); }
  if (s === "GET /api/v8/org/pos/summary") { const e = need("pos.view"); if (e) return e;
    return ok({ summary: { bills: 0, total_paise: 0, voided: 0, held: 0, returned_units: 0 } }); }
  // org-crm2 reads (CRM013 territories, CRM014 targets). Mutations on these routes are not in this double.
  if (s === "GET /api/v8/org/crm2/territories") { const e = need("crm.view", "crm.manage", "crm.sell"); if (e) return e;
    return ok({ rows: Object.values(D.territories || {}).map((t) => ({ ...t, sellers: t.sellers_list.length, leads: Object.values(D.leads).filter((l) => l.territory === t.code).length, won: 0 })) }); }
  if (s === "GET /api/v8/org/crm2/territory-report") { const e = need("crm.view", "crm.manage"); if (e) return e;
    const ls = Object.values(D.leads); if (!ls.length) return ok({ rows: [] });
    return ok({ rows: [{ territory: "NONE", name: "No territory", leads: ls.length, won: ls.filter((l) => l.stage === "won").length, open: ls.filter((l) => !["won", "lost"].includes(l.stage)).length, unassigned: ls.filter((l) => !l.assigned && !["won", "lost"].includes(l.stage)).length, orders_paise: 0 }] }); }
  if (s === "GET /api/v8/org/crm2/targets") { const e = need("crm.view", "crm.manage", "crm.sell"); if (e) return e;
    return ok({ rows: Object.values(D.targets || {}).filter((t) => seesAll || t.seller === me).map((t) => ({ code: t.code, seller_handle: t.seller, metric: t.metric, goal: String(t.goal), actual: "0", percent: 0, from: t.from, to: t.to, status: t.status })) }); }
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
  return fail(404, "NOT_FOUND", "Not found");
}

// The fetch the real zenApi uses. Test controls: window.__failNext = {match, status}; window.__delayMs for reads.
const calls = [];
async function mockFetch(url, init = {}) {
  const u = new URL(url, "http://h"); const method = String(init.method || "GET").toUpperCase();
  const h = init.headers || {}; const space = h["X-HOWDI-Space"]; const user = window.__user;
  const entry = { method, path: u.pathname, space: space || null, user: user || null, test: !!h["X-Test-Raw"] };
  calls.push(entry); window.__calls = calls;

  if (window.__failNext && u.pathname.includes(window.__failNext.match)) { const f = window.__failNext; window.__failNext = null; return new Response(JSON.stringify({ error: "Something went wrong on our side.", code: "INTERNAL" }), { status: f.status, headers: { "content-type": "application/json" } }); }
  if (method === "GET" && window.__delayMs) await new Promise((r) => setTimeout(r, window.__delayMs));
  let out;
  if (u.pathname === "/api/v8/org/spaces") { const spaces = Object.keys((ACCOUNTS[user] || { spaces: {} }).spaces).map((code) => ({ code, name: `Organisation ${code}` })); out = { status: 200, body: { spaces } }; }
  else if (!user) out = fail(401, "AUTH_REQUIRED", "Sign in");
  else if (/^\/api\/v8\/org\/(crm2?|store|pos)\//.test(u.pathname)) {
    const q = Object.fromEntries(u.searchParams);
    let body = {}; if (init.body) { try { body = JSON.parse(init.body); } catch { body = {}; } }
    out = crmRoute(user, space, method, u.pathname, q, body);
  } else out = fail(404, "NOT_FOUND", "Not found");
  return new Response(JSON.stringify(out.body), { status: out.status, headers: { "content-type": "application/json" } });
}

function App() {
  const [user, setUser] = useState(101);
  const [nav, setNav] = useState({ id: "CRM001", params: {} });
  window.__user = user;
  const api = useMemo(() => (path, opts = {}) => zenApi({ apiBase: "", getAuthHeaders: () => ({}), fetchImpl: mockFetch }, path, opts), []);
  const ctx = { user: user ? { id: user } : null, api, requireLogin: () => {}, headers: () => ({}), apiBase: "" };
  const go = (id, params = {}) => setNav({ id, params });
  window.__go = go; window.__setUser = setUser; window.__raw = (method, path, space, body) => mockFetch(path, { method, headers: { "X-HOWDI-Space": space, "X-Test-Raw": "1" }, body: body ? JSON.stringify(body) : undefined }).then((r) => r.json().then((j) => ({ status: r.status, body: j })));
  const ALL = { ...SALES_WORK, ...BATCH16_WORK, ...STORE_WORK };
  const Screen = ALL[nav.id];
  return (
    <div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, padding: 6, position: "fixed", bottom: 0, left: 0, right: 0, zIndex: 10000, background: "#fff", fontSize: 12 }}>
        <button id="to-101" onClick={() => setUser(101)}>Owner A</button><button id="to-404" onClick={() => setUser(404)}>Seller A</button>
        <button id="to-202" onClick={() => setUser(202)}>Owner B</button><button id="to-303" onClick={() => setUser(303)}>Owner C (empty)</button>
        <button id="out" onClick={() => setUser(null)}>Sign out</button>
      </div>
      <div className="zk" data-testid="biz" style={{ paddingBottom: 150 }}>
        {Screen ? <Screen back={() => {}} go={go} params={nav.params} ctx={ctx} /> : <p>Unknown screen</p>}
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);
