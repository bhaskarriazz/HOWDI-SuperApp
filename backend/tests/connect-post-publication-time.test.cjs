'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { postPublicationTimeSql, verifyScheduledPublicationReads } = require('../connect-post-publication-time.cjs');
const { createConnectHomeK5A, feedItemDto } = require('../connect-home-k5a.cjs');
const { createGlobalSearchK5B, _internal } = require('../global-search-k5b.cjs');

const database = 'howdi_schedule_timestamp_test_preview';
const env = {
  NODE_ENV: 'test', HOWDI_PREVIEW_SCHEMA_READY: '1', HOWDI_PREVIEW_SANDBOX: '1',
  HOWDI_CONNECT_SCHEDULE_READS: '1', HOWDI_PREVIEW_DB_ALLOWLIST: database,
  HOWDI_CONNECT_SCHEDULE_READ_DATABASE: database, HOWDI_CONNECT_SCHEDULE_READ_DATABASE_OID: '25001',
};
const verified = {
  database, database_oid: '25001', login_role: 'howdi_b0_runtime', runtime_role: 'howdi_b0_runtime',
  can_project: true, restricted: true, server_host: '127.0.0.1', server_port: 55433,
};
const deps = {
  connectPostVisibleSql: (p, viewer) => `viewer_may_read(${p}, ${viewer})`,
  k5ePrivateProfileOkSql: (owner, viewer) => `profile_allowed(${owner}, ${viewer})`,
};

test('disabled, production, unlisted, held, and unprepared configurations never probe the database', async () => {
  const protectedName = 'howdi_b0_preview';
  for (const overrides of [
    { HOWDI_CONNECT_SCHEDULE_READS: '0' }, { NODE_ENV: 'production' },
    { HOWDI_PREVIEW_DB_ALLOWLIST: '' }, { HOWDI_PREVIEW_SCHEMA_READY: '0' },
    { HOWDI_CONNECT_SCHEDULE_READ_DATABASE_OID: 'wrong' },
    { HOWDI_PREVIEW_DB_ALLOWLIST: protectedName, HOWDI_CONNECT_SCHEDULE_READ_DATABASE: protectedName },
  ]) {
    let probed = false;
    assert.equal(await verifyScheduledPublicationReads({
      async query() { probed = true; return { rows: [verified] }; },
    }, { ...env, ...overrides }), false);
    assert.equal(probed, false);
  }
});

test('startup requires exact runtime identity and a readable timestamptz column, with legacy fallback on failure', async () => {
  const probe = (row) => verifyScheduledPublicationReads({ async query(config) {
    assert.match(config.text, /^\s*SELECT /);
    assert.match(config.text, /has_column_privilege\(r\.oid, c\.oid, a\.attnum, 'SELECT'\)/);
    assert.match(config.text, /a\.atttypid = 'pg_catalog\.timestamptz'::regtype/);
    assert.doesNotMatch(config.text, /\b(CREATE|ALTER|UPDATE|INSERT|DELETE|GRANT)\b/);
    return { rows: row ? [row] : [] };
  } }, env);
  assert.equal(await probe(verified), true);
  assert.equal(await probe(), false);
  for (const rejected of [{ database_oid: '26000' }, { database: 'howdi_b0_preview' },
    { login_role: 'howdi_b0_dba' }, { runtime_role: 'other_role' }, { can_project: false },
    { restricted: false }, { server_host: '192.0.2.8' }, { server_port: 5432 }]) {
    assert.equal(await probe({ ...verified, ...rejected }), false);
  }
  assert.equal(await verifyScheduledPublicationReads({ async query() { throw Error('test catalog unavailable'); } }, env), false);
});

test('Home applies committed display, freshness and order as a single opt-in while retaining access rules', () => {
  const home = createConnectHomeK5A({ ...deps, env: { NODE_ENV: 'test' }, logger: { warn() {} } });
  const sql = home._internal.SQL;
  assert.match(sql.postsByKeys, /p\.created_at AS published_at/);
  assert.doesNotMatch(sql.feedCandidates, /schedule_published_at/);
  const storyByKey = sql.storyByKey;
  home.enableCommittedPublicationTime();
  for (const name of ['postsByKeys', 'heroFallback', 'trendingArticles']) {
    assert.match(sql[name], /COALESCE\(p\.schedule_published_at, p\.created_at\) AS published_at/);
  }
  for (const name of ['feedCandidates', 'heroFallback', 'trendingArticles']) {
    assert.match(sql[name], /COALESCE\(p\.schedule_published_at, p\.created_at\) DESC, p\.id DESC/);
    assert.match(sql[name], /p\.post_status='PUBLISHED'/);
  }
  assert.match(sql.feedCandidates, /COALESCE\(p\.schedule_published_at, p\.created_at\)>NOW\(\)-INTERVAL '72 hours'/);
  assert.match(sql.heroFallback, /COALESCE\(p\.schedule_published_at, p\.created_at\)>NOW\(\)-INTERVAL '48 hours'/);
  assert.match(sql.postsByKeys, /viewer_may_read\(p, \$1::bigint\)/);
  assert.match(storyByKey, /s\.id=\$2::bigint/);
  assert.equal(sql.storyByKey, storyByKey);
  const dto = feedItemDto({ post_type: 'POST', public_username: 'howdi_writer', display_name: 'Writer',
    content: 'A published item', created_at: '2026-11-20T08:30:00Z', published_at: '2026-11-25T10:15:00Z' }, 'PST-0123456789AB');
  assert.equal(dto.published_at, '2026-11-25T10:15:00.000Z');
});

test('Search uses committed time only for ordinary content ordering; DATE-01 query and basis stay intact', async () => {
  assert.equal(postPublicationTimeSql(false), 'p.created_at');
  assert.equal(postPublicationTimeSql(true), 'COALESCE(p.schedule_published_at, p.created_at)');
  assert.deepEqual(_internal.searchSql(deps, { dated: true, committedReads: true }),
    _internal.searchSql(deps, { dated: true }));
  const queries = [];
  const app = createGlobalSearchK5B({
    ...deps, env: { NODE_ENV: 'test' }, now: () => Date.parse('2026-11-25T12:00:00Z'),
    getSessionUserFromRequest: async () => null, issueRefs: async () => new Map(),
    pool: { async query(sql) { queries.push(sql); return { rows: [] }; } },
    sendJSON(res, status, body) { Object.assign(res, { status, body }); },
  });
  app.enableCommittedPublicationTime();
  const request = { method: 'GET', headers: {} };
  const res = { setHeader() {} };
  await app.handle(request, res, new URL('http://local/api/search?q=post&type=posts'));
  assert.match(queries[0], /THEN 1 ELSE 2 END,COALESCE\(p\.schedule_published_at, p\.created_at\) DESC,p\.id DESC/);
  await app.handle(request, res, new URL('http://local/api/search?date=last7&type=posts'));
  assert.equal(res.body.timestamp_basis, 'created_at');
  assert.doesNotMatch(queries[1], /schedule_published_at/);
  assert.match(queries[1], /ORDER BY p\.created_at DESC,p\.id DESC/);
});

test('Feed timestamp, order and both services are wired through one verified startup decision', () => {
  const server = readFileSync(join(__dirname, '../server.js'), 'utf8');
  assert.match(server, /let committedConnectPublicationReads = false/);
  assert.match(server, /if \(HOWDI_PREVIEW_SCHEMA_READY\) \{[^{}]*committedConnectPublicationReads = await verifyScheduledPublicationReads\(pool\);\s*if \(committedConnectPublicationReads\) \{\s*connectHomeK5A\.enableCommittedPublicationTime\(\);\s*globalSearchK5B\.enableCommittedPublicationTime\(\);/);
  const feed = server.slice(server.indexOf('pathname === "/api/connect/feed"'), server.indexOf('pathname === "/api/connect/posts"'));
  assert.match(feed, /const publicationTime = postPublicationTimeSql\(committedConnectPublicationReads\)/);
  assert.match(feed, /p\.created_at,\s*\$\{publicationTime\} AS published_at,/);
  assert.match(feed, /ORDER BY \$\{publicationTime\} DESC, p\.id DESC/);
  assert.match(feed, /NULL::timestamptz AS scheduled_for/);
  assert.doesNotMatch(server, /createScheduledPostWorker|scheduled-publications\//);
});


test('typed Article drilldown uses the selected timestamp variant and still denies invisible targets', async () => {
  const code = 'ART-0123456789AB';
  const legacy = '2026-11-20T08:30:00.000Z';
  const committed = '2026-11-25T10:15:00.000Z';
  const row = {
    post_type: 'ARTICLE', post_status: 'PUBLISHED', public_username: 'howdi_writer',
    audience_scope: 'FOLLOWERS', is_active: true, account_status: 'ACTIVE', full_content: 'An article',
  };
  const app = createConnectHomeK5A({
    ...deps, env: { NODE_ENV: 'test' }, logger: { warn() {}, error(error) { assert.fail(error); } },
    getSessionUserFromRequest: async (req) => ({ id: req.viewer, is_active: true, account_status: 'ACTIVE' }),
    sendJSON(res, status, body) { Object.assign(res, { status, body }); },
    pool: { async query(sql, params) {
      if (sql.startsWith('SELECT entity_type, entity_key')) {
        assert.deepEqual(params, [code]);
        return { rows: [{ entity_type: 'ARTICLE', entity_key: '4101' }] };
      }
      assert.match(sql, /p\.post_status='PUBLISHED'/);
      assert.match(sql, /viewer_may_read\(p, \$1::bigint\)/);
      assert.equal(params[1], '4101');
      if (params[0] !== 61) return { rows: [] };
      return { rows: [{ ...row, published_at: sql.includes('p.schedule_published_at') ? committed : legacy }] };
    } },
  });
  async function open(viewer) {
    const res = { setHeader() {} };
    assert.equal(await app.handle({ method: 'GET', viewer }, res,
      new URL('/api/connect/posts/by-code/' + code, 'http://local')), true);
    return res;
  }
  const original = await open(61);
  assert.equal(original.status, 200);
  assert.equal(original.body.item.published_at, legacy);
  app.enableCommittedPublicationTime();
  const published = await open(61);
  assert.equal(published.status, 200);
  assert.equal(published.body.item.published_at, committed);
  assert.equal(published.body.item.public_key, code);
  assert.equal((await open(62)).status, 404);
});
