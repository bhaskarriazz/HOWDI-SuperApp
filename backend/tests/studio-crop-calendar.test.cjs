'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createStudio } = require('../studio-v8.cjs');

const calendar = '/api/v8/studio/crop-calendar';
const range = '?from=2028-02-29&to=2028-03-04';
const event = { farm_code: 'FRM-AAAAAA', crop_code: 'CRP-AAAAAA', crop: 'Rice', crop_status: 'growing', kind: 'sowing', date: '2028-02-29' };

function setup({ members = {}, query = async () => ({ rows: [] }) } = {}) {
  const queries = [];
  const studio = createStudio({
    pool: { query: async (sql, params) => { queries.push({ sql, params }); return query(sql, params); } },
    getSessionUserFromRequest: async (req) => members[req.session] ?? null,
    sendJSON: (res, status, body) => Object.assign(res, { status, body }),
  });
  return {
    queries,
    async get(search = range, session = 'a', method = 'GET') {
      const res = { headers: {}, setHeader(name, value) { this.headers[name] = value; } };
      assert.equal(await studio.handle({ method, session }, res, new URL(calendar + search, 'http://localhost')), true);
      return res;
    },
  };
}

test('crop calendar requires a session and validates exact bounded dates before looking at records', async () => {
  const h = setup({ members: { a: { id: '11' } } });
  assert.equal((await h.get(range, 'guest')).status, 401);
  assert.equal((await h.get(range, 'a', 'POST')).status, 405);
  for (const invalid of [
    '', '?from=2027-02-29&to=2027-03-01', '?from=2028-02-30&to=2028-03-03',
    '?from=2028-03-03&to=2028-03-01', '?from=2027-01-01&to=2028-01-02',
    '?from=0000-01-01&to=0000-03-03', range + '&from=2028-03-02',
  ]) {
    const response = await h.get(invalid);
    assert.equal(response.status, 400);
    assert.equal(response.body.code, 'INVALID_CALENDAR_RANGE');
  }
  assert.deepEqual(h.queries, []);
});

test('crop calendar binds both records to the authenticated farm owner and projects recorded dates only', async () => {
  const h = setup({
    members: { a: { id: '11' }, b: { id: '12' } },
    query: async (sql, [uid]) => {
      assert.match(sql, /c\.user_id = f\.user_id/);
      assert.match(sql, /f\.user_id = \$1 AND f\.status = 'active' AND NOT c\.removed/);
      assert.match(sql, /event\.event_date BETWEEN \$2::date AND \$3::date/);
      assert.match(sql, /ORDER BY event\.event_date/);
      return { rows: uid === '11' ? [{ ...event, user_id: 11, notes: 'private fixture', district: 'private fixture' }] : [] };
    },
  });
  const a = await h.get();
  const b = await h.get(range + '&user_id=11', 'b');
  assert.equal(a.headers['Cache-Control'], 'private, no-store');
  assert.deepEqual(h.queries.map(({ params }) => params), [
    ['11', '2028-02-29', '2028-03-04', 1001],
    ['12', '2028-02-29', '2028-03-04', 1001],
  ]);
  assert.deepEqual(a.body, {
    status: 'success', visibility: 'private', from: '2028-02-29', to: '2028-03-04', events: [event], truncated: false,
  });
  assert.deepEqual(b.body.events, []);
});

test('crop calendar marks truncated results and fails closed when its existing storage is unavailable', async () => {
  const members = { a: { id: '11' } };
  const large = await setup({ members, query: async () => ({ rows: Array(1001).fill(event) }) }).get();
  assert.equal(large.body.events.length, 1000);
  assert.equal(large.body.truncated, true);
  const missing = await setup({ members, query: async () => { throw Object.assign(new Error('private fixture error'), { code: '42P01' }); } }).get();
  assert.equal(missing.status, 503);
  assert.equal(missing.body.code, 'CROP_CALENDAR_UNAVAILABLE');
  assert.doesNotMatch(JSON.stringify(missing.body), /fixture error/);
});
