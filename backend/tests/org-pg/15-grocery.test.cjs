'use strict';
// Grocery (migration 0011): ordering off by default, slots/capacity, weight steps, substitution rules, picking -> packing posts the ONE stock ledger, status machine.
process.env.ORG_TEST_INCLUDE_MIGRATIONS = '0007,0008,0009,0010,0011,0012,0013,0014,0015,0016,0017,0018,0021,0026,0027';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');
const T = require('../../org/org-tenants.cjs');
const { createOrgDb } = require('../../org/org-db.cjs');
let pool; let h; let S;
test.before(async () => {
  await L.freshMigrated(); pool = L.appPool(5); S = await L.seed(pool); const db = createOrgDb(pool); const cx = await T.resolveSpace(db, L.U.lakshmi, S.A);
  await T.addMembership(db, cx, { userId: L.U.outsider, role: 'packing' }); await T.setMembershipStatus(db, cx, { userId: L.U.outsider, role: 'packing', to: 'active' });
  h = await L.startHarness(pool);
});
test.after(async () => { await h.close(); await pool.end(); });
const get = (p, who, sp) => h.call('GET', p, { headers: L.asMember(who, { 'x-howdi-space': sp }) });
const post = (p, who, sp, body) => h.call('POST', p, { headers: L.asMember(who, { 'x-howdi-space': sp }), body });
const O = '/api/v8/org', G = O + '/grocery', own = L.U.lakshmi, packer = L.U.outsider, tomorrow = new Date(Date.now() + 330 * 60000 + 86400000).toISOString().slice(0, 10);

test('G1 setup: ordering is off until switched on; categories, produce details, slots', async () => {
  await post(O + '/branches', own, S.A, { code: 'MAIN', name: 'Main' });
  await post(O + '/store/items', own, S.A, { sku: 'TOMATO', name: 'Tomato', price_paise: 4000 });  // per kg
  await post(O + '/store/items', own, S.A, { sku: 'SOAP', name: 'Soap', price_paise: 3500 });
  await post(O + '/store/items', own, S.A, { sku: 'SOAP2', name: 'Soap B', price_paise: 3000 });
  for (const [s, n] of [['TOMATO', 10000], ['SOAP', 5], ['SOAP2', 5]]) await post(O + '/store/inward', own, S.A, { sku: s, branch: 'MAIN', qty: n });
  assert.equal((await post(G + '/categories', own, S.A, { code: 'veg', name: 'Vegetables' })).status, 201);
  assert.equal((await post(G + '/categories', packer, S.A, { code: 'x', name: 'x' })).status, 403);
  assert.equal((await post(G + '/detail', own, S.A, { sku: 'TOMATO', category: 'VEG', sell_by: 'weight', weight_step_g: 250, origin: 'Warangal', shelf_life_days: 5 })).status, 201);
  assert.equal((await get(G + '/catalog?category=VEG', packer, S.A)).json.rows[0].sell_by, 'weight');
  assert.equal((await post(G + '/slots', own, S.A, { branch: 'MAIN', day: tomorrow, starts_at: '10:00', ends_at: '12:00', mode: 'delivery', capacity: 1 })).status, 201);
  assert.equal((await post(G + '/slots', own, S.A, { branch: 'MAIN', day: '2000-01-01', starts_at: '10:00', ends_at: '12:00', mode: 'delivery', capacity: 1 })).status, 400);
  assert.equal((await get(G + '/config', own, S.A)).json.rows[0].accepts_orders, false);
  await post(O + '/crm/customers', own, S.A, { name: 'Anita', phone: '9111111111' });
  S.slot = (await get(G + '/slots', own, S.A)).json.rows[0].slot;
  const first = await post(G + '/orders', own, S.A, { customer: 'C1', branch: 'MAIN', slot: S.slot, lines: [{ sku: 'SOAP', qty: 1 }] });
  assert.equal(first.status, 409); assert.equal(first.json.error?.code || first.json.code, 'ORDERING_OFF');
  assert.equal((await post(G + '/config', own, S.A, { branch: 'MAIN', accepts_orders: true, delivery: true, pickup: false })).status, 201);
});
test('G2 order rules: weight steps, batch/unknown refused, capacity, basket reuse', async () => {
  assert.equal((await post(G + '/orders', own, S.A, { customer: 'C1', branch: 'MAIN', slot: S.slot, lines: [{ sku: 'TOMATO', qty: 300 }] })).status, 400, 'not a multiple of 250 g');
  assert.equal((await post(G + '/orders', own, S.A, { customer: 'C9', branch: 'MAIN', slot: S.slot, lines: [{ sku: 'SOAP', qty: 1 }] })).status, 404);
  assert.equal((await post(G + '/baskets', own, S.A, { customer: 'C1', name: 'Weekly', sku: 'TOMATO', qty: 500 })).status, 201);
  await post(G + '/baskets', own, S.A, { customer: 'C1', name: 'Weekly', sku: 'SOAP', qty: 2 });
  assert.equal((await get(G + '/baskets?customer=C1', own, S.A)).json.rows[0].lines.length, 2);
  const o = await post(G + '/orders', own, S.A, { customer: 'C1', branch: 'MAIN', slot: S.slot, basket: 'Weekly', substitution: 'allow' });
  assert.equal(o.status, 201); assert.equal(o.json.item.total_paise, 2000 + 7000); assert.equal(o.json.item.payment_processing, 'not_connected'); S.order = o.json.item.code;
  assert.equal((await post(G + '/orders', own, S.A, { customer: 'C1', branch: 'MAIN', slot: S.slot, lines: [{ sku: 'SOAP', qty: 1 }] })).status, 409, 'slot full');
  assert.equal((await post(G + '/orders', packer, S.A, { customer: 'C1', branch: 'MAIN', slot: S.slot, lines: [{ sku: 'SOAP', qty: 1 }] })).status, 403);
});
test('G3 picking, substitution, packing posts stock once; state machine is strict', async () => {
  const n = S.order;
  assert.equal((await post(G + '/orders/pack', packer, S.A, { number: n })).status, 409, 'not picking yet');
  assert.equal((await post(G + '/orders/dispatch', own, S.A, { number: n })).status, 409);
  assert.equal((await post(G + '/orders/pick-start', packer, S.A, { number: n })).status, 201);
  assert.equal((await post(G + '/orders/pick-start', packer, S.A, { number: n })).status, 409);
  assert.equal((await post(G + '/orders/pack', packer, S.A, { number: n })).status, 409, 'lines pending');
  assert.equal((await post(G + '/orders/pick', packer, S.A, { number: n, position: 1, picked_qty: 500 })).status, 201);
  assert.equal((await post(G + '/orders/pick', packer, S.A, { number: n, position: 2, picked_qty: 3 })).status, 400, 'more than ordered');
  assert.equal((await post(G + '/orders/substitute', packer, S.A, { number: n, position: 2, substitute_sku: 'SOAP2', picked_qty: 2 })).status, 201);
  assert.equal((await post(G + '/orders/pick', own, S.A, { number: n, position: 1, picked_qty: 250 })).status, 201, 'manager may take over');
  await post(G + '/orders/pick', packer, S.A, { number: n, position: 1, picked_qty: 500 });
  const p = await post(G + '/orders/pack', packer, S.A, { number: n }); assert.equal(p.status, 201); assert.equal(p.json.item.status, 'packed');
  const st = (await get(O + '/store/stock', own, S.A)).json.stock.map((r) => [r.sku, r.on_hand]).sort();
  assert.deepEqual(st, [['SOAP', 5], ['SOAP2', 3], ['TOMATO', 9500]]);
  assert.equal((await post(G + '/orders/pack', packer, S.A, { number: n })).status, 409, 'cannot post twice');
  assert.equal((await post(G + '/orders/cancel', own, S.A, { number: n, reason: 'changed mind' })).status, 409, 'stock already left');
  assert.equal((await post(G + '/orders/ready', own, S.A, { number: n })).status, 409, 'delivery order has no pickup step');
  assert.equal((await post(G + '/orders/delivered', own, S.A, { number: n })).status, 409, 'must dispatch first');
  assert.equal((await post(G + '/orders/dispatch', packer, S.A, { number: n })).status, 403, 'packer has no deliver rights');
  assert.equal((await post(G + '/orders/dispatch', own, S.A, { number: n })).status, 201);
  assert.equal((await post(G + '/orders/delivered', own, S.A, { number: n })).json.item.status, 'delivered');
});
test('G4 substitution preferences and cancellation; isolation', async () => {
  await post(G + '/slots', own, S.A, { branch: 'MAIN', day: tomorrow, starts_at: '14:00', ends_at: '16:00', mode: 'delivery', capacity: 5 });
  const slot2 = (await get(G + '/slots', own, S.A)).json.rows.find((r) => r.starts_at === '14:00').slot;
  const o = (await post(G + '/orders', own, S.A, { customer: 'C1', branch: 'MAIN', slot: slot2, lines: [{ sku: 'SOAP', qty: 1 }], substitution: 'none' })).json.item.code;
  await post(G + '/orders/pick-start', packer, S.A, { number: o });
  assert.equal((await post(G + '/orders/substitute', packer, S.A, { number: o, position: 1, substitute_sku: 'SOAP2', picked_qty: 1 })).status, 409);
  assert.equal((await post(G + '/orders/cancel', own, S.A, { number: o, reason: 'customer cancelled' })).status, 201);
  assert.equal((await post(G + '/orders/pick', packer, S.A, { number: o, position: 1, picked_qty: 1 })).status, 409, 'cancelled order is frozen');
  assert.equal((await get(G + '/orders', own, S.B)).status, 403);
  const a = await get(O + '/audit?limit=80', own, S.A); assert.ok(a.json.events.some((e) => e.action === 'gro.order_packed') && a.json.chain.ok);
});
