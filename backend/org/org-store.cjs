'use strict';
// Organisation OS — Store Operations (migration 0008): items, suppliers, stock by branch, inward, transfers, adjustments, reorder levels, batch/expiry
// and the append-only movement ledger. Stock on hand is always the sum of the ledger. No prices are charged and no money moves here.
const { OrgError } = require('./org-db.cjs');
const { appendAudit } = require('./org-audit.cjs');
const { istDay } = require('./org-hr.cjs');

const need = (ctx, cap) => { if (!ctx.can(cap)) throw new OrgError(403, 'NOT_ALLOWED', 'Your role cannot do this.'); };
const text = (v, field, min, max) => { const t = typeof v === 'string' ? v.trim() : ''; if (t.length < min || t.length > max) throw new OrgError(400, 'INVALID_INPUT', `Check ${field}.`); return t; };
const optText = (v, field, max) => (v == null || v === '' ? '' : text(v, field, 0, max));
const whole = (v, field, min, max) => { const n = typeof v === 'number' ? v : (typeof v === 'string' && /^-?\d+$/.test(v.trim()) ? Number(v) : NaN); if (!Number.isInteger(n) || n < min || n > max) throw new OrgError(400, 'INVALID_INPUT', `Check ${field}.`); return n; };
const upper = (v, field, re) => { const t = text(String(v == null ? '' : v).toUpperCase(), field, 1, 40); if (!re.test(t)) throw new OrgError(400, 'INVALID_INPUT', `Check ${field}.`); return t; };
const audit = (q, ctx, action, type, ref, detail) => appendAudit(q, { tenantId: ctx.tenantId, actorKind: 'member', actorUserId: ctx.userId, action, subjectType: type, subjectRef: String(ref), detail: detail || {} });
const SKU = /^[A-Z0-9][A-Z0-9_.-]{0,31}$/;
const CODE = /^[A-Z0-9_-]{1,16}$/;

async function itemByCode(q, ctx, sku, lock) {
  const it = (await q.query(`SELECT id, sku, name, unit, tracks_batches, status FROM howdi_org.howdi_org_items WHERE tenant_id = $1 AND sku = $2${lock ? ' FOR UPDATE' : ''}`, [ctx.tenantId, upper(sku, 'the SKU', SKU)])).rows[0];
  if (!it) throw new OrgError(404, 'NOT_FOUND', 'There is no item with that SKU.');
  return it;
}
async function branchByCode(q, ctx, code) {
  const b = (await q.query(`SELECT id, code, status FROM howdi_org.howdi_org_branches WHERE tenant_id = $1 AND code = $2`, [ctx.tenantId, upper(code, 'the branch code', CODE)])).rows[0];
  if (!b) throw new OrgError(404, 'NOT_FOUND', 'There is no branch with that code.');
  if (b.status !== 'active') throw new OrgError(409, 'BRANCH_CLOSED', 'That branch is closed.');
  return b;
}
async function onHand(q, ctx, itemId, branchId, batch) {
  const r = await q.query(`SELECT COALESCE(SUM(qty), 0)::int AS n FROM howdi_org.howdi_org_stock_movements WHERE tenant_id = $1 AND item_id = $2 AND branch_id = $3${batch ? ' AND batch_code = $4' : ''}`,
    batch ? [ctx.tenantId, itemId, branchId, batch] : [ctx.tenantId, itemId, branchId]);
  return r.rows[0].n;
}
// one transaction-local lock per (item, branch) so two concurrent movements cannot both pass the "enough stock" check
const lockStock = (q, ctx, itemId, branchId) => q.query(`SELECT pg_advisory_xact_lock($1, $2)`, [Number(ctx.tenantId) % 2147483647, Number((BigInt(itemId) * 100003n + BigInt(branchId)) % 2147483647n)]);
const move = (q, ctx, m) => q.query(
  `INSERT INTO howdi_org.howdi_org_stock_movements (tenant_id, item_id, branch_id, kind, qty, batch_code, expiry_on, supplier_id, ref, note, created_by_user_id)
   VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`, [ctx.tenantId, m.itemId, m.branchId, m.kind, m.qty, m.batch || null, m.expiry || null, m.supplierId || null, m.ref || null, m.note || '', ctx.userId]);

// ---------------------------------------------------------------- items and suppliers
async function listItems(db, ctx) {
  need(ctx, 'stock.view');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT sku, name, unit, barcode, price_paise, tracks_batches, status FROM howdi_org.howdi_org_items WHERE tenant_id = $1 ORDER BY status, name`, [ctx.tenantId])).rows);
}
async function createItem(db, ctx, input) {
  need(ctx, 'stock.manage');
  const sku = upper(input.sku, 'the SKU', SKU), name = text(input.name, 'the item name', 1, 100);
  const unit = input.unit ? text(input.unit, 'the unit', 1, 12) : 'pcs';
  const barcode = input.barcode ? text(String(input.barcode), 'the barcode', 1, 40) : null;
  const price = input.price_paise == null ? 0 : whole(input.price_paise, 'the price', 0, 100000000);
  return db.asTenant(ctx, async (q) => {
    let r;
    try {
      r = await q.query(`INSERT INTO howdi_org.howdi_org_items (tenant_id, sku, name, unit, barcode, price_paise, tracks_batches) VALUES ($1,$2,$3,$4,$5,$6,$7)
        ON CONFLICT (tenant_id, sku) DO NOTHING RETURNING sku, name, unit, barcode, price_paise, tracks_batches, status`, [ctx.tenantId, sku, name, unit, barcode, price, input.tracks_batches === true]);
    } catch (e) { if (e.code === '23505') throw new OrgError(409, 'ALREADY_EXISTS', 'That barcode is already on another item.'); throw e; }
    if (!r.rows[0]) throw new OrgError(409, 'ALREADY_EXISTS', `An item with SKU ${sku} already exists.`);
    await audit(q, ctx, 'item.created', 'item', sku);
    return r.rows[0];
  });
}
async function archiveItem(db, ctx, input) {
  need(ctx, 'stock.manage');
  return db.asTenant(ctx, async (q) => {
    const it = await itemByCode(q, ctx, input.sku);
    await q.query(`UPDATE howdi_org.howdi_org_items SET status = 'archived' WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, it.id]);
    await audit(q, ctx, 'item.archived', 'item', it.sku);
    return { sku: it.sku, status: 'archived' };
  });
}
async function listSuppliers(db, ctx) {
  need(ctx, 'stock.view');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT code, name, status FROM howdi_org.howdi_org_suppliers WHERE tenant_id = $1 ORDER BY status, name`, [ctx.tenantId])).rows);
}
async function createSupplier(db, ctx, input) {
  need(ctx, 'stock.manage');
  const code = upper(input.code, 'the supplier code', CODE), name = text(input.name, 'the supplier name', 1, 100);
  return db.asTenant(ctx, async (q) => {
    const r = await q.query(`INSERT INTO howdi_org.howdi_org_suppliers (tenant_id, code, name) VALUES ($1,$2,$3) ON CONFLICT (tenant_id, code) DO NOTHING RETURNING code, name, status`, [ctx.tenantId, code, name]);
    if (!r.rows[0]) throw new OrgError(409, 'ALREADY_EXISTS', `A supplier with code ${code} already exists.`);
    await audit(q, ctx, 'supplier.created', 'supplier', code);
    return r.rows[0];
  });
}

// ---------------------------------------------------------------- stock
async function stockByBranch(db, ctx, input) {
  need(ctx, 'stock.view');
  const branch = input && input.branch ? upper(input.branch, 'the branch code', CODE) : null;
  return db.asTenant(ctx, async (q) => (await q.query(
    `SELECT i.sku, i.name, i.unit, b.code AS branch, s.on_hand, COALESCE(r.level, 0) AS reorder_level, (r.level IS NOT NULL AND s.on_hand <= r.level) AS low
     FROM (SELECT item_id, branch_id, SUM(qty)::int AS on_hand FROM howdi_org.howdi_org_stock_movements WHERE tenant_id = $1 GROUP BY item_id, branch_id) s
     JOIN howdi_org.howdi_org_items i ON i.id = s.item_id JOIN howdi_org.howdi_org_branches b ON b.id = s.branch_id
     LEFT JOIN howdi_org.howdi_org_reorder_levels r ON r.item_id = s.item_id AND r.branch_id = s.branch_id AND r.tenant_id = $1
     WHERE ($2::text IS NULL OR b.code = $2) ORDER BY b.code, i.name`, [ctx.tenantId, branch])).rows);
}
async function lowStock(db, ctx) {
  need(ctx, 'stock.view');
  return db.asTenant(ctx, async (q) => (await q.query(
    `SELECT i.sku, i.name, b.code AS branch, r.level AS reorder_level, COALESCE(s.on_hand, 0)::int AS on_hand
     FROM howdi_org.howdi_org_reorder_levels r JOIN howdi_org.howdi_org_items i ON i.id = r.item_id JOIN howdi_org.howdi_org_branches b ON b.id = r.branch_id
     LEFT JOIN (SELECT item_id, branch_id, SUM(qty) AS on_hand FROM howdi_org.howdi_org_stock_movements WHERE tenant_id = $1 GROUP BY item_id, branch_id) s ON s.item_id = r.item_id AND s.branch_id = r.branch_id
     WHERE r.tenant_id = $1 AND i.status = 'active' AND COALESCE(s.on_hand, 0) <= r.level ORDER BY b.code, i.name`, [ctx.tenantId])).rows);
}
async function setReorderLevel(db, ctx, input) {
  need(ctx, 'stock.manage');
  const level = whole(input.level, 'the reorder level', 0, 1000000);
  return db.asTenant(ctx, async (q) => {
    const it = await itemByCode(q, ctx, input.sku), b = await branchByCode(q, ctx, input.branch);
    await q.query(`INSERT INTO howdi_org.howdi_org_reorder_levels (tenant_id, item_id, branch_id, level) VALUES ($1,$2,$3,$4) ON CONFLICT (tenant_id, item_id, branch_id) DO UPDATE SET level = EXCLUDED.level`, [ctx.tenantId, it.id, b.id, level]);
    await audit(q, ctx, 'stock.reorder_set', 'item', it.sku, { branch: b.code, level });
    return { sku: it.sku, branch: b.code, level };
  });
}
function batchFields(it, input) {
  if (!it.tracks_batches) return { batch: null, expiry: null };
  const batch = upper(input.batch, 'the batch code', /^[A-Z0-9][A-Z0-9_.\/-]{0,23}$/);
  const expiry = input.expiry_on ? (/^\d{4}-\d{2}-\d{2}$/.test(input.expiry_on) && !Number.isNaN(Date.parse(input.expiry_on + 'T00:00:00Z')) ? input.expiry_on : (() => { throw new OrgError(400, 'INVALID_INPUT', 'Check the expiry date.'); })()) : null;
  return { batch, expiry };
}
async function stockInward(db, ctx, input) {
  need(ctx, 'stock.manage');
  const qty = whole(input.qty, 'the quantity', 1, 1000000), note = optText(input.note, 'the note', 200), ref = input.ref ? text(String(input.ref), 'the reference', 1, 40) : null;
  return db.asTenant(ctx, async (q) => {
    const it = await itemByCode(q, ctx, input.sku); if (it.status !== 'active') throw new OrgError(409, 'ITEM_ARCHIVED', 'That item is archived.');
    const b = await branchByCode(q, ctx, input.branch);
    let supplierId = null;
    if (input.supplier) {
      const s = (await q.query(`SELECT id FROM howdi_org.howdi_org_suppliers WHERE tenant_id = $1 AND code = $2 AND status = 'active'`, [ctx.tenantId, upper(input.supplier, 'the supplier code', CODE)])).rows[0];
      if (!s) throw new OrgError(404, 'NOT_FOUND', 'There is no active supplier with that code.'); supplierId = s.id;
    }
    const bf = batchFields(it, input);
    await move(q, ctx, { itemId: it.id, branchId: b.id, kind: 'inward', qty, ...bf, supplierId, ref, note });
    await audit(q, ctx, 'stock.inward', 'item', it.sku, { branch: b.code, qty });
    return { sku: it.sku, branch: b.code, qty, on_hand: await onHand(q, ctx, it.id, b.id) };
  });
}
async function stockTransfer(db, ctx, input) {
  need(ctx, 'stock.manage');
  const qty = whole(input.qty, 'the quantity', 1, 1000000), note = optText(input.note, 'the note', 200);
  if (String(input.from).toUpperCase() === String(input.to).toUpperCase()) throw new OrgError(400, 'INVALID_INPUT', 'Choose two different branches.');
  return db.asTenant(ctx, async (q) => {
    const it = await itemByCode(q, ctx, input.sku), a = await branchByCode(q, ctx, input.from), z = await branchByCode(q, ctx, input.to);
    const bf = batchFields(it, input);
    await lockStock(q, ctx, it.id, a.id);
    const have = await onHand(q, ctx, it.id, a.id, bf.batch);
    if (have < qty) throw new OrgError(409, 'NOT_ENOUGH_STOCK', `Only ${have} available at ${a.code}.`);
    let expiry = bf.expiry;
    if (bf.batch && !expiry) expiry = (await q.query(`SELECT expiry_on FROM howdi_org.howdi_org_stock_movements WHERE tenant_id = $1 AND item_id = $2 AND batch_code = $3 AND expiry_on IS NOT NULL LIMIT 1`, [ctx.tenantId, it.id, bf.batch])).rows[0]?.expiry_on || null;
    const ref = 'TR-' + Date.now().toString(36).toUpperCase();
    await move(q, ctx, { itemId: it.id, branchId: a.id, kind: 'transfer_out', qty: -qty, batch: bf.batch, expiry, ref, note });
    await move(q, ctx, { itemId: it.id, branchId: z.id, kind: 'transfer_in', qty, batch: bf.batch, expiry, ref, note });
    await audit(q, ctx, 'stock.transfer', 'item', it.sku, { from: a.code, to: z.code, qty, ref });
    return { sku: it.sku, from: a.code, to: z.code, qty, ref };
  });
}
async function stockAdjust(db, ctx, input) {
  need(ctx, 'stock.manage');
  const delta = whole(input.delta, 'the change', -1000000, 1000000); if (delta === 0) throw new OrgError(400, 'INVALID_INPUT', 'Check the change.');
  const reason = text(input.reason, 'the reason', 3, 200);
  return db.asTenant(ctx, async (q) => {
    const it = await itemByCode(q, ctx, input.sku), b = await branchByCode(q, ctx, input.branch);
    const bf = batchFields(it, input);
    await lockStock(q, ctx, it.id, b.id);
    const have = await onHand(q, ctx, it.id, b.id, bf.batch);
    if (have + delta < 0) throw new OrgError(409, 'NOT_ENOUGH_STOCK', `Only ${have} on hand at ${b.code}.`);
    await move(q, ctx, { itemId: it.id, branchId: b.id, kind: 'adjustment', qty: delta, ...bf, note: reason });
    await audit(q, ctx, 'stock.adjusted', 'item', it.sku, { branch: b.code, delta });
    return { sku: it.sku, branch: b.code, delta, on_hand: have + delta };
  });
}
async function ledger(db, ctx, input) {
  need(ctx, 'stock.view');
  const sku = input && input.sku ? upper(input.sku, 'the SKU', SKU) : null, branch = input && input.branch ? upper(input.branch, 'the branch code', CODE) : null;
  return db.asTenant(ctx, async (q) => (await q.query(
    `SELECT m.id, i.sku, i.name, b.code AS branch, m.kind, m.qty, m.batch_code, m.expiry_on::text AS expiry_on, s.code AS supplier, m.ref, m.note, m.created_at
     FROM howdi_org.howdi_org_stock_movements m JOIN howdi_org.howdi_org_items i ON i.id = m.item_id JOIN howdi_org.howdi_org_branches b ON b.id = m.branch_id
     LEFT JOIN howdi_org.howdi_org_suppliers s ON s.id = m.supplier_id
     WHERE m.tenant_id = $1 AND ($2::text IS NULL OR i.sku = $2) AND ($3::text IS NULL OR b.code = $3) ORDER BY m.id DESC LIMIT 200`, [ctx.tenantId, sku, branch])).rows);
}
async function batches(db, ctx, input) {
  need(ctx, 'stock.view');
  const within = input && input.within_days != null ? whole(input.within_days, 'the window', 0, 3650) : null;
  return db.asTenant(ctx, async (q) => (await q.query(
    `SELECT i.sku, i.name, b.code AS branch, m.batch_code, MAX(m.expiry_on)::text AS expiry_on, SUM(m.qty)::int AS on_hand
     FROM howdi_org.howdi_org_stock_movements m JOIN howdi_org.howdi_org_items i ON i.id = m.item_id JOIN howdi_org.howdi_org_branches b ON b.id = m.branch_id
     WHERE m.tenant_id = $1 AND m.batch_code IS NOT NULL GROUP BY i.sku, i.name, b.code, m.batch_code
     HAVING SUM(m.qty) > 0 AND ($2::int IS NULL OR MAX(m.expiry_on) <= ($3::date + $2::int)) ORDER BY MAX(m.expiry_on) NULLS LAST, i.sku`, [ctx.tenantId, within, istDay()])).rows);
}

module.exports = { listItems, createItem, archiveItem, listSuppliers, createSupplier, stockByBranch, lowStock, setReorderLevel, stockInward, stockTransfer, stockAdjust, ledger, batches,
  _internal: { itemByCode, branchByCode, onHand, lockStock, move, batchFields } };
