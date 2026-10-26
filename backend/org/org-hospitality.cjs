'use strict';
// Organisation OS — Hospitality (migration 0012): hotel rooms and reservations, check-in/out, guest history, restaurant menu, tables and table bookings,
// dine-in and takeaway orders with a kitchen workflow, and hotel / restaurant bill RECORDS. A property is a branch; a guest is a CRM customer.
// Double-booking is prevented by locking the room / table row and re-checking overlaps inside the transaction. No payment, refund, settlement or external
// booking channel exists here: bills are records that staff finalise or void.
const { OrgError } = require('./org-db.cjs');
const { appendAudit } = require('./org-audit.cjs');
const { istDay } = require('./org-hr.cjs');
const { _internal: S } = require('./org-store.cjs');

const need = (ctx, ...caps) => { if (!caps.some((c) => ctx.can(c))) throw new OrgError(403, 'NOT_ALLOWED', 'Your role cannot do this.'); };
const text = (v, f, min, max) => { const t = typeof v === 'string' ? v.trim() : ''; if (t.length < min || t.length > max) throw new OrgError(400, 'INVALID_INPUT', `Check ${f}.`); return t; };
const whole = (v, f, min, max) => { const n = typeof v === 'number' ? v : (typeof v === 'string' && /^-?\d+$/.test(v.trim()) ? Number(v) : NaN); if (!Number.isInteger(n) || n < min || n > max) throw new OrgError(400, 'INVALID_INPUT', `Check ${f}.`); return n; };
const code = (v, f, re = /^[A-Z0-9_-]{1,16}$/) => { const t = String(v == null ? '' : v).trim().toUpperCase(); if (!re.test(t)) throw new OrgError(400, 'INVALID_INPUT', `Check ${f}.`); return t; };
const day = (v, f) => { if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v + 'T00:00:00Z'))) throw new OrgError(400, 'INVALID_INPUT', `Check ${f}.`); return v; };
const audit = (q, ctx, action, type, ref, detail) => appendAudit(q, { tenantId: ctx.tenantId, actorKind: 'member', actorUserId: ctx.userId, action, subjectType: type, subjectRef: String(ref), detail: detail || {} });
const NOPAY = { payment_processing: 'not_connected' };
const T = 'howdi_org.howdi_org_';
const setCode = async (q, ctx, table, id, prefix) => { const c = prefix + id; await q.query(`UPDATE ${T}${table} SET code = $3 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, id, c]); return c; };

async function propertyOf(q, ctx, c, kind) {
  const b = await S.branchByCode(q, ctx, c);
  const s = (await q.query(`SELECT hotel, restaurant FROM ${T}hot_settings WHERE tenant_id = $1 AND branch_id = $2`, [ctx.tenantId, b.id])).rows[0];
  if (kind && !(s && s[kind])) throw new OrgError(409, 'NOT_ENABLED', `${kind === 'hotel' ? 'Hotel' : 'Restaurant'} operations are not switched on for this branch.`);
  return b;
}
const customerOf = async (q, ctx, c) => { const r = (await q.query(`SELECT id, code, name FROM ${T}crm_customers WHERE tenant_id = $1 AND code = $2`, [ctx.tenantId, code(c, 'the guest code')])).rows[0]; if (!r) throw new OrgError(404, 'NOT_FOUND', 'There is no guest with that code. Add them in Sales first.'); return r; };

// ---------------------------------------------------------------- setup
async function listSettings(db, ctx) {
  need(ctx, 'hot.view');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT b.code AS branch, b.name, COALESCE(s.hotel,false) AS hotel, COALESCE(s.restaurant,false) AS restaurant, COALESCE(s.online_bookings,false) AS online_bookings FROM ${T}branches b LEFT JOIN ${T}hot_settings s ON s.branch_id = b.id WHERE b.tenant_id = $1 AND b.status = 'active' ORDER BY b.code`, [ctx.tenantId])).rows);
}
async function setSettings(db, ctx, input) {
  need(ctx, 'hot.manage');
  return db.asTenant(ctx, async (q) => {
    const b = await S.branchByCode(q, ctx, input.branch), h = input.hotel === true, r = input.restaurant === true;
    const prev = (await q.query(`SELECT online_bookings FROM ${T}hot_settings WHERE tenant_id = $1 AND branch_id = $2`, [ctx.tenantId, b.id])).rows[0];
    const ob = input.online_bookings === undefined ? Boolean(prev && prev.online_bookings) : input.online_bookings === true; // OFF unless a manager turns it on; an omitted field keeps the current value
    await q.query(`INSERT INTO ${T}hot_settings (tenant_id, branch_id, hotel, restaurant, online_bookings) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (tenant_id, branch_id) DO UPDATE SET hotel = EXCLUDED.hotel, restaurant = EXCLUDED.restaurant, online_bookings = EXCLUDED.online_bookings`, [ctx.tenantId, b.id, h, r, ob]);
    await audit(q, ctx, 'hot.settings_set', 'branch', b.code, { hotel: h, restaurant: r, online_bookings: ob }); return { branch: b.code, hotel: h, restaurant: r, online_bookings: ob };
  });
}
async function createRoomType(db, ctx, input) {
  need(ctx, 'hot.manage');
  const cd = code(input.code, 'the code'), name = text(input.name, 'the name', 1, 60), cap = whole(input.capacity, 'the capacity', 1, 20), rate = whole(input.rate_paise, 'the nightly rate', 0, 100000000);
  return db.asTenant(ctx, async (q) => {
    const b = await propertyOf(q, ctx, input.branch, 'hotel');
    const r = await q.query(`INSERT INTO ${T}hot_room_types (tenant_id, branch_id, code, name, capacity, rate_paise) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING code`, [ctx.tenantId, b.id, cd, name, cap, rate]);
    if (!r.rows[0]) throw new OrgError(409, 'ALREADY_EXISTS', `Room type ${cd} already exists here.`);
    await audit(q, ctx, 'hot.room_type_created', 'branch', b.code, { code: cd }); return { branch: b.code, code: cd, name, capacity: cap, rate_paise: rate };
  });
}
async function listRoomTypes(db, ctx, input) {
  need(ctx, 'hot.view');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT b.code AS branch, t.code, t.name, t.capacity, t.rate_paise, (SELECT count(*)::int FROM ${T}hot_rooms r WHERE r.room_type_id = t.id) AS rooms
    FROM ${T}hot_room_types t JOIN ${T}branches b ON b.id = t.branch_id WHERE t.tenant_id = $1 AND ($2::text IS NULL OR b.code = $2) ORDER BY b.code, t.code`, [ctx.tenantId, input && input.branch ? code(input.branch, 'the branch') : null])).rows);
}
async function createRoom(db, ctx, input) {
  need(ctx, 'hot.manage');
  const no = code(input.number, 'the room number', /^[A-Z0-9-]{1,10}$/);
  return db.asTenant(ctx, async (q) => {
    const b = await propertyOf(q, ctx, input.branch, 'hotel');
    const t = (await q.query(`SELECT id FROM ${T}hot_room_types WHERE tenant_id = $1 AND branch_id = $2 AND code = $3`, [ctx.tenantId, b.id, code(input.type, 'the room type')])).rows[0]; if (!t) throw new OrgError(404, 'NOT_FOUND', 'There is no such room type here.');
    const r = await q.query(`INSERT INTO ${T}hot_rooms (tenant_id, branch_id, room_type_id, number) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING number`, [ctx.tenantId, b.id, t.id, no]);
    if (!r.rows[0]) throw new OrgError(409, 'ALREADY_EXISTS', `Room ${no} already exists here.`);
    await audit(q, ctx, 'hot.room_created', 'branch', b.code, { number: no }); return { branch: b.code, number: no, type: String(input.type).toUpperCase() };
  });
}
async function listRooms(db, ctx, input) {
  need(ctx, 'hot.view');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT b.code AS branch, r.number, t.code AS type, r.status,
      (SELECT x.code FROM ${T}hot_reservations x WHERE x.room_id = r.id AND x.status = 'checked_in' LIMIT 1) AS occupied_by_reservation
    FROM ${T}hot_rooms r JOIN ${T}branches b ON b.id = r.branch_id JOIN ${T}hot_room_types t ON t.id = r.room_type_id WHERE r.tenant_id = $1 AND ($2::text IS NULL OR b.code = $2) ORDER BY b.code, r.number`, [ctx.tenantId, input && input.branch ? code(input.branch, 'the branch') : null])).rows);
}
async function setRoomStatus(db, ctx, input) {
  need(ctx, 'hot.manage');
  const st = input.status === 'out_of_service' ? 'out_of_service' : input.status === 'active' ? 'active' : null; if (!st) throw new OrgError(400, 'INVALID_INPUT', 'Choose active or out_of_service.');
  return db.asTenant(ctx, async (q) => {
    const b = await S.branchByCode(q, ctx, input.branch);
    const r = (await q.query(`SELECT id FROM ${T}hot_rooms WHERE tenant_id = $1 AND branch_id = $2 AND number = $3 FOR UPDATE`, [ctx.tenantId, b.id, code(input.number, 'the room number', /^[A-Z0-9-]{1,10}$/)])).rows[0];
    if (!r) throw new OrgError(404, 'NOT_FOUND', 'There is no such room.');
    if (st === 'out_of_service' && (await q.query(`SELECT 1 FROM ${T}hot_reservations WHERE tenant_id = $1 AND room_id = $2 AND status IN ('booked','checked_in') AND check_out > $3::date LIMIT 1`, [ctx.tenantId, r.id, istDay()])).rows[0])
      throw new OrgError(409, 'ROOM_IN_USE', 'This room has current or upcoming reservations; move or cancel them first.');
    await q.query(`UPDATE ${T}hot_rooms SET status = $3 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, r.id, st]);
    await audit(q, ctx, 'hot.room_status', 'branch', b.code, { number: input.number, status: st }); return { number: String(input.number).toUpperCase(), status: st };
  });
}
// ---------------------------------------------------------------- availability and reservations
const FREE_ROOMS = `SELECT r.id, r.number FROM ${T}hot_rooms r WHERE r.tenant_id = $1 AND r.room_type_id = $2 AND r.status = 'active'
  AND NOT EXISTS (SELECT 1 FROM ${T}hot_reservations x WHERE x.room_id = r.id AND x.status IN ('booked','checked_in') AND x.check_in < $4::date AND x.check_out > $3::date)`;
function span(input) {
  const a = day(input.from, 'the arrival date'), z = day(input.to, 'the departure date');
  if (z <= a) throw new OrgError(400, 'INVALID_INPUT', 'Departure must be after arrival.'); if ((Date.parse(z) - Date.parse(a)) / 86400000 > 60) throw new OrgError(400, 'INVALID_INPUT', 'Stays are limited to 60 nights.');
  return [a, z];
}
async function availability(db, ctx, input) {
  need(ctx, 'hot.view');
  const [a, z] = span(input);
  return db.asTenant(ctx, async (q) => {
    const b = await propertyOf(q, ctx, input.branch, 'hotel'); const out = [];
    for (const t of (await q.query(`SELECT id, code, name, capacity, rate_paise FROM ${T}hot_room_types WHERE tenant_id = $1 AND branch_id = $2 ORDER BY code`, [ctx.tenantId, b.id])).rows) {
      const total = (await q.query(`SELECT count(*)::int n FROM ${T}hot_rooms WHERE room_type_id = $1 AND status = 'active'`, [t.id])).rows[0].n;
      const free = (await q.query(FREE_ROOMS, [ctx.tenantId, t.id, a, z])).rows.length;
      out.push({ type: t.code, name: t.name, capacity: t.capacity, rate_paise: t.rate_paise, rooms: total, free });
    }
    return out;
  });
}
async function resRow(q, ctx, number, lock) {
  const r = (await q.query(`SELECT * FROM ${T}hot_reservations WHERE tenant_id = $1 AND code = $2${lock ? ' FOR UPDATE' : ''}`, [ctx.tenantId, String(number || '').toUpperCase().slice(0, 16)])).rows[0];
  if (!r) throw new OrgError(404, 'NOT_FOUND', 'There is no reservation with that number.'); return r;
}
const RES_SQL = `SELECT x.code, x.status, b.code AS branch, r.number AS room, t.code AS type, c.code AS guest, c.name AS guest_name, x.check_in::text AS check_in, x.check_out::text AS check_out, x.guests, x.rate_paise, x.note,
    (x.check_out - x.check_in) AS nights, (SELECT bl.code FROM ${T}hot_bills bl WHERE bl.reservation_id = x.id AND bl.status <> 'void' LIMIT 1) AS bill
  FROM ${T}hot_reservations x JOIN ${T}branches b ON b.id = x.branch_id JOIN ${T}hot_rooms r ON r.id = x.room_id JOIN ${T}hot_room_types t ON t.id = r.room_type_id JOIN ${T}crm_customers c ON c.id = x.customer_id`;
async function reserve(db, ctx, input) {
  need(ctx, 'hot.front');
  const [a, z] = span(input), guests = whole(input.guests == null ? 1 : input.guests, 'the number of guests', 1, 20), note = input.note ? text(input.note, 'the note', 1, 200) : '';
  if (a < istDay()) throw new OrgError(400, 'INVALID_INPUT', 'Arrival cannot be in the past.');
  return db.asTenant(ctx, async (q) => {
    const b = await propertyOf(q, ctx, input.branch, 'hotel'), g = await customerOf(q, ctx, input.guest);
    const t = (await q.query(`SELECT id, capacity, rate_paise FROM ${T}hot_room_types WHERE tenant_id = $1 AND branch_id = $2 AND code = $3`, [ctx.tenantId, b.id, code(input.type, 'the room type')])).rows[0];
    if (!t) throw new OrgError(404, 'NOT_FOUND', 'There is no such room type here.'); if (guests > t.capacity) throw new OrgError(409, 'OVER_CAPACITY', `That room type sleeps ${t.capacity}.`);
    // serialise bookings per room type: lock every active room of the type, then look for a free one while holding the locks
    await q.query(`SELECT id FROM ${T}hot_rooms WHERE tenant_id = $1 AND room_type_id = $2 AND status = 'active' ORDER BY id FOR UPDATE`, [ctx.tenantId, t.id]);
    const room = (await q.query(FREE_ROOMS + ' ORDER BY r.id LIMIT 1', [ctx.tenantId, t.id, a, z])).rows[0];
    if (!room) throw new OrgError(409, 'NO_AVAILABILITY', 'No room of that type is free for those dates.');
    const r = await q.query(`INSERT INTO ${T}hot_reservations (tenant_id, branch_id, room_id, customer_id, check_in, check_out, guests, rate_paise, note, created_by_user_id, guest_consent_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,CASE WHEN $11 THEN now() END) RETURNING id`, [ctx.tenantId, b.id, room.id, g.id, a, z, guests, t.rate_paise, note, ctx.userId, input.guest_consent === true]);
    const c = await setCode(q, ctx, 'hot_reservations', r.rows[0].id, 'RV');
    await audit(q, ctx, 'hot.reserved', 'reservation', c, { branch: b.code, room: room.number, check_in: a, check_out: z });
    return (await q.query(RES_SQL + ' WHERE x.tenant_id = $1 AND x.code = $2', [ctx.tenantId, c])).rows[0];
  });
}
async function listReservations(db, ctx, input) {
  need(ctx, 'hot.view');
  const st = ['booked', 'checked_in', 'checked_out', 'cancelled', 'no_show'].includes(input && input.status) ? input.status : null;
  return db.asTenant(ctx, async (q) => (await q.query(RES_SQL + ` WHERE x.tenant_id = $1 AND ($2::text IS NULL OR x.status = $2) AND ($3::text IS NULL OR c.code = $3) ORDER BY x.check_in DESC, x.id DESC LIMIT 100`, [ctx.tenantId, st, input && input.guest ? code(input.guest, 'the guest') : null])).rows);
}
async function moveRes(db, ctx, input, from, to, action, extra, guard) {
  need(ctx, 'hot.front');
  return db.asTenant(ctx, async (q) => {
    const r = await resRow(q, ctx, input.number, true);
    if (r.status !== from) throw new OrgError(409, 'BAD_TRANSITION', `A ${r.status.replace('_', ' ')} reservation cannot do that.`);
    if (guard) await guard(q, r);
    await q.query(`UPDATE ${T}hot_reservations SET status = $3${extra || ''} WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, r.id, to]);
    await audit(q, ctx, action, 'reservation', r.code);
    if (to === 'checked_out') { await ensureRoomBill(q, ctx, { ...r, status: to }); await postRoomService(q, ctx, r.id); await autoClean(q, ctx, r); }
    return (await q.query(RES_SQL + ' WHERE x.tenant_id = $1 AND x.code = $2', [ctx.tenantId, r.code])).rows[0];
  });
}
const cancelReservation = (db, ctx, i) => moveRes(db, ctx, i, 'booked', 'cancelled', 'hot.reservation_cancelled');
const markNoShow = (db, ctx, i) => moveRes(db, ctx, i, 'booked', 'no_show', 'hot.reservation_no_show', '', async (q, r) => {
  if (!(await q.query(`SELECT 1 FROM ${T}hot_reservations WHERE id = $1 AND check_in < $2::date`, [r.id, istDay()])).rows[0]) throw new OrgError(409, 'TOO_EARLY', 'A no-show can only be recorded after the arrival date has passed.');
});
const checkIn = (db, ctx, i) => moveRes(db, ctx, i, 'booked', 'checked_in', 'hot.checked_in', ', checked_in_at = now()', async (q, r) => {
  const ok = (await q.query(`SELECT ($3::date >= x.check_in AND $3::date < x.check_out) AS today, rm.status AS room_status FROM ${T}hot_reservations x JOIN ${T}hot_rooms rm ON rm.id = x.room_id WHERE x.tenant_id = $1 AND x.id = $2`, [ctx.tenantId, r.id, istDay()])).rows[0];
  if (!ok.today) throw new OrgError(409, 'NOT_ARRIVAL_DAY', 'A guest can only be checked in from the arrival date until the day before departure.');
  if (ok.room_status !== 'active') throw new OrgError(409, 'ROOM_UNAVAILABLE', 'The room is out of service; move the reservation first.');
});
const checkOut = (db, ctx, i) => moveRes(db, ctx, i, 'checked_in', 'checked_out', 'hot.checked_out', ', checked_out_at = now()');
// ---------------------------------------------------------------- bills (records only)
async function newBillCode(q, ctx, ref) {
  const r = await q.query(`INSERT INTO ${T}hot_bills (tenant_id, reservation_id, order_id, created_by_user_id) VALUES ($1,$2,$3,$4) RETURNING id`, [ctx.tenantId, ref.reservation || null, ref.order || null, ctx.userId]);
  return { id: r.rows[0].id, code: await setCode(q, ctx, 'hot_bills', r.rows[0].id, 'HB') };
}
async function ensureRoomBill(q, ctx, r) {
  if ((await q.query(`SELECT 1 FROM ${T}hot_bills WHERE tenant_id = $1 AND reservation_id = $2 AND status <> 'void'`, [ctx.tenantId, r.id])).rows[0]) return null;
  const nights = (await q.query(`SELECT (check_out - check_in) AS n FROM ${T}hot_reservations WHERE id = $1`, [r.id])).rows[0].n, room = (await q.query(`SELECT number FROM ${T}hot_rooms WHERE id = $1`, [r.room_id])).rows[0].number;
  const b = await newBillCode(q, ctx, { reservation: r.id });
  await q.query(`INSERT INTO ${T}hot_bill_lines (tenant_id, bill_id, description, qty, unit_paise) VALUES ($1,$2,$3,$4,$5)`, [ctx.tenantId, b.id, `Room ${room}, per night`, nights, r.rate_paise]);
  await audit(q, ctx, 'hot.bill_opened', 'bill', b.code, { reservation: r.code }); return b;
}
async function billRow(q, ctx, number, lock) {
  const b = (await q.query(`SELECT * FROM ${T}hot_bills WHERE tenant_id = $1 AND code = $2${lock ? ' FOR UPDATE' : ''}`, [ctx.tenantId, String(number || '').toUpperCase().slice(0, 16)])).rows[0];
  if (!b) throw new OrgError(404, 'NOT_FOUND', 'There is no bill with that number.'); return b;
}
async function billView(q, ctx, b) {
  const lines = (await q.query(`SELECT description, qty, unit_paise, (qty * unit_paise)::int AS line_paise FROM ${T}hot_bill_lines WHERE tenant_id = $1 AND bill_id = $2 ORDER BY id`, [ctx.tenantId, b.id])).rows;
  const ref = b.reservation_id ? (await q.query(`SELECT code FROM ${T}hot_reservations WHERE id = $1`, [b.reservation_id])).rows[0].code : (await q.query(`SELECT code FROM ${T}hot_orders WHERE id = $1`, [b.order_id])).rows[0].code;
  return { code: b.code, kind: b.reservation_id ? 'room' : 'restaurant', for: ref, status: b.status, void_reason: b.void_reason, lines, total_paise: lines.reduce((a, l) => a + l.line_paise, 0), ...NOPAY };
}
async function createRoomBill(db, ctx, input) {
  need(ctx, 'hot.front');
  return db.asTenant(ctx, async (q) => {
    const r = await resRow(q, ctx, input.number, true); if (r.status !== 'checked_out') throw new OrgError(409, 'BAD_TRANSITION', 'A room bill is made when the guest checks out.');
    const b = await ensureRoomBill(q, ctx, r); if (!b) throw new OrgError(409, 'ALREADY_EXISTS', 'This stay already has a bill.'); await postRoomService(q, ctx, r.id);
    return billView(q, ctx, await billRow(q, ctx, b.code));
  });
}
async function createOrderBill(db, ctx, input) {
  need(ctx, 'hot.front');
  return db.asTenant(ctx, async (q) => {
    const o = await orderRow(q, ctx, input.number, true); if (!['served', 'collected'].includes(o.status)) throw new OrgError(409, 'BAD_TRANSITION', 'An order is billed once it has been served or collected.');
    if ((await q.query(`SELECT 1 FROM ${T}hot_bills WHERE tenant_id = $1 AND order_id = $2 AND status <> 'void'`, [ctx.tenantId, o.id])).rows[0]) throw new OrgError(409, 'ALREADY_EXISTS', 'This order already has a bill.');
    const b = await newBillCode(q, ctx, { order: o.id });
    await q.query(`INSERT INTO ${T}hot_bill_lines (tenant_id, bill_id, description, qty, unit_paise) SELECT $1, $2, m.name, l.qty, l.price_paise FROM ${T}hot_order_lines l JOIN ${T}hot_menu_items m ON m.id = l.menu_item_id WHERE l.order_id = $3 ORDER BY l.id`, [ctx.tenantId, b.id, o.id]);
    await audit(q, ctx, 'hot.bill_opened', 'bill', b.code, { order: o.code }); return billView(q, ctx, await billRow(q, ctx, b.code));
  });
}
async function addCharge(db, ctx, input) {
  need(ctx, 'hot.front');
  const d = text(input.description, 'the description', 1, 100), qty = whole(input.qty == null ? 1 : input.qty, 'the quantity', 1, 10000), unit = whole(input.unit_paise, 'the amount', 0, 100000000);
  return db.asTenant(ctx, async (q) => {
    const b = await billRow(q, ctx, input.code, true); if (b.status !== 'open') throw new OrgError(409, 'BILL_NOT_OPEN', 'Only an open bill can take more charges.');
    await q.query(`INSERT INTO ${T}hot_bill_lines (tenant_id, bill_id, description, qty, unit_paise) VALUES ($1,$2,$3,$4,$5)`, [ctx.tenantId, b.id, d, qty, unit]);
    await audit(q, ctx, 'hot.charge_added', 'bill', b.code, { qty, unit_paise: unit }); return billView(q, ctx, b);
  });
}
async function finaliseBill(db, ctx, input) {
  need(ctx, 'hot.manage');
  return db.asTenant(ctx, async (q) => {
    const b = await billRow(q, ctx, input.code, true); if (b.status !== 'open') throw new OrgError(409, 'BILL_NOT_OPEN', 'Only an open bill can be finalised.');
    await q.query(`UPDATE ${T}hot_bills SET status = 'final' WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, b.id]); await audit(q, ctx, 'hot.bill_finalised', 'bill', b.code);
    return billView(q, ctx, { ...b, status: 'final' });
  });
}
async function voidBill(db, ctx, input) {
  need(ctx, 'hot.manage'); const why = text(input.reason, 'the reason', 3, 200);
  return db.asTenant(ctx, async (q) => {
    const b = await billRow(q, ctx, input.code, true); if (b.status === 'void') throw new OrgError(409, 'BILL_NOT_OPEN', 'This bill is already void.');
    await q.query(`UPDATE ${T}hot_bills SET status = 'void', void_reason = $3 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, b.id, why]); await audit(q, ctx, 'hot.bill_voided', 'bill', b.code, { reason: why });
    return billView(q, ctx, { ...b, status: 'void', void_reason: why });
  });
}
async function getBill(db, ctx, input) { need(ctx, 'hot.view'); return db.asTenant(ctx, async (q) => billView(q, ctx, await billRow(q, ctx, input.code))); }
async function listBills(db, ctx, input) {
  need(ctx, 'hot.view');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT b.code, b.status, CASE WHEN b.reservation_id IS NULL THEN 'restaurant' ELSE 'room' END AS kind, b.created_at,
      COALESCE((SELECT SUM(qty * unit_paise) FROM ${T}hot_bill_lines l WHERE l.bill_id = b.id), 0)::int AS total_paise
    FROM ${T}hot_bills b WHERE b.tenant_id = $1 AND ($2::text IS NULL OR b.status = $2) ORDER BY b.id DESC LIMIT 100`, [ctx.tenantId, ['open', 'final', 'void'].includes(input && input.status) ? input.status : null])).rows);
}
async function guestHistory(db, ctx, input) {
  need(ctx, 'hot.view');
  return db.asTenant(ctx, async (q) => {
    const g = await customerOf(q, ctx, input.guest);
    const stays = (await q.query(RES_SQL + ' WHERE x.tenant_id = $1 AND c.id = $2 ORDER BY x.check_in DESC LIMIT 100', [ctx.tenantId, g.id])).rows;
    const orders = (await q.query(`SELECT o.code, o.kind, o.status, o.created_at FROM ${T}hot_orders o WHERE o.tenant_id = $1 AND o.customer_id = $2 ORDER BY o.id DESC LIMIT 50`, [ctx.tenantId, g.id])).rows;
    return { guest: g.code, name: g.name, stays, orders };
  });
}
// ---------------------------------------------------------------- restaurant: menu, tables, bookings
async function createMenuItem(db, ctx, input) {
  need(ctx, 'hot.manage');
  const cd = code(input.code, 'the code'), name = text(input.name, 'the name', 1, 80), section = input.section ? text(input.section, 'the section', 1, 40) : 'Main', price = whole(input.price_paise, 'the price', 0, 100000000);
  return db.asTenant(ctx, async (q) => {
    const b = await propertyOf(q, ctx, input.branch, 'restaurant');
    const r = await q.query(`INSERT INTO ${T}hot_menu_items (tenant_id, branch_id, code, name, section, price_paise) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING code`, [ctx.tenantId, b.id, cd, name, section, price]);
    if (!r.rows[0]) throw new OrgError(409, 'ALREADY_EXISTS', `Menu item ${cd} already exists here.`);
    await audit(q, ctx, 'hot.menu_item_created', 'branch', b.code, { code: cd }); return { branch: b.code, code: cd, name, section, price_paise: price };
  });
}
async function setMenuAvailability(db, ctx, input) {
  need(ctx, 'hot.manage', 'hot.kitchen');
  return db.asTenant(ctx, async (q) => {
    const b = await S.branchByCode(q, ctx, input.branch), on = input.available === true;
    const r = await q.query(`UPDATE ${T}hot_menu_items SET available = $4 WHERE tenant_id = $1 AND branch_id = $2 AND code = $3 RETURNING code`, [ctx.tenantId, b.id, code(input.code, 'the code'), on]);
    if (!r.rows[0]) throw new OrgError(404, 'NOT_FOUND', 'There is no such menu item.'); await audit(q, ctx, 'hot.menu_availability', 'branch', b.code, { code: r.rows[0].code, available: on }); return { code: r.rows[0].code, available: on };
  });
}
async function listMenu(db, ctx, input) {
  need(ctx, 'hot.view');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT b.code AS branch, m.code, m.name, m.section, m.price_paise, m.available FROM ${T}hot_menu_items m JOIN ${T}branches b ON b.id = m.branch_id WHERE m.tenant_id = $1 AND ($2::text IS NULL OR b.code = $2) ORDER BY b.code, m.section, m.name`, [ctx.tenantId, input && input.branch ? code(input.branch, 'the branch') : null])).rows);
}
async function createTable(db, ctx, input) {
  need(ctx, 'hot.manage');
  const cd = code(input.code, 'the table code', /^[A-Z0-9-]{1,10}$/), seats = whole(input.seats, 'the seats', 1, 50);
  return db.asTenant(ctx, async (q) => {
    const b = await propertyOf(q, ctx, input.branch, 'restaurant');
    const r = await q.query(`INSERT INTO ${T}hot_tables (tenant_id, branch_id, code, seats) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING code`, [ctx.tenantId, b.id, cd, seats]);
    if (!r.rows[0]) throw new OrgError(409, 'ALREADY_EXISTS', `Table ${cd} already exists here.`); await audit(q, ctx, 'hot.table_created', 'branch', b.code, { code: cd }); return { branch: b.code, code: cd, seats };
  });
}
async function listTables(db, ctx, input) {
  need(ctx, 'hot.view');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT b.code AS branch, t.code, t.seats, t.status,
      EXISTS (SELECT 1 FROM ${T}hot_table_bookings x WHERE x.table_id = t.id AND x.status = 'seated') AS occupied
    FROM ${T}hot_tables t JOIN ${T}branches b ON b.id = t.branch_id WHERE t.tenant_id = $1 AND ($2::text IS NULL OR b.code = $2) ORDER BY b.code, t.code`, [ctx.tenantId, input && input.branch ? code(input.branch, 'the branch') : null])).rows);
}
const TB_SQL = `SELECT x.code, x.status, b.code AS branch, t.code AS "table", x.party, x.starts_at, x.ends_at, c.code AS guest, c.name AS guest_name FROM ${T}hot_table_bookings x JOIN ${T}branches b ON b.id = x.branch_id JOIN ${T}hot_tables t ON t.id = x.table_id LEFT JOIN ${T}crm_customers c ON c.id = x.customer_id`;
async function bookTable(db, ctx, input) {
  need(ctx, 'hot.front');
  const party = whole(input.party, 'the party size', 1, 50), mins = whole(input.minutes == null ? 90 : input.minutes, 'the duration', 30, 240), t0 = Date.parse(input.starts_at);
  if (!Number.isFinite(t0) || !/[zZ]|[+-]\d{2}:?\d{2}$/.test(String(input.starts_at))) throw new OrgError(400, 'INVALID_INPUT', 'Check the start time (include the time zone).');
  if (t0 < Date.now() - 5 * 60000) throw new OrgError(400, 'INVALID_INPUT', 'The start time is in the past.'); if (t0 > Date.now() + 90 * 86400000) throw new OrgError(400, 'INVALID_INPUT', 'Bookings open up to 90 days ahead.');
  const s = new Date(t0), e = new Date(t0 + mins * 60000);
  return db.asTenant(ctx, async (q) => {
    const b = await propertyOf(q, ctx, input.branch, 'restaurant'), g = input.guest ? await customerOf(q, ctx, input.guest) : null;
    const t = (await q.query(`SELECT id, seats, status FROM ${T}hot_tables WHERE tenant_id = $1 AND branch_id = $2 AND code = $3 FOR UPDATE`, [ctx.tenantId, b.id, code(input.table, 'the table', /^[A-Z0-9-]{1,10}$/)])).rows[0];
    if (!t) throw new OrgError(404, 'NOT_FOUND', 'There is no such table.'); if (t.status !== 'active') throw new OrgError(409, 'TABLE_INACTIVE', 'That table is not in use.'); if (party > t.seats) throw new OrgError(409, 'OVER_CAPACITY', `That table seats ${t.seats}.`);
    if ((await q.query(`SELECT 1 FROM ${T}hot_table_bookings WHERE tenant_id = $1 AND table_id = $2 AND status IN ('booked','seated') AND starts_at < $4 AND ends_at > $3 LIMIT 1`, [ctx.tenantId, t.id, s, e])).rows[0]) throw new OrgError(409, 'TABLE_TAKEN', 'That table is already booked for part of that time.');
    const r = await q.query(`INSERT INTO ${T}hot_table_bookings (tenant_id, branch_id, table_id, customer_id, party, starts_at, ends_at, created_by_user_id, guest_consent_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,CASE WHEN $9 THEN now() END) RETURNING id`, [ctx.tenantId, b.id, t.id, g && g.id, party, s, e, ctx.userId, input.guest_consent === true]);
    const c = await setCode(q, ctx, 'hot_table_bookings', r.rows[0].id, 'TB'); await audit(q, ctx, 'hot.table_booked', 'booking', c, { table: input.table });
    return (await q.query(TB_SQL + ' WHERE x.tenant_id = $1 AND x.code = $2', [ctx.tenantId, c])).rows[0];
  });
}
async function listTableBookings(db, ctx, input) {
  need(ctx, 'hot.view');
  const d = input && input.day ? day(input.day, 'the day') : istDay();
  return db.asTenant(ctx, async (q) => (await q.query(TB_SQL + ` WHERE x.tenant_id = $1 AND (x.starts_at AT TIME ZONE 'Asia/Kolkata')::date = $2::date ORDER BY x.starts_at`, [ctx.tenantId, d])).rows);
}
async function moveBooking(db, ctx, input, from, to, action, guard) {
  need(ctx, 'hot.front');
  return db.asTenant(ctx, async (q) => {
    const x = (await q.query(`SELECT * FROM ${T}hot_table_bookings WHERE tenant_id = $1 AND code = $2 FOR UPDATE`, [ctx.tenantId, String(input.number || '').toUpperCase().slice(0, 16)])).rows[0];
    if (!x) throw new OrgError(404, 'NOT_FOUND', 'There is no table booking with that number.'); if (!from.includes(x.status)) throw new OrgError(409, 'BAD_TRANSITION', `A ${x.status} booking cannot do that.`);
    if (guard) guard(x);
    await q.query(`UPDATE ${T}hot_table_bookings SET status = $3 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, x.id, to]); await audit(q, ctx, action, 'booking', x.code);
    return (await q.query(TB_SQL + ' WHERE x.tenant_id = $1 AND x.code = $2', [ctx.tenantId, x.code])).rows[0];
  });
}
const seatBooking = (db, ctx, i) => moveBooking(db, ctx, i, ['booked'], 'seated', 'hot.table_seated', (x) => { const n = Date.now(); if (n < x.starts_at.getTime() - 30 * 60000 || n > x.ends_at.getTime()) throw new OrgError(409, 'OUTSIDE_WINDOW', 'Guests can be seated from 30 minutes before the booking until it ends.'); });
const completeBooking = (db, ctx, i) => moveBooking(db, ctx, i, ['seated'], 'completed', 'hot.table_completed');
const cancelBooking = (db, ctx, i) => moveBooking(db, ctx, i, ['booked'], 'cancelled', 'hot.table_cancelled');
const noShowBooking = (db, ctx, i) => moveBooking(db, ctx, i, ['booked'], 'no_show', 'hot.table_no_show', (x) => { if (Date.now() < x.starts_at.getTime() + 15 * 60000) throw new OrgError(409, 'TOO_EARLY', 'Wait 15 minutes past the booking time before marking a no-show.'); });
// ---------------------------------------------------------------- orders and kitchen
async function orderRow(q, ctx, number, lock) {
  const o = (await q.query(`SELECT * FROM ${T}hot_orders WHERE tenant_id = $1 AND code = $2${lock ? ' FOR UPDATE' : ''}`, [ctx.tenantId, String(number || '').toUpperCase().slice(0, 16)])).rows[0];
  if (!o) throw new OrgError(404, 'NOT_FOUND', 'There is no order with that number.'); return o;
}
async function orderView(q, ctx, o) {
  const head = (await q.query(`SELECT b.code AS branch, t.code AS "table", c.code AS guest FROM ${T}branches b LEFT JOIN ${T}hot_tables t ON t.id = $2 LEFT JOIN ${T}crm_customers c ON c.id = $3 WHERE b.id = $1`, [o.branch_id, o.table_id, o.customer_id])).rows[0];
  const lines = (await q.query(`SELECT m.code, m.name, l.qty, l.price_paise, l.note, (l.qty * l.price_paise)::int AS line_paise FROM ${T}hot_order_lines l JOIN ${T}hot_menu_items m ON m.id = l.menu_item_id WHERE l.tenant_id = $1 AND l.order_id = $2 ORDER BY l.id`, [ctx.tenantId, o.id])).rows;
  const rs = o.reservation_id ? (await q.query(`SELECT x.code AS reservation, r.number AS room FROM ${T}hot_reservations x JOIN ${T}hot_rooms r ON r.id = x.room_id WHERE x.id = $1`, [o.reservation_id])).rows[0] : {};
  return { code: o.code, kind: o.kind, status: o.status, pickup_name: o.pickup_name, note: o.note, ...head, ...rs, lines, total_paise: lines.reduce((a, l) => a + l.line_paise, 0), ...NOPAY };
}
async function placeOrder(db, ctx, input) {
  need(ctx, 'hot.front');
  const kind = ['takeaway', 'dine_in', 'room_service'].includes(input.kind) ? input.kind : null; if (!kind) throw new OrgError(400, 'INVALID_INPUT', 'Choose dine-in, takeaway or room service.');
  const ls = Array.isArray(input.lines) ? input.lines : []; if (!ls.length || ls.length > 40) throw new OrgError(400, 'INVALID_INPUT', 'Add between 1 and 40 lines.');
  const pickup = input.pickup_name ? text(input.pickup_name, 'the pickup name', 1, 60) : null, note = input.note ? text(input.note, 'the note', 1, 200) : '';
  return db.asTenant(ctx, async (q) => {
    const b = await propertyOf(q, ctx, input.branch, 'restaurant'); let tid = null, cid = null;
    let rid = null;
    if (kind === 'room_service') {
      const rv = (await q.query(`SELECT x.id, x.status, x.customer_id, r.branch_id FROM ${T}hot_reservations x JOIN ${T}hot_rooms r ON r.id = x.room_id WHERE x.tenant_id = $1 AND x.code = $2`, [ctx.tenantId, String(input.reservation || '').trim().toUpperCase().slice(0, 16)])).rows[0];
      if (!rv || rv.branch_id !== b.id) throw new OrgError(404, 'NOT_FOUND', 'There is no such reservation at this property.');
      if (rv.status !== 'checked_in') throw new OrgError(409, 'NOT_CHECKED_IN', 'Room service is only for guests who are checked in.');
      rid = rv.id; cid = rv.customer_id;
    } else if (input.guest) cid = (await customerOf(q, ctx, input.guest)).id;
    if (kind === 'dine_in') { const t = (await q.query(`SELECT id, status FROM ${T}hot_tables WHERE tenant_id = $1 AND branch_id = $2 AND code = $3`, [ctx.tenantId, b.id, code(input.table, 'the table', /^[A-Z0-9-]{1,10}$/)])).rows[0]; if (!t) throw new OrgError(404, 'NOT_FOUND', 'There is no such table.'); if (t.status !== 'active') throw new OrgError(409, 'TABLE_INACTIVE', 'That table is not in use.'); tid = t.id; }
    else if (kind === 'takeaway' && !pickup && !cid) throw new OrgError(400, 'INVALID_INPUT', 'A takeaway order needs a pickup name or a guest.');
    const prepared = [];
    for (const l of ls) {
      const m = (await q.query(`SELECT id, price_paise, available FROM ${T}hot_menu_items WHERE tenant_id = $1 AND branch_id = $2 AND code = $3`, [ctx.tenantId, b.id, code(l && l.code, 'the menu code')])).rows[0];
      if (!m) throw new OrgError(404, 'NOT_FOUND', `No menu item ${String(l.code).slice(0, 16)} at this branch.`); if (!m.available) throw new OrgError(409, 'ITEM_UNAVAILABLE', `${String(l.code).toUpperCase()} is not available right now.`);
      prepared.push({ id: m.id, price: m.price_paise, qty: whole(l.qty, 'the quantity', 1, 100), note: l.note ? text(l.note, 'the line note', 1, 80) : '' });
    }
    const r = await q.query(`INSERT INTO ${T}hot_orders (tenant_id, branch_id, kind, table_id, customer_id, pickup_name, note, created_by_user_id, reservation_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`, [ctx.tenantId, b.id, kind, tid, cid, pickup, note, ctx.userId, rid]);
    const c = await setCode(q, ctx, 'hot_orders', r.rows[0].id, 'HO');
    for (const p of prepared) await q.query(`INSERT INTO ${T}hot_order_lines (tenant_id, order_id, menu_item_id, qty, price_paise, note) VALUES ($1,$2,$3,$4,$5,$6)`, [ctx.tenantId, r.rows[0].id, p.id, p.qty, p.price, p.note]);
    await audit(q, ctx, 'hot.order_placed', 'order', c, { kind, branch: b.code }); return orderView(q, ctx, await orderRow(q, ctx, c));
  });
}
async function listOrders(db, ctx, input) {
  need(ctx, 'hot.view', 'hot.kitchen');
  const st = ['placed', 'preparing', 'ready', 'served', 'collected', 'cancelled'].includes(input && input.status) ? input.status : null;
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT o.code, o.kind, o.status, b.code AS branch, t.code AS "table", o.pickup_name, o.created_at,
      (SELECT string_agg(l.qty || '× ' || m.name, ', ' ORDER BY l.id) FROM ${T}hot_order_lines l JOIN ${T}hot_menu_items m ON m.id = l.menu_item_id WHERE l.order_id = o.id) AS items
    FROM ${T}hot_orders o JOIN ${T}branches b ON b.id = o.branch_id LEFT JOIN ${T}hot_tables t ON t.id = o.table_id WHERE o.tenant_id = $1 AND ($2::text IS NULL OR o.status = $2) ORDER BY o.id DESC LIMIT 100`, [ctx.tenantId, st])).rows);
}
async function orderDetail(db, ctx, input) { need(ctx, 'hot.view', 'hot.kitchen'); return db.asTenant(ctx, async (q) => orderView(q, ctx, await orderRow(q, ctx, input.number))); }
// Room-service orders that have been delivered are posted ONCE to the stay's open room bill RECORD (one line per order). No payment is taken; a final or void bill is never changed.
async function postRoomService(q, ctx, resId) {
  const bill = (await q.query(`SELECT id, code FROM ${T}hot_bills WHERE tenant_id = $1 AND reservation_id = $2 AND status = 'open' ORDER BY id LIMIT 1 FOR UPDATE`, [ctx.tenantId, resId])).rows[0]; if (!bill) return 0;
  const os = (await q.query(`SELECT o.id, o.code, COALESCE((SELECT SUM(l.qty * l.price_paise) FROM ${T}hot_order_lines l WHERE l.order_id = o.id),0)::int AS total FROM ${T}hot_orders o WHERE o.tenant_id = $1 AND o.reservation_id = $2 AND o.kind = 'room_service' AND o.status = 'served' AND o.billed_at IS NULL ORDER BY o.id FOR UPDATE`, [ctx.tenantId, resId])).rows;
  for (const o of os) {
    await q.query(`INSERT INTO ${T}hot_bill_lines (tenant_id, bill_id, description, qty, unit_paise) VALUES ($1,$2,$3,1,$4)`, [ctx.tenantId, bill.id, `Room service ${o.code}`, o.total]);
    await q.query(`UPDATE ${T}hot_orders SET billed_at = now() WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, o.id]);
    await audit(q, ctx, 'hot.room_service_posted', 'bill', bill.code, { order: o.code, total_paise: o.total });
  }
  return os.length;
}
async function moveOrder(db, ctx, input, caps, from, to, kind, action) {
  need(ctx, ...caps);
  return db.asTenant(ctx, async (q) => {
    const o = await orderRow(q, ctx, input.number, true);
    if (!from.includes(o.status)) throw new OrgError(409, 'BAD_TRANSITION', `An order that is ${o.status} cannot do that.`); if (kind && ![].concat(kind).includes(o.kind)) throw new OrgError(409, 'BAD_TRANSITION', `That step is only for ${[].concat(kind).map((k) => k.replace('_', '-')).join(' / ')} orders.`);
    await q.query(`UPDATE ${T}hot_orders SET status = $3 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, o.id, to]); await audit(q, ctx, action, 'order', o.code);
    if (to === 'served' && o.kind === 'room_service') await postRoomService(q, ctx, o.reservation_id);
    return orderView(q, ctx, { ...o, status: to });
  });
}
const startOrder = (db, ctx, i) => moveOrder(db, ctx, i, ['hot.kitchen'], ['placed'], 'preparing', null, 'hot.order_preparing');
const readyOrder = (db, ctx, i) => moveOrder(db, ctx, i, ['hot.kitchen'], ['preparing'], 'ready', null, 'hot.order_ready');
const serveOrder = (db, ctx, i) => moveOrder(db, ctx, i, ['hot.front', 'hot.kitchen'], ['ready'], 'served', ['dine_in', 'room_service'], 'hot.order_served');
const collectOrder = (db, ctx, i) => moveOrder(db, ctx, i, ['hot.front'], ['ready'], 'collected', 'takeaway', 'hot.order_collected');
async function cancelOrder(db, ctx, input) { text(input.reason, 'the reason', 3, 200); return moveOrder(db, ctx, input, ['hot.front'], ['placed'], 'cancelled', null, 'hot.order_cancelled'); }
// ---------------------------------------------------------------- operator dashboard
async function dashboard(db, ctx) {
  need(ctx, 'hot.view');
  return db.asTenant(ctx, async (q) => {
    const d = istDay(), one = async (sql, p = [ctx.tenantId, d]) => (await q.query(sql, p)).rows;
    return {
      day: d,
      arrivals: (await one(`SELECT count(*)::int n FROM ${T}hot_reservations WHERE tenant_id = $1 AND status = 'booked' AND check_in = $2::date`))[0].n,
      departures: (await one(`SELECT count(*)::int n FROM ${T}hot_reservations WHERE tenant_id = $1 AND status = 'checked_in' AND check_out = $2::date`))[0].n,
      in_house: (await one(`SELECT count(*)::int n FROM ${T}hot_reservations WHERE tenant_id = $1 AND status = 'checked_in'`, [ctx.tenantId]))[0].n,
      rooms: (await one(`SELECT count(*)::int total, count(*) FILTER (WHERE status = 'out_of_service')::int out_of_service FROM ${T}hot_rooms WHERE tenant_id = $1`, [ctx.tenantId]))[0],
      orders: await one(`SELECT status, count(*)::int n FROM ${T}hot_orders WHERE tenant_id = $1 AND status IN ('placed','preparing','ready') GROUP BY status ORDER BY status`, [ctx.tenantId]),
      table_bookings_today: (await one(`SELECT count(*)::int n FROM ${T}hot_table_bookings WHERE tenant_id = $1 AND status IN ('booked','seated') AND (starts_at AT TIME ZONE 'Asia/Kolkata')::date = $2::date`))[0].n,
      open_bills: (await one(`SELECT count(*)::int n FROM ${T}hot_bills WHERE tenant_id = $1 AND status = 'open'`, [ctx.tenantId]))[0].n,
    };
  });
}


// ---------------------------------------------------------------- operating hours and booking slots (restaurant)
const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
const mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const hm = (n) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
const weekdayOf = (day) => new Date(`${day}T12:00:00Z`).getUTCDay(); // 0 = Sunday; a calendar day has the same weekday in every zone
async function listHours(db, ctx, input) {
  need(ctx, 'hot.view');
  return db.asTenant(ctx, async (q) => {
    const b = await propertyOf(q, ctx, input.branch, 'restaurant');
    const cfg = (await q.query(`SELECT slot_minutes, slot_step FROM ${T}hot_settings WHERE tenant_id = $1 AND branch_id = $2`, [ctx.tenantId, b.id])).rows[0];
    const rows = (await q.query(`SELECT weekday, to_char(opens, 'HH24:MI') AS opens, to_char(closes, 'HH24:MI') AS closes FROM ${T}hot_hours WHERE tenant_id = $1 AND branch_id = $2 ORDER BY weekday`, [ctx.tenantId, b.id])).rows;
    return { branch: b.code, slot_minutes: cfg.slot_minutes, slot_step: cfg.slot_step, configured: rows.length > 0, days: Array.from({ length: 7 }, (_, d) => { const r = rows.find((x) => x.weekday === d); return { weekday: d, opens: r ? r.opens : null, closes: r ? r.closes : null }; }) };
  });
}
async function setHours(db, ctx, input) {
  need(ctx, 'hot.manage');
  const sm = Number(input.slot_minutes), st = Number(input.slot_step);
  if (!Number.isInteger(sm) || sm < 30 || sm > 240) throw new OrgError(400, 'INVALID_INPUT', 'A booking slot lasts 30 to 240 minutes.');
  if (![15, 30, 60].includes(st)) throw new OrgError(400, 'INVALID_INPUT', 'Slots start every 15, 30 or 60 minutes.');
  if (!Array.isArray(input.days) || input.days.length > 7) throw new OrgError(400, 'INVALID_INPUT', 'Check the opening days.');
  const days = new Map();
  for (const d of input.days) {
    const w = Number(d && d.weekday); if (!Number.isInteger(w) || w < 0 || w > 6 || days.has(w)) throw new OrgError(400, 'INVALID_INPUT', 'Each weekday can be given once (0 = Sunday … 6 = Saturday).');
    if (d.opens == null && d.closes == null) { days.set(w, [null, null]); continue; }
    if (!HHMM.test(String(d.opens)) || !HHMM.test(String(d.closes)) || mins(d.closes) <= mins(d.opens)) throw new OrgError(400, 'INVALID_INPUT', 'Use times like 12:00 and 22:30; closing must be after opening on the same day.');
    if (mins(d.closes) - mins(d.opens) < sm) throw new OrgError(400, 'INVALID_INPUT', 'Opening hours are shorter than one booking slot.');
    days.set(w, [d.opens, d.closes]);
  }
  return db.asTenant(ctx, async (q) => {
    const b = await propertyOf(q, ctx, input.branch, 'restaurant');
    await q.query(`UPDATE ${T}hot_settings SET slot_minutes = $3, slot_step = $4 WHERE tenant_id = $1 AND branch_id = $2`, [ctx.tenantId, b.id, sm, st]);
    for (let w = 0; w < 7; w++) { const [o, c] = days.get(w) || [null, null]; // a day left out is closed
      await q.query(`INSERT INTO ${T}hot_hours (tenant_id, branch_id, weekday, opens, closes) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (tenant_id, branch_id, weekday) DO UPDATE SET opens = EXCLUDED.opens, closes = EXCLUDED.closes`, [ctx.tenantId, b.id, w, o, c]); }
    await audit(q, ctx, 'hot.hours_set', 'branch', b.code, { slot_minutes: sm, slot_step: st, open_days: [...days.values()].filter((v) => v[0]).length });
    return { branch: b.code, slot_minutes: sm, slot_step: st, days: Array.from({ length: 7 }, (_, d) => ({ weekday: d, opens: (days.get(d) || [null])[0], closes: (days.get(d) || [null, null])[1] })) };
  });
}
// Offered start times for one calendar day (IST) from the branch's own hours; [] when the branch has not published hours for that weekday. Existing bookings are not consulted here.
async function slotTimes(q, ctx, branchId, day) {
  const cfg = (await q.query(`SELECT slot_minutes, slot_step FROM ${T}hot_settings WHERE tenant_id = $1 AND branch_id = $2`, [ctx.tenantId, branchId])).rows[0]; if (!cfg) return { minutes: 90, starts: [] };
  const h = (await q.query(`SELECT to_char(opens, 'HH24:MI') AS opens, to_char(closes, 'HH24:MI') AS closes FROM ${T}hot_hours WHERE tenant_id = $1 AND branch_id = $2 AND weekday = $3 AND opens IS NOT NULL`, [ctx.tenantId, branchId, weekdayOf(day)])).rows[0];
  const starts = []; if (h) for (let m = mins(h.opens); m + cfg.slot_minutes <= mins(h.closes); m += cfg.slot_step) starts.push(hm(m));
  return { minutes: cfg.slot_minutes, starts };
}


// ---------------------------------------------------------------- housekeeping (migration 0026)
const HK_KINDS = ['clean', 'turndown', 'inspect', 'maintenance'];
async function autoClean(q, ctx, r) {
  const rm = (await q.query(`SELECT id, branch_id FROM ${T}hot_rooms WHERE id = $1`, [r.room_id])).rows[0]; if (!rm) return;
  const x = await q.query(`INSERT INTO ${T}hot_housekeeping (tenant_id, branch_id, room_id, kind, priority, note, reservation_id, created_by_user_id, auto) VALUES ($1,$2,$3,'clean','normal','Guest checked out',$4,$5,TRUE) RETURNING id`, [ctx.tenantId, rm.branch_id, rm.id, r.id, ctx.userId]);
  const c = await setCode(q, ctx, 'hot_housekeeping', x.rows[0].id, 'HK'); await audit(q, ctx, 'hot.hk_created', 'housekeeping', c, { auto: true });
}
const HK_SQL = `SELECT h.code, h.kind, h.priority, h.status, h.note, h.auto, h.assigned_user_id, b.code AS branch, r.number AS room, h.created_at, h.done_at FROM ${T}hot_housekeeping h JOIN ${T}branches b ON b.id = h.branch_id JOIN ${T}hot_rooms r ON r.id = h.room_id`;
async function hkRow(q, ctx, c, lock) { const h = (await q.query(`SELECT * FROM ${T}hot_housekeeping WHERE tenant_id = $1 AND code = $2${lock ? ' FOR UPDATE' : ''}`, [ctx.tenantId, String(c || '').trim().toUpperCase().slice(0, 16)])).rows[0]; if (!h) throw new OrgError(404, 'NOT_FOUND', 'There is no such task.'); return h; }
async function createHk(db, ctx, input) {
  need(ctx, 'hot.front', 'hot.manage');
  const kind = HK_KINDS.includes(input.kind) ? input.kind : null; if (!kind) throw new OrgError(400, 'INVALID_INPUT', 'Choose the kind of task.');
  const note = input.note ? text(input.note, 'the note', 1, 200) : '', priority = input.priority === 'urgent' ? 'urgent' : 'normal';
  return db.asTenant(ctx, async (q) => {
    const b = await propertyOf(q, ctx, input.branch, 'hotel');
    const rm = (await q.query(`SELECT id FROM ${T}hot_rooms WHERE tenant_id = $1 AND branch_id = $2 AND number = $3`, [ctx.tenantId, b.id, code(input.room, 'the room number', /^[A-Z0-9-]{1,10}$/)])).rows[0]; if (!rm) throw new OrgError(404, 'NOT_FOUND', 'There is no such room.');
    if ((await q.query(`SELECT 1 FROM ${T}hot_housekeeping WHERE tenant_id = $1 AND room_id = $2 AND kind = $3 AND status IN ('open','in_progress')`, [ctx.tenantId, rm.id, kind])).rows[0]) throw new OrgError(409, 'ALREADY_OPEN', 'That room already has an open task of this kind.');
    const x = await q.query(`INSERT INTO ${T}hot_housekeeping (tenant_id, branch_id, room_id, kind, priority, note, created_by_user_id) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`, [ctx.tenantId, b.id, rm.id, kind, priority, note, ctx.userId]);
    const c = await setCode(q, ctx, 'hot_housekeeping', x.rows[0].id, 'HK'); await audit(q, ctx, 'hot.hk_created', 'housekeeping', c, { kind, priority }); return { code: c, status: 'open' };
  });
}
async function listHk(db, ctx, input) {
  need(ctx, 'hot.view', 'hot.housekeep'); const st = ['open', 'in_progress', 'done', 'cancelled'].includes(input && input.status) ? input.status : null;
  return db.asTenant(ctx, async (q) => (await q.query(`${HK_SQL} WHERE h.tenant_id = $1 AND ($2::text IS NULL OR h.status = $2) ORDER BY (h.status IN ('done','cancelled')), (h.priority = 'urgent') DESC, h.id DESC LIMIT 200`, [ctx.tenantId, st])).rows);
}
async function assignHk(db, ctx, input) {
  need(ctx, 'hot.manage'); const uid = String(input.userId || '').trim(); if (!/^\d+$/.test(uid)) throw new OrgError(400, 'INVALID_INPUT', 'Choose a staff member.');
  return db.asTenant(ctx, async (q) => {
    const h = await hkRow(q, ctx, input.code, true); if (!['open', 'in_progress'].includes(h.status)) throw new OrgError(409, 'BAD_TRANSITION', 'That task is finished.');
    if (!(await q.query(`SELECT 1 FROM ${T}memberships WHERE tenant_id = $1 AND user_id = $2 AND status = 'active'`, [ctx.tenantId, uid])).rows[0]) throw new OrgError(404, 'NOT_FOUND', 'That person is not an active member of this organisation.');
    await q.query(`UPDATE ${T}hot_housekeeping SET assigned_user_id = $2 WHERE id = $1`, [h.id, uid]); await audit(q, ctx, 'hot.hk_assigned', 'housekeeping', h.code, {}); return { code: h.code, assigned: true };
  });
}
async function stepHk(db, ctx, input, from, to, action) {
  need(ctx, 'hot.front', 'hot.manage', 'hot.housekeep');
  return db.asTenant(ctx, async (q) => {
    const h = await hkRow(q, ctx, input.code, true); if (!from.includes(h.status)) throw new OrgError(409, 'BAD_TRANSITION', `A task that is ${h.status.replace('_', ' ')} cannot do that.`);
    if (h.assigned_user_id && String(h.assigned_user_id) !== String(ctx.userId) && !ctx.can('hot.manage')) throw new OrgError(403, 'NOT_YOUR_TASK', 'This task is assigned to someone else.');
    await q.query(`UPDATE ${T}hot_housekeeping SET status = $2${to === 'done' ? ', done_by_user_id = ' + Number(ctx.userId) + ', done_at = now()' : ''}${to === 'in_progress' && !h.assigned_user_id ? ', assigned_user_id = ' + Number(ctx.userId) : ''} WHERE id = $1`, [h.id, to]);
    await audit(q, ctx, action, 'housekeeping', h.code, {}); return { code: h.code, status: to };
  });
}
const startHk = (db, ctx, i) => stepHk(db, ctx, i, ['open'], 'in_progress', 'hot.hk_started');
const doneHk = (db, ctx, i) => stepHk(db, ctx, i, ['open', 'in_progress'], 'done', 'hot.hk_done');
const cancelHk = (db, ctx, i) => { need(ctx, 'hot.manage'); return stepHk(db, ctx, i, ['open', 'in_progress'], 'cancelled', 'hot.hk_cancelled'); };
const GET = { hours: 'listHours', settings: 'listSettings', 'room-types': 'listRoomTypes', rooms: 'listRooms', availability: 'availability', reservations: 'listReservations', 'guest-history': 'guestHistory', menu: 'listMenu', tables: 'listTables', 'table-bookings': 'listTableBookings',
  orders: 'listOrders', order: 'orderDetail', bills: 'listBills', bill: 'getBill', dashboard: 'dashboard', housekeeping: 'listHk' };
const POST = { hours: 'setHours', settings: 'setSettings', 'room-types': 'createRoomType', rooms: 'createRoom', 'rooms/status': 'setRoomStatus', reservations: 'reserve', 'reservations/cancel': 'cancelReservation', 'reservations/no-show': 'markNoShow', 'reservations/check-in': 'checkIn', 'reservations/check-out': 'checkOut',
  menu: 'createMenuItem', 'menu/availability': 'setMenuAvailability', tables: 'createTable', 'table-bookings': 'bookTable', 'table-bookings/seat': 'seatBooking', 'table-bookings/complete': 'completeBooking', 'table-bookings/cancel': 'cancelBooking', 'table-bookings/no-show': 'noShowBooking',
  orders: 'placeOrder', 'orders/start': 'startOrder', 'orders/ready': 'readyOrder', 'orders/serve': 'serveOrder', 'orders/collect': 'collectOrder', 'orders/cancel': 'cancelOrder', housekeeping: 'createHk', 'housekeeping/assign': 'assignHk', 'housekeeping/start': 'startHk', 'housekeeping/done': 'doneHk', 'housekeeping/cancel': 'cancelHk',
  'bills/room': 'createRoomBill', 'bills/order': 'createOrderBill', 'bills/charge': 'addCharge', 'bills/finalise': 'finaliseBill', 'bills/void': 'voidBill' };
module.exports = { listHours, setHours, slotTimes, listSettings, setSettings, createRoomType, listRoomTypes, createRoom, listRooms, setRoomStatus, availability, reserve, listReservations, cancelReservation, markNoShow, checkIn, checkOut, guestHistory,
  createMenuItem, setMenuAvailability, listMenu, createTable, listTables, bookTable, listTableBookings, seatBooking, completeBooking, cancelBooking, noShowBooking, placeOrder, listOrders, orderDetail,
  startOrder, readyOrder, serveOrder, collectOrder, cancelOrder, createRoomBill, createOrderBill, addCharge, finaliseBill, voidBill, getBill, listBills, dashboard, createHk, listHk, assignHk, startHk, doneHk, cancelHk, GET, POST };
