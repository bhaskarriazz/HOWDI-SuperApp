'use strict';
// Organisation OS — customer-facing grocery ordering through the signed-in Shop account (migration 0018). The organisation is chosen by its exact code and must have at least one
// branch with ordering switched ON. The shopper is NOT a member: every query below is limited to the organisation's open catalogue/slots and to the shopper's OWN customer record
// (resolved from the verified session, never from the request). Orders are placed through org-grocery's placeOrder (same slot, stock-step and status rules). No checkout, no payment.
const { OrgError } = require('./org-db.cjs');
const { appendAudit } = require('./org-audit.cjs');
const { istDay } = require('./org-hr.cjs');
const G = require('./org-grocery.cjs');
const T = 'howdi_org.howdi_org_';
const CODE_RE = /^ORG-[A-Z2-7]{6}$/;

async function store(db, userId, spaceCode) {
  const c = String(spaceCode || '').trim().toUpperCase(); if (!CODE_RE.test(c)) throw new OrgError(400, 'INVALID_INPUT', 'Check the store code (it looks like ORG-ABC234).');
  const t = await db.asUser(userId, async (q) => {
    await q.query(`SELECT set_config('howdi_org.lookup_code', $1, true)`, [c]);
    const r = (await q.query(`SELECT id, kind, display_name FROM ${T}tenants WHERE public_code = $1 AND status = 'active'`, [c])).rows[0];
    await q.query(`SELECT set_config('howdi_org.lookup_code', '', true)`); return r;
  });
  if (!t) throw new OrgError(404, 'NOT_FOUND', 'No store with that code is taking orders.');
  // a synthetic, server-built context: it carries only what ordering needs and is never derived from the request
  const ctx = { tenantId: String(t.id), userId: String(userId), kind: t.kind, code: c, bundles: [], can: (cap) => cap === 'gro.order' };
  const branches = await db.asTenant(ctx, async (q) => (await q.query(`SELECT b.code, b.name, s.delivery, s.pickup FROM ${T}branches b JOIN ${T}gro_branch_settings s ON s.branch_id = b.id WHERE b.tenant_id = $1 AND b.status = 'active' AND s.accepts_orders ORDER BY b.code`, [ctx.tenantId])).rows);
  if (!branches.length) throw new OrgError(404, 'NOT_FOUND', 'No store with that code is taking orders.');
  return { ctx, name: t.display_name, branches };
}
const branchOk = (s, b) => { const c = String(b || '').trim().toUpperCase(); if (!s.branches.some((x) => x.code === c)) throw new OrgError(404, 'NOT_FOUND', 'That branch is not taking orders.'); return c; };
async function storeInfo(db, userId, input) { const s = await store(db, userId, input.space); return { space: s.ctx.code, name: s.name, branches: s.branches }; }
async function catalogue(db, userId, input) {
  const s = await store(db, userId, input.space), br = branchOk(s, input.branch);
  return db.asTenant(s.ctx, async (q) => (await q.query(`SELECT i.sku, i.name, i.price_paise, COALESCE(d.sell_by,'unit') AS sell_by, COALESCE(d.weight_step_g,100) AS weight_step_g, c.name AS category, COALESCE(d.organic,false) AS organic,
      (COALESCE((SELECT SUM(m.qty) FROM ${T}stock_movements m JOIN ${T}branches b ON b.id = m.branch_id WHERE m.tenant_id = $1 AND m.item_id = i.id AND b.code = $2), 0) > 0) AS in_stock
    FROM ${T}items i LEFT JOIN ${T}gro_item_details d ON d.item_id = i.id LEFT JOIN ${T}gro_categories c ON c.id = d.category_id WHERE i.tenant_id = $1 AND i.status = 'active' AND NOT i.tracks_batches ORDER BY i.name LIMIT 300`, [s.ctx.tenantId, br])).rows);
}
async function slots(db, userId, input) {
  const s = await store(db, userId, input.space), br = branchOk(s, input.branch);
  return db.asTenant(s.ctx, async (q) => (await q.query(`SELECT sl.id::text AS slot, sl.day::text AS day, to_char(sl.starts_at,'HH24:MI') AS starts_at, to_char(sl.ends_at,'HH24:MI') AS ends_at, sl.mode,
      GREATEST(sl.capacity - (SELECT count(*) FROM ${T}gro_orders o WHERE o.slot_id = sl.id AND o.status <> 'cancelled'), 0)::int AS left
    FROM ${T}gro_slots sl JOIN ${T}branches b ON b.id = sl.branch_id JOIN ${T}gro_branch_settings s ON s.branch_id = b.id WHERE sl.tenant_id = $1 AND b.code = $2 AND sl.status = 'open' AND sl.day >= $3::date
      AND ((sl.mode = 'delivery' AND s.delivery) OR (sl.mode = 'pickup' AND s.pickup)) ORDER BY sl.day, sl.starts_at, sl.mode LIMIT 100`, [s.ctx.tenantId, br, istDay()])).rows);
}
async function shopper(db, ctx, name, create) {
  return db.asTenant(ctx, async (q) => {
    let r = (await q.query(`SELECT c.id, c.code FROM ${T}gro_shoppers s JOIN ${T}crm_customers c ON c.id = s.customer_id WHERE s.tenant_id = $1 AND s.user_id = $2`, [ctx.tenantId, ctx.userId])).rows[0];
    if (r || !create) return r || null;
    const nm = String(name || '').trim(); if (nm.length < 1 || nm.length > 100) throw new OrgError(400, 'INVALID_INPUT', 'Tell the store your name.');
    const c = await q.query(`INSERT INTO ${T}crm_customers (tenant_id, name, note, created_by_user_id) VALUES ($1,$2,'Online shopper',$3) RETURNING id`, [ctx.tenantId, nm, ctx.userId]);
    const code = 'C' + c.rows[0].id; await q.query(`UPDATE ${T}crm_customers SET code = $3 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, c.rows[0].id, code]);
    await q.query(`INSERT INTO ${T}gro_shoppers (tenant_id, user_id, customer_id) VALUES ($1,$2,$3)`, [ctx.tenantId, ctx.userId, c.rows[0].id]);
    await appendAudit(q, { tenantId: ctx.tenantId, actorKind: 'system', actorUserId: ctx.userId, action: 'shop.customer_linked', subjectType: 'customer', subjectRef: code, detail: { by: 'shopper' } });
    return { id: c.rows[0].id, code };
  });
}
async function placeOrder(db, userId, input) {
  const s = await store(db, userId, input.space), br = branchOk(s, input.branch);
  const open = await db.asTenant(s.ctx, async (q) => (await q.query(`SELECT count(*)::int n FROM ${T}gro_orders o JOIN ${T}gro_shoppers sh ON sh.customer_id = o.customer_id WHERE o.tenant_id = $1 AND sh.user_id = $2 AND o.status IN ('placed','picking','packed','ready','out_for_delivery')`, [s.ctx.tenantId, s.ctx.userId])).rows[0].n);
  if (open >= 3) throw new OrgError(409, 'LIMIT', 'You already have three open orders with this store. Wait for one to finish first.');
  const cust = await shopper(db, s.ctx, input.name, true);
  const o = await G.placeOrder(db, { ...s.ctx, shopperView: true }, { customer: cust.code, branch: br, slot: input.slot, lines: input.lines, substitution: input.substitution, note: input.note, delivery_address: input.delivery_address, address_consent: input.address_consent });
  await db.asTenant(s.ctx, (q) => appendAudit(q, { tenantId: s.ctx.tenantId, actorKind: 'system', actorUserId: s.ctx.userId, action: 'shop.order_placed', subjectType: 'order', subjectRef: o.code, detail: { by: 'shopper' } }));
  return publicView(o);
}
const publicView = (o) => ({ number: o.code, status: o.status, mode: o.mode, branch: o.branch, day: o.day, starts_at: o.starts_at, ends_at: o.ends_at, substitution: o.substitution, note: o.note, total_paise: o.total_paise, payment_processing: 'not_connected', delivery_address: o.delivery_address || null,
  lines: o.lines.map((l) => ({ sku: l.sku, name: l.name, qty: l.qty, unit: l.unit, price_paise: l.price_paise, line_paise: l.line_paise, line_status: l.line_status, substitute_sku: l.substitute_sku })) });
async function myOrders(db, userId, input) {
  const s = await store(db, userId, input.space);
  return db.asTenant(s.ctx, async (q) => (await q.query(`SELECT o.code AS number, o.status, o.mode, b.code AS branch, sl.day::text AS day, to_char(sl.starts_at,'HH24:MI') AS starts_at
    FROM ${T}gro_orders o JOIN ${T}gro_shoppers sh ON sh.customer_id = o.customer_id AND sh.user_id = $2 JOIN ${T}branches b ON b.id = o.branch_id JOIN ${T}gro_slots sl ON sl.id = o.slot_id WHERE o.tenant_id = $1 ORDER BY o.id DESC LIMIT 50`, [s.ctx.tenantId, s.ctx.userId])).rows);
}
async function owned(q, ctx, number, lock) {
  const o = (await q.query(`SELECT o.code FROM ${T}gro_orders o JOIN ${T}gro_shoppers sh ON sh.customer_id = o.customer_id AND sh.user_id = $3 WHERE o.tenant_id = $1 AND o.code = $2${lock ? ' FOR UPDATE OF o' : ''}`, [ctx.tenantId, String(number || '').toUpperCase().slice(0, 16), ctx.userId])).rows[0];
  if (!o) throw new OrgError(404, 'NOT_FOUND', 'You have no order with that number here.'); return o; // another customer's order looks exactly like a missing one
}
async function myOrder(db, userId, input) {
  const s = await store(db, userId, input.space); await db.asTenant(s.ctx, (q) => owned(q, s.ctx, input.number));
  return publicView(await G.orderDetail(db, { ...s.ctx, shopperView: true, can: (c) => c === 'gro.view' }, { number: input.number }));
}
async function cancelMine(db, userId, input) {
  const s = await store(db, userId, input.space);
  await db.asTenant(s.ctx, async (q) => {
    const o = await owned(q, s.ctx, input.number, true);
    const r = await q.query(`UPDATE ${T}gro_orders SET status = 'cancelled' WHERE tenant_id = $1 AND code = $2 AND status = 'placed'`, [s.ctx.tenantId, o.code]);
    if (r.rowCount !== 1) throw new OrgError(409, 'BAD_TRANSITION', 'The store has started on this order. Contact the store to change it.');
    await appendAudit(q, { tenantId: s.ctx.tenantId, actorKind: 'system', actorUserId: s.ctx.userId, action: 'shop.order_cancelled', subjectType: 'order', subjectRef: o.code, detail: { by: 'shopper' } });
  });
  return { number: String(input.number).toUpperCase(), status: 'cancelled' };
}
async function returnsMine(db, userId, input) { const s = await store(db, userId, input.space); return db.asTenant(s.ctx, async (q) => { const o = await owned(q, s.ctx, input.number); return G._returns.returnsForOrders(q, s.ctx, o.code, s.ctx.userId); }); }
async function requestReturn(db, userId, input) { const s = await store(db, userId, input.space); return db.asTenant(s.ctx, async (q) => { const o = await owned(q, s.ctx, input.number, true); return G._returns.createReturn(q, s.ctx, o, s.ctx.userId, input); }); }
async function cancelReturnMine(db, userId, input) { const s = await store(db, userId, input.space); return db.asTenant(s.ctx, (q) => G._returns.cancelReturn(q, s.ctx, s.ctx.userId, input.code)); }
module.exports = { returnsMine, requestReturn, cancelReturnMine, _shopper: shopper, storeInfo, catalogue, slots, placeOrder, myOrders, myOrder, cancelMine };
