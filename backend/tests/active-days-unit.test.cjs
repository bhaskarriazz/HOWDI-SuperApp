'use strict';
// X26 active days — database-free unit tests of the approved contract (see backend/active-days.cjs header).
// Uses a stub pool and a stub response; no network, no PostgreSQL. Run: node --test backend/tests/active-days-unit.test.cjs
const test = require('node:test'); const assert = require('node:assert/strict');
const { createActiveDays, istDay, addDays, mondayOf, RETENTION_DAYS } = require('../active-days.cjs');

test('IST day boundary is decided in UTC+05:30', () => {
  assert.equal(istDay(new Date('2026-10-21T18:29:59Z')), '2026-10-21');
  assert.equal(istDay(new Date('2026-10-21T18:30:00Z')), '2026-10-22');
  assert.equal(istDay(new Date('2026-12-31T18:30:00Z')), '2027-01-01');
});
test('weeks run Monday to Sunday', () => {
  assert.deepEqual(mondayOf('2026-10-19'), { start: '2026-10-19', index: 0 });
  assert.deepEqual(mondayOf('2026-10-25'), { start: '2026-10-19', index: 6 });
  assert.deepEqual(mondayOf('2026-10-26'), { start: '2026-10-26', index: 0 });
  assert.deepEqual(mondayOf('2027-01-01'), { start: '2026-12-28', index: 4 }, 'week spans a year boundary');
});
test('addDays handles month, year and leap boundaries', () => {
  assert.equal(addDays('2028-02-28', 1), '2028-02-29'); assert.equal(addDays('2027-02-28', 1), '2027-03-01');
  assert.equal(addDays('2026-01-01', -1), '2025-12-31'); assert.equal(addDays('2026-10-26', -RETENTION_DAYS), '2026-08-27');
});

// Stub pool: an in-memory (user_id, day) set answering only the statements the module issues.
function harness({ session = { id: 7 }, enabled = true, at = '2026-10-22T05:00:00Z', failQueries = false } = {}) {
  const rows = new Set(); const calls = []; const sent = [];
  const pool = { async query(sql, p = []) {
    calls.push(sql.trim().split(/\s+/).slice(0, 2).join(' ')); if (failQueries) throw new Error('db down');
    if (/^CREATE TABLE/i.test(sql.trim())) return { rows: [] };
    if (/^INSERT/i.test(sql.trim())) { rows.add(`${p[0]}|${p[1]}`); return { rows: [] }; }
    if (/^DELETE/i.test(sql.trim())) { for (const r of [...rows]) { const [u, d] = r.split('|'); if (Number(u) === Number(p[0]) && d < p[1]) rows.delete(r); } return { rows: [] }; }
    if (/MIN\(day\)/i.test(sql)) { const ds = [...rows].filter((r) => Number(r.split('|')[0]) === Number(p[0])).map((r) => r.split('|')[1]).sort(); return { rows: [{ d: ds[0] || null }] }; }
    return { rows: [...rows].filter((r) => { const [u, d] = r.split('|'); return Number(u) === Number(p[0]) && d >= p[1] && d <= p[2]; }).map((r) => ({ d: r.split('|')[1] })) };
  } };
  const mod = createActiveDays({ pool, sendJSON: (res, status, body) => sent.push({ status, body, headers: res.h }), getSessionUserFromRequest: async () => session, now: () => new Date(at), enabled: () => enabled });
  const res = { h: {}, setHeader(k, v) { this.h[k] = v; } };
  const hit = async (method, path) => { sent.length = 0; const handled = await mod.handle({ method }, res, new URL('http://x' + path)); return { handled, out: sent[0] }; };
  return { hit, rows, calls, mod };
}

test('unrelated paths are not handled', async () => { const { hit } = harness(); assert.equal((await hit('GET', '/api/v8/me/other')).handled, false); });
test('wrong method is refused before anything else', async () => {
  const { hit, calls } = harness(); assert.equal((await hit('GET', '/api/v8/me/active-day')).out.status, 405); assert.equal((await hit('POST', '/api/v8/me/active-week')).out.status, 405); assert.equal(calls.length, 0);
});
test('signed-out callers get 401 and nothing is read or written', async () => {
  const { hit, calls } = harness({ session: null }); const r = await hit('POST', '/api/v8/me/active-day'); assert.equal(r.out.status, 401); assert.equal(r.out.body.code, 'SIGN_IN_REQUIRED'); assert.equal(calls.length, 0);
});
test('feature off => 404 ACTIVE_DAYS_DISABLED, no database access', async () => {
  const { hit, calls } = harness({ enabled: false }); const r = await hit('POST', '/api/v8/me/active-day'); assert.equal(r.out.status, 404); assert.equal(r.out.body.code, 'ACTIVE_DAYS_DISABLED'); assert.equal(calls.length, 0);
});
test('POST records today (IST), is idempotent, ignores any client-supplied day, and replies no-store', async () => {
  const { hit, rows } = harness({ at: '2026-10-22T05:00:00Z' }); // Thursday 22 Oct IST
  const a = await hit('POST', '/api/v8/me/active-day?day=2020-01-01'); const b = await hit('POST', '/api/v8/me/active-day');
  assert.equal(a.out.status, 200); assert.deepEqual([...rows], ['7|2026-10-22']); assert.equal(a.out.headers['Cache-Control'], 'no-store');
  assert.deepEqual(a.out.body.week, b.out.body.week);
  assert.deepEqual(a.out.body.week, { days: [false, false, false, true, false, false, false], count: 1, today_index: 3, week_start: '2026-10-19', since: '2026-10-22' });
});
test('days after today in the week are never reported, even if a row exists', async () => {
  const { hit, rows } = harness({ at: '2026-10-22T05:00:00Z' }); rows.add('7|2026-10-24'); rows.add('7|2026-10-20');
  const w = (await hit('GET', '/api/v8/me/active-week')).out.body.week; assert.deepEqual(w.days, [false, true, false, false, false, false, false]); assert.equal(w.count, 1);
});
test('GET never writes; a person sees only their own days', async () => {
  const { hit, rows, calls } = harness({ at: '2026-10-22T05:00:00Z' }); rows.add('8|2026-10-22');
  const w = (await hit('GET', '/api/v8/me/active-week')).out.body.week; assert.equal(w.count, 0); assert.equal(w.since, null); assert.equal(calls.some((c) => /^(INSERT|DELETE)/.test(c)), false);
});
test('rows older than the retention window are deleted on the next record', async () => {
  const { hit, rows } = harness({ at: '2026-10-22T05:00:00Z' }); rows.add('7|2026-08-22'); rows.add('7|2026-08-23'); rows.add('8|2026-01-01'); // cutoff = today - 60 = 2026-08-23
  await hit('POST', '/api/v8/me/active-day');
  assert.equal(rows.has('7|2026-08-23'), true, 'exactly 60 days back is kept'); assert.equal(rows.has('7|2026-08-22'), false, '61 days old is removed');
  assert.equal(rows.has('8|2026-01-01'), true, "another person's rows are untouched");
});
test('database failure => 503 with a generic message (no internals leaked)', async () => {
  const { hit } = harness({ failQueries: true }); const r = await hit('POST', '/api/v8/me/active-day'); assert.equal(r.out.status, 503); assert.equal(r.out.body.code, 'ACTIVE_DAYS_UNAVAILABLE'); assert.doesNotMatch(JSON.stringify(r.out.body), /db down/);
});
