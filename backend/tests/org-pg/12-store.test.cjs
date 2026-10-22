'use strict';
// Store Operations (migration 0008): items, suppliers, ledger-derived stock, transfers, adjustments, batches, isolation, append-only ledger.
process.env.ORG_TEST_INCLUDE_MIGRATIONS = '0007,0008';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');

let pool; let h; let S;
test.before(async () => { await L.freshMigrated(); pool = L.appPool(5); S = await L.seed(pool); h = await L.startHarness(pool); });
test.after(async () => { await h.close(); await pool.end(); });
const get = (path, who, space) => h.call('GET', path, { headers: L.asMember(who, { 'x-howdi-space': space }) });
const post = (path, who, space, body) => h.call('POST', path, { headers: L.asMember(who, { 'x-howdi-space': space }), body });
const P = '/api/v8/org/store';

test('S1 setup, inward, stock is the ledger sum, role gates', async () => {
  await post('/api/v8/org/branches', L.U.lakshmi, S.A, { code: 'MAIN', name: 'Main' });
  await post('/api/v8/org/branches', L.U.lakshmi, S.A, { code: 'KZP', name: 'Kazipet' });
  assert.equal((await post(P + '/items', L.U.lakshmi, S.A, { sku: 'rice1', name: 'Rice 1kg', price_paise: 6500 })).status, 201);
  assert.equal((await post(P + '/items', L.U.lakshmi, S.A, { sku: 'RICE1', name: 'Dup' })).status, 409);
  assert.equal((await post(P + '/items', L.U.ravi_catalog, S.A, { sku: 'X', name: 'No' })).status, 403);
  assert.equal((await get(P + '/items', L.U.ravi_catalog, S.A)).status, 200);
  assert.equal((await post(P + '/suppliers', L.U.swathi_mgr, S.A, { code: 'sup1', name: 'Agro Traders' })).status, 201);
  const r = await post(P + '/inward', L.U.swathi_mgr, S.A, { sku: 'RICE1', branch: 'MAIN', qty: 50, supplier: 'SUP1', ref: 'INV-9' });
  assert.equal(r.status, 201); assert.equal(r.json.item.on_hand, 50);
  assert.equal((await post(P + '/inward', L.U.swathi_mgr, S.A, { sku: 'RICE1', branch: 'MAIN', qty: 0 })).status, 400);
  assert.equal((await post(P + '/inward', L.U.swathi_mgr, S.A, { sku: 'RICE1', branch: 'NOPE', qty: 1 })).status, 404);
});
test('S2 transfer and adjustment never go below zero; ledger and low stock', async () => {
  assert.equal((await post(P + '/transfer', L.U.lakshmi, S.A, { sku: 'RICE1', from: 'MAIN', to: 'KZP', qty: 60 })).status, 409);
  assert.equal((await post(P + '/transfer', L.U.lakshmi, S.A, { sku: 'RICE1', from: 'MAIN', to: 'MAIN', qty: 1 })).status, 400);
  assert.equal((await post(P + '/transfer', L.U.lakshmi, S.A, { sku: 'RICE1', from: 'MAIN', to: 'KZP', qty: 20 })).status, 201);
  assert.equal((await post(P + '/adjust', L.U.lakshmi, S.A, { sku: 'RICE1', branch: 'KZP', delta: -25, reason: 'damaged' })).status, 409);
  assert.equal((await post(P + '/adjust', L.U.lakshmi, S.A, { sku: 'RICE1', branch: 'KZP', delta: -5, reason: 'damaged' })).status, 201);
  assert.equal((await post(P + '/adjust', L.U.lakshmi, S.A, { sku: 'RICE1', branch: 'KZP', delta: -1, reason: '' })).status, 400);
  const st = (await get(P + '/stock', L.U.ravi_catalog, S.A)).json.stock;
  assert.deepEqual(st.map((x) => [x.branch, x.on_hand]), [['KZP', 15], ['MAIN', 30]]);
  await post(P + '/reorder', L.U.lakshmi, S.A, { sku: 'RICE1', branch: 'KZP', level: 15 });
  assert.deepEqual((await get(P + '/low', L.U.lakshmi, S.A)).json.low.map((x) => x.branch), ['KZP']);
  const lg = (await get(P + '/ledger?sku=RICE1', L.U.lakshmi, S.A)).json.ledger;
  assert.equal(lg.length, 4); assert.equal(lg.reduce((a, m) => a + m.qty, 0), 45);
});
test('S3 batch and expiry only where the item tracks batches', async () => {
  await post(P + '/items', L.U.lakshmi, S.A, { sku: 'MILK', name: 'Milk', tracks_batches: true });
  assert.equal((await post(P + '/inward', L.U.lakshmi, S.A, { sku: 'MILK', branch: 'MAIN', qty: 10 })).status, 400);
  assert.equal((await post(P + '/inward', L.U.lakshmi, S.A, { sku: 'MILK', branch: 'MAIN', qty: 10, batch: 'b1', expiry_on: '2030-01-01' })).status, 201);
  assert.equal((await post(P + '/transfer', L.U.lakshmi, S.A, { sku: 'MILK', from: 'MAIN', to: 'KZP', qty: 4, batch: 'B1' })).status, 201);
  const b = (await get(P + '/batches', L.U.lakshmi, S.A)).json.batches;
  assert.deepEqual(b.map((x) => [x.branch, x.batch_code, x.on_hand, x.expiry_on]), [['KZP', 'B1', 4, '2030-01-01'], ['MAIN', 'B1', 6, '2030-01-01']]);
  assert.equal((await get(P + '/batches?within_days=30', L.U.lakshmi, S.A)).json.batches.length, 0);
});
test('S4 isolation and append-only ledger', async () => {
  assert.equal((await get(P + '/stock', L.U.lakshmi, S.B)).status, 403);
  await assert.rejects(() => pool.query('UPDATE howdi_org.howdi_org_stock_movements SET qty = 1'));
  await assert.rejects(() => pool.query('DELETE FROM howdi_org.howdi_org_stock_movements'));
  const c = await pool.connect();
  try { await c.query('BEGIN'); const n = (await c.query('SELECT count(*)::int n FROM howdi_org.howdi_org_stock_movements')).rows[0].n; assert.equal(n, 0, 'no tenant scope, no rows'); } finally { await c.query('ROLLBACK'); c.release(); }
  const a = await get('/api/v8/org/audit?limit=20', L.U.lakshmi, S.A);
  assert.ok(a.json.events.some((e) => e.action === 'stock.transfer') && a.json.chain.ok);
});
