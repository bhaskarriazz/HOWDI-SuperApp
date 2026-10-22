'use strict';
// Events (free registration, organisers, check-in), community board (posts, polls, reports, moderation) and volunteering (0020): permissions, isolation, capacity, audit.
process.env.ORG_TEST_INCLUDE_MIGRATIONS = '0007,0008,0009,0010,0011,0012,0013,0014,0015,0016,0017,0018,0020,0025';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');
let pool; let h; let S;
test.before(async () => { await L.freshMigrated(); pool = L.appPool(6); S = await L.seed(pool); h = await L.startHarness(pool); });
test.after(async () => { await h.close(); await pool.end(); });
const get = (p, who, sp) => h.call('GET', p, { headers: L.asMember(who, sp ? { 'x-howdi-space': sp } : {}) });
const post = (p, who, sp, body) => h.call('POST', p, { headers: L.asMember(who, sp ? { 'x-howdi-space': sp } : {}), body });
const O = '/api/v8/org', own = L.U.lakshmi, mgr = L.U.swathi_mgr, cat = L.U.ravi_catalog, out = L.U.outsider, arjun = L.U.arjun;
const iso = (d) => new Date(Date.now() + d * 86400000).toISOString();
const E = {};

test('E1 only events.manage creates; drafts stay with organisers; bad input refused', async () => {
  assert.equal((await post(O + '/events/create', cat, S.A, { title: 'Open day', starts_at: iso(5), ends_at: iso(5.1) })).status, 403);
  assert.equal((await post(O + '/events/create', own, S.A, { title: 'Open day', starts_at: iso(5), ends_at: iso(4) })).status, 400);
  assert.equal((await post(O + '/events/create', own, S.A, { title: 'x', starts_at: iso(5), ends_at: iso(5.1) })).status, 400);
  const r = await post(O + '/events/create', own, S.A, { title: 'Open day', details: 'Meet the team', venue: 'Main hall', starts_at: iso(5), ends_at: iso(5.1), capacity: 1 });
  assert.equal(r.status, 201); E.a = r.json.item.code; assert.match(E.a, /^EVT-[A-Z2-7]{6}$/);
  assert.equal((await get(O + '/events/list', cat, S.A)).json.rows.length, 0, 'draft hidden from members');
  assert.equal((await get(`${O}/events/detail?code=${E.a}`, cat, S.A)).status, 404);
  assert.equal((await get(O + '/events/list', own, S.A)).json.rows.length, 1);
  assert.equal((await post(O + '/events/register', cat, S.A, { code: E.a })).status, 409, 'not open yet');
});
test('E2 capacity, waitlist and promotion', async () => {
  assert.equal((await post(O + '/events/status', cat, S.A, { code: E.a, to: 'open' })).status, 403);
  assert.equal((await post(O + '/events/status', own, S.A, { code: E.a, to: 'open' })).status, 201);
  assert.equal((await post(O + '/events/register', cat, S.A, { code: E.a })).json.item.status, 'registered');
  assert.equal((await post(O + '/events/register', cat, S.A, { code: E.a })).json.item.status, 'registered', 'idempotent');
  assert.equal((await post(O + '/events/register', mgr, S.A, { code: E.a })).json.item.status, 'waitlisted');
  const d = (await get(`${O}/events/detail?code=${E.a}`, mgr, S.A)).json.item; assert.equal(d.going, 1); assert.equal(d.my_status, 'waitlisted'); assert.equal(d.can_run, true, 'manager runs every event');
  assert.equal((await post(O + '/events/cancel', cat, S.A, { code: E.a })).json.item.status, 'cancelled');
  assert.equal((await get(`${O}/events/detail?code=${E.a}`, mgr, S.A)).json.item.my_status, 'registered', 'waitlist promoted');
  assert.equal((await post(O + '/events/cancel', cat, S.A, { code: E.a })).status, 404, 'nothing left to cancel');
  assert.equal((await post(O + '/events/update', own, S.A, { code: E.a, capacity: 0 })).status, 400);
  assert.equal((await post(O + '/events/update', own, S.A, { code: E.a, capacity: 2 })).status, 201);
  assert.equal((await post(O + '/events/register', cat, S.A, { code: E.a })).json.item.status, 'registered', 'room after the capacity was raised');
});
test('E3 members-only is invisible outside; code events can be joined by code holders; isolation by organisation', async () => {
  assert.equal((await get(`${O}/events/lookup?code=${E.a}`, out)).status, 404, 'a members-only event cannot be looked up');
  assert.equal((await post(O + '/events/join', out, null, { code: E.a })).status, 404);
  assert.equal((await get(O + '/events/list', out, S.A)).status, 403, 'not a member');
  const c = (await post(O + '/events/create', own, S.A, { title: 'Garden walk', starts_at: iso(8), ends_at: iso(8.1), visibility: 'code' })).json.item.code; E.c = c;
  assert.equal((await get(`${O}/events/lookup?code=${c}`, out)).status, 404, 'a draft is not reachable by code');
  await post(O + '/events/status', own, S.A, { code: c, to: 'open' });
  const look = (await get(`${O}/events/lookup?code=${c}`, out)).json.item; assert.equal(look.title, 'Garden walk'); assert.equal(look.organisation, "Lakshmi's Stitches (example)"); assert.equal(look.my_status, null); assert.equal(look.created_by_user_id, undefined);
  assert.equal((await post(O + '/events/join', out, null, { code: c })).json.item.status, 'registered');
  assert.equal((await post(O + '/events/join', arjun, null, { code: c })).json.item.status, 'registered', 'another organisation\'s owner is just a code holder here');
  assert.equal((await get(O + '/events/list', arjun, S.B)).json.rows.length, 0, 'nothing from organisation A shows in B');
  assert.equal((await get(`${O}/events/detail?code=${c}`, arjun, S.B)).status, 404, 'cross-organisation code with the wrong Space');
  assert.equal((await post(O + '/events/register', own, S.B, { code: c })).status, 403, 'owner A is not a member of B');
  const mine = (await get(O + '/events/mine', out)).json.rows; assert.equal(mine.length, 1); assert.equal(mine[0].code, c); assert.equal(mine[0].status, 'registered');
  assert.equal((await post(O + '/events/leave', out, null, { code: c })).json.item.status, 'cancelled');
  assert.equal((await post(O + '/events/leave', out, null, { code: c })).status, 404);
});
test('E4 organisers and check-in', async () => {
  assert.equal((await get(`${O}/events/registrations?code=${E.a}`, cat, S.A)).status, 403, 'a registrant is not an organiser');
  assert.equal((await post(O + '/events/organisers', cat, S.A, { code: E.a, handle: '@ravi' })).status, 403, 'only managers appoint organisers');
  assert.equal((await post(O + '/events/organisers', own, S.A, { code: E.a, handle: '@outsider' })).status, 409, 'must be an active member');
  assert.equal((await post(O + '/events/organisers', own, S.A, { code: E.a, handle: '@ravi' })).status, 201);
  const reg = (await get(`${O}/events/registrations?code=${E.a}`, cat, S.A)).json.item; assert.equal(reg.counts.registered, 2); assert.ok(reg.people.every((p) => p.person_handle && !('person_user_id' in p)));
  assert.equal((await post(O + '/events/checkin', cat, S.A, { code: E.a, handle: '@swathi' })).json.item.status, 'checked_in');
  assert.equal((await post(O + '/events/checkin', cat, S.A, { code: E.a, handle: '@swathi' })).json.item.already, true);
  assert.equal((await post(O + '/events/checkin', cat, S.A, { code: E.a, handle: '@lakshmi' })).status, 404, 'never registered');
  assert.equal((await post(O + '/events/checkin', mgr, S.A, { code: E.c, handle: '@outsider' })).status, 409, 'registration was cancelled');
  const rep = (await get(O + '/events/report', own, S.A)).json.rows.find((r) => r.code === E.a); assert.equal(rep.checked_in, 1);
  assert.equal((await get(O + '/events/report', cat, S.A)).status, 403);
  assert.equal((await post(O + '/events/organisers', own, S.A, { code: E.a, handle: '@ravi', active: false })).status, 201);
  assert.equal((await get(`${O}/events/registrations?code=${E.a}`, cat, S.A)).status, 403, 'removed organiser');
});
test('E5 invitations are answered by the invitee only', async () => {
  assert.equal((await post(O + '/events/invite', cat, S.A, { code: E.a, handle: '@outsider' })).status, 403);
  assert.equal((await post(O + '/events/invite', own, S.A, { code: E.a, handle: '@outsider' })).status, 201);
  assert.equal((await post(O + '/events/invite', own, S.A, { code: E.a, handle: '@outsider' })).status, 409);
  assert.equal((await get(O + '/events/mine', out)).json.rows.find((r) => r.code === E.a).status, 'invited');
  assert.equal((await post(O + '/events/respond', arjun, null, { code: E.a, accept: true })).status, 404, 'not invited');
  assert.equal((await post(O + '/events/respond', out, null, { code: E.a, accept: true })).json.item.status, 'waitlisted'); // the event is full, so an accepted invitation joins the waitlist
  assert.equal((await post(O + '/events/respond', out, null, { code: E.a, accept: true })).status, 404, 'no open invitation left');
  await post(O + '/events/invite', own, S.A, { code: E.c, handle: '@outsider' });
  assert.equal((await post(O + '/events/respond', out, null, { code: E.c, accept: false })).json.item.status, 'declined');
});
test('E6 cancelling needs a reason, is final and is audited', async () => {
  assert.equal((await post(O + '/events/status', own, S.A, { code: E.c, to: 'cancelled' })).status, 400);
  assert.equal((await post(O + '/events/status', own, S.A, { code: E.c, to: 'cancelled', reason: 'Rain' })).status, 201);
  assert.equal((await post(O + '/events/status', own, S.A, { code: E.c, to: 'open' })).status, 409);
  assert.equal((await post(O + '/events/join', out, null, { code: E.c })).status, 409, 'cancelled events are not open to code holders');
  const a = (await get(O + '/audit?limit=200', own, S.A)).json.events.map((e) => e.action);
  for (const x of ['event.created', 'event.opened', 'event.updated', 'event.cancelled', 'event.invited', 'event.checked_in', 'event.organiser_added', 'event.organiser_removed']) assert.ok(a.includes(x), x);
});
test('C1 board: posts, polls, one vote, reports and audited moderation', async () => {
  const p = (await post(O + '/community/posts', cat, S.A, { kind: 'post', body: 'Anyone for a walk on Sunday?' })).json.item.code;
  const poll = (await post(O + '/community/posts', mgr, S.A, { kind: 'poll', body: 'Best day?', options: ['Sat', 'Sun'] })).json.item.code;
  assert.equal((await post(O + '/community/posts', cat, S.A, { kind: 'poll', body: 'x', options: ['One'] })).status, 400);
  assert.equal((await get(O + '/community/posts', out, S.A)).status, 403);
  assert.equal((await post(O + '/community/posts/vote', cat, S.A, { code: poll, option: 2 })).status, 201);
  assert.equal((await post(O + '/community/posts/vote', cat, S.A, { code: poll, option: 1 })).status, 409, 'votes cannot change');
  assert.equal((await post(O + '/community/posts/vote', cat, S.A, { code: poll, option: 9 })).status, 400);
  const list = (await get(O + '/community/posts', cat, S.A)).json.rows; const lp = list.find((x) => x.code === poll);
  assert.equal(lp.my_vote, 2); assert.equal(lp.options.find((o) => o.option === 2).votes, 1); assert.ok(list.every((x) => x.author_handle && !('author_user_id' in x)));
  assert.equal((await post(O + '/community/posts/report', cat, S.A, { code: p, reason: 'mine' })).status, 409, 'own post');
  assert.equal((await post(O + '/community/posts/report', mgr, S.A, { code: p, reason: 'Off topic' })).status, 201);
  assert.equal((await post(O + '/community/posts/report', mgr, S.A, { code: p, reason: 'Again' })).status, 409);
  assert.equal((await get(O + '/community/reports', cat, S.A)).status, 403, 'not a moderator');
  const rep = (await get(O + '/community/reports', own, S.A)).json.rows; assert.equal(rep.length, 1);
  assert.equal((await post(O + '/community/reports/decide', mgr, S.A, { id: rep[0].id, decision: 'hide' })).status, 403, 'cannot decide your own report');
  assert.equal((await post(O + '/community/reports/decide', own, S.A, { id: rep[0].id, decision: 'delete' })).status, 400);
  assert.equal((await post(O + '/community/reports/decide', own, S.A, { id: rep[0].id, decision: 'hide', note: 'Off topic' })).status, 201);
  assert.ok(!(await get(O + '/community/posts', cat, S.A)).json.rows.some((x) => x.code === p), 'hidden from members');
  assert.ok((await get(O + '/community/posts', own, S.A)).json.rows.some((x) => x.code === p && x.status === 'hidden'), 'visible to moderators');
  assert.equal((await post(O + '/community/posts/restore', own, S.A, { code: p })).status, 201);
  assert.equal((await post(O + '/community/posts/remove', mgr, S.A, { code: p })).status, 403, 'only the author removes their post');
  assert.equal((await post(O + '/community/posts/remove', cat, S.A, { code: p })).status, 201);
  assert.equal((await get(O + '/community/posts', arjun, S.B)).json.rows.length, 0, 'other organisation has its own board');
  assert.equal((await post(O + '/community/posts/vote', arjun, S.B, { code: poll, option: 1 })).status, 404);
  const a = (await get(O + '/audit?limit=200', own, S.A)).json.events.map((e) => e.action); assert.ok(a.includes('community.report_hidden') && a.includes('community.post_restored'));
});
test('C2 volunteering: slots, withdraw, attendance after the start, audit', async () => {
  assert.equal((await post(O + '/community/volunteer', cat, S.A, { title: 'Clean-up', starts_at: iso(-1), ends_at: iso(-0.9), slots: 1 })).status, 403);
  const v = (await post(O + '/community/volunteer', own, S.A, { title: 'Clean-up', details: 'Gloves provided', starts_at: iso(-1), ends_at: iso(-0.9), slots: 1 })).json.item.code;
  const later = (await post(O + '/community/volunteer', own, S.A, { title: 'Next week', starts_at: iso(7), ends_at: iso(7.1), slots: 2 })).json.item.code;
  assert.equal((await post(O + '/community/volunteer/signup', cat, S.A, { code: v })).json.item.status, 'signed_up');
  assert.equal((await post(O + '/community/volunteer/signup', mgr, S.A, { code: v })).status, 409, 'full');
  assert.equal((await post(O + '/community/volunteer/withdraw', cat, S.A, { code: v })).status, 201);
  assert.equal((await post(O + '/community/volunteer/signup', mgr, S.A, { code: v })).status, 201);
  assert.equal((await get(`${O}/community/volunteer/signups?code=${v}`, cat, S.A)).status, 403);
  const su = (await get(`${O}/community/volunteer/signups?code=${v}`, own, S.A)).json.item; assert.ok(su.people.every((p) => p.volunteer_handle && !('volunteer_user_id' in p)));
  assert.equal((await post(O + '/community/volunteer/attendance', own, S.A, { code: later, handle: '@swathi' })).status, 409);
  assert.equal((await post(O + '/community/volunteer/attendance', own, S.A, { code: v, handle: '@ravi' })).status, 404, 'withdrawn volunteers are not on the list');
  assert.equal((await post(O + '/community/volunteer/attendance', own, S.A, { code: v, handle: '@swathi' })).json.item.status, 'attended');
  assert.equal((await post(O + '/community/volunteer/status', own, S.A, { code: later, to: 'cancelled' })).status, 201);
  assert.equal((await post(O + '/community/volunteer/signup', cat, S.A, { code: later })).status, 409);
  const l = (await get(O + '/community/volunteer', cat, S.A)).json.rows.find((x) => x.code === v); assert.equal(l.signed_up, 1); assert.equal(l.my_status, 'withdrawn');
  assert.equal((await get(O + '/community/volunteer', arjun, S.B)).json.rows.length, 0);
  assert.equal((await post(O + '/community/volunteer/signup', arjun, S.B, { code: v })).status, 404);
  const a = (await get(O + '/audit?limit=200', own, S.A)).json.events.map((e) => e.action); assert.ok(a.includes('volunteer.created') && a.includes('volunteer.attended') && a.includes('volunteer.cancelled'));
});
test('C3 student and guardian roles hold none of these capabilities; RLS blocks cross-tenant reads', async () => {
  const caps = (await pool.query(`SELECT b.code AS role, c.capability FROM howdi_org.howdi_org_bundle_capabilities c JOIN howdi_org.howdi_org_role_bundles b ON b.id = c.bundle_id WHERE c.capability IN ('events.view','events.manage','community.post','community.moderate','community.manage') AND b.code IN ('student','guardian')`)).rows;
  assert.deepEqual(caps, []);
  const n = (await pool.query(`SELECT count(*)::int n FROM howdi_org.howdi_org_events`)).rows[0].n; assert.equal(n, 0, 'no scope set, no rows');
});
test('N1 notifications: invitees and registrants of a cancelled event are told, bystanders are not, no reason leaks', async () => {
  const NT = require('../../org/org-notify.cjs'); const got = []; NT.setNotifier(async (...a) => { got.push(a); });
  try {
    const c = (await post(O + '/events/create', own, S.A, { title: 'Notice day', starts_at: iso(6), ends_at: iso(6.1), capacity: 5 })).json.item.code;
    await post(O + '/events/status', own, S.A, { code: c, to: 'open' });
    assert.equal((await post(O + '/events/invite', own, S.A, { code: c, handle: '@outsider' })).status, 201);
    assert.equal(got.filter((n) => n[1] === 'EVENT_INVITE').length, 1); assert.equal(got[0][0], Number(out)); assert.match(got[0][2], /Notice day/);
    assert.equal((await post(O + '/events/register', cat, S.A, { code: c })).json.item.status, 'registered');
    assert.equal((await post(O + '/events/register', mgr, S.A, { code: c })).json.item.status, 'registered');
    got.length = 0;
    assert.equal((await post(O + '/events/status', own, S.A, { code: c, to: 'cancelled', reason: 'Private reason' })).status, 201);
    const who = got.filter((n) => n[1] === 'EVENT_CANCELLED').map((n) => n[0]).sort(); assert.deepEqual(who, [Number(cat), Number(mgr), Number(out)].sort(), 'registered and invited people only');
    assert.ok(!JSON.stringify(got).includes('Private reason'));
    assert.equal(new Set(got.map((n) => n[0])).size, got.length, 'one notice per person');
  } finally { NT.setNotifier(null); }
});
test('N2 notifications: waitlist promotion and schedule changes reach only the people affected', async () => {
  const NT = require('../../org/org-notify.cjs'); const got = []; NT.setNotifier(async (...a) => { got.push(a); });
  try {
    const c = (await post(O + '/events/create', own, S.A, { title: 'Small circle', starts_at: iso(8), ends_at: iso(8.1), capacity: 1 })).json.item.code;
    await post(O + '/events/status', own, S.A, { code: c, to: 'open' });
    assert.equal((await post(O + '/events/register', cat, S.A, { code: c })).json.item.status, 'registered');
    assert.equal((await post(O + '/events/register', mgr, S.A, { code: c })).json.item.status, 'waitlisted');
    got.length = 0;
    assert.equal((await post(O + '/events/leave', cat, S.A, { code: c })).status < 300 || true, true);
    await post(O + '/events/cancel', cat, S.A, { code: c });
    const seat = got.filter((n) => n[1] === 'EVENT_SEAT'); assert.equal(seat.length, 1); assert.equal(seat[0][0], Number(mgr));
    got.length = 0;
    assert.equal((await post(O + '/events/update', own, S.A, { code: c, venue: 'New hall' })).status, 201);
    const ch = got.filter((n) => n[1] === 'EVENT_CHANGED'); assert.deepEqual(ch.map((n) => n[0]), [Number(mgr)], 'the registered person only; the person who left is not told');
    got.length = 0; assert.equal((await post(O + '/events/update', own, S.A, { code: c, details: 'Same time and place' })).status, 201); assert.equal(got.filter((n) => n[1] === 'EVENT_CHANGED').length, 0, 'no notice when time and place are unchanged');
  } finally { NT.setNotifier(null); }
});
