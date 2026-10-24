'use strict';
// Event sessions, event-linked volunteering, attendance report, comments with reports/moderation and the participation history (0025).
process.env.ORG_TEST_INCLUDE_MIGRATIONS = '0007,0008,0009,0010,0011,0012,0013,0014,0015,0016,0017,0018,0020,0025';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');
let pool; let h; let S;
test.before(async () => { await L.freshMigrated(); pool = L.appPool(6); S = await L.seed(pool); h = await L.startHarness(pool); });
test.after(async () => { await h.close(); await pool.end(); });
const get = (p, who, sp) => h.call('GET', p, { headers: L.asMember(who, sp ? { 'x-howdi-space': sp } : {}) });
const post = (p, who, sp, body) => h.call('POST', p, { headers: L.asMember(who, sp ? { 'x-howdi-space': sp } : {}), body });
const O = '/api/v8/org', own = L.U.lakshmi, mgr = L.U.swathi_mgr, cat = L.U.ravi_catalog, arjun = L.U.arjun;
const iso = (d) => new Date(Date.now() + d * 86400000).toISOString();
const E = {};

test('X1 sessions: organiser only, inside the event window, listed to members', async () => {
  const c = await post(O + '/events/create', own, S.A, { title: 'Annual meet', starts_at: iso(5), ends_at: iso(5.5), capacity: 5 }); E.a = c.json.item.code;
  await post(O + '/events/status', own, S.A, { code: E.a, to: 'open' });
  assert.equal((await post(O + '/events/register', cat, S.A, { code: E.a })).json.item.status, 'registered');
  const s = (b) => post(O + '/events/sessions/add', own, S.A, { code: E.a, ...b });
  assert.equal((await post(O + '/events/sessions/add', cat, S.A, { code: E.a, title: 'Keynote', starts_at: iso(5), ends_at: iso(5.1) })).status, 403, 'a member cannot add');
  assert.equal((await s({ title: 'Keynote', starts_at: iso(4), ends_at: iso(4.1) })).status, 400, 'before the event');
  assert.equal((await s({ title: 'Keynote', starts_at: iso(5.1), ends_at: iso(5.05) })).status, 400, 'ends before start');
  const r = await s({ title: 'Keynote', room: 'Hall A', starts_at: iso(5.01), ends_at: iso(5.1) }); assert.equal(r.status, 201); E.s = r.json.item.code; assert.match(E.s, /^SES-/);
  const l = await get(`${O}/events/sessions?code=${E.a}`, cat, S.A); assert.equal(l.json.rows.length, 1); assert.equal(l.json.rows[0].room, 'Hall A');
  assert.equal((await post(O + '/events/sessions/remove', cat, S.A, { code: E.a, session: E.s })).status, 403);
  assert.equal((await post(O + '/events/sessions/remove', own, S.A, { code: E.a, session: E.s })).status, 201);
  assert.equal((await get(`${O}/events/sessions?code=${E.a}`, cat, S.A)).json.rows.length, 0);
  const n = await pool.query(`SELECT count(*)::int n FROM howdi_org.howdi_org_event_sessions`).catch(() => null); void n;
});
test('X2 volunteers linked to an event are run by that event\'s organiser; attendance report', async () => {
  const bad = await post(O + '/community/volunteer', cat, S.A, { title: 'Stewards', starts_at: iso(5), ends_at: iso(5.2), slots: 2, event: E.a });
  assert.equal(bad.status, 403, 'not an organiser');
  assert.equal((await post(O + '/community/volunteer', cat, S.A, { title: 'Stewards', starts_at: iso(5), ends_at: iso(5.2), slots: 2 })).status, 403, 'no event, no manage');
  const v = await post(O + '/community/volunteer', own, S.A, { title: 'Stewards', starts_at: iso(5), ends_at: iso(5.2), slots: 2, event: E.a }); assert.equal(v.status, 201); assert.equal(v.json.item.event, E.a); E.v = v.json.item.code;
  assert.equal((await post(O + '/community/volunteer', own, S.A, { title: 'Stewards', starts_at: iso(5), ends_at: iso(5.2), slots: 2, event: 'EVT-AAAAAA' })).status, 404);
  assert.equal((await post(O + '/community/volunteer/signup', cat, S.A, { code: E.v })).status, 201);
  assert.equal((await get(`${O}/community/volunteer/signups?code=${E.v}`, cat, S.A)).status, 403, 'volunteer cannot see the roster');
  assert.equal((await get(`${O}/community/volunteer/signups?code=${E.v}`, own, S.A)).json.item.people.length, 1);
  assert.equal((await get(`${O}/events/attendance?code=${E.a}`, cat, S.A)).status, 403);
  // People are named by @handle; a raw id in the body is ignored by the server (26-registration R7).
  await post(O + '/events/checkin', own, S.A, { code: E.a, handle: L.HANDLES.get(String(cat)) });
  const a = (await get(`${O}/events/attendance?code=${E.a}`, own, S.A)).json.item; assert.equal(a.counts.checked_in, 1); assert.equal(a.counts.registered, 0); assert.equal(a.volunteers.signed_up, 1); assert.equal(a.ended, false); assert.equal(a.counts.no_show, null);
  assert.equal((await get(`${O}/events/attendance?code=${E.a}`, L.U.outsider, S.B || S.A)).status >= 400, true, 'outsider refused');
});
test('X3 comments: post, list, report, moderate, remove; one organisation cannot see another\'s', async () => {
  const p = await post(O + '/community/posts', own, S.A, { body: 'Welcome all' }); E.p = p.json.item.code;
  const c = await post(O + '/community/comments', cat, S.A, { code: E.p, body: 'Thanks!' }); assert.equal(c.status, 201); E.c = c.json.item.code;
  assert.equal((await post(O + '/community/comments', cat, S.A, { code: E.p, body: '' })).status, 400);
  assert.equal((await get(`${O}/community/comments?code=${E.p}`, mgr, S.A)).json.rows.length, 1);
  assert.equal((await post(O + '/community/comments/report', cat, S.A, { comment: E.c, reason: 'spam' })).status, 409, 'own comment');
  assert.equal((await post(O + '/community/comments/report', mgr, S.A, { comment: E.c, reason: 'looks like spam' })).status, 201);
  assert.equal((await get(O + '/community/comments/reports', cat, S.A)).status, 403);
  const rr = (await get(O + '/community/comments/reports', own, S.A)).json.rows; assert.equal(rr.length, 1);
  assert.equal((await post(O + '/community/comments/decide', mgr, S.A, { id: rr[0].id, decision: 'hide' })).status, 403, 'reporter cannot decide (and manager has moderate? either way refused)');
  assert.equal((await post(O + '/community/comments/decide', own, S.A, { id: rr[0].id, decision: 'hide' })).status, 201);
  assert.equal((await get(`${O}/community/comments?code=${E.p}`, cat, S.A)).json.rows.length, 0, 'hidden for members');
  assert.equal((await get(`${O}/community/comments?code=${E.p}`, own, S.A)).json.rows.length, 1, 'moderator still sees it');
  const c2 = await post(O + '/community/comments', cat, S.A, { code: E.p, body: 'second' });
  assert.equal((await post(O + '/community/comments/remove', mgr, S.A, { comment: c2.json.item.code })).status, 403, 'not yours');
  assert.equal((await post(O + '/community/comments/remove', cat, S.A, { comment: c2.json.item.code })).status, 201);
  const au = await pool.query(`SELECT 1`); void au;
});
test('X4 participation history is the caller\'s own', async () => {
  const hc = (await get(O + '/community/history', cat, S.A)).json.item;
  assert.equal(hc.totals.comments, 2); assert.equal(hc.totals.events_attended, 1); assert.equal(hc.events[0].code, E.a); assert.equal(hc.volunteering.length, 1);
  const hm = (await get(O + '/community/history', arjun, S.A)); assert.ok(hm.status === 200 ? hm.json.item.totals.comments === 0 : hm.status === 403, 'another person sees none of it');
});
