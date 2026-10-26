'use strict';
// Organisation OS — Grocery (migration 0011), layered on Store Operations: items, prices and the stock LEDGER are org-store's (nothing is duplicated) and
// customers are the organisation's CRM customers. Adds branch ordering switches (default OFF), categories, weights/units, produce details, delivery and
// pickup slots, repeat baskets, orders with substitution preferences, picking, packing and a strict status machine. No payment is collected and no courier
// is dispatched: "out for delivery" / "delivered" are staff-recorded handover states only.
const { OrgError } = require('./org-db.cjs');
const { appendAudit } = require('./org-audit.cjs');
const { istDay } = require('./org-hr.cjs');
const { _internal: S } = require('./org-store.cjs');

const NT = require('./org-notify.cjs');
const need = (ctx, ...caps) => { if (!caps.some((c) => ctx.can(c))) throw new OrgError(403, 'NOT_ALLOWED', 'Your role cannot do this.'); };
const text = (v, f, min, max) => { const t = typeof v === 'string' ? v.trim() : ''; if (t.length < min || t.length > max) throw new OrgError(400, 'INVALID_INPUT', `Check ${f}.`); return t; };
const whole = (v, f, min, max) => { const n = typeof v === 'number' ? v : (typeof v === 'string' && /^-?\d+$/.test(v.trim()) ? Number(v) : NaN); if (!Number.isInteger(n) || n < min || n > max) throw new OrgError(400, 'INVALID_INPUT', `Check ${f}.`); return n; };
const code = (v, f) => { const t = String(v == null ? '' : v).trim().toUpperCase(); if (!/^[A-Z0-9_.-]{1,32}$/.test(t)) throw new OrgError(400, 'INVALID_INPUT', `Check ${f}.`); return t; };
const day = (v, f) => { if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v + 'T00:00:00Z'))) throw new OrgError(400, 'INVALID_INPUT', `Check ${f}.`); return v; };
const hhmm = (v, f) => { if (typeof v !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) throw new OrgError(400, 'INVALID_INPUT', `Check ${f}.`); return v; };
const audit = (q, ctx, action, type, ref, detail) => appendAudit(q, { tenantId: ctx.tenantId, actorKind: 'member', actorUserId: ctx.userId, action, subjectType: type, subjectRef: String(ref), detail: detail || {} });
const NOPAY = { payment_processing: 'not_connected' };
const T = 'howdi_org.howdi_org_';
// line value: weight items are priced per kg and sold in grams
const lineValue = (qty, price, weight) => (weight ? Math.round((qty * price) / 1000) : qty * price);

async function branchOf(q, ctx, c) { return S.branchByCode(q, ctx, c); }
// ---------------------------------------------------------------- configuration
async function listConfig(db, ctx) {
  need(ctx, 'gro.view');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT b.code AS branch, b.name, COALESCE(s.accepts_orders, false) AS accepts_orders, COALESCE(s.delivery, false) AS delivery, COALESCE(s.pickup, false) AS pickup
    FROM ${T}branches b LEFT JOIN ${T}gro_branch_settings s ON s.branch_id = b.id WHERE b.tenant_id = $1 AND b.status = 'active' ORDER BY b.code`, [ctx.tenantId])).rows);
}
async function setConfig(db, ctx, input) {
  need(ctx, 'gro.manage');
  const f = (k) => input[k] === true;
  return db.asTenant(ctx, async (q) => {
    const b = await branchOf(q, ctx, input.branch);
    await q.query(`INSERT INTO ${T}gro_branch_settings (tenant_id, branch_id, accepts_orders, delivery, pickup) VALUES ($1,$2,$3,$4,$5)
      ON CONFLICT (tenant_id, branch_id) DO UPDATE SET accepts_orders = EXCLUDED.accepts_orders, delivery = EXCLUDED.delivery, pickup = EXCLUDED.pickup`, [ctx.tenantId, b.id, f('accepts_orders'), f('delivery'), f('pickup')]);
    await audit(q, ctx, 'gro.config_set', 'branch', b.code, { accepts_orders: f('accepts_orders'), delivery: f('delivery'), pickup: f('pickup') });
    return { branch: b.code, accepts_orders: f('accepts_orders'), delivery: f('delivery'), pickup: f('pickup') };
  });
}
async function listCategories(db, ctx) {
  need(ctx, 'gro.view');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT c.code, c.name, (SELECT count(*)::int FROM ${T}gro_item_details d WHERE d.category_id = c.id) AS items FROM ${T}gro_categories c WHERE c.tenant_id = $1 ORDER BY c.name`, [ctx.tenantId])).rows);
}
async function createCategory(db, ctx, input) {
  need(ctx, 'gro.manage');
  const cd = code(input.code, 'the category code'), name = text(input.name, 'the name', 1, 60);
  return db.asTenant(ctx, async (q) => {
    const r = await q.query(`INSERT INTO ${T}gro_categories (tenant_id, code, name) VALUES ($1,$2,$3) ON CONFLICT (tenant_id, code) DO NOTHING RETURNING code, name`, [ctx.tenantId, cd, name]);
    if (!r.rows[0]) throw new OrgError(409, 'ALREADY_EXISTS', `A category with code ${cd} already exists.`);
    await audit(q, ctx, 'gro.category_created', 'category', cd); return r.rows[0];
  });
}
async function setDetail(db, ctx, input) {
  need(ctx, 'gro.manage');
  const sellBy = input.sell_by === 'weight' ? 'weight' : 'unit', step = input.weight_step_g == null ? 100 : whole(input.weight_step_g, 'the weight step', 1, 10000);
  const shelf = input.shelf_life_days == null || input.shelf_life_days === '' ? null : whole(input.shelf_life_days, 'the shelf life', 0, 3650), origin = input.origin ? text(input.origin, 'the origin', 1, 60) : null;
  return db.asTenant(ctx, async (q) => {
    const it = await S.itemByCode(q, ctx, input.sku);
    let catId = null;
    if (input.category) { const c = (await q.query(`SELECT id FROM ${T}gro_categories WHERE tenant_id = $1 AND code = $2`, [ctx.tenantId, code(input.category, 'the category')])).rows[0]; if (!c) throw new OrgError(404, 'NOT_FOUND', 'There is no category with that code.'); catId = c.id; }
    if (sellBy === 'weight' && it.tracks_batches) throw new OrgError(409, 'UNSUPPORTED', 'Batch-tracked items cannot be sold by weight yet.');
    await q.query(`INSERT INTO ${T}gro_item_details (tenant_id, item_id, category_id, sell_by, weight_step_g, origin, shelf_life_days, organic, substitutable) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      ON CONFLICT (tenant_id, item_id) DO UPDATE SET category_id = EXCLUDED.category_id, sell_by = EXCLUDED.sell_by, weight_step_g = EXCLUDED.weight_step_g, origin = EXCLUDED.origin, shelf_life_days = EXCLUDED.shelf_life_days, organic = EXCLUDED.organic, substitutable = EXCLUDED.substitutable`,
      [ctx.tenantId, it.id, catId, sellBy, step, origin, shelf, input.organic === true, input.substitutable !== false]);
    await audit(q, ctx, 'gro.detail_set', 'item', it.sku, { sell_by: sellBy }); return { sku: it.sku, sell_by: sellBy, weight_step_g: step };
  });
}
async function catalog(db, ctx, input) {
  need(ctx, 'gro.view');
  const cat = input && input.category ? code(input.category, 'the category') : null, br = input && input.branch ? code(input.branch, 'the branch') : null;
  return db.asTenant(ctx, async (q) => (await q.query(
    `SELECT i.sku, i.name, i.price_paise, COALESCE(d.sell_by, 'unit') AS sell_by, COALESCE(d.weight_step_g, 100) AS weight_step_g, d.origin, d.shelf_life_days, COALESCE(d.organic, false) AS organic, COALESCE(d.substitutable, true) AS substitutable, c.code AS category,
       COALESCE((SELECT SUM(m.qty) FROM ${T}stock_movements m JOIN ${T}branches b ON b.id = m.branch_id WHERE m.tenant_id = $1 AND m.item_id = i.id AND ($3::text IS NULL OR b.code = $3)), 0)::int AS on_hand
     FROM ${T}items i LEFT JOIN ${T}gro_item_details d ON d.item_id = i.id LEFT JOIN ${T}gro_categories c ON c.id = d.category_id
     WHERE i.tenant_id = $1 AND i.status = 'active' AND ($2::text IS NULL OR c.code = $2) ORDER BY i.name LIMIT 300`, [ctx.tenantId, cat, br])).rows);
}
// ---------------------------------------------------------------- slots
async function listSlots(db, ctx, input) {
  need(ctx, 'gro.view');
  const br = input && input.branch ? code(input.branch, 'the branch') : null, from = input && input.from ? day(input.from, 'the date') : istDay();
  return db.asTenant(ctx, async (q) => (await q.query(
    `SELECT s.id AS slot, b.code AS branch, s.day::text AS day, to_char(s.starts_at, 'HH24:MI') AS starts_at, to_char(s.ends_at, 'HH24:MI') AS ends_at, s.mode, s.capacity, s.status,
       (SELECT count(*)::int FROM ${T}gro_orders o WHERE o.slot_id = s.id AND o.status <> 'cancelled') AS booked
     FROM ${T}gro_slots s JOIN ${T}branches b ON b.id = s.branch_id WHERE s.tenant_id = $1 AND s.day >= $2::date AND ($3::text IS NULL OR b.code = $3) ORDER BY s.day, s.starts_at, s.mode LIMIT 200`, [ctx.tenantId, from, br])).rows);
}
async function createSlot(db, ctx, input) {
  need(ctx, 'gro.manage');
  const d = day(input.day, 'the day'), a = hhmm(input.starts_at, 'the start time'), z = hhmm(input.ends_at, 'the end time'), mode = input.mode === 'pickup' ? 'pickup' : input.mode === 'delivery' ? 'delivery' : null, cap = whole(input.capacity, 'the capacity', 1, 1000);
  if (!mode) throw new OrgError(400, 'INVALID_INPUT', 'Choose delivery or pickup.'); if (z <= a) throw new OrgError(400, 'INVALID_INPUT', 'The slot must end after it starts.'); if (d < istDay()) throw new OrgError(400, 'INVALID_INPUT', 'The day cannot be in the past.');
  return db.asTenant(ctx, async (q) => {
    const b = await branchOf(q, ctx, input.branch);
    const r = await q.query(`INSERT INTO ${T}gro_slots (tenant_id, branch_id, day, starts_at, ends_at, mode, capacity) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING RETURNING id`, [ctx.tenantId, b.id, d, a, z, mode, cap]);
    if (!r.rows[0]) throw new OrgError(409, 'ALREADY_EXISTS', 'That slot already exists.');
    await audit(q, ctx, 'gro.slot_created', 'branch', b.code, { day: d, mode }); return { slot: r.rows[0].id, branch: b.code, day: d, starts_at: a, ends_at: z, mode, capacity: cap };
  });
}
async function closeSlot(db, ctx, input) {
  need(ctx, 'gro.manage');
  return db.asTenant(ctx, async (q) => {
    const r = await q.query(`UPDATE ${T}gro_slots SET status = 'closed' WHERE tenant_id = $1 AND id = $2 AND status = 'open' RETURNING id`, [ctx.tenantId, whole(input.slot, 'the slot', 1, 2147483647)]);
    if (!r.rows[0]) throw new OrgError(404, 'NOT_FOUND', 'There is no open slot with that number.');
    await audit(q, ctx, 'gro.slot_closed', 'slot', r.rows[0].id); return { slot: r.rows[0].id, status: 'closed' };
  });
}
// ---------------------------------------------------------------- baskets (a customer's repeat list)
async function customerRow(q, ctx, c) {
  const r = (await q.query(`SELECT id, code, name FROM ${T}crm_customers WHERE tenant_id = $1 AND code = $2`, [ctx.tenantId, code(c, 'the customer')])).rows[0];
  if (!r) throw new OrgError(404, 'NOT_FOUND', 'There is no customer with that code. Add them in Sales first.'); return r;
}
async function listBaskets(db, ctx, input) {
  need(ctx, 'gro.view');
  return db.asTenant(ctx, async (q) => {
    const c = await customerRow(q, ctx, input.customer);
    const bs = (await q.query(`SELECT id, name FROM ${T}gro_baskets WHERE tenant_id = $1 AND customer_id = $2 ORDER BY name`, [ctx.tenantId, c.id])).rows;
    const out = [];
    for (const b of bs) out.push({ name: b.name, lines: (await q.query(`SELECT i.sku, i.name, l.qty FROM ${T}gro_basket_lines l JOIN ${T}items i ON i.id = l.item_id WHERE l.tenant_id = $1 AND l.basket_id = $2 ORDER BY l.id`, [ctx.tenantId, b.id])).rows });
    return out;
  });
}
async function saveBasketLine(db, ctx, input) {
  need(ctx, 'gro.manage', 'gro.order');
  const name = text(input.name, 'the basket name', 1, 60), qty = whole(input.qty, 'the quantity', 0, 1000000);
  return db.asTenant(ctx, async (q) => {
    const c = await customerRow(q, ctx, input.customer), it = await S.itemByCode(q, ctx, input.sku);
    const b = (await q.query(`INSERT INTO ${T}gro_baskets (tenant_id, customer_id, name) VALUES ($1,$2,$3) ON CONFLICT (tenant_id, customer_id, name) DO UPDATE SET name = EXCLUDED.name RETURNING id`, [ctx.tenantId, c.id, name])).rows[0];
    if (qty === 0) await q.query(`DELETE FROM ${T}gro_basket_lines WHERE tenant_id = $1 AND basket_id = $2 AND item_id = $3`, [ctx.tenantId, b.id, it.id]);
    else await q.query(`INSERT INTO ${T}gro_basket_lines (tenant_id, basket_id, item_id, qty) VALUES ($1,$2,$3,$4) ON CONFLICT (basket_id, item_id) DO UPDATE SET qty = EXCLUDED.qty`, [ctx.tenantId, b.id, it.id, qty]);
    await audit(q, ctx, 'gro.basket_saved', 'customer', c.code, { basket: name }); return { customer: c.code, basket: name, sku: it.sku, qty };
  });
}
// ---------------------------------------------------------------- orders
async function orderRow(q, ctx, number, lock) {
  const o = (await q.query(`SELECT * FROM ${T}gro_orders WHERE tenant_id = $1 AND code = $2${lock ? ' FOR UPDATE' : ''}`, [ctx.tenantId, String(number || '').toUpperCase().slice(0, 16)])).rows[0];
  if (!o) throw new OrgError(404, 'NOT_FOUND', 'There is no order with that number.'); return o;
}
async function orderView(q, ctx, o) {
  const head = (await q.query(`SELECT b.code AS branch, c.code AS customer, c.name AS customer_name, to_char(s.starts_at,'HH24:MI') AS starts_at, to_char(s.ends_at,'HH24:MI') AS ends_at, s.day::text AS day
    FROM ${T}branches b, ${T}crm_customers c, ${T}gro_slots s WHERE b.id = $1 AND c.id = $2 AND s.id = $3`, [o.branch_id, o.customer_id, o.slot_id])).rows[0];
  const lines = (await q.query(`SELECT l.id, i.sku, i.name, l.qty, l.price_paise, l.picked_qty, l.line_status, si.sku AS substitute_sku, COALESCE(d.sell_by,'unit') = 'weight' AS by_weight
    FROM ${T}gro_order_lines l JOIN ${T}items i ON i.id = l.item_id LEFT JOIN ${T}items si ON si.id = l.substitute_item_id LEFT JOIN ${T}gro_item_details d ON d.item_id = l.item_id WHERE l.tenant_id = $1 AND l.order_id = $2 ORDER BY l.id`, [ctx.tenantId, o.id])).rows;
  const out = lines.map((l, i) => ({ position: i + 1, sku: l.sku, name: l.name, qty: l.qty, unit: l.by_weight ? 'g' : 'pcs', picked_qty: l.picked_qty, line_status: l.line_status, substitute_sku: l.substitute_sku, price_paise: l.price_paise, line_paise: lineValue(l.qty, l.price_paise, l.by_weight) }));
  return { code: o.code, status: o.status, mode: o.mode, substitution: o.substitution, note: o.note, picker_user_id: o.picker_user_id, ...head, delivery_address: o.delivery_address && (ctx.shopperView || ctx.can('gro.deliver')) ? o.delivery_address : null, address_shared: !!o.address_consent_at, lines: out, total_paise: out.reduce((a, l) => a + l.line_paise, 0), ...NOPAY };
}
// A delivery order needs the shopper's explicit consent and a complete address; a pickup order never stores one.
function deliveryAddress(input, mode, ctx) {
  if (mode !== 'delivery' || !ctx.shopperView) return null; // only a shopper ordering for themselves shares an address; staff-entered orders store none
  const a = input.delivery_address; if (!a || typeof a !== 'object') throw new OrgError(400, 'ADDRESS_REQUIRED', 'Add a delivery address for a delivery slot.');
  if (input.address_consent !== true) throw new OrgError(400, 'ADDRESS_CONSENT_REQUIRED', 'Confirm that you agree to share this address with the store for this order.');
  const opt = (v, f, max) => (v == null || v === '' ? '' : text(v, f, 1, max)), phone = String(a.phone || '').replace(/[\s-]/g, '');
  if (!/^\+?\d{10,13}$/.test(phone)) throw new OrgError(400, 'INVALID_INPUT', 'Check the phone number for delivery.');
  if (!/^\d{6}$/.test(String(a.pincode || '').trim())) throw new OrgError(400, 'INVALID_INPUT', 'Check the pincode.');
  return { name: opt(a.name, 'the name', 100), phone, line1: text(a.line1, 'address line 1', 3, 200), line2: opt(a.line2, 'address line 2', 200), landmark: opt(a.landmark, 'the landmark', 120), city: text(a.city, 'the city', 2, 100), pincode: String(a.pincode).trim() };
}
async function placeOrder(db, ctx, input) {
  need(ctx, 'gro.order');
  const sub = ['allow', 'none', 'call'].includes(input.substitution) ? input.substitution : 'none', note = input.note ? text(input.note, 'the note', 1, 200) : '';
  return db.asTenant(ctx, async (q) => {
    const c = await customerRow(q, ctx, input.customer), b = await branchOf(q, ctx, input.branch);
    const cfg = (await q.query(`SELECT accepts_orders, delivery, pickup FROM ${T}gro_branch_settings WHERE tenant_id = $1 AND branch_id = $2`, [ctx.tenantId, b.id])).rows[0];
    if (!cfg || !cfg.accepts_orders) throw new OrgError(409, 'ORDERING_OFF', 'This branch is not taking grocery orders.');
    const slot = (await q.query(`SELECT *, (day >= $3::date) AS current FROM ${T}gro_slots WHERE tenant_id = $1 AND id = $2 FOR UPDATE`, [ctx.tenantId, whole(input.slot, 'the slot', 1, 2147483647), istDay()])).rows[0];
    if (!slot || slot.branch_id !== b.id) throw new OrgError(404, 'NOT_FOUND', 'There is no such slot at this branch.');
    if (slot.status !== 'open' || !slot.current) throw new OrgError(409, 'SLOT_CLOSED', 'That slot is closed.');
    if (!cfg[slot.mode]) throw new OrgError(409, 'MODE_OFF', `This branch is not offering ${slot.mode}.`);
    const taken = (await q.query(`SELECT count(*)::int n FROM ${T}gro_orders WHERE tenant_id = $1 AND slot_id = $2 AND status <> 'cancelled'`, [ctx.tenantId, slot.id])).rows[0].n;
    if (taken >= slot.capacity) throw new OrgError(409, 'SLOT_FULL', 'That slot is full.');
    let wanted = Array.isArray(input.lines) ? input.lines : [];
    if (input.basket) {
      const bk = (await q.query(`SELECT id FROM ${T}gro_baskets WHERE tenant_id = $1 AND customer_id = $2 AND name = $3`, [ctx.tenantId, c.id, String(input.basket)])).rows[0];
      if (!bk) throw new OrgError(404, 'NOT_FOUND', 'That customer has no basket with that name.');
      wanted = (await q.query(`SELECT i.sku, l.qty FROM ${T}gro_basket_lines l JOIN ${T}items i ON i.id = l.item_id WHERE l.tenant_id = $1 AND l.basket_id = $2 ORDER BY l.id`, [ctx.tenantId, bk.id])).rows;
    }
    if (!wanted.length || wanted.length > 60) throw new OrgError(400, 'INVALID_INPUT', 'Add between 1 and 60 lines.');
    const prepared = [];
    for (const w of wanted) {
      const it = (await q.query(`SELECT i.id, i.sku, i.price_paise, i.tracks_batches, COALESCE(d.sell_by,'unit') AS sell_by, COALESCE(d.weight_step_g,100) AS step FROM ${T}items i LEFT JOIN ${T}gro_item_details d ON d.item_id = i.id WHERE i.tenant_id = $1 AND i.sku = $2 AND i.status = 'active'`, [ctx.tenantId, code(w.sku, 'the SKU')])).rows[0];
      if (!it) throw new OrgError(404, 'NOT_FOUND', `No active item with SKU ${String(w.sku).slice(0, 32)}.`);
      if (it.tracks_batches) throw new OrgError(409, 'BATCH_SELECTION_REQUIRED', `${it.sku} is batch-tracked and cannot be ordered yet.`);
      const qty = whole(w.qty, 'the quantity', 1, 1000000); if (it.sell_by === 'weight' && qty % it.step !== 0) throw new OrgError(400, 'INVALID_INPUT', `${it.sku} is sold in steps of ${it.step} g.`);
      prepared.push({ id: it.id, qty, price: it.price_paise });
    }
    const addr = deliveryAddress(input, slot.mode, ctx);
    const r = await q.query(`INSERT INTO ${T}gro_orders (tenant_id, branch_id, customer_id, slot_id, mode, substitution, note, created_by_user_id, delivery_address, address_consent_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,CASE WHEN $9::jsonb IS NULL THEN NULL ELSE NOW() END) RETURNING id`, [ctx.tenantId, b.id, c.id, slot.id, slot.mode, sub, note, ctx.userId, addr ? JSON.stringify(addr) : null]);
    const number = 'G' + r.rows[0].id; await q.query(`UPDATE ${T}gro_orders SET code = $3 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, r.rows[0].id, number]);
    for (const p of prepared) await q.query(`INSERT INTO ${T}gro_order_lines (tenant_id, order_id, item_id, qty, price_paise) VALUES ($1,$2,$3,$4,$5)`, [ctx.tenantId, r.rows[0].id, p.id, p.qty, p.price]);
    await audit(q, ctx, 'gro.order_placed', 'order', number, { branch: b.code, mode: slot.mode, address_shared: !!addr });
    return orderView(q, ctx, await orderRow(q, ctx, number));
  });
}
async function listOrders(db, ctx, input) {
  need(ctx, 'gro.view');
  const st = ['placed', 'picking', 'packed', 'ready', 'out_for_delivery', 'delivered', 'collected', 'cancelled'].includes(input && input.status) ? input.status : null;
  return db.asTenant(ctx, async (q) => (await q.query(
    `SELECT o.code, o.status, o.mode, b.code AS branch, c.name AS customer, s.day::text AS day, to_char(s.starts_at,'HH24:MI') AS starts_at, o.picker_user_id
     FROM ${T}gro_orders o JOIN ${T}branches b ON b.id = o.branch_id JOIN ${T}crm_customers c ON c.id = o.customer_id JOIN ${T}gro_slots s ON s.id = o.slot_id
     WHERE o.tenant_id = $1 AND ($2::text IS NULL OR o.status = $2) ORDER BY o.id DESC LIMIT 100`, [ctx.tenantId, st])).rows);
}
async function orderDetail(db, ctx, input) { need(ctx, 'gro.view'); return db.asTenant(ctx, async (q) => orderView(q, ctx, await orderRow(q, ctx, input.number))); }
const need2 = (o, ...ok) => { if (!ok.includes(o.status)) throw new OrgError(409, 'BAD_TRANSITION', `An order that is ${o.status.replace(/_/g, ' ')} cannot do that.`); };
const setStatus = (q, ctx, o, to, extra = '') => q.query(`UPDATE ${T}gro_orders SET status = $3${extra} WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, o.id, to]);
async function startPicking(db, ctx, input) {
  need(ctx, 'gro.pick');
  return db.asTenant(ctx, async (q) => {
    const o = await orderRow(q, ctx, input.number, true); need2(o, 'placed');
    await q.query(`UPDATE ${T}gro_orders SET status = 'picking', picker_user_id = $3 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, o.id, ctx.userId]);
    await audit(q, ctx, 'gro.picking_started', 'order', o.code); return orderView(q, ctx, await orderRow(q, ctx, o.code));
  });
}
async function lineRow(q, ctx, o, position) {
  const l = (await q.query(`SELECT l.* FROM ${T}gro_order_lines l WHERE l.tenant_id = $1 AND l.order_id = $2 ORDER BY l.id OFFSET $3 LIMIT 1`, [ctx.tenantId, o.id, whole(position, 'the line', 1, 1000) - 1])).rows[0];
  if (!l) throw new OrgError(404, 'NOT_FOUND', 'There is no such line.'); return l;
}
const ownPick = (ctx, o) => { if (String(o.picker_user_id) !== String(ctx.userId) && !ctx.can('gro.manage')) throw new OrgError(403, 'NOT_YOUR_ORDER', 'Another picker has this order.'); };
async function pickLine(db, ctx, input) {
  need(ctx, 'gro.pick');
  return db.asTenant(ctx, async (q) => {
    const o = await orderRow(q, ctx, input.number, true); need2(o, 'picking'); ownPick(ctx, o);
    const l = await lineRow(q, ctx, o, input.position), got = whole(input.picked_qty, 'the picked quantity', 0, l.qty);
    await q.query(`UPDATE ${T}gro_order_lines SET picked_qty = $3, line_status = $4, substitute_item_id = NULL WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, l.id, got, got === l.qty ? 'picked' : 'short']);
    await audit(q, ctx, 'gro.line_picked', 'order', o.code, { position: input.position, picked_qty: got }); return orderView(q, ctx, o);
  });
}
async function substituteLine(db, ctx, input) {
  need(ctx, 'gro.pick');
  return db.asTenant(ctx, async (q) => {
    const o = await orderRow(q, ctx, input.number, true); need2(o, 'picking'); ownPick(ctx, o);
    if (o.substitution === 'none') throw new OrgError(409, 'SUBSTITUTION_REFUSED', 'The customer asked for no substitutions.');
    if (o.substitution === 'call' && input.customer_agreed !== true) throw new OrgError(409, 'CUSTOMER_CONFIRMATION_NEEDED', 'The customer wants to be called first; confirm they agreed.');
    const l = await lineRow(q, ctx, o, input.position);
    const orig = (await q.query(`SELECT COALESCE(d.substitutable, true) AS ok FROM ${T}items i LEFT JOIN ${T}gro_item_details d ON d.item_id = i.id WHERE i.id = $1`, [l.item_id])).rows[0];
    if (!orig.ok) throw new OrgError(409, 'SUBSTITUTION_REFUSED', 'This item is marked as not substitutable.');
    const sub = await S.itemByCode(q, ctx, input.substitute_sku); if (sub.status !== 'active' || sub.tracks_batches || sub.id === l.item_id) throw new OrgError(409, 'SUBSTITUTION_REFUSED', 'That item cannot be used as a substitute.');
    const got = whole(input.picked_qty, 'the picked quantity', 1, 1000000);
    await q.query(`UPDATE ${T}gro_order_lines SET picked_qty = $3, line_status = 'substituted', substitute_item_id = $4 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, l.id, got, sub.id]);
    await audit(q, ctx, 'gro.line_substituted', 'order', o.code, { position: input.position, substitute: sub.sku }); return orderView(q, ctx, o);
  });
}
async function pack(db, ctx, input) {
  need(ctx, 'gro.pick');
  return db.asTenant(ctx, async (q) => {
    const o = await orderRow(q, ctx, input.number, true); need2(o, 'picking'); ownPick(ctx, o);
    const ls = (await q.query(`SELECT * FROM ${T}gro_order_lines WHERE tenant_id = $1 AND order_id = $2 ORDER BY id`, [ctx.tenantId, o.id])).rows;
    if (ls.some((l) => l.line_status === 'pending')) throw new OrgError(409, 'LINES_PENDING', 'Pick every line, or mark it short, before packing.');
    // stock leaves through the ONE ledger, per item, under the same lock Store Operations uses
    const need_ = new Map(); for (const l of ls) { const id = l.line_status === 'substituted' ? l.substitute_item_id : l.item_id; if (l.picked_qty > 0) need_.set(id, (need_.get(id) || 0) + l.picked_qty); }
    for (const [itemId, qty] of [...need_].sort((a, b) => Number(a[0]) - Number(b[0]))) {
      await S.lockStock(q, ctx, itemId, o.branch_id);
      const have = await S.onHand(q, ctx, itemId, o.branch_id);
      if (have < qty) { const s = (await q.query(`SELECT sku FROM ${T}items WHERE id = $1`, [itemId])).rows[0].sku; throw new OrgError(409, 'NOT_ENOUGH_STOCK', `Only ${have} of ${s} in stock at this branch.`); }
    }
    for (const [itemId, qty] of need_) await S.move(q, ctx, { itemId, branchId: o.branch_id, kind: 'sale', qty: -qty, ref: o.code, note: 'grocery order' });
    await setStatus(q, ctx, o, 'packed'); await audit(q, ctx, 'gro.order_packed', 'order', o.code);
    return orderView(q, ctx, await orderRow(q, ctx, o.code));
  });
}
// Tell the shopper who placed this order (if it came through the Shop app) that its status changed. Sent after commit; staff-entered orders have no shopper.
const SAYS = { ready: 'is ready to collect', collected: 'was collected', out_for_delivery: 'is out for delivery', delivered: 'was delivered', cancelled: 'was cancelled by the store' };
const shopperNotice = async (q, ctx, o, to) => { const sh = (await q.query(`SELECT user_id FROM ${T}gro_shoppers WHERE tenant_id = $1 AND customer_id = $2`, [ctx.tenantId, o.customer_id])).rows[0];
  return sh && SAYS[to] ? [{ userId: sh.user_id, kind: 'GROCERY_ORDER', title: `Order ${o.code} ${SAYS[to]}`, body: null, route: `/shop/grocery/${o.code}` }] : []; };
async function advance(db, ctx, input, cap, from, to, mode, action) {
  need(ctx, cap); let notes = [];
  const out = await db.asTenant(ctx, async (q) => {
    const o = await orderRow(q, ctx, input.number, true); need2(o, from);
    if (mode && o.mode !== mode) throw new OrgError(409, 'BAD_TRANSITION', `That step is only for ${mode} orders.`);
    await setStatus(q, ctx, o, to); await audit(q, ctx, action, 'order', o.code); notes = await shopperNotice(q, ctx, o, to); return orderView(q, ctx, await orderRow(q, ctx, o.code));
  });
  await NT.emit(notes); return out;
}
const markReady = (db, ctx, i) => advance(db, ctx, i, 'gro.deliver', 'packed', 'ready', 'pickup', 'gro.order_ready');
const collected = (db, ctx, i) => advance(db, ctx, i, 'gro.deliver', 'ready', 'collected', 'pickup', 'gro.order_collected');
const dispatch = (db, ctx, i) => advance(db, ctx, i, 'gro.deliver', 'packed', 'out_for_delivery', 'delivery', 'gro.order_out_for_delivery');
const delivered = (db, ctx, i) => advance(db, ctx, i, 'gro.deliver', 'out_for_delivery', 'delivered', 'delivery', 'gro.order_delivered');
async function cancelOrder(db, ctx, input) {
  need(ctx, 'gro.order', 'gro.manage');
  const why = text(input.reason, 'the reason', 3, 200);
  let notes = [];
  const out = await db.asTenant(ctx, async (q) => {
    const o = await orderRow(q, ctx, input.number, true); need2(o, 'placed', 'picking'); // after packing, stock has left: use the store return path instead
    await setStatus(q, ctx, o, 'cancelled'); await audit(q, ctx, 'gro.order_cancelled', 'order', o.code, { reason: why }); notes = await shopperNotice(q, ctx, o, 'cancelled'); return orderView(q, ctx, await orderRow(q, ctx, o.code));
  });
  await NT.emit(notes); return out;
}


// ---------------------------------------------------------------- post-packing return requests (migration 0026)
// A return is a REQUEST that staff review. Nothing is refunded here, ever. Stock returns to the ledger only after staff record a verified physical receipt, once, for resellable lines of non-batch items.
const RETURNABLE = ['ready', 'collected', 'out_for_delivery', 'delivered'];
const RC = /^RET-[A-Z2-7]{6}$/;
const retRow = async (q, ctx, c, lock) => { const r = (await q.query(`SELECT r.*, o.code AS order_code, o.branch_id, o.customer_id FROM ${T}gro_returns r JOIN ${T}gro_orders o ON o.id = r.order_id WHERE r.tenant_id = $1 AND r.code = $2${lock ? ' FOR UPDATE OF r' : ''}`, [ctx.tenantId, String(c || '').trim().toUpperCase()])).rows[0]; if (!r || !RC.test(r.code)) throw new OrgError(404, 'NOT_FOUND', 'There is no such return.'); return r; };
const retLines = async (q, ctx, id) => (await q.query(`SELECT l.id, i.sku, i.name, rl.qty_requested, rl.qty_received, rl.resellable, i.tracks_batches FROM ${T}gro_return_lines rl JOIN ${T}gro_order_lines l ON l.id = rl.order_line_id JOIN ${T}items i ON i.id = CASE WHEN l.line_status = 'substituted' THEN l.substitute_item_id ELSE l.item_id END WHERE rl.tenant_id = $1 AND rl.return_id = $2 ORDER BY rl.id`, [ctx.tenantId, id])).rows;
const retView = async (q, ctx, r) => ({ code: r.code, order: r.order_code, reason: r.reason, note: r.note, status: r.status, review_note: r.review_note, created_at: r.created_at, requested_by_user_id: r.requested_by_user_id,
  restocked: !!r.restocked_at, refund_status: 'not_issued', note_to_customer: 'Any refund is arranged directly with the store. Howdi does not issue refunds.', lines: (await retLines(q, ctx, r.id)).map((l) => ({ sku: l.sku, name: l.name, qty_requested: l.qty_requested, qty_received: l.qty_received, resellable: l.resellable })) });
// Called by the Shop module AFTER it has proved the order belongs to the caller.
async function createReturn(q, ctx, o, userId, input) {
  const order = await orderRow(q, ctx, o.code, true);
  if (!RETURNABLE.includes(order.status)) throw new OrgError(409, 'NOT_RETURNABLE', 'A return can be requested once the store has packed the order.');
  const reason = ['damaged', 'wrong_item', 'quality', 'missing', 'other'].includes(input.reason) ? input.reason : null; if (!reason) throw new OrgError(400, 'INVALID_INPUT', 'Choose a reason.');
  const note = input.note == null ? '' : String(input.note).trim().slice(0, 300); const items = Array.isArray(input.lines) ? input.lines : []; if (!items.length || items.length > 30) throw new OrgError(400, 'INVALID_INPUT', 'Choose 1 to 30 items to return.');
  const ls = (await q.query(`SELECT l.id, l.picked_qty, l.line_status, i.sku FROM ${T}gro_order_lines l JOIN ${T}items i ON i.id = CASE WHEN l.line_status = 'substituted' THEN l.substitute_item_id ELSE l.item_id END WHERE l.tenant_id = $1 AND l.order_id = $2 AND l.line_status IN ('picked','substituted') AND l.picked_qty > 0`, [ctx.tenantId, order.id])).rows;
  const taken = new Map((await q.query(`SELECT rl.order_line_id, SUM(rl.qty_requested)::int n FROM ${T}gro_return_lines rl JOIN ${T}gro_returns r ON r.id = rl.return_id WHERE rl.tenant_id = $1 AND r.order_id = $2 AND r.status IN ('requested','approved','received') GROUP BY rl.order_line_id`, [ctx.tenantId, order.id])).rows.map((x) => [x.order_line_id, x.n]));
  const picked = [], seen = new Set();
  for (const it of items) {
    const sku = String(it.sku || '').trim().toUpperCase(), qty = Number(it.qty); const l = ls.find((x) => x.sku === sku);
    if (!l || seen.has(l.id)) throw new OrgError(400, 'INVALID_INPUT', 'An item is not on this order, or is listed twice.'); seen.add(l.id);
    if (!Number.isInteger(qty) || qty < 1 || qty > l.picked_qty - (taken.get(l.id) || 0)) throw new OrgError(409, 'RETURN_TOO_LARGE', `You can return at most ${l.picked_qty - (taken.get(l.id) || 0)} of ${sku}.`);
    picked.push({ id: l.id, qty });
  }
  for (let k = 0; k < 5; k++) {
    const code = require('./org-events.cjs').newCode('RET');
    try {
      const r = await q.query(`INSERT INTO ${T}gro_returns (tenant_id, code, order_id, requested_by_user_id, reason, note) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, [ctx.tenantId, code, order.id, userId, reason, note]);
      for (const p of picked) await q.query(`INSERT INTO ${T}gro_return_lines (tenant_id, return_id, order_line_id, qty_requested) VALUES ($1,$2,$3,$4)`, [ctx.tenantId, r.rows[0].id, p.id, p.qty]);
      await appendAudit(q, { tenantId: ctx.tenantId, actorKind: 'system', actorUserId: userId, action: 'gro.return_requested', subjectType: 'return', subjectRef: code, detail: { order: order.code, reason } });
      return retView(q, ctx, await retRow(q, ctx, code));
    } catch (e) { if (e.code !== '23505') throw e; }
  }
  throw new OrgError(500, 'CODE_FAILED', 'Try again.');
}
async function cancelReturn(q, ctx, userId, code) {
  const r = await retRow(q, ctx, code, true); if (String(r.requested_by_user_id) !== String(userId)) throw new OrgError(404, 'NOT_FOUND', 'There is no such return.');
  if (r.status !== 'requested') throw new OrgError(409, 'BAD_TRANSITION', 'The store has already reviewed this return.');
  await q.query(`UPDATE ${T}gro_returns SET status = 'cancelled' WHERE id = $1`, [r.id]);
  await appendAudit(q, { tenantId: ctx.tenantId, actorKind: 'system', actorUserId: userId, action: 'gro.return_cancelled', subjectType: 'return', subjectRef: r.code, detail: {} }); return { code: r.code, status: 'cancelled' };
}
async function listReturns(db, ctx, input) {
  need(ctx, 'gro.view'); const st = ['requested', 'approved', 'rejected', 'received', 'cancelled'].includes(input.status) ? input.status : null;
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT r.code, o.code AS order_code, r.reason, r.status, r.created_at, (r.restocked_at IS NOT NULL) AS restocked, (SELECT COALESCE(SUM(qty_requested),0)::int FROM ${T}gro_return_lines WHERE return_id = r.id) AS units FROM ${T}gro_returns r JOIN ${T}gro_orders o ON o.id = r.order_id WHERE r.tenant_id = $1 AND ($2::text IS NULL OR r.status = $2) ORDER BY r.id DESC LIMIT 200`, [ctx.tenantId, st])).rows);
}
async function returnDetail(db, ctx, input) { need(ctx, 'gro.view'); return db.asTenant(ctx, async (q) => retView(q, ctx, await retRow(q, ctx, input.code))); }
async function decideReturn(db, ctx, input) {
  need(ctx, 'gro.manage'); const approve = input.decision === 'approve'; if (!approve && input.decision !== 'reject') throw new OrgError(400, 'INVALID_INPUT', 'Choose approve or reject.');
  const note = String(input.note || '').trim().slice(0, 200); if (!approve && note.length < 3) throw new OrgError(400, 'INVALID_INPUT', 'Say why the return is rejected.');
  let notes = [];
  const out = await db.asTenant(ctx, async (q) => {
    const r = await retRow(q, ctx, input.code, true); if (r.status !== 'requested') throw new OrgError(409, 'BAD_TRANSITION', 'That return has already been reviewed.');
    const st = approve ? 'approved' : 'rejected';
    await q.query(`UPDATE ${T}gro_returns SET status = $2, review_note = $3, reviewed_by_user_id = $4, reviewed_at = now() WHERE id = $1`, [r.id, st, note || null, ctx.userId]);
    await audit(q, ctx, `gro.return_${st}`, 'return', r.code, { order: r.order_code });
    const sh = (await q.query(`SELECT user_id FROM ${T}gro_shoppers WHERE tenant_id = $1 AND customer_id = $2`, [ctx.tenantId, r.customer_id])).rows[0];
    if (sh) notes = [{ userId: sh.user_id, kind: 'GROCERY_ORDER', title: `Return ${r.code} ${st}`, body: approve ? 'Please hand the items back to the store. Any refund is arranged with the store.' : note, route: `/shop/grocery/${r.order_code}` }];
    return { code: r.code, status: st, refund_status: 'not_issued' };
  });
  await NT.emit(notes); return out;
}
// Staff confirm what physically came back. Only now can stock return — and only through restockReturn, once.
async function receiveReturn(db, ctx, input) {
  need(ctx, 'gro.manage'); const rows = Array.isArray(input.lines) ? input.lines : [];
  return db.asTenant(ctx, async (q) => {
    const r = await retRow(q, ctx, input.code, true); if (r.status !== 'approved') throw new OrgError(409, 'BAD_TRANSITION', 'Only an approved return can be received.');
    const ls = await retLines(q, ctx, r.id); if (rows.length !== ls.length) throw new OrgError(400, 'INVALID_INPUT', 'Record every line (use 0 if nothing came back).');
    for (const l of ls) {
      const x = rows.find((y) => String(y.sku || '').trim().toUpperCase() === l.sku); const n = x ? Number(x.qty_received) : NaN;
      if (!x || !Number.isInteger(n) || n < 0 || n > l.qty_requested) throw new OrgError(400, 'INVALID_INPUT', `Check the received quantity for ${l.sku}.`);
      await q.query(`UPDATE ${T}gro_return_lines SET qty_received = $2, resellable = $3 WHERE id IN (SELECT rl.id FROM ${T}gro_return_lines rl JOIN ${T}gro_order_lines ol ON ol.id = rl.order_line_id JOIN ${T}items i ON i.id = CASE WHEN ol.line_status = 'substituted' THEN ol.substitute_item_id ELSE ol.item_id END WHERE rl.return_id = $1 AND i.sku = $4)`, [r.id, n, n > 0 && x.resellable === true, l.sku]);
    }
    await q.query(`UPDATE ${T}gro_returns SET status = 'received', received_by_user_id = $2, received_at = now() WHERE id = $1`, [r.id, ctx.userId]);
    await audit(q, ctx, 'gro.return_received', 'return', r.code, {}); return retView(q, ctx, await retRow(q, ctx, r.code));
  });
}
async function restockReturn(db, ctx, input) {
  need(ctx, 'gro.manage', 'stock.manage');
  return db.asTenant(ctx, async (q) => {
    const r = await retRow(q, ctx, input.code, true); if (r.status !== 'received') throw new OrgError(409, 'NOT_RECEIVED', 'Record the physical receipt before restocking.');
    if (r.restocked_at) throw new OrgError(409, 'ALREADY_RESTOCKED', 'This return has already been restocked.');
    const done = [], skipped = [];
    for (const l of await q.query(`SELECT i.id AS item_id, i.sku, i.tracks_batches, rl.qty_received, rl.resellable FROM ${T}gro_return_lines rl JOIN ${T}gro_order_lines ol ON ol.id = rl.order_line_id JOIN ${T}items i ON i.id = CASE WHEN ol.line_status = 'substituted' THEN ol.substitute_item_id ELSE ol.item_id END WHERE rl.return_id = $1 ORDER BY i.id`, [r.id]).then((x) => x.rows)) {
      if (!l.resellable || !(l.qty_received > 0)) { skipped.push({ sku: l.sku, why: 'not resellable' }); continue; }
      if (l.tracks_batches) { skipped.push({ sku: l.sku, why: 'batch-tracked: adjust manually with its batch' }); continue; }
      await S.lockStock(q, ctx, l.item_id, r.branch_id);
      await S.move(q, ctx, { itemId: l.item_id, branchId: r.branch_id, kind: 'return', qty: l.qty_received, ref: r.code, note: 'grocery return, physically received' }); done.push({ sku: l.sku, qty: l.qty_received });
    }
    await q.query(`UPDATE ${T}gro_returns SET restocked_by_user_id = $2, restocked_at = now() WHERE id = $1`, [r.id, ctx.userId]);
    await audit(q, ctx, 'gro.return_restocked', 'return', r.code, { restocked: done.length }); return { code: r.code, restocked: done, skipped, refund_status: 'not_issued' };
  });
}
async function returnsForOrders(q, ctx, orderCode, userId) {
  const o = await orderRow(q, ctx, orderCode); const rs = (await q.query(`SELECT * FROM ${T}gro_returns r WHERE r.tenant_id = $1 AND r.order_id = $2 AND r.requested_by_user_id = $3 ORDER BY r.id DESC`, [ctx.tenantId, o.id, userId])).rows.map((r) => ({ ...r, order_code: o.code }));
  const out = []; for (const r of rs) out.push(await retView(q, ctx, r)); return out;
}
const GET = { config: 'listConfig', categories: 'listCategories', catalog: 'catalog', slots: 'listSlots', baskets: 'listBaskets', orders: 'listOrders', order: 'orderDetail', returns: 'listReturns', 'returns/detail': 'returnDetail' };
const POST = { config: 'setConfig', categories: 'createCategory', detail: 'setDetail', slots: 'createSlot', 'slots/close': 'closeSlot', baskets: 'saveBasketLine', orders: 'placeOrder', 'orders/pick-start': 'startPicking', 'orders/pick': 'pickLine',
  'orders/substitute': 'substituteLine', 'orders/pack': 'pack', 'orders/ready': 'markReady', 'orders/collected': 'collected', 'orders/dispatch': 'dispatch', 'orders/delivered': 'delivered', 'orders/cancel': 'cancelOrder', 'returns/decide': 'decideReturn', 'returns/receive': 'receiveReturn', 'returns/restock': 'restockReturn' };
module.exports = { listConfig, setConfig, listCategories, createCategory, setDetail, catalog, listSlots, createSlot, closeSlot, listBaskets, saveBasketLine, placeOrder, listOrders, orderDetail,
  startPicking, pickLine, substituteLine, pack, markReady, collected, dispatch, delivered, cancelOrder, listReturns, returnDetail, decideReturn, receiveReturn, restockReturn, _returns: { createReturn, cancelReturn, returnsForOrders }, GET, POST };
