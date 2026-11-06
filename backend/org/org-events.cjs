'use strict';
// Organisation OS — events with FREE registration (migration 0020). No tickets, prices or payments. An event is visible to the organisation's members (visibility 'members'),
// or also to anyone holding its exact code (visibility 'code'); people it invited can always see it. Organisers (events.manage holders, or co-organisers they add) run an event:
// edit, open/close/cancel, invite by @handle, see registrations, check guests in. Capacity is enforced under a row lock; a full event waitlists and promotes in order.
const crypto = require('node:crypto');
const { OrgError } = require('./org-db.cjs');
const { appendAudit } = require('./org-audit.cjs');
const T = 'howdi_org.howdi_org_';
const A32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const newCode = (prefix) => { const b = crypto.randomBytes(6); let s = ''; for (let i = 0; i < 6; i++) s += A32[b[i] % 32]; return `${prefix}-${s}`; };
const CODE_RE = /^EVT-[A-Z2-7]{6}$/;
const need = (ctx, ...caps) => { if (!caps.some((c) => ctx.can(c))) throw new OrgError(403, 'NOT_ALLOWED', 'Your role cannot do this.'); };
const text = (v, f, min, max) => { const t = typeof v === 'string' ? v.trim() : ''; if (t.length < min || t.length > max) throw new OrgError(400, 'INVALID_INPUT', `Check ${f}.`); return t; };
const when = (v, f) => { const t = Date.parse(String(v || '')); if (!Number.isFinite(t) || !/^\d{4}-\d{2}-\d{2}T/.test(String(v))) throw new OrgError(400, 'INVALID_INPUT', `Check ${f} (a date and time).`); return new Date(t).toISOString(); };
const evCode = (v) => { const c = String(v || '').trim().toUpperCase(); if (!CODE_RE.test(c)) throw new OrgError(400, 'INVALID_INPUT', 'Check the event code (it looks like EVT-ABC234).'); return c; };
const audit = (q, ctx, action, ref, detail, kind) => appendAudit(q, { tenantId: ctx.tenantId, actorKind: kind || 'member', actorUserId: ctx.userId, action, subjectType: 'event', subjectRef: String(ref), detail: detail || {} });
const capacity = (v) => { if (v == null || v === '') return null; const n = Number(v); if (!Number.isInteger(n) || n < 1 || n > 5000) throw new OrgError(400, 'INVALID_INPUT', 'Check the capacity (1 to 5,000, or leave it empty).'); return n; };

const NT = require('./org-notify.cjs');
async function load(q, ctx, code, lock) {
  const e = (await q.query(`SELECT * FROM ${T}events WHERE tenant_id = $1 AND public_code = $2${lock ? ' FOR UPDATE' : ''}`, [ctx.tenantId, evCode(code)])).rows[0];
  if (!e) throw new OrgError(404, 'NOT_FOUND', 'No event with that code.'); return e;
}
const organiser = async (q, ctx, e) => ctx.can('events.manage') || Boolean((await q.query(`SELECT 1 FROM ${T}event_organisers WHERE event_id = $1 AND user_id = $2 AND active`, [e.id, String(ctx.userId)])).rows[0]);
async function run(q, ctx, e) { if (!(await organiser(q, ctx, e))) throw new OrgError(403, 'NOT_ALLOWED', 'Only this event\'s organisers can do this.'); }
const taken = async (q, id) => (await q.query(`SELECT count(*)::int n FROM ${T}event_registrations WHERE event_id = $1 AND status IN ('registered','checked_in')`, [id])).rows[0].n;
// Moves waitlisted people up when seats free; `sink` (optional) collects the notices for the people who got a seat, sent by the caller after commit.
async function promote(q, e, sink) {
  const tell = (rows) => { if (sink) for (const r of rows) sink.push({ userId: r.user_id, kind: 'EVENT_SEAT', title: `You have a seat: ${String(e.title || e.public_code).slice(0, 80)}`, body: null, route: `/events/${e.public_code}` }); };
  if (e.capacity == null) { tell((await q.query(`UPDATE ${T}event_registrations SET status = 'registered', updated_at = now() WHERE event_id = $1 AND status = 'waitlisted' RETURNING user_id`, [e.id])).rows); return; }
  let free = e.capacity - await taken(q, e.id);
  while (free-- > 0) { const r = await q.query(`UPDATE ${T}event_registrations SET status = 'registered', updated_at = now() WHERE id = (SELECT id FROM ${T}event_registrations WHERE event_id = $1 AND status = 'waitlisted' ORDER BY id LIMIT 1) RETURNING user_id`, [e.id]); if (!r.rowCount) break; tell(r.rows); }
}
async function registerCore(q, tenantId, eventId, userId) {
  const e = (await q.query(`SELECT * FROM ${T}events WHERE id = $1 AND tenant_id = $2 FOR UPDATE`, [eventId, tenantId])).rows[0];
  if (!e || e.status !== 'open') throw new OrgError(409, 'NOT_OPEN', 'This event is not open for registration.');
  const ex = (await q.query(`SELECT id, status FROM ${T}event_registrations WHERE event_id = $1 AND user_id = $2 FOR UPDATE`, [e.id, String(userId)])).rows[0];
  if (ex && ['registered', 'waitlisted', 'checked_in'].includes(ex.status)) return { status: ex.status };
  const full = e.capacity != null && await taken(q, e.id) >= e.capacity; const status = full ? 'waitlisted' : 'registered';
  if (ex) await q.query(`UPDATE ${T}event_registrations SET status = $2, updated_at = now() WHERE id = $1`, [ex.id, status]);
  else await q.query(`INSERT INTO ${T}event_registrations (tenant_id, event_id, user_id, status) VALUES ($1,$2,$3,$4)`, [tenantId, e.id, String(userId), status]);
  return { status };
}
async function cancelCore(q, tenantId, eventId, userId, sink) {
  const e = (await q.query(`SELECT * FROM ${T}events WHERE id = $1 AND tenant_id = $2 FOR UPDATE`, [eventId, tenantId])).rows[0];
  const r = await q.query(`UPDATE ${T}event_registrations SET status = 'cancelled', updated_at = now() WHERE event_id = $1 AND user_id = $2 AND status IN ('registered','waitlisted')`, [eventId, String(userId)]);
  if (!r.rowCount) throw new OrgError(404, 'NOT_FOUND', 'You have no registration to cancel for that event.');
  if (e && e.status === 'open') await promote(q, e, sink); return { status: 'cancelled' };
}
const pub = (e, extra) => ({ code: e.public_code, title: e.title, details: e.details, starts_at: e.starts_at, ends_at: e.ends_at, venue: e.venue, capacity: e.capacity, visibility: e.visibility, status: e.status, ...extra });

// ---------------------------------------------------------------- organisation side (members; X-HOWDI-Space)
async function createEvent(db, ctx, input) {
  need(ctx, 'events.manage');
  const title = text(input.title, 'the title', 3, 120), details = input.details ? text(input.details, 'the details', 1, 2000) : '', venue = input.venue ? text(input.venue, 'the venue', 1, 160) : '';
  const starts = when(input.starts_at, 'the start'), ends = when(input.ends_at, 'the end'); if (Date.parse(ends) <= Date.parse(starts)) throw new OrgError(400, 'INVALID_INPUT', 'The event must end after it starts.');
  const vis = input.visibility === 'code' ? 'code' : 'members'; const cap = capacity(input.capacity);
  return db.asTenant(ctx, async (q) => {
    for (let k = 0; k < 5; k++) {
      const code = newCode('EVT');
      try {
        const r = await q.query(`INSERT INTO ${T}events (tenant_id, public_code, title, details, starts_at, ends_at, venue, capacity, visibility, created_by_user_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`, [ctx.tenantId, code, title, details, starts, ends, venue, cap, vis, ctx.userId]);
        await q.query(`INSERT INTO ${T}event_organisers (tenant_id, event_id, user_id, added_by_user_id) VALUES ($1,$2,$3,$3)`, [ctx.tenantId, r.rows[0].id, String(ctx.userId)]);
        await audit(q, ctx, 'event.created', code, { visibility: vis }); return { code, title, status: 'draft', visibility: vis };
      } catch (e) { if (e.code !== '23505') throw e; }
    }
    throw new OrgError(500, 'CODE_FAILED', 'Try again.');
  });
}
async function updateEvent(db, ctx, input) {
  let notes = [];
  const res = await db.asTenant(ctx, async (q) => {
    const e = await load(q, ctx, input.code, true); await run(q, ctx, e); if (e.status === 'cancelled') throw new OrgError(409, 'BAD_TRANSITION', 'A cancelled event cannot be changed.');
    const n = { title: input.title != null ? text(input.title, 'the title', 3, 120) : e.title, details: input.details != null ? text(input.details, 'the details', 0, 2000) : e.details, venue: input.venue != null ? text(input.venue, 'the venue', 0, 160) : e.venue,
      starts: input.starts_at != null ? when(input.starts_at, 'the start') : e.starts_at.toISOString(), ends: input.ends_at != null ? when(input.ends_at, 'the end') : e.ends_at.toISOString(),
      cap: 'capacity' in input ? capacity(input.capacity) : e.capacity, vis: input.visibility ? (input.visibility === 'code' ? 'code' : 'members') : e.visibility };
    if (Date.parse(n.ends) <= Date.parse(n.starts)) throw new OrgError(400, 'INVALID_INPUT', 'The event must end after it starts.');
    if (n.cap != null && n.cap < await taken(q, e.id)) throw new OrgError(409, 'CAPACITY', 'More people are registered than that capacity.');
    await q.query(`UPDATE ${T}events SET title=$2, details=$3, venue=$4, starts_at=$5, ends_at=$6, capacity=$7, visibility=$8, updated_at=now() WHERE id=$1`, [e.id, n.title, n.details, n.venue, n.starts, n.ends, n.cap, n.vis]);
    await promote(q, { ...e, capacity: n.cap }, notes); await audit(q, ctx, 'event.updated', e.public_code, { visibility: n.vis });
    // a change of time or place matters to everyone who has a place or a waiting-list spot
    if (n.starts !== e.starts_at.toISOString() || n.ends !== e.ends_at.toISOString() || n.venue !== e.venue) notes = notes.concat((await q.query(`SELECT user_id FROM ${T}event_registrations WHERE event_id = $1 AND status IN ('registered','waitlisted','invited')`, [e.id])).rows
      .map((r) => ({ userId: r.user_id, kind: 'EVENT_CHANGED', title: `Event updated: ${n.title.slice(0, 80)}`, body: 'The time or place changed. Open the event to check.', route: `/events/${e.public_code}` })));
    return { code: e.public_code, updated: true };
  });
  await NT.emit(notes); return res;
}
const NEXT = { open: ['draft', 'closed'], closed: ['open'], cancelled: [], draft: [] };
async function setStatus(db, ctx, input) {
  const to = String(input.to || '');
  let notes = [];
  const res = await db.asTenant(ctx, async (q) => {
    const e = await load(q, ctx, input.code, true); await run(q, ctx, e);
    const ok = to === 'open' ? ['draft', 'closed'].includes(e.status) : to === 'closed' ? e.status === 'open' : to === 'cancelled' ? e.status !== 'cancelled' : false;
    if (!ok) throw new OrgError(409, 'BAD_TRANSITION', `An event that is ${e.status} cannot become ${to || 'that'}.`);
    const reason = to === 'cancelled' ? text(input.reason, 'the reason', 3, 200) : null;
    await q.query(`UPDATE ${T}events SET status=$2, cancel_reason=$3, updated_at=now() WHERE id=$1`, [e.id, to, reason]);
    if (to === 'open') await promote(q, e, notes); await audit(q, ctx, 'event.' + (to === 'open' ? 'opened' : to), e.public_code, reason ? { reason } : {});
    if (to === 'cancelled') notes = (await q.query(`SELECT user_id FROM ${T}event_registrations WHERE event_id = $1 AND status IN ('registered','waitlisted','invited','checked_in')`, [e.id])).rows
      .map((r) => ({ userId: r.user_id, kind: 'EVENT_CANCELLED', title: `Event cancelled: ${String(e.title || e.public_code).slice(0, 80)}`, body: null, route: `/events/${e.public_code}` }));
    return { code: e.public_code, status: to };
  });
  await NT.emit(notes); return res;
}
async function addOrganiser(db, ctx, input) {
  need(ctx, 'events.manage');
  return db.asTenant(ctx, async (q) => {
    const e = await load(q, ctx, input.code); const uid = String(input.userId || '');
    if (!(await q.query(`SELECT 1 FROM ${T}memberships WHERE tenant_id = $1 AND user_id = $2 AND status = 'active' LIMIT 1`, [ctx.tenantId, uid])).rows[0]) throw new OrgError(409, 'NOT_A_MEMBER', 'Only active members can organise an event.');
    const on = input.active !== false;
    const r = await q.query(`UPDATE ${T}event_organisers SET active = $3 WHERE event_id = $1 AND user_id = $2`, [e.id, uid, on]);
    if (!r.rowCount) { if (!on) throw new OrgError(404, 'NOT_FOUND', 'They are not an organiser.'); await q.query(`INSERT INTO ${T}event_organisers (tenant_id, event_id, user_id, added_by_user_id) VALUES ($1,$2,$3,$4)`, [ctx.tenantId, e.id, uid, String(ctx.userId)]); }
    await audit(q, ctx, on ? 'event.organiser_added' : 'event.organiser_removed', e.public_code, { subject_user_id: uid }); return { code: e.public_code, organiser: on };
  });
}
async function invite(db, ctx, input) {
  let notes = [];
  const res = await db.asTenant(ctx, async (q) => {
    const e = await load(q, ctx, input.code, true); await run(q, ctx, e); if (['cancelled'].includes(e.status)) throw new OrgError(409, 'BAD_TRANSITION', 'This event is cancelled.');
    const uid = String(input.userId || ''); const ex = (await q.query(`SELECT id, status FROM ${T}event_registrations WHERE event_id = $1 AND user_id = $2 FOR UPDATE`, [e.id, uid])).rows[0];
    if (ex && ['registered', 'waitlisted', 'checked_in', 'invited'].includes(ex.status)) throw new OrgError(409, 'ALREADY', 'They are already invited or registered.');
    if (ex) await q.query(`UPDATE ${T}event_registrations SET status='invited', invited_by_user_id=$2, updated_at=now() WHERE id=$1`, [ex.id, String(ctx.userId)]);
    else await q.query(`INSERT INTO ${T}event_registrations (tenant_id, event_id, user_id, status, invited_by_user_id) VALUES ($1,$2,$3,'invited',$4)`, [ctx.tenantId, e.id, uid, String(ctx.userId)]);
    await audit(q, ctx, 'event.invited', e.public_code, { subject_user_id: uid });
    notes = [{ userId: uid, kind: 'EVENT_INVITE', title: `You're invited: ${String(e.title || e.public_code).slice(0, 80)}`, body: null, route: `/events/${e.public_code}` }]; return { code: e.public_code, status: 'invited' };
  });
  await NT.emit(notes); return res;
}
async function registrations(db, ctx, input) {
  return db.asTenant(ctx, async (q) => {
    const e = await load(q, ctx, input.code); await run(q, ctx, e);
    const rows = (await q.query(`SELECT user_id, status, created_at, checked_in_at FROM ${T}event_registrations WHERE event_id = $1 ORDER BY id LIMIT 1000`, [e.id])).rows;
    const c = (s) => rows.filter((r) => r.status === s).length;
    return { code: e.public_code, title: e.title, capacity: e.capacity, counts: { invited: c('invited'), registered: c('registered'), waitlisted: c('waitlisted'), checked_in: c('checked_in'), cancelled: c('cancelled'), declined: c('declined') }, people: rows.map((r) => ({ person_user_id: r.user_id, status: r.status, at: r.created_at, checked_in_at: r.checked_in_at })) };
  });
}
async function checkIn(db, ctx, input) {
  return db.asTenant(ctx, async (q) => {
    const e = await load(q, ctx, input.code, true); await run(q, ctx, e); if (!['open', 'closed'].includes(e.status)) throw new OrgError(409, 'NOT_OPEN', 'Guests can be checked in only for an open or closed event.');
    const uid = String(input.userId || ''); const ex = (await q.query(`SELECT id, status FROM ${T}event_registrations WHERE event_id = $1 AND user_id = $2 FOR UPDATE`, [e.id, uid])).rows[0];
    if (!ex) throw new OrgError(404, 'NOT_FOUND', 'That person has no registration for this event.');
    if (ex.status === 'checked_in') return { code: e.public_code, status: 'checked_in', already: true };
    if (ex.status !== 'registered') throw new OrgError(409, 'NOT_REGISTERED', `Only registered guests can be checked in (this one is ${ex.status}).`);
    await q.query(`UPDATE ${T}event_registrations SET status='checked_in', checked_in_at=now(), checked_in_by_user_id=$2, updated_at=now() WHERE id=$1`, [ex.id, String(ctx.userId)]);
    await audit(q, ctx, 'event.checked_in', e.public_code, { subject_user_id: uid }); return { code: e.public_code, status: 'checked_in' };
  });
}
async function listEvents(db, ctx) {
  need(ctx, 'events.view', 'events.manage');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT e.public_code AS code, e.title, e.details, e.starts_at, e.ends_at, e.venue, e.capacity, e.visibility, e.status,
      (SELECT count(*)::int FROM ${T}event_registrations r WHERE r.event_id = e.id AND r.status IN ('registered','checked_in')) AS going,
      (SELECT r.status FROM ${T}event_registrations r WHERE r.event_id = e.id AND r.user_id = $2) AS my_status,
      ($3 OR EXISTS (SELECT 1 FROM ${T}event_organisers o WHERE o.event_id = e.id AND o.user_id = $2 AND o.active)) AS can_run
    FROM ${T}events e WHERE e.tenant_id = $1 AND (e.status IN ('open','closed','cancelled') OR $3 OR EXISTS (SELECT 1 FROM ${T}event_organisers o WHERE o.event_id = e.id AND o.user_id = $2 AND o.active)) ORDER BY e.starts_at DESC LIMIT 200`,
    [ctx.tenantId, String(ctx.userId), ctx.can('events.manage')])).rows);
}
async function eventDetail(db, ctx, input) {
  need(ctx, 'events.view', 'events.manage');
  return db.asTenant(ctx, async (q) => {
    const e = await load(q, ctx, input.code); const can = await organiser(q, ctx, e);
    if (e.status === 'draft' && !can) throw new OrgError(404, 'NOT_FOUND', 'No event with that code.');
    const my = (await q.query(`SELECT status FROM ${T}event_registrations WHERE event_id = $1 AND user_id = $2`, [e.id, String(ctx.userId)])).rows[0];
    const orgs = can ? (await q.query(`SELECT user_id AS organiser_user_id FROM ${T}event_organisers WHERE event_id = $1 AND active ORDER BY id`, [e.id])).rows : [];
    return pub(e, { going: await taken(q, e.id), my_status: my ? my.status : null, can_run: can, cancel_reason: e.cancel_reason, organisers: orgs });
  });
}
async function registerMember(db, ctx, input) {
  need(ctx, 'events.view');
  return db.asTenant(ctx, async (q) => { const e = await load(q, ctx, input.code); const r = await registerCore(q, ctx.tenantId, e.id, ctx.userId); return { code: e.public_code, ...r }; });
}
async function cancelMember(db, ctx, input) { const sink = []; const r = await db.asTenant(ctx, async (q) => { const e = await load(q, ctx, input.code); return { code: e.public_code, ...(await cancelCore(q, ctx.tenantId, e.id, ctx.userId, sink)) }; }); await NT.emit(sink); return r; }
async function eventsReport(db, ctx) {
  need(ctx, 'events.manage');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT e.public_code AS code, e.title, e.status, e.starts_at, e.capacity,
      count(*) FILTER (WHERE r.status = 'registered')::int AS registered, count(*) FILTER (WHERE r.status = 'checked_in')::int AS checked_in, count(*) FILTER (WHERE r.status = 'waitlisted')::int AS waitlisted, count(*) FILTER (WHERE r.status = 'invited')::int AS invited
    FROM ${T}events e LEFT JOIN ${T}event_registrations r ON r.event_id = e.id WHERE e.tenant_id = $1 GROUP BY e.id ORDER BY e.starts_at DESC LIMIT 100`, [ctx.tenantId])).rows);
}

// ---------------------------------------------------------------- people outside the organisation (signed-in account; no member powers)
async function viaCode(db, userId, code, fn) {
  const c = evCode(code);
  return db.asUser(userId, async (q) => {
    await q.query(`SELECT set_config('howdi_org.lookup_event', $1, true)`, [c]);
    const e = (await q.query(`SELECT id, tenant_id, public_code, title, details, starts_at, ends_at, venue, capacity, visibility, status FROM ${T}events WHERE public_code = $1`, [c])).rows[0];
    await q.query(`SELECT set_config('howdi_org.lookup_event', '', true)`);
    if (!e) throw new OrgError(404, 'NOT_FOUND', 'No event with that code is open to you.');
    return fn(e);
  });
}
const synth = (e, userId) => ({ tenantId: String(e.tenant_id), userId: String(userId), kind: 'other', code: '', bundles: [], can: () => false });
async function lookup(db, userId, input) {
  return viaCode(db, userId, input.code, async (e) => db.asTenant(synth(e, userId), async (q) => {
    const org = (await q.query(`SELECT display_name FROM ${T}tenants WHERE id = $1`, [e.tenant_id])).rows[0];
    const my = (await q.query(`SELECT status FROM ${T}event_registrations WHERE event_id = $1 AND user_id = $2`, [e.id, String(userId)])).rows[0];
    return pub(e, { organisation: org ? org.display_name : '', going: await taken(q, e.id), my_status: my ? my.status : null });
  }));
}
async function registerByCode(db, userId, input) {
  return viaCode(db, userId, input.code, async (e) => db.asTenant(synth(e, userId), async (q) => {
    const r = await registerCore(q, e.tenant_id, e.id, userId);
    await audit(q, synth(e, userId), 'event.registered', e.public_code, { by: 'code_holder' }, 'system'); return { code: e.public_code, ...r };
  }));
}
async function cancelByCode(db, userId, input) { const sink = []; const r = await viaCode(db, userId, input.code, async (e) => db.asTenant(synth(e, userId), async (q) => ({ code: e.public_code, ...(await cancelCore(q, e.tenant_id, e.id, userId, sink)) }))); await NT.emit(sink); return r; }
async function respondInvite(db, userId, input) {
  return viaCode(db, userId, input.code, async (e) => db.asTenant(synth(e, userId), async (q) => {
    // Keep the event -> registration lock order used by registerCore and
    // cancelCore. Locking the invitation first here can deadlock against a
    // concurrent registration/cancellation that already holds the event row.
    const locked = (await q.query(`SELECT id FROM ${T}events WHERE id = $1 AND tenant_id = $2 FOR UPDATE`, [e.id, e.tenant_id])).rows[0];
    if (!locked) throw new OrgError(404, 'NOT_FOUND', 'No event with that code.');
    const ex = (await q.query(`SELECT id FROM ${T}event_registrations WHERE event_id = $1 AND user_id = $2 AND status = 'invited' FOR UPDATE`, [e.id, String(userId)])).rows[0];
    if (!ex) throw new OrgError(404, 'NOT_FOUND', 'You have no open invitation to that event.');
    if (input.accept === false) {
      await q.query(`UPDATE ${T}event_registrations SET status='declined', updated_at=now() WHERE id=$1`, [ex.id]);
      await audit(q, synth(e, userId), 'event.invitation_declined', e.public_code, { via: 'invitation_code' }, 'system');
      return { code: e.public_code, status: 'declined' };
    }
    const result = await registerCore(q, e.tenant_id, e.id, userId);
    await audit(q, synth(e, userId), 'event.invitation_accepted', e.public_code, { via: 'invitation_code', status: result.status }, 'system');
    return { code: e.public_code, ...result };
  }));
}
async function mine(db, userId) {
  return db.asUser(userId, async (q) => (await q.query(`SELECT e.public_code AS code, e.title, e.starts_at, e.ends_at, e.venue, e.status AS event_status, r.status, t.display_name AS organisation
    FROM ${T}event_registrations r JOIN ${T}events e ON e.id = r.event_id JOIN ${T}tenants t ON t.id = r.tenant_id WHERE r.user_id = $1 ORDER BY e.starts_at DESC LIMIT 100`, [String(userId)])).rows);
}

// ---- sessions (the schedule inside an event). Organisers add and remove them; everyone who can see the event reads them. A change tells people who hold a place.
const SC = /^SES-[A-Z2-7]{6}$/;
async function listSessions(db, ctx, input) {
  need(ctx, 'events.view', 'events.manage');
  return db.asTenant(ctx, async (q) => {
    const e = await load(q, ctx, input.code); if (e.status === 'draft' && !(await organiser(q, ctx, e))) throw new OrgError(404, 'NOT_FOUND', 'No event with that code.');
    return (await q.query(`SELECT public_code AS code, title, room, host_note, starts_at, ends_at FROM ${T}event_sessions WHERE event_id = $1 AND status = 'active' ORDER BY starts_at, id LIMIT 200`, [e.id])).rows;
  });
}
async function addSession(db, ctx, input) {
  const title = text(input.title, 'the session title', 3, 120), room = input.room ? text(input.room, 'the room', 1, 80) : '', host = input.host_note ? text(input.host_note, 'the host note', 1, 160) : '';
  const starts = when(input.starts_at, 'the start'), ends = when(input.ends_at, 'the end'); if (Date.parse(ends) <= Date.parse(starts)) throw new OrgError(400, 'INVALID_INPUT', 'The session must end after it starts.');
  let notes = [];
  const res = await db.asTenant(ctx, async (q) => {
    const e = await load(q, ctx, input.code, true); await run(q, ctx, e); if (['cancelled'].includes(e.status)) throw new OrgError(409, 'BAD_TRANSITION', 'A cancelled event cannot be changed.');
    if (Date.parse(starts) < e.starts_at.getTime() || Date.parse(ends) > e.ends_at.getTime()) throw new OrgError(400, 'OUTSIDE_EVENT', 'A session must fall within the event\'s start and end.');
    if ((await q.query(`SELECT count(*)::int n FROM ${T}event_sessions WHERE event_id = $1 AND status = 'active'`, [e.id])).rows[0].n >= 100) throw new OrgError(409, 'LIMIT', 'An event can have up to 100 sessions.');
    for (let k = 0; k < 5; k++) {
      const c = newCode('SES');
      try {
        await q.query(`INSERT INTO ${T}event_sessions (tenant_id, event_id, public_code, title, room, host_note, starts_at, ends_at, created_by_user_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [ctx.tenantId, e.id, c, title, room, host, starts, ends, String(ctx.userId)]);
        await audit(q, ctx, 'event.session_added', e.public_code, { session: c });
        if (e.status === 'open') notes = await holders(q, e, 'Schedule updated: ');
        return { code: c, event: e.public_code, title, starts_at: starts, ends_at: ends };
      } catch (er) { if (er.code !== '23505') throw er; }
    }
    throw new OrgError(500, 'CODE_FAILED', 'Try again.');
  });
  await NT.emit(notes); return res;
}
async function removeSession(db, ctx, input) {
  const c = String(input.session || '').trim().toUpperCase(); if (!SC.test(c)) throw new OrgError(400, 'INVALID_INPUT', 'Check the session code.');
  let notes = [];
  const res = await db.asTenant(ctx, async (q) => {
    const e = await load(q, ctx, input.code, true); await run(q, ctx, e);
    const r = await q.query(`UPDATE ${T}event_sessions SET status='removed' WHERE event_id=$1 AND public_code=$2 AND status='active'`, [e.id, c]); if (!r.rowCount) throw new OrgError(404, 'NOT_FOUND', 'No such session in this event.');
    await audit(q, ctx, 'event.session_removed', e.public_code, { session: c }); if (e.status === 'open') notes = await holders(q, e, 'Schedule updated: '); return { code: e.public_code, session: c, removed: true };
  });
  await NT.emit(notes); return res;
}
const holders = async (q, e, prefix) => (await q.query(`SELECT user_id FROM ${T}event_registrations WHERE event_id = $1 AND status IN ('registered','waitlisted','checked_in')`, [e.id])).rows
  .map((r) => ({ userId: r.user_id, kind: 'EVENT_CHANGED', title: `${prefix}${String(e.title).slice(0, 80)}`, body: 'The programme changed. Open the event to check.', route: `/events/${e.public_code}` }));
// ---- attendance report for ONE event: who came, who did not, volunteers, sessions. Counts and the organiser's own list only.
async function attendance(db, ctx, input) {
  return db.asTenant(ctx, async (q) => {
    const e = await load(q, ctx, input.code); await run(q, ctx, e);
    const rows = (await q.query(`SELECT user_id, status, checked_in_at FROM ${T}event_registrations WHERE event_id = $1 ORDER BY id LIMIT 5000`, [e.id])).rows;
    const n = (s) => rows.filter((r) => r.status === s).length; const over = e.ends_at.getTime() < Date.now();
    const vol = (await q.query(`SELECT s.status, count(*)::int n FROM ${T}volunteer_signups s JOIN ${T}volunteer_opportunities o ON o.id = s.opportunity_id WHERE o.event_id = $1 GROUP BY s.status`, [e.id])).rows;
    const sessions = (await q.query(`SELECT count(*)::int n FROM ${T}event_sessions WHERE event_id = $1 AND status = 'active'`, [e.id])).rows[0].n;
    const expected = n('registered') + n('checked_in');
    return { code: e.public_code, title: e.title, status: e.status, ended: over, capacity: e.capacity, sessions,
      counts: { invited: n('invited'), registered: n('registered'), checked_in: n('checked_in'), waitlisted: n('waitlisted'), cancelled: n('cancelled'), declined: n('declined'), no_show: over ? n('registered') : null },
      attendance_rate: over && expected ? Math.round((n('checked_in') / expected) * 100) : null, volunteers: Object.fromEntries(vol.map((v) => [v.status, v.n])),
      checked_in: rows.filter((r) => r.status === 'checked_in').map((r) => ({ person_user_id: r.user_id, at: r.checked_in_at })) };
  });
}
const GET = { list: 'listEvents', detail: 'eventDetail', registrations: 'registrations', report: 'eventsReport', sessions: 'listSessions', attendance: 'attendance' };
const POST = { create: 'createEvent', update: 'updateEvent', status: 'setStatus', organisers: 'addOrganiser', invite: 'invite', checkin: 'checkIn', register: 'registerMember', cancel: 'cancelMember', 'sessions/add': 'addSession', 'sessions/remove': 'removeSession' };
module.exports = { listSessions, addSession, removeSession, attendance, createEvent, updateEvent, setStatus, addOrganiser, invite, registrations, checkIn, listEvents, eventDetail, registerMember, cancelMember, eventsReport, lookup, registerByCode, cancelByCode, respondInvite, mine, newCode, GET, POST };
