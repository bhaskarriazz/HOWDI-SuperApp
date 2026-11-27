'use strict';
// Organisation OS — POS foundation (migration 0009): counters, cashier assignments, shifts, draft/held/finalised/voided bills, discount approvals,
// receipt records, returns and cash counts. RECORDS ONLY: no payment is collected, no refund is issued, nothing settles; tender is a label.
// Cashiers only ever act on their own open shift at a counter they are assigned to; approvals need pos.approve and a different person.
const { OrgError } = require('./org-db.cjs');
const { appendAudit } = require('./org-audit.cjs');
const { istDay } = require('./org-hr.cjs');
const { _internal: S } = require('./org-store.cjs');

const need = (ctx, cap) => { if (!ctx.can(cap)) throw new OrgError(403, 'NOT_ALLOWED', 'Your role cannot do this.'); };
const text = (v, f, min, max) => { const t = typeof v === 'string' ? v.trim() : ''; if (t.length < min || t.length > max) throw new OrgError(400, 'INVALID_INPUT', `Check ${f}.`); return t; };
const whole = (v, f, min, max) => { const n = typeof v === 'number' ? v : (typeof v === 'string' && /^-?\d+$/.test(v.trim()) ? Number(v) : NaN); if (!Number.isInteger(n) || n < min || n > max) throw new OrgError(400, 'INVALID_INPUT', `Check ${f}.`); return n; };
const code = (v, f) => { const t = String(v == null ? '' : v).trim().toUpperCase(); if (!/^[A-Z0-9_-]{1,16}$/.test(t)) throw new OrgError(400, 'INVALID_INPUT', `Check ${f}.`); return t; };
const audit = (q, ctx, action, type, ref, detail) => appendAudit(q, { tenantId: ctx.tenantId, actorKind: 'member', actorUserId: ctx.userId, action, subjectType: type, subjectRef: String(ref), detail: detail || {} });
const NOPAY = { payment_processing: 'not_connected' };

// ---------------------------------------------------------------- counters and assignments
async function listCounters(db, ctx) {
  need(ctx, 'pos.view');
  return db.asTenant(ctx, async (q) => (await q.query(
    `SELECT c.code, c.name, c.status, b.code AS branch,
       (SELECT count(*)::int FROM howdi_org.howdi_org_pos_assignments a WHERE a.counter_id = c.id AND a.active) AS cashiers,
       EXISTS (SELECT 1 FROM howdi_org.howdi_org_pos_shifts s WHERE s.counter_id = c.id AND s.status = 'open') AS shift_open
     FROM howdi_org.howdi_org_pos_counters c JOIN howdi_org.howdi_org_branches b ON b.id = c.branch_id WHERE c.tenant_id = $1 ORDER BY c.status, c.code`, [ctx.tenantId])).rows);
}
async function createCounter(db, ctx, input) {
  need(ctx, 'pos.manage');
  const cd = code(input.code, 'the counter code'), name = text(input.name, 'the counter name', 1, 60);
  return db.asTenant(ctx, async (q) => {
    const b = await S.branchByCode(q, ctx, input.branch);
    const r = await q.query(`INSERT INTO howdi_org.howdi_org_pos_counters (tenant_id, branch_id, code, name) VALUES ($1,$2,$3,$4) ON CONFLICT (tenant_id, code) DO NOTHING RETURNING code, name, status`, [ctx.tenantId, b.id, cd, name]);
    if (!r.rows[0]) throw new OrgError(409, 'ALREADY_EXISTS', `A counter with code ${cd} already exists.`);
    await audit(q, ctx, 'pos.counter_created', 'counter', cd, { branch: b.code });
    return { ...r.rows[0], branch: b.code };
  });
}
async function counterRow(q, ctx, c) {
  const r = (await q.query(`SELECT id, code, branch_id, status FROM howdi_org.howdi_org_pos_counters WHERE tenant_id = $1 AND code = $2`, [ctx.tenantId, code(c, 'the counter code')])).rows[0];
  if (!r) throw new OrgError(404, 'NOT_FOUND', 'There is no counter with that code.');
  if (r.status !== 'active') throw new OrgError(409, 'COUNTER_CLOSED', 'That counter is closed.');
  return r;
}
async function assignCashier(db, ctx, input) {
  need(ctx, 'pos.manage');
  return db.asTenant(ctx, async (q) => {
    const c = await counterRow(q, ctx, input.counter);
    const m = (await q.query(`SELECT 1 FROM howdi_org.howdi_org_memberships WHERE tenant_id = $1 AND user_id = $2 AND status = 'active'`, [ctx.tenantId, input.userId])).rows[0];
    if (!m) throw new OrgError(409, 'NOT_A_MEMBER', 'Only active members of this organisation can be cashiers.');
    const on = input.active !== false;
    await q.query(`INSERT INTO howdi_org.howdi_org_pos_assignments (tenant_id, counter_id, user_id, active) VALUES ($1,$2,$3,$4) ON CONFLICT (tenant_id, counter_id, user_id) DO UPDATE SET active = EXCLUDED.active`, [ctx.tenantId, c.id, input.userId, on]);
    await audit(q, ctx, on ? 'pos.cashier_assigned' : 'pos.cashier_unassigned', 'counter', c.code, { cashier_user_id: String(input.userId) });
    return { counter: c.code, active: on };
  });
}
async function listAssignments(db, ctx) {
  need(ctx, 'pos.manage');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT c.code AS counter, a.user_id, a.active FROM howdi_org.howdi_org_pos_assignments a JOIN howdi_org.howdi_org_pos_counters c ON c.id = a.counter_id WHERE a.tenant_id = $1 ORDER BY c.code`, [ctx.tenantId])).rows);
}
async function myCounters(db, ctx) {
  need(ctx, 'pos.sell');
  return db.asTenant(ctx, async (q) => (await q.query(
    `SELECT c.code, c.name, b.code AS branch, EXISTS (SELECT 1 FROM howdi_org.howdi_org_pos_shifts s WHERE s.counter_id = c.id AND s.status = 'open') AS shift_open
     FROM howdi_org.howdi_org_pos_assignments a JOIN howdi_org.howdi_org_pos_counters c ON c.id = a.counter_id JOIN howdi_org.howdi_org_branches b ON b.id = c.branch_id
     WHERE a.tenant_id = $1 AND a.user_id = $2 AND a.active AND c.status = 'active' ORDER BY c.code`, [ctx.tenantId, ctx.userId])).rows);
}

// ---------------------------------------------------------------- shifts
async function myShift(q, ctx) {
  return (await q.query(`SELECT s.id, s.counter_id, s.opening_float_paise, s.opened_at, c.code AS counter, c.branch_id, b.code AS branch
    FROM howdi_org.howdi_org_pos_shifts s JOIN howdi_org.howdi_org_pos_counters c ON c.id = s.counter_id JOIN howdi_org.howdi_org_branches b ON b.id = c.branch_id
    WHERE s.tenant_id = $1 AND s.user_id = $2 AND s.status = 'open'`, [ctx.tenantId, ctx.userId])).rows[0];
}
const needShift = async (q, ctx) => { const s = await myShift(q, ctx); if (!s) throw new OrgError(409, 'NO_OPEN_SHIFT', 'Open a shift first.'); return s; };
async function currentShift(db, ctx) {
  need(ctx, 'pos.sell');
  return db.asTenant(ctx, async (q) => { const s = await myShift(q, ctx); return s ? { counter: s.counter, branch: s.branch, opening_float_paise: s.opening_float_paise, opened_at: s.opened_at } : null; });
}
async function openShift(db, ctx, input) {
  need(ctx, 'pos.sell');
  const fl = whole(input.opening_float_paise == null ? 0 : input.opening_float_paise, 'the opening float', 0, 100000000);
  return db.asTenant(ctx, async (q) => {
    const c = await counterRow(q, ctx, input.counter);
    const a = (await q.query(`SELECT 1 FROM howdi_org.howdi_org_pos_assignments WHERE tenant_id = $1 AND counter_id = $2 AND user_id = $3 AND active`, [ctx.tenantId, c.id, ctx.userId])).rows[0];
    if (!a) throw new OrgError(403, 'NOT_ASSIGNED', 'You are not assigned to this counter.');
    let r;
    try { r = await q.query(`INSERT INTO howdi_org.howdi_org_pos_shifts (tenant_id, counter_id, user_id, opening_float_paise) VALUES ($1,$2,$3,$4) RETURNING opened_at`, [ctx.tenantId, c.id, ctx.userId, fl]); }
    catch (e) { if (e.code === '23505') throw new OrgError(409, 'SHIFT_ALREADY_OPEN', 'You already have an open shift, or this counter has one.'); throw e; }
    await audit(q, ctx, 'pos.shift_opened', 'counter', c.code, { opening_float_paise: fl });
    return { counter: c.code, opening_float_paise: fl, opened_at: r.rows[0].opened_at };
  });
}
async function closeShift(db, ctx, input) {
  need(ctx, 'pos.sell');
  const counted = whole(input.counted_cash_paise, 'the counted cash', 0, 1000000000), note = input.note ? text(input.note, 'the note', 0, 200) : null;
  return db.asTenant(ctx, async (q) => {
    const s = await needShift(q, ctx);
    const open = (await q.query(`SELECT count(*)::int n FROM howdi_org.howdi_org_pos_bills WHERE tenant_id = $1 AND shift_id = $2 AND status IN ('draft','held')`, [ctx.tenantId, s.id])).rows[0].n;
    if (open) throw new OrgError(409, 'OPEN_BILLS', `Finalise or void the ${open} open or held bill(s) first.`);
    const cash = (await q.query(`SELECT COALESCE(SUM(total_paise),0)::int n FROM howdi_org.howdi_org_pos_bills WHERE tenant_id = $1 AND shift_id = $2 AND status = 'finalised' AND tender = 'cash'`, [ctx.tenantId, s.id])).rows[0].n;
    const expected = s.opening_float_paise + cash;
    await q.query(`UPDATE howdi_org.howdi_org_pos_shifts SET status = 'closed', closed_at = now(), counted_cash_paise = $3, expected_cash_paise = $4, count_note = $5 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, s.id, counted, expected, note]);
    await audit(q, ctx, 'pos.shift_closed', 'counter', s.counter, { counted_cash_paise: counted, expected_cash_paise: expected, variance_paise: counted - expected });
    return { counter: s.counter, counted_cash_paise: counted, expected_cash_paise: expected, variance_paise: counted - expected };
  });
}
async function listShifts(db, ctx) {
  need(ctx, 'pos.view');
  return db.asTenant(ctx, async (q) => (await q.query(
    `SELECT c.code AS counter, s.user_id, s.status, s.opened_at, s.closed_at, s.opening_float_paise, s.counted_cash_paise, s.expected_cash_paise, (s.counted_cash_paise - s.expected_cash_paise) AS variance_paise
     FROM howdi_org.howdi_org_pos_shifts s JOIN howdi_org.howdi_org_pos_counters c ON c.id = s.counter_id WHERE s.tenant_id = $1 ORDER BY s.id DESC LIMIT 100`, [ctx.tenantId])).rows);
}

// ---------------------------------------------------------------- lookup and bills
async function lookup(db, ctx, input) {
  need(ctx, 'pos.sell');
  const term = text(input.q, 'the search', 1, 60);
  return db.asTenant(ctx, async (q) => {
    const s = await needShift(q, ctx);
    return (await q.query(
      `SELECT i.sku, i.name, i.unit, i.price_paise, i.tracks_batches, COALESCE((SELECT SUM(m.qty) FROM howdi_org.howdi_org_stock_movements m WHERE m.tenant_id = $1 AND m.item_id = i.id AND m.branch_id = $2),0)::int AS on_hand
       FROM howdi_org.howdi_org_items i WHERE i.tenant_id = $1 AND i.status = 'active' AND (i.barcode = $3 OR i.sku = upper($3) OR i.name ILIKE '%' || replace(replace($3,'%','\\%'),'_','\\_') || '%') ORDER BY i.name LIMIT 20`, [ctx.tenantId, s.branch_id, term])).rows;
  });
}
async function billRow(q, ctx, number, { forUpdate, cashierOnly } = {}) {
  const params = [ctx.tenantId, String(number || '').toUpperCase().slice(0, 24)];
  if (cashierOnly) params.push(ctx.userId);
  const b = (await q.query(`SELECT b.*, s.user_id AS cashier_id, s.counter_id FROM howdi_org.howdi_org_pos_bills b JOIN howdi_org.howdi_org_pos_shifts s ON s.id = b.shift_id WHERE b.tenant_id = $1 AND b.number = $2
    ${cashierOnly ? 'AND s.user_id = $3' : ''}${forUpdate ? ' FOR UPDATE OF b' : ''}`, params)).rows[0];
  if (!b) throw new OrgError(404, 'NOT_FOUND', 'There is no bill with that number.');
  return b;
}
const own = (ctx, b) => { if (String(b.cashier_id) !== String(ctx.userId)) throw new OrgError(403, 'NOT_YOUR_BILL', 'This bill belongs to another cashier.'); };
async function lines(q, ctx, b) {
  return (await q.query(`SELECT i.sku, i.name, l.qty, l.price_paise, l.batch_code, to_char(l.expiry_on,'YYYY-MM-DD') AS expiry_on, (l.qty * l.price_paise)::int AS line_paise FROM howdi_org.howdi_org_pos_bill_lines l JOIN howdi_org.howdi_org_items i ON i.id = l.item_id WHERE l.tenant_id = $1 AND l.bill_id = $2 ORDER BY l.id`, [ctx.tenantId, b.id])).rows;
}
async function view(q, ctx, b) {
  const ls = await lines(q, ctx, b), sub = ls.reduce((a, l) => a + l.line_paise, 0);
  return { number: b.number, status: b.status, lines: ls, subtotal_paise: sub, discount_paise: b.discount_paise, discount_status: b.discount_status, discount_reason: b.discount_reason,
    total_paise: b.status === 'finalised' ? b.total_paise : Math.max(0, sub - (b.discount_status === 'approved' ? b.discount_paise : 0)), tender: b.tender, receipt_no: b.receipt_no,
    created_at: b.created_at, finalised_at: b.finalised_at, ...NOPAY };
}
async function newBill(db, ctx) {
  need(ctx, 'pos.sell');
  return db.asTenant(ctx, async (q) => {
    const s = await needShift(q, ctx);
    const r = await q.query(`INSERT INTO howdi_org.howdi_org_pos_bills (tenant_id, shift_id, branch_id) VALUES ($1,$2,$3) RETURNING id`, [ctx.tenantId, s.id, s.branch_id]);
    const number = 'B' + r.rows[0].id;
    await q.query(`UPDATE howdi_org.howdi_org_pos_bills SET number = $3 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, r.rows[0].id, number]);
    await audit(q, ctx, 'pos.bill_started', 'bill', number);
    return view(q, ctx, await billRow(q, ctx, number));
  });
}
async function getBill(db, ctx, input) {
  const canViewAll = ctx.can('pos.view');
  if (!canViewAll) need(ctx, 'pos.sell');
  return db.asTenant(ctx, async (q) => {
    // Filter by the cashier's shift in the lookup so another cashier's bill is indistinguishable from an absent bill.
    const b = await billRow(q, ctx, input.number, { cashierOnly: !canViewAll });
    return view(q, ctx, b);
  });
}
async function listBills(db, ctx, input) {
  const all = ctx.can('pos.view'); if (!all) need(ctx, 'pos.sell');
  const st = ['draft', 'held', 'finalised', 'voided'].includes(input && input.status) ? input.status : null;
  return db.asTenant(ctx, async (q) => (await q.query(
    `SELECT b.number, b.status, b.discount_status, b.total_paise, b.tender, b.receipt_no, b.created_at, b.finalised_at, c.code AS counter
     FROM howdi_org.howdi_org_pos_bills b JOIN howdi_org.howdi_org_pos_shifts s ON s.id = b.shift_id JOIN howdi_org.howdi_org_pos_counters c ON c.id = s.counter_id
     WHERE b.tenant_id = $1 AND ($2 OR s.user_id = $3) AND ($4::text IS NULL OR b.status = $4) ORDER BY b.id DESC LIMIT 100`, [ctx.tenantId, all, ctx.userId, st])).rows);
}
const editable = (b) => { if (b.status !== 'draft') throw new OrgError(409, 'BILL_NOT_EDITABLE', 'Only a draft bill can be changed.'); };
async function batchStock(q, ctx, itemId, branchId, batch) {
  return (await q.query(`SELECT SUM(qty)::int AS on_hand, to_char(MAX(expiry_on),'YYYY-MM-DD') AS expiry_on FROM howdi_org.howdi_org_stock_movements WHERE tenant_id = $1 AND item_id = $2 AND branch_id = $3 AND batch_code = $4 HAVING SUM(qty) > 0`, [ctx.tenantId, itemId, branchId, batch])).rows[0] || null;
}
async function batches(db, ctx, input) {
  need(ctx, 'pos.sell');
  return db.asTenant(ctx, async (q) => {
    const b = await billRow(q, ctx, input.number); own(ctx, b);
    const it = (await q.query(`SELECT id, sku, tracks_batches FROM howdi_org.howdi_org_items WHERE tenant_id = $1 AND status = 'active' AND (sku = upper($2) OR barcode = $2)`, [ctx.tenantId, String(input.sku || '')])).rows[0];
    if (!it) throw new OrgError(404, 'NOT_FOUND', 'No active item matches that SKU or barcode.');
    if (!it.tracks_batches) return [];
    return (await q.query(`SELECT batch_code AS batch, to_char(MAX(expiry_on),'YYYY-MM-DD') AS expiry_on, SUM(qty)::int AS on_hand FROM howdi_org.howdi_org_stock_movements WHERE tenant_id = $1 AND item_id = $2 AND branch_id = $3 AND batch_code IS NOT NULL GROUP BY batch_code HAVING SUM(qty) > 0 ORDER BY MAX(expiry_on) NULLS LAST, batch_code`, [ctx.tenantId, it.id, b.branch_id])).rows
      .map((r) => ({ ...r, expired: !!(r.expiry_on && String(r.expiry_on) < istDay()) }));
  });
}
async function addLine(db, ctx, input) {
  need(ctx, 'pos.sell');
  const qty = whole(input.qty == null ? 1 : input.qty, 'the quantity', 1, 100000), key = text(String(input.sku || input.barcode || ''), 'the item', 1, 40);
  return db.asTenant(ctx, async (q) => {
    const b = await billRow(q, ctx, input.number, { forUpdate: true }); own(ctx, b); editable(b);
    const it = (await q.query(`SELECT id, sku, price_paise, tracks_batches FROM howdi_org.howdi_org_items WHERE tenant_id = $1 AND status = 'active' AND (sku = upper($2) OR barcode = $2)`, [ctx.tenantId, key])).rows[0];
    if (!it) throw new OrgError(404, 'NOT_FOUND', 'No active item matches that SKU or barcode.');
    let batch = null, expiry = null;
    if (it.tracks_batches) {
      batch = String(input.batch || '').trim().toUpperCase(); if (!batch) throw new OrgError(409, 'BATCH_SELECTION_REQUIRED', 'Choose a batch for this item.');
      const bs = await batchStock(q, ctx, it.id, b.branch_id, batch); if (!bs) throw new OrgError(404, 'NOT_FOUND', 'That batch has no stock at this branch.');
      if (bs.expiry_on && String(bs.expiry_on) < istDay()) throw new OrgError(409, 'BATCH_EXPIRED', 'That batch has expired and cannot be sold.');
      const already = (await q.query(`SELECT COALESCE(SUM(qty),0)::int n FROM howdi_org.howdi_org_pos_bill_lines WHERE tenant_id = $1 AND bill_id = $2 AND item_id = $3 AND batch_code = $4`, [ctx.tenantId, b.id, it.id, batch])).rows[0].n;
      if (already + qty > bs.on_hand) throw new OrgError(409, 'NOT_ENOUGH_STOCK', `Only ${bs.on_hand} in batch ${batch}.`);
      expiry = bs.expiry_on;
    }
    await q.query(`INSERT INTO howdi_org.howdi_org_pos_bill_lines (tenant_id, bill_id, item_id, qty, price_paise, batch_code, expiry_on) VALUES ($1,$2,$3,$4,$5,$6,$7)`, [ctx.tenantId, b.id, it.id, qty, it.price_paise, batch, expiry]);
    return view(q, ctx, b);
  });
}
async function removeLine(db, ctx, input) {
  need(ctx, 'pos.sell');
  const pos = whole(input.position, 'the line', 1, 1000);
  return db.asTenant(ctx, async (q) => {
    const b = await billRow(q, ctx, input.number, { forUpdate: true }); own(ctx, b); editable(b);
    const l = (await q.query(`SELECT id FROM howdi_org.howdi_org_pos_bill_lines WHERE tenant_id = $1 AND bill_id = $2 ORDER BY id OFFSET $3 LIMIT 1`, [ctx.tenantId, b.id, pos - 1])).rows[0];
    if (!l) throw new OrgError(404, 'NOT_FOUND', 'There is no such line.');
    await q.query(`DELETE FROM howdi_org.howdi_org_pos_bill_lines WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, l.id]);
    return view(q, ctx, b);
  });
}
async function holdBill(db, ctx, input) {
  need(ctx, 'pos.sell');
  return db.asTenant(ctx, async (q) => {
    const b = await billRow(q, ctx, input.number, { forUpdate: true }); own(ctx, b);
    const to = input.resume ? 'draft' : 'held', from = input.resume ? 'held' : 'draft';
    if (b.status !== from) throw new OrgError(409, 'BILL_NOT_EDITABLE', `Only a ${from} bill can be ${input.resume ? 'resumed' : 'held'}.`);
    if (!input.resume && !(await lines(q, ctx, b)).length) throw new OrgError(409, 'EMPTY_BILL', 'Add an item before holding.');
    await q.query(`UPDATE howdi_org.howdi_org_pos_bills SET status = $3 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, b.id, to]);
    await audit(q, ctx, input.resume ? 'pos.bill_resumed' : 'pos.bill_held', 'bill', b.number);
    return view(q, ctx, { ...b, status: to });
  });
}
async function requestDiscount(db, ctx, input) {
  need(ctx, 'pos.sell');
  const amt = whole(input.discount_paise, 'the discount', 0, 100000000), reason = amt ? text(input.reason, 'the reason', 3, 120) : null;
  return db.asTenant(ctx, async (q) => {
    const b = await billRow(q, ctx, input.number, { forUpdate: true }); own(ctx, b); editable(b);
    const sub = (await lines(q, ctx, b)).reduce((a, l) => a + l.line_paise, 0);
    if (amt > sub) throw new OrgError(409, 'DISCOUNT_TOO_LARGE', 'A discount cannot exceed the bill subtotal.');
    await q.query(`UPDATE howdi_org.howdi_org_pos_bills SET discount_paise = $3, discount_status = $4, discount_reason = $5, discount_decided_by = NULL WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, b.id, amt, amt ? 'pending' : 'none', reason]);
    await audit(q, ctx, 'pos.discount_requested', 'bill', b.number, { discount_paise: amt });
    return view(q, ctx, await billRow(q, ctx, b.number));
  });
}
async function pendingDiscounts(db, ctx) {
  need(ctx, 'pos.approve');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT b.number, b.discount_paise, b.discount_reason FROM howdi_org.howdi_org_pos_bills b WHERE b.tenant_id = $1 AND b.discount_status = 'pending' AND b.status IN ('draft','held') ORDER BY b.id`, [ctx.tenantId])).rows);
}
async function decideDiscount(db, ctx, input) {
  need(ctx, 'pos.approve');
  const yes = input.approve === true;
  return db.asTenant(ctx, async (q) => {
    const b = await billRow(q, ctx, input.number, { forUpdate: true });
    if (String(b.cashier_id) === String(ctx.userId)) throw new OrgError(403, 'SELF_APPROVAL', 'Someone else must approve a discount on your own bill.');
    if (b.discount_status !== 'pending') throw new OrgError(409, 'NOT_PENDING', 'That discount is not waiting for approval.');
    await q.query(`UPDATE howdi_org.howdi_org_pos_bills SET discount_status = $3, discount_decided_by = $4 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, b.id, yes ? 'approved' : 'rejected', ctx.userId]);
    await audit(q, ctx, yes ? 'pos.discount_approved' : 'pos.discount_rejected', 'bill', b.number, { discount_paise: b.discount_paise });
    return view(q, ctx, await billRow(q, ctx, b.number));
  });
}
async function finalise(db, ctx, input) {
  need(ctx, 'pos.sell');
  const tender = ['cash', 'upi', 'card'].includes(input.tender) ? input.tender : null; if (!tender) throw new OrgError(400, 'INVALID_INPUT', 'Choose how the customer paid: cash, upi or card.');
  return db.asTenant(ctx, async (q) => {
    const b = await billRow(q, ctx, input.number, { forUpdate: true }); own(ctx, b); editable(b);
    if (b.discount_status === 'pending' || b.discount_status === 'rejected') throw new OrgError(409, 'DISCOUNT_NOT_APPROVED', 'The discount needs approval first, or remove it.');
    const ls = (await q.query(`SELECT l.item_id, l.qty, i.sku, l.batch_code, to_char(l.expiry_on,'YYYY-MM-DD') AS expiry_on FROM howdi_org.howdi_org_pos_bill_lines l JOIN howdi_org.howdi_org_items i ON i.id = l.item_id WHERE l.tenant_id = $1 AND l.bill_id = $2 ORDER BY l.item_id, l.batch_code`, [ctx.tenantId, b.id])).rows;
    if (!ls.length) throw new OrgError(409, 'EMPTY_BILL', 'Add an item first.');
    const per = new Map(); for (const l of ls) { const k = l.item_id + '|' + (l.batch_code || ''); const o = per.get(k); per.set(k, { itemId: l.item_id, qty: (o?.qty || 0) + l.qty, sku: l.sku, batch: l.batch_code, expiry: l.expiry_on }); }
    for (const v of per.values()) {
      const itemId = v.itemId; await S.lockStock(q, ctx, itemId, b.branch_id);
      if (v.batch) { const bs = await batchStock(q, ctx, itemId, b.branch_id, v.batch); if (!bs || bs.on_hand < v.qty) throw new OrgError(409, 'NOT_ENOUGH_STOCK', `Only ${bs ? bs.on_hand : 0} of ${v.sku} in batch ${v.batch}.`); if (v.expiry && String(v.expiry) < istDay()) throw new OrgError(409, 'BATCH_EXPIRED', `Batch ${v.batch} of ${v.sku} has expired.`); }
      const have = v.batch ? v.qty : await S.onHand(q, ctx, itemId, b.branch_id);
      if (have < v.qty) throw new OrgError(409, 'NOT_ENOUGH_STOCK', `Only ${have} of ${v.sku} in stock at this branch.`);
    }
    const v0 = await view(q, ctx, b); const total = v0.total_paise, rn = 'R' + b.id.toString();
    for (const v of per.values()) await S.move(q, ctx, { itemId: v.itemId, branchId: b.branch_id, kind: 'sale', qty: -v.qty, batch: v.batch, expiry: v.expiry, ref: b.number });
    await q.query(`UPDATE howdi_org.howdi_org_pos_bills SET status = 'finalised', total_paise = $3, tender = $4, receipt_no = $5, finalised_at = now() WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, b.id, total, tender, rn]);
    await audit(q, ctx, 'pos.bill_finalised', 'bill', b.number, { total_paise: total, tender, receipt_no: rn });
    return view(q, ctx, await billRow(q, ctx, b.number));
  });
}
async function abandon(db, ctx, input) {
  need(ctx, 'pos.sell');
  const reason = text(input.reason, 'the reason', 3, 200);
  return db.asTenant(ctx, async (q) => {
    const b = await billRow(q, ctx, input.number, { forUpdate: true }); own(ctx, b);
    if (!['draft', 'held'].includes(b.status)) throw new OrgError(409, 'BILL_NOT_EDITABLE', 'This bill is already finalised or void; use a void with approval.');
    await q.query(`UPDATE howdi_org.howdi_org_pos_bills SET status = 'voided', voided_by = $3, void_reason = $4 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, b.id, ctx.userId, reason]);
    await audit(q, ctx, 'pos.bill_abandoned', 'bill', b.number);
    return view(q, ctx, await billRow(q, ctx, b.number));
  });
}
async function voidBill(db, ctx, input) {
  need(ctx, 'pos.approve');
  const reason = text(input.reason, 'the reason', 3, 200);
  return db.asTenant(ctx, async (q) => {
    const b = await billRow(q, ctx, input.number, { forUpdate: true });
    if (b.status !== 'finalised') throw new OrgError(409, 'BILL_NOT_FINAL', 'Only a finalised bill needs a void with approval.');
    if (String(b.cashier_id) === String(ctx.userId)) throw new OrgError(403, 'SELF_APPROVAL', 'Someone else must approve a void on your own bill.');
    if ((await q.query(`SELECT 1 FROM howdi_org.howdi_org_pos_returns WHERE tenant_id = $1 AND bill_id = $2 LIMIT 1`, [ctx.tenantId, b.id])).rows[0]) throw new OrgError(409, 'HAS_RETURNS', 'This bill already has returns recorded.');
    for (const l of await q.query(`SELECT item_id, batch_code, to_char(MAX(expiry_on),'YYYY-MM-DD') AS expiry_on, SUM(qty)::int qty FROM howdi_org.howdi_org_pos_bill_lines WHERE tenant_id = $1 AND bill_id = $2 GROUP BY item_id, batch_code`, [ctx.tenantId, b.id]).then((r) => r.rows))
      await S.move(q, ctx, { itemId: l.item_id, branchId: b.branch_id, kind: 'void_restore', qty: l.qty, batch: l.batch_code, expiry: l.expiry_on, ref: b.number, note: reason });
    await q.query(`UPDATE howdi_org.howdi_org_pos_bills SET status = 'voided', voided_by = $3, void_reason = $4 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, b.id, ctx.userId, reason]);
    await audit(q, ctx, 'pos.bill_voided', 'bill', b.number, { total_paise: b.total_paise });
    return view(q, ctx, await billRow(q, ctx, b.number));
  });
}
async function recordReturn(db, ctx, input) {
  need(ctx, 'pos.approve');
  const qty = whole(input.qty, 'the quantity', 1, 100000), reason = text(input.reason, 'the reason', 3, 200);
  return db.asTenant(ctx, async (q) => {
    const b = await billRow(q, ctx, input.number, { forUpdate: true });
    if (b.status !== 'finalised') throw new OrgError(409, 'BILL_NOT_FINAL', 'Returns can only be recorded against a finalised bill.');
    if (String(b.cashier_id) === String(ctx.userId)) throw new OrgError(403, 'SELF_APPROVAL', 'Someone else must approve a return on your own bill.');
    const it = (await q.query(`SELECT id, sku FROM howdi_org.howdi_org_items WHERE tenant_id = $1 AND sku = $2`, [ctx.tenantId, code(input.sku, 'the SKU')])).rows[0];
    if (!it) throw new OrgError(404, 'NOT_FOUND', 'There is no item with that SKU.');
    const sold = (await q.query(`SELECT COALESCE(SUM(qty),0)::int n FROM howdi_org.howdi_org_pos_bill_lines WHERE tenant_id = $1 AND bill_id = $2 AND item_id = $3`, [ctx.tenantId, b.id, it.id])).rows[0].n;
    const back = (await q.query(`SELECT COALESCE(SUM(qty),0)::int n FROM howdi_org.howdi_org_pos_returns WHERE tenant_id = $1 AND bill_id = $2 AND item_id = $3`, [ctx.tenantId, b.id, it.id])).rows[0].n;
    if (qty > sold - back) throw new OrgError(409, 'RETURN_TOO_LARGE', `Only ${sold - back} of ${it.sku} can still be returned on this bill.`);
    let rb = null, rexp = null;
    if ((await q.query(`SELECT tracks_batches FROM howdi_org.howdi_org_items WHERE id = $1`, [it.id])).rows[0].tracks_batches) {
      rb = String(input.batch || '').trim().toUpperCase(); if (!rb) throw new OrgError(409, 'BATCH_SELECTION_REQUIRED', 'Say which batch is being returned.');
      const sb = (await q.query(`SELECT COALESCE(SUM(qty),0)::int n, to_char(MAX(expiry_on),'YYYY-MM-DD') e FROM howdi_org.howdi_org_pos_bill_lines WHERE tenant_id = $1 AND bill_id = $2 AND item_id = $3 AND batch_code = $4`, [ctx.tenantId, b.id, it.id, rb])).rows[0];
      const bb = (await q.query(`SELECT COALESCE(SUM(qty),0)::int n FROM howdi_org.howdi_org_stock_movements WHERE tenant_id = $1 AND kind = 'return' AND ref = $2 AND item_id = $3 AND batch_code = $4`, [ctx.tenantId, b.number, it.id, rb])).rows[0].n;
      if (qty > sb.n - bb) throw new OrgError(409, 'RETURN_TOO_LARGE', `Only ${sb.n - bb} of batch ${rb} can still be returned on this bill.`); rexp = sb.e;
    }
    await q.query(`INSERT INTO howdi_org.howdi_org_pos_returns (tenant_id, bill_id, item_id, qty, reason, approved_by) VALUES ($1,$2,$3,$4,$5,$6)`, [ctx.tenantId, b.id, it.id, qty, reason, ctx.userId]);
    await S.move(q, ctx, { itemId: it.id, branchId: b.branch_id, kind: 'return', qty, batch: rb, expiry: rexp, ref: b.number, note: reason });
    await audit(q, ctx, 'pos.return_recorded', 'bill', b.number, { sku: it.sku, qty });
    return { number: b.number, sku: it.sku, qty, refund_status: 'not_issued', ...NOPAY };
  });
}
async function dailySummary(db, ctx, input) {
  need(ctx, 'pos.view');
  const day = input && /^\d{4}-\d{2}-\d{2}$/.test(input.day || '') ? input.day : istDay();
  return db.asTenant(ctx, async (q) => {
    const r = (await q.query(
      `SELECT count(*) FILTER (WHERE status = 'finalised')::int AS bills, COALESCE(SUM(total_paise) FILTER (WHERE status = 'finalised'), 0)::int AS total_paise,
              count(*) FILTER (WHERE status = 'voided')::int AS voided, count(*) FILTER (WHERE status = 'held')::int AS held
       FROM howdi_org.howdi_org_pos_bills WHERE tenant_id = $1 AND (created_at AT TIME ZONE 'Asia/Kolkata')::date = $2::date`, [ctx.tenantId, day])).rows[0];
    const ret = (await q.query(`SELECT COALESCE(SUM(qty),0)::int n FROM howdi_org.howdi_org_pos_returns WHERE tenant_id = $1 AND (created_at AT TIME ZONE 'Asia/Kolkata')::date = $2::date`, [ctx.tenantId, day])).rows[0].n;
    return { day, ...r, returned_units: ret, ...NOPAY };
  });
}

module.exports = { listCounters, createCounter, assignCashier, listAssignments, myCounters, currentShift, openShift, closeShift, listShifts, lookup, newBill, getBill, listBills,
  addLine, removeLine, holdBill, requestDiscount, pendingDiscounts, decideDiscount, finalise, abandon, voidBill, recordReturn, dailySummary, batches };
