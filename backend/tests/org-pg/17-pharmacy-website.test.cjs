'use strict';
// Pharmacy foundations (0013) and website drafts (0014): no patient/prescription data, stock from the ledger, draft-only sites, versions, isolation.
process.env.ORG_TEST_INCLUDE_MIGRATIONS = '0007,0008,0009,0010,0011,0012,0013,0014,0015';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');
let pool; let h; let S;
test.before(async () => { await L.freshMigrated(); pool = L.appPool(6); S = await L.seed(pool); h = await L.startHarness(pool); });
test.after(async () => { await h.close(); await pool.end(); });
const get = (p, who, sp) => h.call('GET', p, { headers: L.asMember(who, { 'x-howdi-space': sp }) });
const post = (p, who, sp, body) => h.call('POST', p, { headers: L.asMember(who, { 'x-howdi-space': sp }), body });
const O = '/api/v8/org', own = L.U.lakshmi, cat = L.U.ravi_catalog;

test('P1 pharmacy: non-sensitive catalogue, stock and expiry from the ledger; roles; no clinical tables', async () => {
  await post(O + '/branches', own, S.A, { code: 'MAIN', name: 'Main' });
  assert.equal((await post(O + '/pharmacy/settings', cat, S.A, { branch: 'MAIN', enabled: true })).status, 403);
  assert.equal((await post(O + '/pharmacy/settings', own, S.A, { branch: 'MAIN', enabled: true })).status, 201);
  await post(O + '/store/items', own, S.A, { sku: 'PARA', name: 'Paracetamol 500', tracks_batches: true });
  assert.equal((await post(O + '/pharmacy/products', own, S.A, { sku: 'PARA', form: 'tablet', strength: '500 mg', requires_prescription: false })).status, 201);
  assert.equal((await post(O + '/pharmacy/products', own, S.A, { sku: 'PARA', form: 'nonsense' })).status, 400);
  assert.equal((await post(O + '/pharmacy/products', own, S.A, { sku: 'NOPE', form: 'tablet' })).status, 404);
  await post(O + '/store/inward', own, S.A, { sku: 'PARA', branch: 'MAIN', qty: 20, batch: 'p1', expiry_on: '2030-03-01' });
  const list = (await get(O + '/pharmacy/products', cat, S.A)).json.rows;
  assert.equal(list.length, 1); assert.equal(list[0].on_hand, 20);
  const d = (await get(O + '/pharmacy/product?sku=PARA', cat, S.A)).json.item; assert.equal(d.batches[0].expiry_on, '2030-03-01');
  assert.equal((await get(O + '/pharmacy/expiry?within_days=30', own, S.A)).status, 200);
  assert.equal((await get(O + '/pharmacy/products', L.U.outsider, S.A)).status, 403);
  const t = await pool.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'howdi_org' AND table_name ~ 'patient|prescri|dispens|diagnos'`); assert.equal(t.rows.length, 0);
});
test('P2 pharmacy is isolated between organisations', async () => {
  assert.equal((await get(O + '/pharmacy/products', L.U.arjun, S.B)).json.rows.length, 0);
});
test('W1 website: draft-only sites, pages, sections, markup refused, premium look unavailable', async () => {
  assert.equal((await post(O + '/web/sites', L.U.outsider, S.A, { name: 'X', kind: 'business' })).status, 403);
  const s = (await post(O + '/web/sites', cat, S.A, { name: 'My Shop', kind: 'shop', template: 'shop-front' })).json; assert.equal(s.item.status, 'draft'); const c = s.item.code;
  assert.equal((await post(O + '/web/pages', cat, S.A, { code: c, slug: 'about', title: 'About' })).status, 201);
  assert.equal((await post(O + '/web/pages', cat, S.A, { code: c, slug: 'About Us!', title: 'Bad' })).status, 400);
  assert.equal((await post(O + '/web/sections', cat, S.A, { code: c, page: 'about', kind: 'text', heading: 'Hi', body: '<script>x</script>' })).status, 400);
  assert.equal((await post(O + '/web/sections', cat, S.A, { code: c, page: 'about', kind: 'text', heading: 'Hi', body: 'We sell things.' })).status, 201);
  assert.equal((await post(O + '/web/look', cat, S.A, { code: c, theme: 'gold-premium' })).status, 409);
  assert.equal((await post(O + '/web/seo', cat, S.A, { code: c, seo_title: 'My Shop', seo_description: 'Local shop' })).status, 201);
  const pv = (await get(O + '/web/preview?code=' + c, cat, S.A)).json.item; assert.equal(pv.published, false); assert.equal(pv.pages.length, 2);
  assert.equal((await post(O + '/web/publish', own, S.A, { code: c })).status >= 400, true, 'no publish route exists');
  // versions: save, change, restore
  assert.equal((await post(O + '/web/versions', cat, S.A, { code: c, note: 'first' })).status, 201);
  await post(O + '/web/pages/remove', cat, S.A, { code: c, slug: 'about' });
  assert.equal((await get(O + '/web/preview?code=' + c, cat, S.A)).json.item.pages.length, 1);
  assert.equal((await post(O + '/web/versions/restore', cat, S.A, { code: c, number: 1 })).status, 201);
  assert.equal((await get(O + '/web/preview?code=' + c, cat, S.A)).json.item.pages.length, 2);
  assert.ok((await get(O + '/web/versions?code=' + c, cat, S.A)).json.rows.length >= 2, 'restore keeps a backup');
  assert.equal((await pool.query(`SELECT 1 FROM howdi_org.howdi_org_web_sites WHERE status <> 'draft'`)).rowCount, 0);
  // another organisation cannot see or edit it
  assert.equal((await get(O + '/web/preview?code=' + c, L.U.arjun, S.B)).status, 404);
  assert.equal((await post(O + '/web/pages', L.U.arjun, S.B, { code: c, slug: 'x', title: 'X' })).status, 404);
});
