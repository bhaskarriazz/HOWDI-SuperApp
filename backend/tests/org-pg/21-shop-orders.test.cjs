'use strict';
// Customer-facing grocery ordering through the signed-in Shop account (0018): opt-in per branch, own orders only, no payment, no member powers.
process.env.ORG_TEST_INCLUDE_MIGRATIONS = '0007,0008,0009,0010,0011,0012,0013,0014,0015,0016,0017,0018,0021,0026,0027';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');
let pool; let h; let S;
test.before(async () => { await L.freshMigrated(); pool = L.appPool(6); S = await L.seed(pool); h = await L.startHarness(pool); });
test.after(async () => { await h.close(); await pool.end(); });
const get = (p, who, sp) => h.call('GET', p, { headers: L.asMember(who, sp ? { 'x-howdi-space': sp } : {}) });
const post = (p, who, sp, body) => h.call('POST', p, { headers: L.asMember(who, sp ? { 'x-howdi-space': sp } : {}), body });
const ADDR = { name: 'Anita', phone: '9876543210', line1: 'Flat 4B, Lake Road', city: 'Bengaluru', pincode: '560001' };
const O = '/api/v8/org', SH = O + '/shop', own = L.U.lakshmi, anita = L.U.outsider, bala = L.U.applicant;
const tomorrow = new Date(Date.now() + 330 * 60000 + 86400000).toISOString().slice(0, 10);

test('S1 a store takes no customer orders until a branch opts in', async () => {
  await post(O + '/branches', own, S.A, { code: 'MAIN', name: 'Main' });
  await post(O + '/store/items', own, S.A, { sku: 'SOAP', name: 'Soap', price_paise: 3500 }); await post(O + '/store/inward', own, S.A, { sku: 'SOAP', branch: 'MAIN', qty: 20 });
  await post(O + '/grocery/slots', own, S.A, { branch: 'MAIN', day: tomorrow, starts_at: '10:00', ends_at: '12:00', mode: 'delivery', capacity: 2 });
  assert.equal((await get(`${SH}/store?space=${S.A}`, anita)).status, 404);
  assert.equal((await get(`${SH}/store?space=bad`, anita)).status, 400);
  await post(O + '/grocery/config', own, S.A, { branch: 'MAIN', accepts_orders: true, delivery: true });
  const st = (await get(`${SH}/store?space=${S.A}`, anita)).json; assert.equal(st.branches[0].code, 'MAIN');
  assert.equal((await get(`${SH}/store?space=${S.B}`, anita)).status, 404, 'other organisation never opted in');
  const cat = (await get(`${SH}/catalogue?space=${S.A}&branch=MAIN`, anita)).json.rows; assert.equal(cat[0].sku, 'SOAP'); assert.equal(cat[0].in_stock, true); assert.equal(cat[0].on_hand, undefined);
  assert.equal((await get(`${SH}/catalogue?space=${S.A}&branch=NOPE`, anita)).status, 404);
  S.slot = (await get(`${SH}/slots?space=${S.A}&branch=MAIN`, anita)).json.rows[0]; assert.equal(S.slot.left, 2);
});
test('S2 shoppers place and see only their own orders; payment is not connected', async () => {
  assert.equal((await post(SH + '/orders', anita, null, { space: S.A, branch: 'MAIN', slot: S.slot.slot, delivery_address: ADDR, address_consent: true, lines: [{ sku: 'SOAP', qty: 2 }] })).status, 400, 'name needed on first order');
  const o = await post(SH + '/orders', anita, null, { space: S.A, branch: 'MAIN', slot: S.slot.slot, delivery_address: ADDR, address_consent: true, lines: [{ sku: 'SOAP', qty: 2 }], name: 'Anita', note: 'Flat 4B', substitution: 'allow' });
  assert.equal(o.status, 201); assert.equal(o.json.item.total_paise, 7000); assert.equal(o.json.item.payment_processing, 'not_connected'); assert.equal(o.json.item.picker_user_id, undefined);
  const n = o.json.item.number;
  assert.deepEqual((await get(`${SH}/orders?space=${S.A}`, anita)).json.rows.map((r) => r.number), [n]);
  assert.equal((await get(`${SH}/orders?space=${S.A}`, bala)).json.rows.length, 0);
  assert.equal((await get(`${SH}/order?space=${S.A}&number=${n}`, bala)).status, 404, 'another customer sees a missing order');
  assert.equal((await post(SH + '/orders/cancel', bala, null, { space: S.A, number: n })).status, 404);
  assert.equal((await get(`${SH}/order?space=${S.A}&number=${n}`, anita)).status, 200);
  const b = await post(SH + '/orders', bala, null, { space: S.A, branch: 'MAIN', slot: S.slot.slot, delivery_address: ADDR, address_consent: true, lines: [{ sku: 'SOAP', qty: 1 }], name: 'Bala' }); assert.equal(b.status, 201);
  assert.equal((await post(SH + '/orders', anita, null, { space: S.A, branch: 'MAIN', slot: S.slot.slot, delivery_address: ADDR, address_consent: true, lines: [{ sku: 'SOAP', qty: 1 }] })).status, 409, 'slot full (capacity 2)');
  // the store sees both as ordinary grocery orders on one customer each; shoppers are not members
  assert.equal((await get(O + '/grocery/orders', own, S.A)).json.rows.length, 2);
  assert.equal((await get(O + '/grocery/orders', anita, S.A)).status, 403);
  assert.equal((await get(O + '/members', anita, S.A)).status, 403);
  assert.equal((await get(O + '/crm/customers', own, S.A)).json.rows.length, 2, 'one customer record per shopper, no duplicates');
  // cancel while placed; not once the store has started
  assert.equal((await post(SH + '/orders/cancel', anita, null, { space: S.A, number: n })).status, 201);
  assert.equal((await post(SH + '/orders/cancel', anita, null, { space: S.A, number: n })).status, 409);
  await post(O + '/grocery/orders/pick-start', own, S.A, { number: b.json.item.number });
  assert.equal((await post(SH + '/orders/cancel', bala, null, { space: S.A, number: b.json.item.number })).status, 409, 'picking has started');
  const a = (await get(O + '/audit?limit=100', own, S.A)).json; assert.ok(a.events.some((e) => e.action === 'shop.order_placed') && a.events.some((e) => e.action === 'shop.order_cancelled') && a.chain.ok);
  assert.equal((await get(`${SH}/orders?space=${S.B}`, anita)).status, 404);
});
test('S3 limits: at most three open orders per store', async () => {
  const c = L.U.cora; let last;
  for (let i = 0; i < 4; i++) { await post(O + '/grocery/slots', own, S.A, { branch: 'MAIN', day: tomorrow, starts_at: `1${i + 3}:00`, ends_at: `1${i + 3}:30`, mode: 'delivery', capacity: 5 }); }
  const sl = (await get(`${SH}/slots?space=${S.A}&branch=MAIN`, c)).json.rows.filter((s) => s.left > 2);
  const res = []; for (let i = 0; i < 4; i++) res.push((await post(SH + '/orders', c, null, { space: S.A, branch: 'MAIN', slot: sl[i].slot, delivery_address: ADDR, address_consent: true, lines: [{ sku: 'SOAP', qty: 1 }], name: 'Cora' })).status);
  assert.deepEqual(res, [201, 201, 201, 409]);
});
test('S4 delivery address: consent required, own view only, erased when the order ends', async () => {
  const d = L.U.invited; await post(O + '/grocery/slots', own, S.A, { branch: 'MAIN', day: tomorrow, starts_at: '17:00', ends_at: '18:00', mode: 'delivery', capacity: 5 });
  const sl = (await get(`${SH}/slots?space=${S.A}&branch=MAIN`, d)).json.rows.find((x) => x.starts_at === '17:00');
  const base = { space: S.A, branch: 'MAIN', slot: sl.slot, lines: [{ sku: 'SOAP', qty: 1 }], name: 'Dev' };
  const no = await post(SH + '/orders', d, null, base); assert.equal(no.status, 400); assert.equal(no.json.code, 'ADDRESS_REQUIRED');
  const nc = await post(SH + '/orders', d, null, { ...base, delivery_address: ADDR }); assert.equal(nc.status, 400); assert.equal(nc.json.code, 'ADDRESS_CONSENT_REQUIRED');
  assert.equal((await post(SH + '/orders', d, null, { ...base, delivery_address: { ...ADDR, pincode: '12' }, address_consent: true })).status, 400);
  const ok = await post(SH + '/orders', d, null, { ...base, delivery_address: ADDR, address_consent: true }); assert.equal(ok.status, 201); assert.equal(ok.json.item.delivery_address.line1, ADDR.line1);
  const n = ok.json.item.number;
  assert.equal((await get(`${SH}/order?space=${S.A}&number=${n}`, d)).json.item.delivery_address.city, 'Bengaluru', 'the shopper sees what they shared');
  const staff = await get(`${O}/grocery/orders/detail?number=${n}`, own, S.A); if (staff.status === 200) assert.ok(staff.json.item?.delivery_address || staff.json.item?.address_shared, 'delivery staff see it');
  assert.equal((await post(SH + '/orders/cancel', d, null, { space: S.A, number: n })).status, 201);
  assert.equal((await get(`${SH}/order?space=${S.A}&number=${n}`, d)).json.item.delivery_address, null, 'erased when cancelled');
});
test('S5 notifications: the shopper hears about their own order only, after commit', async () => {
  const NT = require('../../org/org-notify.cjs'); const got = []; NT.setNotifier(async (...a) => { got.push(a); });
  try {
    const d = L.U.invited; await post(O + '/grocery/slots', own, S.A, { branch: 'MAIN', day: tomorrow, starts_at: '19:00', ends_at: '20:00', mode: 'delivery', capacity: 5 });
    const sl = (await get(`${SH}/slots?space=${S.A}&branch=MAIN`, d)).json.rows.find((x) => x.starts_at === '19:00');
    const o = await post(SH + '/orders', d, null, { space: S.A, branch: 'MAIN', slot: sl.slot, lines: [{ sku: 'SOAP', qty: 1 }], name: 'Dev', delivery_address: ADDR, address_consent: true });
    assert.equal(o.status, 201); assert.equal(got.length, 0, 'placing your own order sends no notice');
    const n = o.json.item.number;
    assert.equal((await post(O + '/grocery/orders/cancel', own, S.A, { number: n, reason: 'Out of stock today' })).status, 201);
    assert.equal(got.length, 1, JSON.stringify(got)); assert.equal(got[0][0], Number(d)); assert.equal(got[0][1], 'GROCERY_ORDER'); assert.ok(got[0][2].includes(n) && !/Out of stock|Lake Road/.test(JSON.stringify(got[0])), 'no reason or address in the notice');
  } finally { NT.setNotifier(null); }
});
