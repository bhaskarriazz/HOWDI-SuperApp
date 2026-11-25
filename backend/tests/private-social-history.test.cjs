'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { createPrivateSocialHistory } = require('../private-social-history.cjs');

const PATH = '/api/v8/me/social-activity';
const SESSION_A = '00000000-0000-4000-8000-000000000001';
const SESSION_B = '00000000-0000-4000-8000-000000000002';
const NOW = Date.parse('2026-11-25T06:00:00Z');
const FIRST = {
  post_id: '244021', activity_kind: 3, occurred_at: '2026-11-25T05:00:00.123456Z',
  post_type: 'POST', public_code: 'PST-00000AFFFFFF', user_id: '9911', media_url: '/private/file',
};
const SECOND = {
  post_id: '218834', activity_kind: 2, occurred_at: '2026-11-25T05:00:00.123456Z',
  post_type: 'ARTICLE', public_code: 'ART-00000ABBBBBB', content: 'source content must not be copied',
};

function fixture({ enabled = true, rows = [FIRST, SECOND], cursorKey = 'fixture-only-key-with-32-characters' } = {}) {
  const calls = [];
  let now = NOW;
  let sessions;
  let dbError = null;
  let releases = 0;
  let sessionReads = 0;
  const app = createPrivateSocialHistory({
    enabled: () => enabled,
    cursorKey,
    now: () => now,
    connectPostVisibleSql(alias, actor) { return `existing_visibility(${alias}.id,${actor})`; },
    getSessionUserFromRequest: async (req) => {
      ++sessionReads;
      if (sessions?.length) return sessions.shift();
      return req.viewer ? { id: req.viewer, __sr04SessionId: req.session } : null;
    },
    sendJSON(res, status, body) { Object.assign(res, { status, body }); },
    pool: {
      async connect() {
        return {
          release() { ++releases; },
          async query(sql, params) {
            calls.push({ sql, params });
            if (!params) return {};
            if (dbError) throw dbError;
            const [actor, , , previous] = params;
            return { rows: actor === '9911' ? previous ? rows.slice(1) : rows : [] };
          },
        };
      },
    },
  });
  return {
    calls, releases: () => releases, sessionReads: () => sessionReads,
    setSessions(list) { sessions = list; },
    setError(error) { dbError = error; },
    ageBy(ms) { now += ms; },
    async request({ viewer = '9911', session = SESSION_A, search = '', method = 'GET' } = {}) {
      const headers = {};
      const res = { setHeader(name, value) { headers[name] = value; } };
      const handled = await app.handle({ method, viewer, session }, res, new URL(PATH + search, 'http://localhost'));
      assert.equal(handled, true);
      return { status: res.status, body: res.body, headers };
    },
  };
}

test('session, supported method and exact request parameters are checked before a history query', async () => {
  const app = fixture();
  assert.equal((await app.request({ viewer: null })).status, 401);
  assert.equal((await app.request({ method: 'DELETE' })).status, 405);
  assert.equal((await app.request({ search: '?userId=9911' })).status, 400);
  assert.equal((await app.request({ search: '?limit=1&limit=4' })).status, 400);
  assert.equal((await app.request({ search: '?limit=500' })).status, 400);
  assert.equal(app.calls.length, 0);
  const off = fixture({ enabled: false });
  assert.equal((await off.request()).body.code, 'SOCIAL_HISTORY_UNAVAILABLE');
  assert.equal(off.calls.length, 0);
  assert.equal((await off.request({ viewer: null })).body.code, 'SOCIAL_HISTORY_UNAVAILABLE');
  assert.equal(off.sessionReads(), 0);
  assert.equal((await app.request({ session: 'invalid' })).status, 401);
  const missingKey = fixture({ cursorKey: null });
  assert.equal((await missingKey.request()).status, 503);
  assert.equal(missingKey.sessionReads(), 0);
});

test('projection reads only current owned facts and requires active, published, independently openable targets', async () => {
  const app = fixture();
  const owner = await app.request();
  assert.equal(owner.status, 200);
  assert.equal(owner.headers['Cache-Control'], 'private, no-store');
  assert.equal(owner.headers.Vary, 'Authorization');
  assert.deepEqual(owner.body.items, [
    { action: 'saved', occurredAt: FIRST.occurred_at, targetType: 'post', targetRef: FIRST.public_code },
    { action: 'liked', occurredAt: SECOND.occurred_at, targetType: 'article', targetRef: SECOND.public_code },
  ]);
  assert.deepEqual((await app.request({ viewer: '9912' })).body.items, []);
  assert.equal(app.calls[0].sql, 'BEGIN READ ONLY');
  const { sql, params } = app.calls.find((call) => call.params);
  assert.equal(params[0], '9911');
  assert.equal((sql.match(/\.user_id=\$1 /g) ?? []).length, 3);
  assert.match(sql, /r\.reaction='LIKE'/);
  assert.match(sql, /p\.post_status='PUBLISHED'/);
  assert.match(sql, /p\.parent_post_id IS NULL/);
  assert.match(sql, /u\.is_active IS TRUE/);
  assert.match(sql, /p\.subscribers_only/);
  assert.match(sql, /p\.subscriber_only/);
  assert.match(sql, /existing_visibility\(p\.id,\$1::bigint\)/);
  assert.match(sql, /JOIN public\.howdi_public_refs r ON r\.entity_key=p\.id::text AND r\.entity_type=p\.post_type/);
  assert.doesNotMatch(sql, /howdi_connect_post_views|vibe_watch|\b(UPDATE|DELETE|INSERT)\b/);
  assert.equal(app.releases(), 2);
});

test('cursor keeps microsecond order and rejects copying between accounts or after expiry', async () => {
  const app = fixture();
  const first = await app.request({ search: '?limit=1' });
  assert.equal(first.body.items.length, 1);
  const { nextCursor } = first.body;
  assert.match(nextCursor, /^hc1\./);
  assert.doesNotMatch(nextCursor, /244021|9911/);
  const query = `?limit=1&cursor=${encodeURIComponent(nextCursor)}`;
  const other = await app.request({ viewer: '9912', search: query });
  assert.equal(other.body.code, 'INVALID_SOCIAL_HISTORY_CURSOR');
  assert.equal((await app.request({ session: SESSION_B, search: query })).body.code, 'INVALID_SOCIAL_HISTORY_CURSOR');
  assert.equal(app.releases(), 1);
  const second = await app.request({ search: query });
  assert.deepEqual(second.body.items.map((row) => row.targetRef), [SECOND.public_code]);
  const params = app.calls.filter((call) => call.params).at(-1).params;
  assert.deepEqual(params.slice(3), [FIRST.occurred_at, FIRST.activity_kind, FIRST.post_id, 2]);
  app.ageBy(31 * 60 * 1000);
  assert.equal((await app.request({ search: query })).status, 410);
  assert.equal(app.releases(), 2);
});

test('session loss after query or unavailable storage returns no private rows', async () => {
  const app = fixture();
  const native = { id: '9911', __sr04SessionId: SESSION_A };
  app.setSessions([native, null]);
  assert.equal((await app.request()).status, 401);
  app.setSessions([native, { ...native, id: '9912' }]);
  assert.equal((await app.request()).status, 401);
  app.setSessions([native, { ...native, __sr04SessionId: SESSION_B }]);
  assert.equal((await app.request()).status, 401);
  app.setError(new Error('private SQL and database details'));
  const result = await app.request();
  assert.equal(result.status, 503);
  assert.equal(Object.hasOwn(result.body, 'items'), false);
  assert.doesNotMatch(JSON.stringify(result.body), /private SQL|database details/);
  assert.equal(app.calls.at(-1).sql, 'ROLLBACK');
  assert.equal(app.releases(), 4);
});

test('untrusted or mismatched source reference fails closed without leaking identities', async () => {
  const app = fixture({ rows: [{ ...FIRST, public_code: 'ART-00000ABBBBBB' }] });
  const result = await app.request();
  assert.equal(result.status, 503);
  assert.equal(Object.hasOwn(result.body, 'items'), false);
});
