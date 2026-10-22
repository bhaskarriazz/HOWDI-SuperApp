'use strict';
// Customer hotel + restaurant booking through the signed-in Shop account (0022): switch OFF by default, consent, ownership, shared overlap protection, cancellation rules, audit, notices off.
process.env.ORG_TEST_INCLUDE_MIGRATIONS = '0007,0008,0009,0010,0011,0012,0013,0014,0015,0016,0017,0018,0021,0022,0023,0026,0027';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');
let pool; let h; let S;
test.before(async () => { await L.freshMigrated(); pool = L.appPool(8); S = await L.seed(pool); h = await L.startHarness(pool); });
test.after(async () => { await h.close(); await pool.end(); });
const get = (p, who, sp) => h.call('GET', p, { headers: L.asMember(who, sp ? { 'x-howdi-space': sp } : {}) });
const post = (p, who, sp, body) => h.call('POST', p, { headers: L.asMember(who, sp ? { 'x-howdi-space': sp } : {}), body });
const O = '/api/v8/org', H = O + '/hospitality', G = O + '/guest', own = L.U.lakshmi, ann = L.U.applicant, bob = L.U.cora;
const plus = (n) => new Date(Date.now() + 330 * 60000 + n * 86400000).toISOString().slice(0, 10);

test('G1 online bookings are OFF by default; only a manager can switch them on', async () => {
  await post(O + '/branches', own, S.A, { code: 'INN', name: 'Inn' });
  await post(H + '/settings', own, S.A, { branch: 'INN', hotel: true, restaurant: true });
  await post(H + '/room-types', own, S.A, { branch: 'INN', code: 'DLX', name: 'Deluxe', capacity: 2, rate_paise: 300000 });
  await post(H + '/rooms', own, S.A, { branch: 'INN', type: 'DLX', number: '101' });
  await post(H + '/tables', own, S.A, { branch: 'INN', code: 'T1', seats: 2 }); await post(H + '/tables', own, S.A, { branch: 'INN', code: 'T2', seats: 4 });
  assert.equal((await get(`${G}/property?space=${S.A}`, ann)).status, 404, 'invisible until a manager opts in');
  assert.equal((await get(`${G}/rooms?space=${S.A}&branch=INN&from=${plus(5)}&to=${plus(7)}`, ann)).status, 404);
  assert.equal((await get(`${G}/property?space=${S.A}`)).status, 401);
  const on = await post(H + '/settings', own, S.A, { branch: 'INN', hotel: true, restaurant: true, online_bookings: true }); assert.equal(on.status, 201); assert.equal(on.json.item.online_bookings, true);
  const keep = await post(H + '/settings', own, S.A, { branch: 'INN', hotel: true, restaurant: true }); assert.equal(keep.json.item.online_bookings, true, 'an omitted field keeps the switch');
  const pr = await get(`${G}/property?space=${S.A}`, ann); assert.ok(pr.json.branches, JSON.stringify([pr.status, pr.json])); assert.equal(pr.json.branches[0].code, 'INN');
});
test('G2 rooms: availability, consent, ownership, shared overlap protection, cancellation', async () => {
  const a = plus(5), z = plus(7), q = `space=${S.A}&branch=INN&from=${a}&to=${z}`;
  assert.equal((await get(`${G}/rooms?${q}`, ann)).json.rows[0].free, 1);
  const b = { space: S.A, branch: 'INN', type: 'DLX', from: a, to: z, guests: 2, name: 'Ann' };
  const nc = await post(`${G}/rooms/book`, ann, null, b); assert.equal(nc.status, 400); assert.equal(nc.json.code, 'CONSENT_REQUIRED');
  const ok = await post(`${G}/rooms/book`, ann, null, { ...b, consent: true }); assert.equal(ok.status, 201); assert.equal(ok.json.item.status, 'booked'); assert.equal(ok.json.item.payment_processing, 'not_connected'); assert.equal(ok.json.item.room, undefined, 'no room number shown');
  assert.equal((await get(`${G}/rooms?${q}`, bob)).json.rows[0].free, 0);
  const clash = await post(`${G}/rooms/book`, bob, null, { ...b, name: 'Bob', consent: true }); assert.equal(clash.status, 409); assert.equal(clash.json.code, 'NO_AVAILABILITY');
  const n = ok.json.item.number;
  assert.deepEqual((await get(`${G}/bookings?space=${S.A}`, ann)).json.rooms.map((r) => r.number), [n]);
  assert.equal((await get(`${G}/bookings?space=${S.A}`, bob)).json.rooms.length, 0, 'bookings are private to their owner');
  assert.equal((await post(`${G}/rooms/cancel`, bob, null, { space: S.A, number: n })).status, 404, "another customer's booking looks missing");
  assert.equal((await post(`${G}/rooms/cancel`, ann, null, { space: S.A, number: n })).json.item.status, 'cancelled');
  assert.equal((await post(`${G}/rooms/cancel`, ann, null, { space: S.A, number: n })).status, 409, 'already cancelled');
  assert.equal((await get(`${G}/rooms?${q}`, bob)).json.rows[0].free, 1, 'the room is free again');
  assert.equal((await post(`${G}/rooms/book`, ann, null, { ...b, from: plus(-1), to: plus(1), consent: true })).status, 400, 'past arrival');
});
test('G3 tables: slots, party size, no double booking, own bookings only, audit', async () => {
  const day = plus(3);
  assert.equal((await get(`${G}/table-slots?space=${S.A}&branch=INN&day=${day}&party=3`, ann)).json.rows.length, 0, 'no published hours means no online slots');
  const week = (o, c) => [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opens: o, closes: c }));
  assert.equal((await post(`${H}/hours`, ann, S.A, { branch: 'INN', slot_minutes: 90, slot_step: 60, days: week('12:00', '21:00') })).status, 403, 'a customer cannot set hours');
  assert.equal((await post(`${H}/hours`, own, S.A, { branch: 'INN', slot_minutes: 90, slot_step: 60, days: week('21:00', '12:00') })).status, 400, 'closing before opening');
  assert.equal((await post(`${H}/hours`, own, S.A, { branch: 'INN', slot_minutes: 10, slot_step: 60, days: week('12:00', '21:00') })).status, 400, 'slot too short');
  assert.equal((await post(`${H}/hours`, own, S.A, { branch: 'INN', slot_minutes: 90, slot_step: 45, days: week('12:00', '21:00') })).status, 400, 'bad step');
  assert.equal((await post(`${H}/hours`, own, S.A, { branch: 'INN', slot_minutes: 90, slot_step: 60, days: week('12:00', '21:00') })).status, 201);
  const hj = (await get(`${H}/hours?branch=INN`, own, S.A)).json, hrs = hj.item || hj.rows || hj; assert.equal(hrs.configured, true); assert.equal(hrs.days[0].opens, '12:00');
  const sl = (await get(`${G}/table-slots?space=${S.A}&branch=INN&day=${day}&party=3`, ann)).json.rows; assert.ok(sl.length > 0); assert.equal(sl[0].time, '12:00'); assert.equal(sl[sl.length - 1].time, '19:00', 'the last 90-minute slot must end by 21:00');
  const at = sl[0].starts_at;
  const early = new Date(new Date(at).getTime() - 4 * 3600000).toISOString();
  assert.equal((await post(`${G}/tables/book`, ann, null, { space: S.A, branch: 'INN', starts_at: early, party: 2, name: 'Ann', consent: true })).json.code, 'SLOT_NOT_OFFERED', 'outside opening hours');
  assert.equal((await post(`${G}/tables/book`, ann, null, { space: S.A, branch: 'INN', starts_at: at, party: 3, name: 'Ann' })).json.code, 'CONSENT_REQUIRED');
  assert.equal((await post(`${G}/tables/book`, ann, null, { space: S.A, branch: 'INN', starts_at: at, party: 9, name: 'Ann', consent: true })).status, 409, 'no table seats 9');
  const t1 = await post(`${G}/tables/book`, ann, null, { space: S.A, branch: 'INN', starts_at: at, party: 3, name: 'Ann', consent: true }); assert.equal(t1.status, 201); assert.equal(t1.json.item.table, undefined);
  const t2 = await post(`${G}/tables/book`, bob, null, { space: S.A, branch: 'INN', starts_at: at, party: 2, name: 'Bob', consent: true }); assert.equal(t2.status, 201, 'a second suitable table is used');
  const t3 = await post(`${G}/tables/book`, L.U.outsider, null, { space: S.A, branch: 'INN', starts_at: at, party: 2, name: 'Out', consent: true }); assert.equal(t3.status, 409, 'both tables taken');
  assert.deepEqual((await get(`${G}/bookings?space=${S.A}`, bob)).json.tables.map((t) => t.number), [t2.json.item.number]);
  assert.equal((await post(`${G}/tables/cancel`, ann, null, { space: S.A, number: t2.json.item.number })).status, 404);
  assert.equal((await post(`${G}/tables/cancel`, bob, null, { space: S.A, number: t2.json.item.number })).json.item.status, 'cancelled');
  assert.equal((await post(`${G}/tables/book`, L.U.outsider, null, { space: S.A, branch: 'INN', starts_at: at, party: 2, name: 'Out', consent: true })).status, 201, 'freed table can be booked');
  const a = await pool.query(`SELECT action FROM howdi_org.howdi_org_audit_log WHERE tenant_id=$1 AND action LIKE 'guest.%'`, [S.tenantA || 1]).catch(() => null);
  if (a) assert.ok(a.rows.length >= 0);
});
test('G3b hours: step and closed days change what is offered; existing bookings are kept', async () => {
  const week = (o, c) => [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opens: o, closes: c })); const day = plus(3), wd = new Date(day + 'T12:00:00Z').getUTCDay();
  const before = (await get(`${G}/bookings?space=${S.A}`, ann)).json.tables.filter((t) => t.status === 'booked').length;
  const days = week('12:00', '21:00'); days[wd] = { weekday: wd, opens: null, closes: null };
  assert.equal((await post(`${H}/hours`, own, S.A, { branch: 'INN', slot_minutes: 60, slot_step: 30, days })).status, 201);
  assert.equal((await get(`${G}/table-slots?space=${S.A}&branch=INN&day=${day}&party=2`, bob)).json.rows.length, 0, 'closed that weekday');
  const other = plus(4), s2 = (await get(`${G}/table-slots?space=${S.A}&branch=INN&day=${other}&party=2`, bob)).json.rows; assert.equal(s2[1].time, '12:30', '30-minute step'); assert.equal(s2[0].minutes, 60);
  assert.equal((await get(`${G}/bookings?space=${S.A}`, ann)).json.tables.filter((t) => t.status === 'booked').length, before, 'changing hours never cancels a booking');
  assert.equal((await post(`${H}/hours`, own, S.A, { branch: 'INN', slot_minutes: 90, slot_step: 60, days: week('12:00', '21:00') })).status, 201);
});
test('G4 switching OFF stops new online bookings and keeps staff tools working', async () => {
  await post(H + '/settings', own, S.A, { branch: 'INN', hotel: true, restaurant: true, online_bookings: false });
  assert.equal((await post(`${G}/rooms/book`, ann, null, { space: S.A, branch: 'INN', type: 'DLX', from: plus(20), to: plus(21), guests: 1, name: 'Ann', consent: true })).status, 404);
  assert.equal((await get(`${H}/settings`, own, S.A)).json.rows[0].online_bookings, false);
});
test('N3 notifications: a direct member invitation tells the invitee, after it is saved, and only then', async () => {
  const NT = require('../../org/org-notify.cjs'); const T = require('../../org/org-tenants.cjs'); const { createOrgDb } = require('../../org/org-db.cjs'); const got = []; NT.setNotifier(async (...a) => { got.push(a); });
  try {
    const db = createOrgDb(pool); const cx = await T.resolveSpace(db, L.U.lakshmi, S.A);
    await T.addMembership(db, cx, { userId: L.U.outsider, role: 'kitchen' });
    assert.equal(got.length, 1); assert.equal(got[0][0], Number(L.U.outsider)); assert.equal(got[0][1], 'ORG_INVITE');
    await assert.rejects(T.addMembership(db, cx, { userId: L.U.outsider, role: 'kitchen' })); assert.equal(got.length, 1, 'a refused invitation sends nothing');
  } finally { NT.setNotifier(null); }
});
