'use strict';
// Organisation OS — operations (migration 0026): organisation profile settings, service catalogue, branch opening hours, employee expense claims (RECORDS ONLY — approval never
// reimburses or pays), purchase orders with goods-received matching (stock enters only through the existing ledger) and barcode label data. No payments, tax or settlement.
const { OrgError } = require('./org-db.cjs');
const { appendAudit } = require('./org-audit.cjs');
const { newCode } = require('./org-events.cjs');
const S = require('./org-store.cjs')._internal;
const NT = require('./org-notify.cjs');
const T = 'howdi_org.howdi_org_';
const need = (ctx, ...caps) => { if (!caps.some((c) => ctx.can(c))) throw new OrgError(403, 'NOT_ALLOWED', 'Your role cannot do this.'); };
const text = (v, f, min, max) => { const t = typeof v === 'string' ? v.trim() : ''; if (t.length < min || t.length > max) throw new OrgError(400, 'INVALID_INPUT', `Check ${f}.`); return t; };
const opt = (v, f, max) => (v == null || v === '' ? '' : text(v, f, 0, max));
const whole = (v, f, min, max) => { const n = typeof v === 'number' ? v : (typeof v === 'string' && /^\d+$/.test(v.trim()) ? Number(v) : NaN); if (!Number.isInteger(n) || n < min || n > max) throw new OrgError(400, 'INVALID_INPUT', `Check ${f}.`); return n; };
const audit = (q, ctx, action, type, ref, detail) => appendAudit(q, { tenantId: ctx.tenantId, actorKind: 'member', actorUserId: ctx.userId, action, subjectType: type, subjectRef: String(ref), detail: detail || {} });
const day = (v, f) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) || Number.isNaN(Date.parse(v + 'T00:00:00Z'))) throw new OrgError(400, 'INVALID_INPUT', `Check ${f} (YYYY-MM-DD).`); return v; };
const hhmm = (v, f) => { if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || ''))) throw new OrgError(400, 'INVALID_INPUT', `Check ${f} (HH:MM).`); return v; };
const pat = (v, re, w) => { const c = String(v || '').trim().toUpperCase(); if (!re.test(c)) throw new OrgError(400, 'INVALID_INPUT', `Check the ${w} code.`); return c; };
async function withCode(q, prefix, fn) { for (let k = 0; k < 5; k++) { const c = newCode(prefix); try { return await fn(c); } catch (e) { if (e.code !== '23505') throw e; } } throw new OrgError(500, 'CODE_FAILED', 'Try again.'); }

// ---------------------------------------------------------------- settings, services, hours
async function getSettings(db, ctx) {
  need(ctx, 'structure.view', 'structure.manage');
  return db.asTenant(ctx, async (q) => {
    const t = (await q.query(`SELECT display_name AS name FROM ${T}tenants WHERE id = $1`, [ctx.tenantId])).rows[0] || {};
    const s = (await q.query(`SELECT about, city, notice, updated_at FROM ${T}settings WHERE tenant_id = $1`, [ctx.tenantId])).rows[0] || { about: '', city: '', notice: '', updated_at: null };
    return { name: t.name || null, ...s, can_edit: ctx.can('structure.manage') };
  });
}
async function saveSettings(db, ctx, input) {
  need(ctx, 'structure.manage');
  const about = opt(input.about, 'the about text', 500), city = opt(input.city, 'the city', 60), notice = opt(input.notice, 'the notice', 200);
  return db.asTenant(ctx, async (q) => {
    await q.query(`INSERT INTO ${T}settings (tenant_id, about, city, notice, updated_by_user_id) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (tenant_id) DO UPDATE SET about = EXCLUDED.about, city = EXCLUDED.city, notice = EXCLUDED.notice, updated_by_user_id = EXCLUDED.updated_by_user_id, updated_at = now()`, [ctx.tenantId, about, city, notice, ctx.userId]);
    await audit(q, ctx, 'org.settings_saved', 'organisation', ctx.tenantId, { city_set: !!city });
    return { saved: true };
  });
}
async function listServices(db, ctx) {
  need(ctx, 'structure.view', 'structure.manage');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT s.public_code AS code, s.name, s.description, s.duration_minutes, s.list_price_paise, s.status, b.code AS branch FROM ${T}services s LEFT JOIN ${T}branches b ON b.id = s.branch_id WHERE s.tenant_id = $1 ORDER BY s.status, s.name`, [ctx.tenantId])).rows);
}
async function createService(db, ctx, input) {
  need(ctx, 'structure.manage');
  const name = text(input.name, 'the service name', 1, 80), description = opt(input.description, 'the description', 400);
  const dur = input.duration_minutes == null || input.duration_minutes === '' ? null : whole(input.duration_minutes, 'the duration in minutes', 5, 1440);
  const price = input.list_price_paise == null || input.list_price_paise === '' ? null : whole(input.list_price_paise, 'the list price', 0, 100000000);
  return db.asTenant(ctx, async (q) => {
    let branchId = null; if (input.branch) branchId = (await S.branchByCode(q, ctx, String(input.branch).toUpperCase())).id;
    if ((await q.query(`SELECT 1 FROM ${T}services WHERE tenant_id = $1 AND lower(name) = lower($2) AND status = 'active'`, [ctx.tenantId, name])).rowCount) throw new OrgError(409, 'DUPLICATE', 'A service with that name already exists.');
    return withCode(q, 'SVC', async (c) => {
      await q.query(`INSERT INTO ${T}services (tenant_id, public_code, name, description, duration_minutes, list_price_paise, branch_id, created_by_user_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [ctx.tenantId, c, name, description, dur, price, branchId, ctx.userId]);
      await audit(q, ctx, 'service.created', 'service', c, {}); return { code: c };
    });
  });
}
async function updateService(db, ctx, input) {
  need(ctx, 'structure.manage');
  return db.asTenant(ctx, async (q) => {
    const s = (await q.query(`SELECT * FROM ${T}services WHERE tenant_id = $1 AND public_code = $2 FOR UPDATE`, [ctx.tenantId, pat(input.code, /^SVC-[A-Z2-7]{6}$/, 'service')])).rows[0];
    if (!s) throw new OrgError(404, 'NOT_FOUND', 'There is no such service.');
    const name = input.name != null ? text(input.name, 'the service name', 1, 80) : s.name, description = input.description != null ? opt(input.description, 'the description', 400) : s.description;
    const dur = input.duration_minutes !== undefined ? (input.duration_minutes === null || input.duration_minutes === '' ? null : whole(input.duration_minutes, 'the duration', 5, 1440)) : s.duration_minutes;
    const price = input.list_price_paise !== undefined ? (input.list_price_paise === null || input.list_price_paise === '' ? null : whole(input.list_price_paise, 'the list price', 0, 100000000)) : s.list_price_paise;
    const status = input.status === 'archived' ? 'archived' : input.status === 'active' ? 'active' : s.status;
    await q.query(`UPDATE ${T}services SET name = $2, description = $3, duration_minutes = $4, list_price_paise = $5, status = $6 WHERE id = $1`, [s.id, name, description, dur, price, status]);
    await audit(q, ctx, 'service.updated', 'service', s.public_code, { status }); return { code: s.public_code, status };
  });
}
async function listHours(db, ctx, input) {
  need(ctx, 'structure.view', 'structure.manage');
  return db.asTenant(ctx, async (q) => {
    const b = await S.branchByCode(q, ctx, String(input.branch || '').toUpperCase());
    const rows = (await q.query(`SELECT weekday, to_char(opens,'HH24:MI') AS opens, to_char(closes,'HH24:MI') AS closes FROM ${T}branch_hours WHERE tenant_id = $1 AND branch_id = $2 ORDER BY weekday`, [ctx.tenantId, b.id])).rows;
    const by = new Map(rows.map((r) => [r.weekday, r]));
    return { branch: b.code, days: [0, 1, 2, 3, 4, 5, 6].map((d) => by.get(d) || { weekday: d, opens: null, closes: null }) };
  });
}
async function setHours(db, ctx, input) {
  need(ctx, 'structure.manage');
  const wd = whole(input.weekday, 'the weekday', 0, 6); const closed = input.closed === true || (!input.opens && !input.closes);
  const opens = closed ? null : hhmm(input.opens, 'the opening time'), closes = closed ? null : hhmm(input.closes, 'the closing time');
  if (!closed && closes <= opens) throw new OrgError(400, 'INVALID_INPUT', 'Closing must be after opening.');
  return db.asTenant(ctx, async (q) => {
    const b = await S.branchByCode(q, ctx, String(input.branch || '').toUpperCase());
    await q.query(`INSERT INTO ${T}branch_hours (tenant_id, branch_id, weekday, opens, closes) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (tenant_id, branch_id, weekday) DO UPDATE SET opens = EXCLUDED.opens, closes = EXCLUDED.closes`, [ctx.tenantId, b.id, wd, opens, closes]);
    await audit(q, ctx, 'branch.hours_set', 'branch', b.code, { weekday: wd, closed }); return { branch: b.code, weekday: wd, opens, closes };
  });
}

// ---------------------------------------------------------------- employee expense claims (records only)
const CATS = ['travel', 'meals', 'supplies', 'software', 'training', 'other'];
async function submitExpense(db, ctx, input) {
  need(ctx, 'self.work');
  const category = CATS.includes(input.category) ? input.category : (() => { throw new OrgError(400, 'INVALID_INPUT', 'Check the category.'); })();
  const description = text(input.description, 'the description', 3, 300), amount = whole(input.amount_paise, 'the amount', 1, 100000000), incurred = day(input.incurred_on, 'the date');
  if (Date.parse(incurred + 'T00:00:00Z') > Date.now() + 86400000) throw new OrgError(400, 'INVALID_INPUT', 'The expense date cannot be in the future.');
  const receipt = opt(input.receipt_ref, 'the receipt reference', 80);
  return db.asTenant(ctx, async (q) => {
    if ((await q.query(`SELECT count(*)::int n FROM ${T}expense_claims WHERE tenant_id = $1 AND user_id = $2 AND created_at > now() - interval '1 day'`, [ctx.tenantId, String(ctx.userId)])).rows[0].n >= 20) throw new OrgError(429, 'TOO_MANY', 'Too many claims today.');
    return withCode(q, 'EXP', async (c) => {
      await q.query(`INSERT INTO ${T}expense_claims (tenant_id, public_code, user_id, category, description, amount_paise, incurred_on, receipt_ref) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [ctx.tenantId, c, String(ctx.userId), category, description, amount, incurred, receipt]);
      await audit(q, ctx, 'expense.submitted', 'expense_claim', c, { category, amount_paise: amount });
      return { code: c, status: 'submitted', note: 'This is a record only. Approval does not reimburse or pay anything.' };
    });
  });
}
const EXP_COLS = `public_code AS code, user_id, category, description, amount_paise, to_char(incurred_on,'YYYY-MM-DD') AS incurred_on, receipt_ref, status, decision_note, decided_at, created_at`;
async function myExpenses(db, ctx) {
  need(ctx, 'self.work');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT ${EXP_COLS} FROM ${T}expense_claims WHERE tenant_id = $1 AND user_id = $2 ORDER BY id DESC LIMIT 100`, [ctx.tenantId, String(ctx.userId)])).rows);
}
async function listExpenses(db, ctx, input) {
  need(ctx, 'hr.manage');
  const st = ['submitted', 'approved', 'rejected', 'withdrawn'].includes(input.status) ? input.status : null;
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT ${EXP_COLS} FROM ${T}expense_claims WHERE tenant_id = $1 AND ($2::text IS NULL OR status = $2) ORDER BY id DESC LIMIT 200`, [ctx.tenantId, st])).rows);
}
async function withdrawExpense(db, ctx, input) {
  need(ctx, 'self.work');
  return db.asTenant(ctx, async (q) => {
    const c = (await q.query(`SELECT * FROM ${T}expense_claims WHERE tenant_id = $1 AND public_code = $2 AND user_id = $3 FOR UPDATE`, [ctx.tenantId, pat(input.code, /^EXP-[A-Z2-7]{6}$/, 'claim'), String(ctx.userId)])).rows[0];
    if (!c) throw new OrgError(404, 'NOT_FOUND', 'There is no such claim.');
    if (c.status !== 'submitted') throw new OrgError(409, 'NOT_PENDING', 'Only a pending claim can be withdrawn.');
    await q.query(`UPDATE ${T}expense_claims SET status = 'withdrawn' WHERE id = $1`, [c.id]); await audit(q, ctx, 'expense.withdrawn', 'expense_claim', c.public_code, {}); return { code: c.public_code, status: 'withdrawn' };
  });
}
async function decideExpense(db, ctx, input) {
  need(ctx, 'hr.manage');
  const approve = input.decision === 'approve'; if (!approve && input.decision !== 'reject') throw new OrgError(400, 'INVALID_INPUT', 'Choose approve or reject.');
  const note = approve ? opt(input.note, 'the note', 200) : text(input.note, 'the reason', 3, 200);
  let owner;
  const out = await db.asTenant(ctx, async (q) => {
    const c = (await q.query(`SELECT * FROM ${T}expense_claims WHERE tenant_id = $1 AND public_code = $2 FOR UPDATE`, [ctx.tenantId, pat(input.code, /^EXP-[A-Z2-7]{6}$/, 'claim')])).rows[0];
    if (!c) throw new OrgError(404, 'NOT_FOUND', 'There is no such claim.');
    if (String(c.user_id) === String(ctx.userId)) throw new OrgError(403, 'OWN_CLAIM', 'You cannot decide your own claim.');
    if (c.status !== 'submitted') throw new OrgError(409, 'NOT_PENDING', 'That claim has already been decided or withdrawn.');
    const status = approve ? 'approved' : 'rejected';
    await q.query(`UPDATE ${T}expense_claims SET status = $2, decided_by_user_id = $3, decision_note = $4, decided_at = now() WHERE id = $1`, [c.id, status, ctx.userId, note || null]);
    await audit(q, ctx, `expense.${status}`, 'expense_claim', c.public_code, { amount_paise: c.amount_paise }); owner = c.user_id;
    return { code: c.public_code, status, note: 'Record only. No reimbursement or payment has been made.' };
  });
  try { await NT.emit([{ userId: owner, kind: 'HR_EXPENSE', title: `Expense claim ${out.status}`, body: `${out.code} was ${out.status}. No payment is made through Howdi.`, route: '/org/expenses' }]); } catch (_) { /* best effort */ }
  return out;
}

// ---------------------------------------------------------------- purchase orders and goods received
async function poRow(q, ctx, c, lock) {
  const p = (await q.query(`SELECT p.*, s.code AS supplier_code, s.name AS supplier_name, b.code AS branch_code FROM ${T}purchase_orders p JOIN ${T}suppliers s ON s.id = p.supplier_id JOIN ${T}branches b ON b.id = p.branch_id WHERE p.tenant_id = $1 AND p.public_code = $2${lock ? ' FOR UPDATE OF p' : ''}`, [ctx.tenantId, pat(c, /^PO-[A-Z2-7]{6}$/, 'purchase order')])).rows[0];
  if (!p) throw new OrgError(404, 'NOT_FOUND', 'There is no such purchase order.'); return p;
}
const poLines = async (q, ctx, id) => (await q.query(`SELECT l.id, i.sku, i.name, i.tracks_batches, l.qty_ordered, COALESCE((SELECT SUM(g.qty_received) FROM ${T}goods_receipts g WHERE g.line_id = l.id),0)::int AS qty_received FROM ${T}purchase_order_lines l JOIN ${T}items i ON i.id = l.item_id WHERE l.tenant_id = $1 AND l.po_id = $2 ORDER BY i.sku`, [ctx.tenantId, id])).rows
  .map((r) => ({ sku: r.sku, name: r.name, tracks_batches: r.tracks_batches, qty_ordered: r.qty_ordered, qty_received: r.qty_received, qty_outstanding: r.qty_ordered - r.qty_received, _id: r.id }));
async function createPO(db, ctx, input) {
  need(ctx, 'stock.manage');
  const lines = Array.isArray(input.lines) ? input.lines : []; if (!lines.length || lines.length > 50) throw new OrgError(400, 'INVALID_INPUT', 'Add 1 to 50 lines.');
  const note = opt(input.note, 'the note', 200);
  return db.asTenant(ctx, async (q) => {
    const sup = (await q.query(`SELECT id FROM ${T}suppliers WHERE tenant_id = $1 AND code = $2 AND status = 'active'`, [ctx.tenantId, String(input.supplier || '').toUpperCase()])).rows[0]; if (!sup) throw new OrgError(404, 'NOT_FOUND', 'There is no active supplier with that code.');
    const br = await S.branchByCode(q, ctx, String(input.branch || '').toUpperCase());
    const seen = new Set(), parsed = [];
    for (const l of lines) { const it = await S.itemByCode(q, ctx, l.sku); if (it.status !== 'active') throw new OrgError(409, 'ITEM_ARCHIVED', 'An item on the order is archived.'); if (seen.has(it.id)) throw new OrgError(400, 'INVALID_INPUT', 'Each item can appear once.'); seen.add(it.id); parsed.push({ it, qty: whole(l.qty, 'a quantity', 1, 1000000) }); }
    return withCode(q, 'PO', async (c) => {
      const r = await q.query(`INSERT INTO ${T}purchase_orders (tenant_id, public_code, supplier_id, branch_id, note, created_by_user_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, [ctx.tenantId, c, sup.id, br.id, note, ctx.userId]);
      for (const p of parsed) await q.query(`INSERT INTO ${T}purchase_order_lines (tenant_id, po_id, item_id, qty_ordered) VALUES ($1,$2,$3,$4)`, [ctx.tenantId, r.rows[0].id, p.it.id, p.qty]);
      await audit(q, ctx, 'po.created', 'purchase_order', c, { lines: parsed.length }); return { code: c, status: 'draft' };
    });
  });
}
async function listPOs(db, ctx) {
  need(ctx, 'stock.view', 'stock.manage');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT p.public_code AS code, p.status, p.note, s.code AS supplier, s.name AS supplier_name, b.code AS branch, p.created_at,
    (SELECT COALESCE(SUM(qty_ordered),0)::int FROM ${T}purchase_order_lines WHERE po_id = p.id) AS qty_ordered, (SELECT COALESCE(SUM(qty_received),0)::int FROM ${T}goods_receipts WHERE po_id = p.id) AS qty_received
    FROM ${T}purchase_orders p JOIN ${T}suppliers s ON s.id = p.supplier_id JOIN ${T}branches b ON b.id = p.branch_id WHERE p.tenant_id = $1 ORDER BY p.id DESC LIMIT 100`, [ctx.tenantId])).rows);
}
async function poDetail(db, ctx, input) {
  need(ctx, 'stock.view', 'stock.manage');
  return db.asTenant(ctx, async (q) => {
    const p = await poRow(q, ctx, input.code); const lines = (await poLines(q, ctx, p.id)).map(({ _id, ...r }) => r);
    const receipts = (await q.query(`SELECT i.sku, g.qty_received, g.batch_code, to_char(g.expiry_on,'YYYY-MM-DD') AS expiry_on, g.note, g.received_by_user_id, g.created_at FROM ${T}goods_receipts g JOIN ${T}purchase_order_lines l ON l.id = g.line_id JOIN ${T}items i ON i.id = l.item_id WHERE g.po_id = $1 ORDER BY g.id`, [p.id])).rows;
    return { code: p.public_code, status: p.status, note: p.note, supplier: p.supplier_code, supplier_name: p.supplier_name, branch: p.branch_code, lines, receipts };
  });
}
async function placePO(db, ctx, input) {
  need(ctx, 'stock.manage');
  return db.asTenant(ctx, async (q) => {
    const p = await poRow(q, ctx, input.code, true); if (p.status !== 'draft') throw new OrgError(409, 'NOT_DRAFT', 'Only a draft order can be placed.');
    await q.query(`UPDATE ${T}purchase_orders SET status = 'ordered', ordered_by_user_id = $2, ordered_at = now() WHERE id = $1`, [p.id, ctx.userId]);
    await audit(q, ctx, 'po.ordered', 'purchase_order', p.public_code, {}); return { code: p.public_code, status: 'ordered', note: 'Marked as ordered. Nothing is sent to the supplier and no payment is made.' };
  });
}
async function cancelPO(db, ctx, input) {
  need(ctx, 'stock.manage');
  return db.asTenant(ctx, async (q) => {
    const p = await poRow(q, ctx, input.code, true); if (!['draft', 'ordered'].includes(p.status)) throw new OrgError(409, 'NOT_CANCELLABLE', 'Nothing can be cancelled once goods have been received.');
    await q.query(`UPDATE ${T}purchase_orders SET status = 'cancelled' WHERE id = $1`, [p.id]); await audit(q, ctx, 'po.cancelled', 'purchase_order', p.public_code, {}); return { code: p.public_code, status: 'cancelled' };
  });
}
// Goods received: matched against the ordered quantity (no over-receipt), then written to the SAME stock ledger as any inward movement.
async function receivePO(db, ctx, input) {
  need(ctx, 'stock.manage');
  const qty = whole(input.qty, 'the quantity', 1, 1000000), note = opt(input.note, 'the note', 200);
  return db.asTenant(ctx, async (q) => {
    const p = await poRow(q, ctx, input.code, true); if (!['ordered', 'partial'].includes(p.status)) throw new OrgError(409, 'NOT_RECEIVABLE', 'Place the order before receiving goods.');
    const lines = await poLines(q, ctx, p.id); const ln = lines.find((l) => l.sku === String(input.sku || '').trim().toUpperCase());
    if (!ln) throw new OrgError(404, 'NOT_FOUND', 'That item is not on this order.');
    if (qty > ln.qty_outstanding) throw new OrgError(409, 'OVER_RECEIPT', `Only ${ln.qty_outstanding} still expected for ${ln.sku}.`);
    const it = await S.itemByCode(q, ctx, ln.sku); const bf = S.batchFields(it, input);
    await S.lockStock(q, ctx, it.id, p.branch_id);
    await S.move(q, ctx, { itemId: it.id, branchId: p.branch_id, kind: 'inward', qty, ...bf, supplierId: p.supplier_id, ref: p.public_code, note: note || 'Goods received' });
    await q.query(`INSERT INTO ${T}goods_receipts (tenant_id, po_id, line_id, qty_received, batch_code, expiry_on, note, received_by_user_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [ctx.tenantId, p.id, ln._id, qty, bf.batch, bf.expiry, note, ctx.userId]);
    const after = (await poLines(q, ctx, p.id)), done = after.every((l) => l.qty_outstanding === 0), status = done ? 'received' : 'partial';
    await q.query(`UPDATE ${T}purchase_orders SET status = $2 WHERE id = $1`, [p.id, status]);
    await audit(q, ctx, 'po.received', 'purchase_order', p.public_code, { sku: ln.sku, qty, status });
    return { code: p.public_code, status, sku: ln.sku, qty, outstanding: after.find((l) => l.sku === ln.sku).qty_outstanding, on_hand: await S.onHand(q, ctx, it.id, p.branch_id) };
  });
}

// ---------------------------------------------------------------- barcode labels (data only; the screen draws the code)
async function labels(db, ctx, input) {
  need(ctx, 'stock.view', 'stock.manage');
  const skus = String(input.skus || '').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean).slice(0, 60);
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT sku, name, unit, price_paise, COALESCE(barcode, sku) AS value, (barcode IS NOT NULL) AS has_barcode FROM ${T}items WHERE tenant_id = $1 AND status = 'active' AND ($2::text[] = '{}' OR sku = ANY($2)) ORDER BY name LIMIT 200`, [ctx.tenantId, skus])).rows);
}

const GET = { settings: 'getSettings', services: 'listServices', hours: 'listHours', 'expenses/mine': 'myExpenses', expenses: 'listExpenses', 'po': 'listPOs', 'po/detail': 'poDetail', labels: 'labels' };
const POST = { settings: 'saveSettings', services: 'createService', 'services/update': 'updateService', hours: 'setHours', expenses: 'submitExpense', 'expenses/withdraw': 'withdrawExpense', 'expenses/decide': 'decideExpense',
  po: 'createPO', 'po/place': 'placePO', 'po/cancel': 'cancelPO', 'po/receive': 'receivePO' };
module.exports = { getSettings, saveSettings, listServices, createService, updateService, listHours, setHours, submitExpense, myExpenses, listExpenses, withdrawExpense, decideExpense, createPO, listPOs, poDetail, placePO, cancelPO, receivePO, labels, GET, POST };
