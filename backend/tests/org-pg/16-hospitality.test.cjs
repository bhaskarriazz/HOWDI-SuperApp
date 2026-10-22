'use strict';
// Hospitality (migration 0012): no double-booking (sequential and concurrent), valid transitions, check-in/out -> room bill record, restaurant orders and kitchen workflow, isolation.
process.env.ORG_TEST_INCLUDE_MIGRATIONS = '0007,0008,0009,0010,0011,0012,0022,0026,0027';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');
const T = require('../../org/org-tenants.cjs');
const { createOrgDb } = require('../../org/org-db.cjs');
let pool; let h; let S;
test.before(async () => {
  await L.freshMigrated(); pool = L.appPool(8); S = await L.seed(pool); const db = createOrgDb(pool); const cx = await T.resolveSpace(db, L.U.lakshmi, S.A);
  await T.addMembership(db, cx, { userId: L.U.outsider, role: 'kitchen' }); await T.setMembershipStatus(db, cx, { userId: L.U.outsider, role: 'kitchen', to: 'active' });
  h = await L.startHarness(pool);
});
test.after(async () => { await h.close(); await pool.end(); });
const get = (p, who, sp) => h.call('GET', p, { headers: L.asMember(who, { 'x-howdi-space': sp }) });
const post = (p, who, sp, body) => h.call('POST', p, { headers: L.asMember(who, { 'x-howdi-space': sp }), body });
const O = '/api/v8/org', H = O + '/hospitality', own = L.U.lakshmi, chef = L.U.outsider;
const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const plus = (n) => new Date(Date.now() + 330 * 60000 + n * 86400000).toISOString().slice(0, 10);

test('H1 setup is switched on per branch; roles gate it', async () => {
  await post(O + '/branches', own, S.A, { code: 'INN', name: 'Inn' });
  assert.equal((await post(H + '/room-types', own, S.A, { branch: 'INN', code: 'DLX', name: 'Deluxe', capacity: 2, rate_paise: 300000 })).status, 409, 'hotel not enabled');
  assert.equal((await post(H + '/settings', chef, S.A, { branch: 'INN', hotel: true })).status, 403);
  assert.equal((await post(H + '/settings', own, S.A, { branch: 'INN', hotel: true, restaurant: true })).status, 201);
  assert.equal((await post(H + '/room-types', own, S.A, { branch: 'INN', code: 'dlx', name: 'Deluxe', capacity: 2, rate_paise: 300000 })).status, 201);
  for (const n of ['101', '102']) assert.equal((await post(H + '/rooms', own, S.A, { branch: 'INN', type: 'DLX', number: n })).status, 201);
  assert.equal((await post(H + '/rooms', own, S.A, { branch: 'INN', type: 'DLX', number: '101' })).status, 409);
  await post(O + '/crm/customers', own, S.A, { name: 'Guest One', phone: '9222222222' }); await post(O + '/crm/customers', own, S.A, { name: 'Guest Two', phone: '9333333333' });
});
test('H2 availability and double-booking protection', async () => {
  const q = `${H}/availability?branch=INN&from=${plus(1)}&to=${plus(3)}`;
  assert.equal((await get(q, own, S.A)).json.rows[0].free, 2);
  const b = (g, a, z) => post(H + '/reservations', own, S.A, { branch: 'INN', type: 'DLX', guest: g, from: a, to: z, guests: 2 });
  assert.equal((await b('C1', plus(1), plus(3))).status, 201); assert.equal((await b('C2', plus(2), plus(4))).status, 201);
  assert.equal((await b('C1', plus(2), plus(3))).status, 409, 'both rooms busy on that night');
  assert.equal((await b('C1', plus(3), plus(5))).status, 201, 'checkout day is free for the next guest');
  assert.equal((await post(H + '/reservations', own, S.A, { branch: 'INN', type: 'DLX', guest: 'C1', from: plus(10), to: plus(11), guests: 5 })).status, 409, 'over capacity');
  assert.equal((await post(H + '/reservations', own, S.A, { branch: 'INN', type: 'DLX', guest: 'C1', from: '2000-01-01', to: '2000-01-02' })).status, 400);
  // concurrent attempts for the last free room: exactly one wins
  const rs = await Promise.all([1, 2, 3, 4].map(() => b('C2', plus(20), plus(22)).then((r) => r.status))); // two rooms -> two win
  assert.deepEqual(rs.slice().sort(), [201, 201, 409, 409]);
  assert.equal((await get(`${H}/availability?branch=INN&from=${plus(20)}&to=${plus(22)}`, own, S.A)).json.rows[0].free, 0);
});
test('H3 check-in/out, bill record, cancellation rules, guest history', async () => {
  const mk = await post(H + '/reservations', own, S.A, { branch: 'INN', type: 'DLX', guest: 'C1', from: today, to: plus(2) }); // may be 409 if rooms taken today? none are
  assert.equal(mk.status, 201); const n = mk.json.item.code;
  assert.equal((await post(H + '/reservations/check-out', own, S.A, { number: n })).status, 409, 'not in house');
  assert.equal((await post(H + '/reservations/check-in', own, S.A, { number: n })).json.item.status, 'checked_in');
  assert.equal((await post(H + '/reservations/cancel', own, S.A, { number: n })).status, 409);
  assert.equal((await post(H + '/rooms/status', own, S.A, { branch: 'INN', number: mk.json.item.room, status: 'out_of_service' })).status, 409, 'occupied');
  const out = await post(H + '/reservations/check-out', own, S.A, { number: n }); assert.equal(out.json.item.status, 'checked_out'); const bc = out.json.item.bill;
  const bill = (await get(`${H}/bill?code=${bc}`, own, S.A)).json.item; assert.equal(bill.total_paise, 600000); assert.equal(bill.payment_processing, 'not_connected');
  await post(H + '/bills/charge', own, S.A, { code: bc, description: 'Laundry', unit_paise: 15000 });
  assert.equal((await post(H + '/bills/finalise', chef, S.A, { code: bc })).status, 403);
  assert.equal((await post(H + '/bills/finalise', own, S.A, { code: bc })).json.item.total_paise, 615000);
  assert.equal((await post(H + '/bills/charge', own, S.A, { code: bc, description: 'More', unit_paise: 1 })).status, 409, 'final bill is frozen');
  assert.equal((await post(H + '/bills/room', own, S.A, { number: n })).status, 409, 'already billed');
  assert.equal((await post(H + '/bills/void', own, S.A, { code: bc, reason: 'wrong guest' })).json.item.status, 'void');
  assert.equal((await post(H + '/bills/room', own, S.A, { number: n })).status, 201, 'can re-bill after void');
  assert.ok((await get(`${H}/guest-history?guest=C1`, own, S.A)).json.item.stays.length >= 3);
  const future = (await get(`${H}/reservations?status=booked`, own, S.A)).json.rows[0].code;
  assert.equal((await post(H + '/reservations/check-in', own, S.A, { number: future })).status, 409, 'not arrival day');
  assert.equal((await post(H + '/reservations/cancel', own, S.A, { number: future })).status, 201);
});
test('H4 restaurant: menu, tables, no double-booked table, orders, kitchen workflow, bill', async () => {
  assert.equal((await post(H + '/menu', own, S.A, { branch: 'INN', code: 'DOSA', name: 'Masala dosa', price_paise: 9000 })).status, 201);
  await post(H + '/menu', own, S.A, { branch: 'INN', code: 'TEA', name: 'Tea', price_paise: 2000 });
  assert.equal((await post(H + '/tables', own, S.A, { branch: 'INN', code: 'T1', seats: 4 })).status, 201);
  const at = (mins) => new Date(Date.now() + mins * 60000).toISOString();
  const bk = (m, party = 2) => post(H + '/table-bookings', own, S.A, { branch: 'INN', table: 'T1', party, starts_at: at(m), minutes: 60, guest: 'C1' });
  assert.equal((await bk(120)).status, 201); assert.equal((await bk(150)).status, 409, 'overlap'); assert.equal((await bk(181)).status, 201, 'back to back is fine');
  assert.equal((await bk(600, 9)).status, 409, 'over seats'); assert.equal((await bk(-600)).status, 400);
  const rs = await Promise.all([1, 2, 3].map(() => bk(1000).then((r) => r.status))); assert.deepEqual(rs.slice().sort(), [201, 409, 409]);
  const tb = (await get(`${H}/table-bookings`, own, S.A)); assert.equal(tb.status, 200);
  const first = (await post(H + '/table-bookings', own, S.A, { branch: 'INN', table: 'T1', party: 2, starts_at: at(5), minutes: 30 })).json.item.code;
  assert.equal((await post(H + '/table-bookings/seat', own, S.A, { number: first })).json.item.status, 'seated');
  assert.equal((await post(H + '/table-bookings/complete', own, S.A, { number: first })).json.item.status, 'completed');
  assert.equal((await post(H + '/orders', own, S.A, { branch: 'INN', kind: 'dine_in', table: 'T1', lines: [{ code: 'dosa', qty: 2 }, { code: 'TEA', qty: 1 }] })).json.item.total_paise, 20000);
  const o = (await post(H + '/orders', own, S.A, { branch: 'INN', kind: 'takeaway', pickup_name: 'Ravi', lines: [{ code: 'DOSA', qty: 1 }] })).json.item.code;
  assert.equal((await post(H + '/orders', own, S.A, { branch: 'INN', kind: 'takeaway', lines: [{ code: 'DOSA', qty: 1 }] })).status, 400, 'needs a name');
  await post(H + '/menu/availability', chef, S.A, { branch: 'INN', code: 'TEA', available: false });
  assert.equal((await post(H + '/orders', own, S.A, { branch: 'INN', kind: 'takeaway', pickup_name: 'X', lines: [{ code: 'TEA', qty: 1 }] })).status, 409, 'item off the menu');
  assert.equal((await post(H + '/orders/ready', chef, S.A, { number: o })).status, 409, 'must start first');
  assert.equal((await post(H + '/orders/start', own, S.A, { number: o })).status, 201, 'manager holds kitchen rights');
  assert.equal((await post(H + '/orders/cancel', own, S.A, { number: o, reason: 'oops' })).status, 409, 'already cooking');
  assert.equal((await post(H + '/orders/ready', chef, S.A, { number: o })).status, 201);
  assert.equal((await post(H + '/orders/serve', chef, S.A, { number: o })).status, 409, 'takeaway is collected, not served');
  assert.equal((await post(H + '/orders/collect', chef, S.A, { number: o })).status, 403, 'kitchen cannot hand over');
  assert.equal((await post(H + '/orders/collect', own, S.A, { number: o })).json.item.status, 'collected');
  const b = await post(H + '/bills/order', own, S.A, { number: o }); assert.equal(b.status, 201); assert.equal(b.json.item.total_paise, 9000); assert.equal((await post(H + '/bills/order', own, S.A, { number: o })).status, 409);
  const d = (await get(H + '/dashboard', own, S.A)).json.item; assert.equal(d.rooms.total, 2); assert.ok(d.open_bills >= 1);
  assert.equal((await get(H + '/dashboard', own, S.B)).status, 403);
  const a = await get(O + '/audit?limit=80', own, S.A); assert.ok(a.json.events.some((e) => e.action === 'hot.checked_out') && a.json.chain.ok);
});
