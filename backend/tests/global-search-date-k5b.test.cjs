'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createGlobalSearchK5B, _internal } = require('../global-search-k5b.cjs');

const key = 'test-only-cursor-key-01234567890123456789';
const cpf = (owner, viewer) => `profile_allowed(${owner},${viewer})`;
const cpv = (post, viewer) => `post_allowed(${post},${viewer})`;
const session = (id) => ({ id, is_active: true, account_status: 'ACTIVE' });
const post = (id, extra) => ({
  internal_key: id, date_key: id, date_at: '2026-11-25T07:10:11.000001Z', post_type: 'POST',
  post_status: 'PUBLISHED', audience_scope: 'EVERYONE', public_username: 'howdi_maker', content: 'Pottery',
  is_active: true, account_status: 'ACTIVE', ...extra,
});

function fixture({ query = () => [], env = { HOWDI_HOME_CURSOR_KEY: key }, now = Date.parse('2026-11-25T18:29:30Z') } = {}) {
  const calls = [];
  const service = createGlobalSearchK5B({
    env, now: () => now, k5ePrivateProfileOkSql: cpf, connectPostVisibleSql: cpv,
    pool: { query: async (sql, params) => { calls.push({ sql, params }); return { rows: query(sql, params) }; } },
    getSessionUserFromRequest: async (req) => req.viewer,
    sendJSON: (res, status, body) => Object.assign(res, { status, body }),
    issueRefs: async (type, keys) => new Map(keys.map((id, index) => [
      String(id), `${type === 'ARTICLE' ? 'ART' : 'PST'}-${(index + 1).toString(16).padStart(12, 'A')}`,
    ])),
  });
  return {
    calls,
    advance: (milliseconds) => { now += milliseconds; },
    async get(query, viewer = session(5), headers) {
      const res = { headers: new Map(), setHeader(name, value) { this.headers.set(name, value); } };
      assert.equal(await service.handle({ method: 'GET', viewer, headers }, res, new URL(`http://local/api/search?${query}`)), true);
      return res;
    },
  };
}

test('dated search uses the existing post audience, Discover Vibe and profile floors plus stricter publication gates', () => {
  const deps = { connectPostVisibleSql: cpv, k5ePrivateProfileOkSql: cpf };
  const dated = _internal.searchSql(deps, { dated: true });
  const floor = _internal.k5aFragments(deps);
  for (const type of ['posts', 'articles']) {
    assert.ok(dated[type].includes(floor.POST_WHERE));
    assert.match(dated[type], /AND p\.post_status='PUBLISHED' AND p\.created_at <= NOW\(\)/);
    assert.match(dated[type], /\(p\.created_at,p\.id\) < \(\$9::timestamptz,\$10::bigint\)/);
    assert.match(dated[type], /ORDER BY p\.created_at DESC,p\.id DESC LIMIT \$3/);
  }
  assert.ok(dated.vibes.includes(floor.VIBE_WHERE));
  assert.match(dated.vibes, /v\.moderation_status='clear' AND v\.manual_review_required IS FALSE/);
  assert.match(dated.vibes, /v\.age_restricted IS FALSE AND v\.age_min=0 AND v\.sensitive_content IS FALSE/);
  assert.match(dated.vibes, /vibe_content_safety_state/);
  assert.match(dated.vibes, /vibe_block_relationships/);
  assert.match(dated.vibes, /\(v\.published_at,v\.id\) < \(\$9::timestamptz,\$10::uuid\)/);
  for (const sql of Object.values(dated)) {
    assert.match(sql, /\$5::date::timestamp AT TIME ZONE \$7::text/);
    assert.match(sql, /\$6::date::timestamp AT TIME ZONE \$7::text/);
    assert.match(sql, /LOWER\(cp\.public_username\) = \$8::text/);
    assert.doesNotMatch(sql, /howdi_connect_stories|howdi_connect_story_highlights/);
  }
});

test('a rejected presented session cannot switch date search to guest', async () => {
  const h = fixture();
  const result = await h.get('type=posts&date=last7', null, { authorization: 'Bearer unit-expired' });
  assert.equal(result.status, 401);
  assert.equal(result.body.code, 'SIGN_IN_REQUIRED');
  assert.equal(h.calls.length, 0);
});

test('date presets use the selected local day and bind the exact creator and escaped text', async () => {
  const h = fixture();
  const r = await h.get('type=posts&date=last7&time_zone=Asia%2FKolkata&creator=%40HOWDI_MAKER&q=C%25Y&limit=2');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('Cache-Control'), 'private, no-store');
  assert.equal(r.body.timestamp_basis, 'created_at');
  const args = h.calls[0].params;
  assert.deepEqual(args.slice(0, 6), [5, 'c\\%y', 3, 'c%y', '2026-11-19', '2026-11-26']);
  assert.match(args[6], /^Asia\/(?:Kolkata|Calcutta)$/);
  assert.deepEqual(args.slice(7), ['howdi_maker', null, null]);
});

test('custom end date is inclusive without assuming a 24-hour timezone offset', async () => {
  const h = fixture();
  const r = await h.get('type=vibes&date=custom&from=2026-11-01&to=2026-11-01&time_zone=America%2FNew_York', null);
  assert.equal(r.status, 200);
  assert.equal(r.body.timestamp_basis, 'published_at');
  assert.deepEqual(h.calls[0].params, [0, '', 11, '', '2026-11-01', '2026-11-02', 'America/New_York', null, null, null]);
});

test('date cursor is opaque, stays on the original bounds across midnight, and preserves microseconds', async () => {
  const first = '701010202';
  const second = '701010201';
  const h = fixture({ query: (sql, args) => args[9] ? [post(second)] : [post(first), post(second)] });
  const params = 'type=posts&date=yesterday&time_zone=Asia%2FKolkata&limit=1';
  const r = await h.get(params);
  assert.equal(r.status, 200);
  assert.equal(r.body.has_more, true);
  assert.match(r.body.next_cursor, /^hc1\.[\w-]+$/);
  assert.equal(Object.hasOwn(r.body.results[0], 'date_key'), false);
  assert.doesNotMatch(JSON.stringify(r.body), /70101020[12]/);
  h.advance(60_000);
  const next = await h.get(`${params}&cursor=${r.body.next_cursor}`);
  assert.equal(next.status, 200);
  assert.equal(next.body.has_more, false);
  assert.deepEqual(h.calls[1].params.slice(4, 6), h.calls[0].params.slice(4, 6));
  assert.deepEqual(h.calls[1].params.slice(8), ['2026-11-25T07:10:11.000001Z', first]);
});

test('each page derives its viewer from the session and refuses a cursor issued for another account or filter', async () => {
  const h = fixture({ query: () => [post('43'), post('42')] });
  const params = 'type=posts&date=last7&limit=1';
  const first = await h.get(params);
  const query = `${params}&cursor=${first.body.next_cursor}`;
  for (const [qs, viewer] of [[query, session(6)], [query, null], [query.replace('last7', 'last30'), session(5)]]) {
    const r = await h.get(qs, viewer);
    assert.equal(r.status, 400);
    assert.equal(r.body.code, 'INVALID_DATE_CURSOR');
  }
  assert.equal(h.calls.length, 1);
  h.advance(16 * 60_000);
  assert.equal((await h.get(query)).body.code, 'INVALID_DATE_CURSOR');
  assert.equal(h.calls.length, 1);
});

test('invalid date filters and unsupported Story and Highlight remain unavailable without a database query', async () => {
  const h = fixture();
  for (const query of [
    'date=custom&from=2026-02-30&to=2026-03-01',
    'date=custom&from=2026-03-01&to=2026-02-01',
    'date=yesterday&time_zone=No%2FSuch_Zone',
    'date=yesterday&date=last7',
    'date=last7&creator=%40%40incorrect',
  ]) {
    assert.equal((await h.get('type=posts&' + query)).body.code, 'INVALID_DATE_FILTER');
  }
  for (const type of ['stories', 'highlights', 'products']) {
    assert.equal((await h.get(`type=${type}&date=last7`)).body.code, 'DATE_SEARCH_UNSUPPORTED');
  }
  assert.equal(h.calls.length, 0);
});

test('unconfigured cursor keys and unavailable date storage fail closed', async () => {
  const h = fixture({ env: { NODE_ENV: 'production' } });
  assert.equal((await h.get('type=articles&date=last30')).status, 503);
  assert.equal(h.calls.length, 0);
  const offline = fixture({ query: () => { throw new Error('fixture with private database diagnostic'); } });
  const r = await offline.get('type=vibes&date=last30');
  assert.equal(r.status, 503);
  assert.equal(r.body.code, 'DATE_SEARCH_UNAVAILABLE');
  assert.doesNotMatch(JSON.stringify(r.body), /private database diagnostic/);
});
