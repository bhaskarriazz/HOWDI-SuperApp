'use strict';
// Organisation OS — customer-facing hotel and restaurant booking through the signed-in Shop account (migration 0022). The property is found only by the organisation's exact code and
// only branches whose manager switched "Accept online bookings" ON are visible (default OFF). Nothing is listed publicly and no payment is taken. The customer is mapped to a CRM guest
// exactly as grocery shoppers are (gro_shoppers), bookings go through org-hospitality's reserve / bookTable (same room and table locks and overlap checks), a booking needs the customer's
// explicit consent to share their name with the property, and a customer sees and cancels only their own bookings.
const { OrgError } = require('./org-db.cjs');
const { appendAudit } = require('./org-audit.cjs');
const { istDay } = require('./org-hr.cjs');
const Hot = require('./org-hospitality.cjs');
const { _shopper: shopper } = require('./org-shop.cjs');
const T = 'howdi_org.howdi_org_';
const CODE_RE = /^ORG-[A-Z2-7]{6}$/;

async function place(db, userId, spaceCode) {
  const c = String(spaceCode || '').trim().toUpperCase(); if (!CODE_RE.test(c)) throw new OrgError(400, 'INVALID_INPUT', 'Check the property code (it looks like ORG-ABC234).');
  const t = await db.asUser(userId, async (q) => {
    await q.query(`SELECT set_config('howdi_org.lookup_code', $1, true)`, [c]);
    const r = (await q.query(`SELECT id, kind, display_name FROM ${T}tenants WHERE public_code = $1 AND status = 'active'`, [c])).rows[0];
    await q.query(`SELECT set_config('howdi_org.lookup_code', '', true)`); return r;
  });
  if (!t) throw new OrgError(404, 'NOT_FOUND', 'No property with that code is taking bookings.');
  const ctx = { tenantId: String(t.id), userId: String(userId), kind: t.kind, code: c, bundles: [], can: (cap) => cap === 'hot.front' || cap === 'hot.view' };
  const branches = await db.asTenant(ctx, async (q) => (await q.query(`SELECT b.code, b.name, s.hotel, s.restaurant FROM ${T}branches b JOIN ${T}hot_settings s ON s.branch_id = b.id
    WHERE b.tenant_id = $1 AND b.status = 'active' AND s.online_bookings AND (s.hotel OR s.restaurant) ORDER BY b.code`, [ctx.tenantId])).rows);
  if (!branches.length) throw new OrgError(404, 'NOT_FOUND', 'No property with that code is taking bookings.');
  return { ctx, name: t.display_name, branches };
}
const branchOk = (p, code, kind) => { const c = String(code || '').trim().toUpperCase(); const b = p.branches.find((x) => x.code === c && x[kind]); if (!b) throw new OrgError(404, 'NOT_FOUND', `That branch is not taking ${kind === 'hotel' ? 'room' : 'table'} bookings online.`); return c; };
const consent = (input) => { if (input.consent !== true) throw new OrgError(400, 'CONSENT_REQUIRED', 'Confirm that you agree to share your name with the property for this booking.'); };
const guestOf = async (db, p, name) => (await shopper(db, p.ctx, name, true)).code;

async function property(db, userId, input) { const p = await place(db, userId, input.space); return { space: p.ctx.code, name: p.name, branches: p.branches }; }
async function rooms(db, userId, input) { const p = await place(db, userId, input.space), br = branchOk(p, input.branch, 'hotel');
  return Hot.availability(db, { ...p.ctx, can: (c) => c === 'hot.view' }, { branch: br, from: input.from, to: input.to }); }
async function tableSlots(db, userId, input) {
  const p = await place(db, userId, input.space), br = branchOk(p, input.branch, 'restaurant'); const d = String(input.day || ''), party = Number(input.party);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d < istDay() || !Number.isInteger(party) || party < 1 || party > 50) throw new OrgError(400, 'INVALID_INPUT', 'Choose a day and a party size.');
  return db.asTenant(p.ctx, async (q) => {
    const b = (await q.query(`SELECT id FROM ${T}branches WHERE tenant_id = $1 AND code = $2`, [p.ctx.tenantId, br])).rows[0];
    const { minutes, starts } = await Hot.slotTimes(q, p.ctx, b.id, d);
    const tabs = (await q.query(`SELECT t.id FROM ${T}hot_tables t WHERE t.tenant_id = $1 AND t.branch_id = $2 AND t.status = 'active' AND t.seats >= $3`, [p.ctx.tenantId, b.id, party])).rows;
    const out = [];
    for (const hhmm of starts) {
      const s = new Date(`${d}T${hhmm}:00+05:30`), e = new Date(s.getTime() + minutes * 60000); if (s.getTime() < Date.now()) continue;
      let free = 0; for (const t of tabs) if (!(await q.query(`SELECT 1 FROM ${T}hot_table_bookings WHERE tenant_id = $1 AND table_id = $2 AND status IN ('booked','seated') AND starts_at < $4 AND ends_at > $3 LIMIT 1`, [p.ctx.tenantId, t.id, s, e])).rows[0]) free++;
      if (free) out.push({ starts_at: s.toISOString(), time: hhmm, minutes });
    }
    return out;
  });
}
async function bookRoom(db, userId, input) {
  const p = await place(db, userId, input.space), br = branchOk(p, input.branch, 'hotel'); consent(input);
  const g = await guestOf(db, p, input.name);
  const r = await Hot.reserve(db, p.ctx, { branch: br, guest: g, type: input.type, from: input.from, to: input.to, guests: input.guests, note: input.note, guest_consent: true });
  await db.asTenant(p.ctx, (q) => appendAudit(q, { tenantId: p.ctx.tenantId, actorKind: 'system', actorUserId: p.ctx.userId, action: 'guest.room_booked', subjectType: 'reservation', subjectRef: r.code, detail: { by: 'customer' } }));
  return view(r);
}
async function bookTable(db, userId, input) {
  const p = await place(db, userId, input.space), br = branchOk(p, input.branch, 'restaurant'); consent(input);
  const party = Number(input.party), when = new Date(input.starts_at);
  if (!Number.isInteger(party) || party < 1 || party > 50 || !Number.isFinite(when.getTime()) || when.getTime() < Date.now()) throw new OrgError(400, 'INVALID_INPUT', 'Choose a time from the list.');
  // Only a start time the branch itself offers (its hours, slot length and step) can be booked online; the length is the branch's, not the customer's.
  const day = when.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }), hhmm = when.toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false });
  const sl = await db.asTenant(p.ctx, async (q) => { const b = (await q.query(`SELECT id FROM ${T}branches WHERE tenant_id = $1 AND code = $2`, [p.ctx.tenantId, br])).rows[0]; return Hot.slotTimes(q, p.ctx, b.id, day); });
  if (!sl.starts.includes(hhmm) || when.getUTCSeconds() !== 0) throw new OrgError(409, 'SLOT_NOT_OFFERED', 'That time is outside this restaurant\'s booking hours. Pick one from the list.');
  const mins = sl.minutes, g = await guestOf(db, p, input.name);
  const tabs = await db.asTenant(p.ctx, async (q) => (await q.query(`SELECT t.code FROM ${T}hot_tables t JOIN ${T}branches b ON b.id = t.branch_id WHERE t.tenant_id = $1 AND b.code = $2 AND t.status = 'active' AND t.seats >= $3 ORDER BY t.seats, t.code`, [p.ctx.tenantId, br, party])).rows);
  if (!tabs.length) throw new OrgError(409, 'OVER_CAPACITY', 'No table here seats that many.');
  let last = null;
  for (const t of tabs) { // smallest suitable table first; bookTable re-checks overlap under the table lock, so a taken table just moves us to the next one
    try { const r = await Hot.bookTable(db, p.ctx, { branch: br, table: t.code, guest: g, party, minutes: mins, starts_at: input.starts_at, guest_consent: true });
      await db.asTenant(p.ctx, (q) => appendAudit(q, { tenantId: p.ctx.tenantId, actorKind: 'system', actorUserId: p.ctx.userId, action: 'guest.table_booked', subjectType: 'booking', subjectRef: r.code, detail: { by: 'customer' } }));
      return tview(r); } catch (e) { if (e.code !== 'TABLE_TAKEN') throw e; last = e; }
  }
  throw last || new OrgError(409, 'TABLE_TAKEN', 'No table is free at that time.');
}
// Shown to the customer: their own booking, never the room number, table code or the property's internal notes.
const view = (r) => ({ number: r.code, kind: 'room', status: r.status, branch: r.branch, room_type: r.type, check_in: r.check_in, check_out: r.check_out, guests: r.guests, rate_paise: r.rate_paise, payment_processing: 'not_connected' });
const tview = (r) => ({ number: r.code, kind: 'table', status: r.status, branch: r.branch, party: r.party, starts_at: r.starts_at, ends_at: r.ends_at, payment_processing: 'not_connected' });
async function mine(db, userId, input) {
  const p = await place(db, userId, input.space);
  return db.asTenant(p.ctx, async (q) => {
    const rooms = (await q.query(`SELECT x.code, x.status, b.code AS branch, t.code AS type, x.check_in::text AS check_in, x.check_out::text AS check_out, x.guests, x.rate_paise FROM ${T}hot_reservations x
      JOIN ${T}gro_shoppers sh ON sh.customer_id = x.customer_id AND sh.user_id = $2 JOIN ${T}branches b ON b.id = x.branch_id JOIN ${T}hot_rooms r ON r.id = x.room_id JOIN ${T}hot_room_types t ON t.id = r.room_type_id
      WHERE x.tenant_id = $1 ORDER BY x.id DESC LIMIT 50`, [p.ctx.tenantId, p.ctx.userId])).rows.map(view);
    const tables = (await q.query(`SELECT x.code, x.status, b.code AS branch, x.party, x.starts_at, x.ends_at FROM ${T}hot_table_bookings x
      JOIN ${T}gro_shoppers sh ON sh.customer_id = x.customer_id AND sh.user_id = $2 JOIN ${T}branches b ON b.id = x.branch_id WHERE x.tenant_id = $1 ORDER BY x.id DESC LIMIT 50`, [p.ctx.tenantId, p.ctx.userId])).rows.map(tview);
    return { rooms, tables };
  });
}
// Cancelling: only the customer's own booking, only while it is still "booked", and a room only before the arrival day; the property's own state machine does the change.
async function cancelRoom(db, userId, input) {
  const p = await place(db, userId, input.space);
  const ok = await db.asTenant(p.ctx, async (q) => (await q.query(`SELECT x.code, x.check_in >= $3::date AS future FROM ${T}hot_reservations x JOIN ${T}gro_shoppers sh ON sh.customer_id = x.customer_id AND sh.user_id = $2
    WHERE x.tenant_id = $1 AND x.code = $4`, [p.ctx.tenantId, p.ctx.userId, istDay(), String(input.number || '').toUpperCase().slice(0, 16)])).rows[0]);
  if (!ok) throw new OrgError(404, 'NOT_FOUND', 'You have no reservation with that number here.'); // someone else's booking looks exactly like a missing one
  if (!ok.future) throw new OrgError(409, 'TOO_LATE', 'Arrival day has started. Contact the property to change this booking.');
  const r = await Hot.cancelReservation(db, { ...p.ctx, can: (c) => c === 'hot.front' }, { number: ok.code });
  await db.asTenant(p.ctx, (q) => appendAudit(q, { tenantId: p.ctx.tenantId, actorKind: 'system', actorUserId: p.ctx.userId, action: 'guest.room_cancelled', subjectType: 'reservation', subjectRef: ok.code, detail: { by: 'customer' } }));
  return { number: ok.code, status: r.status };
}
async function cancelTable(db, userId, input) {
  const p = await place(db, userId, input.space);
  const ok = await db.asTenant(p.ctx, async (q) => (await q.query(`SELECT x.code FROM ${T}hot_table_bookings x JOIN ${T}gro_shoppers sh ON sh.customer_id = x.customer_id AND sh.user_id = $2 WHERE x.tenant_id = $1 AND x.code = $3`,
    [p.ctx.tenantId, p.ctx.userId, String(input.number || '').toUpperCase().slice(0, 16)])).rows[0]);
  if (!ok) throw new OrgError(404, 'NOT_FOUND', 'You have no table booking with that number here.');
  const r = await Hot.cancelBooking(db, { ...p.ctx, can: (c) => c === 'hot.front' }, { number: ok.code });
  await db.asTenant(p.ctx, (q) => appendAudit(q, { tenantId: p.ctx.tenantId, actorKind: 'system', actorUserId: p.ctx.userId, action: 'guest.table_cancelled', subjectType: 'booking', subjectRef: ok.code, detail: { by: 'customer' } }));
  return { number: ok.code, status: r.status };
}
module.exports = { property, rooms, tableSlots, bookRoom, bookTable, mine, cancelRoom, cancelTable };
