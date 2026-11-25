'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { createConnectHomeK5A } = require('../connect-home-k5a.cjs');
const { createGlobalSearchK5B, _internal } = require('../global-search-k5b.cjs');

const server = readFileSync(join(__dirname, '../server.js'), 'utf8');
const deps = {
  connectPostVisibleSql: (post, actor) => `permission_floor(${post},${actor})`,
  k5ePrivateProfileOkSql: (account, actor) => `private_profile_floor(${account},${actor})`,
};
const baseRow = {
  post_type: 'POST', content: 'Synthetic Connect post', account_status: 'ACTIVE', is_active: true,
  public_username: 'howdi_writer', display_name: 'Writer', audience_scope: 'EVERYONE',
};
const rows = [
  { ...baseRow, internal_key: '15', post_status: 'SCHEDULED', scheduled_for: '2026-11-21T09:00:00Z' },
  { ...baseRow, internal_key: '16', post_status: 'PUBLISHED', published_at: '2026-11-25T09:00:00Z' },
];

test('Home and both search modes require publication while retaining the viewer permission floor', () => {
  const home = createConnectHomeK5A({ ...deps, env: { NODE_ENV: 'test' } })._internal.SQL;
  const search = _internal.searchSql(deps);
  const dated = _internal.searchSql(deps, { dated: true });
  for (const sql of [home.feedCandidates, home.postsByKeys, home.heroFallback, home.trendingArticles,
    search.posts, search.articles, dated.posts, dated.articles]) {
    assert.match(sql, /p\.post_status='PUBLISHED'/);
    assert.match(sql, /permission_floor\(p,\$1::bigint\)/);
    assert.match(sql, /private_profile_floor\(p\.user_id,\$1::bigint\)/);
    assert.doesNotMatch(sql, /scheduled_for|SCHEDULED/);
  }
});

test('a Home session created before cutover does not project or mint a ref for a scheduled candidate', async () => {
  let issued;
  const home = createConnectHomeK5A({
    ...deps, env: { NODE_ENV: 'test' }, pool: { async query(sql, args) {
      if (sql.includes('SELECT p.id AS internal_key FROM')) return { rows };
      if (sql.includes('RETURNING id')) return { rows: [{ id: 'fixture-feed-session' }] };
      if (sql.includes('FROM howdi_community_posts p')) return { rows };
      if (sql.includes('INSERT INTO howdi_public_refs')) { issued = args[1]; return {}; }
      if (sql.includes('SELECT entity_key, public_code')) {
        return { rows: [{ entity_key: '16', public_code: 'PST-000000000016' }] };
      }
      return {};
    } },
  });
  const result = await home._internal.feedPage(9);
  assert.deepEqual(issued, ['16']);
  assert.deepEqual(result.items.map((item) => item.public_key), ['PST-000000000016']);
});

test('ordinary and date search project only committed rows even when storage supplies a due schedule', async () => {
  for (const query of ['q=Connect&type=posts', 'type=posts&date=last7']) {
    let issued;
    const app = createGlobalSearchK5B({
      ...deps, env: { NODE_ENV: 'test' }, now: () => Date.parse('2026-11-25T17:00:00Z'),
      getSessionUserFromRequest: async () => ({ id: 9, is_active: true, account_status: 'ACTIVE' }),
      pool: { query: async () => ({ rows: rows.map((r) => ({ ...r, date_key: r.internal_key, date_at: '2026-11-25T09:00:00.000000Z' })) }) },
      issueRefs: async (_type, keys) => { issued = keys; return new Map([['16', 'PST-000000000016']]); },
      sendJSON: (res, status, body) => Object.assign(res, { status, body }),
    });
    const response = { setHeader() {} };
    await app.handle({ method: 'GET', headers: {} }, response, new URL('http://local/api/search?' + query));
    assert.equal(response.status, 200);
    assert.deepEqual(issued, ['16']);
    assert.deepEqual(response.body.results.map((item) => item.public_key), ['PST-000000000016']);
  }
});

test('legacy server Feed and interaction helper close due visibility, while Article preview uses only verified owner', () => {
  const predicate = server.slice(server.indexOf('function connectPostVisibleSql('), server.indexOf('function connectRoomVisibleSql('));
  assert.match(predicate, /ownerDraftPreview = false/);
  assert.match(predicate, /viewer\}>0 AND \$\{alias\}\.user_id=\$\{viewer\} AND \$\{alias\}\.post_status IN \('DRAFT','SCHEDULED'\)/);
  assert.doesNotMatch(predicate, /scheduled_for/);
  assert.match(predicate, /K5E_BLOCKED_BETWEEN_SQL/);
  assert.match(predicate, /k5ePrivateProfileOkSql/);
  const feed = server.slice(server.indexOf('pathname === "/api/connect/feed"'), server.indexOf('pathname === "/api/connect/posts"'));
  assert.match(feed, /WHERE p\.post_status='PUBLISHED'/);
  assert.match(feed, /NULL::timestamptz AS scheduled_for/);
  assert.match(feed, /postPublicationTimeSql\(committedConnectPublicationReads\)/);
  assert.match(feed, /ORDER BY \$\{publicationTime\} DESC, p\.id DESC/);
  assert.doesNotMatch(feed, /scheduled_for\s*<=/);
  const index = server.indexOf('{ownerDraftPreview:true}');
  assert.match(server.slice(index - 1600, index), /await getSessionUserFromRequest\(req\)/);
  assert.doesNotMatch(server.slice(index - 1600, index), /searchParams\.get\("userId"\)/);
  assert.equal((server.match(/ownerDraftPreview:true/g) || []).length, 1);
});

test('legacy Post and Article writes explicitly reject scheduling while the managed path is unmounted', () => {
  const posts = server.slice(server.indexOf('pathname === "/api/connect/posts"'), server.indexOf('collaboratorUserId,postStatus,null'));
  assert.match(posts, /if\(postStatus==="SCHEDULED"\|\|String\(body\.scheduled_for\?\?body\.scheduledFor\?\?""\)\.trim\(\)\)return sendJSON\(res,503,[^\n]+SCHEDULED_PUBLICATION_UNAVAILABLE/);
  assert.match(posts, /INVALID_POST_STATUS/);
  const articles = server.slice(server.indexOf('req.method==="POST"&&pathname==="/api/connect/articles"'));
  assert.equal((articles.match(/if\(status==="SCHEDULED"\)return sendJSON\(res,503,[^\n]+SCHEDULED_PUBLICATION_UNAVAILABLE/g) || []).length, 2);
});
