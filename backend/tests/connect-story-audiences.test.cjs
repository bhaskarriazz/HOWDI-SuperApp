'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createConnectStoryAudiences, normalizeName, normalizeEmoji, normalizeMemberHandles, audienceCode,
} = require('../connect-story-audiences.cjs');
const requestKey = 'b5d077e8-f095-42de-9c36-88b1a8aaf71e';
const payloadFingerprint = 'a'.repeat(64);
const publishOptions = { requestKey, payloadFingerprint, expectedVersion: 1 };

function createHarness({ actor = { id: 41, is_active: true, account_status: 'ACTIVE' }, schema = true, clientQuery, rateLimit = () => ({ allowed: true }) } = {}) {
  const calls = [];
  const sent = [];
  const client = {
    async query(sql, args = []) {
      const normalized = String(sql).replace(/\s+/g, ' ').trim();
      calls.push({ sql: normalized, args });
      if (/^BEGIN$/.test(normalized)) return { rows: [] };
      if (/^COMMIT$|^ROLLBACK$/.test(normalized)) return { rows: [] };
      if (normalized.includes("set_config('howdi.connect_actor_user_id'")) return { rows: [] };
      return clientQuery ? clientQuery(normalized, args) : { rows: [], rowCount: 0 };
    },
    release() { calls.push({ sql: 'RELEASE', args: [] }); },
  };
  const pool = {
    async query(sql, args = []) {
      calls.push({ sql: String(sql).replace(/\s+/g, ' ').trim(), args, pool: true });
      return { rows: [{ ready: schema }] };
    },
    async connect() { return client; },
  };
  const service = createConnectStoryAudiences({
    pool,
    getSessionUserFromRequest: async () => actor,
    getBody: async (req) => req.body || {},
    rateLimit,
    sendJSON(res, status, body) { sent.push({ status, body }); res.statusCode = status; res.body = body; },
  });
  const request = async (path, method = 'GET', body = {}) => {
    const url = new URL(path, 'http://howdi.test');
    const req = { method, body };
    const res = { setHeader() {} };
    const handled = await service.handle(req, res, url);
    return { handled, status: res.statusCode, body: res.body, calls, sent };
  };
  return { service, request, calls, sent };
}

test('audience input validation rejects overlong names, non-emoji labels and malformed handles', () => {
  assert.equal(normalizeName('  Close   circle  '), 'Close circle');
  assert.throws(() => normalizeName('x'.repeat(49)), { code: 'INVALID_AUDIENCE_NAME' });
  assert.equal(normalizeEmoji('👩‍👩‍👧‍👦'), '👩‍👩‍👧‍👦');
  assert.throws(() => normalizeEmoji('hello😀'), { code: 'INVALID_AUDIENCE_EMOJI' });
  assert.deepEqual(normalizeMemberHandles(['@Alice_1', 'alice_1']), ['alice_1']);
  assert.throws(() => normalizeMemberHandles(['not valid']), { code: 'INVALID_AUDIENCE_MEMBERS' });
  assert.match(audienceCode(), /^aud_[A-Za-z0-9_-]{32}$/);
});

test('unauthenticated audience reads and unavailable schema fail closed', async () => {
  const noActor = createHarness({ actor: null });
  const unauthorized = await noActor.request('/api/connect/story-audiences');
  assert.equal(unauthorized.status, 401);

  const unavailable = createHarness({ schema: false });
  const response = await unavailable.request('/api/connect/story-audiences');
  assert.equal(response.status, 503);
  assert.equal(response.body.code, 'STORY_AUDIENCE_SCHEMA_REQUIRED');
  assert.equal(unavailable.calls.some((x) => x.sql === 'BEGIN'), false);
});

test('readiness SQL pins RLS, restricted ownership, schema and forbidden runtime privileges', async () => {
  const h = createHarness({ schema: false });
  await h.request('/api/connect/story-audiences');
  const sql = h.calls.find((x) => x.pool)?.sql || '';
  assert.match(sql, /relforcerowsecurity/);
  assert.match(sql, /prosecdef/);
  assert.match(sql, /rolcanlogin IS FALSE/);
  assert.match(sql, /has_schema_privilege\(current_user,'public','USAGE'\)/);
  assert.match(sql, /NOT has_schema_privilege\(current_user,'public','CREATE'\)/);
  assert.match(sql, /'TRUNCATE'/);
  assert.match(sql, /'DELETE'/);
  assert.match(sql, /NOT has_table_privilege\(current_user,to_regclass\('public\.howdi_connect_story_audience_snapshots'\),'SELECT'\)/);
});

test('audience request rate limits return 429 before opening a database transaction', async () => {
  const h = createHarness({ rateLimit: () => ({ allowed: false, retryAfterMs: 5200 }) });
  let retryAfter = '';
  const url = new URL('/api/connect/story-audiences/contacts?q=fr', 'http://howdi.test');
  const res = { setHeader(name, value) { if (name === 'Retry-After') retryAfter = value; } };
  const handled = await h.service.handle({ method: 'GET' }, res, url);
  assert.equal(handled, true);
  assert.equal(res.statusCode, 429);
  assert.equal(res.body.code, 'RATE_LIMITED');
  assert.equal(retryAfter, '6');
  assert.equal(h.calls.some((x) => x.sql === 'BEGIN'), false);
});

test('list response contains public handles only and transaction actor comes from session', async () => {
  const h = createHarness({ clientQuery(sql, args) {
    if (sql.includes('SELECT l.audience_code,l.name')) return { rows: [{ audience_code: 'aud_' + 'a'.repeat(32), name: 'Circle', emoji: '💙', show_label_to_recipients: false, updated_at: new Date('2026-11-24T00:00:00Z'), member_count: 1 }] };
    if (sql.includes('SELECT l.audience_code,cp.public_username')) return { rows: [{ audience_code: 'aud_' + 'a'.repeat(32), public_username: 'friend_one', display_name: 'Friend', avatar_url: null, user_id: 88 }] };
    return { rows: [], rowCount: 0 };
  } });
  const response = await h.request('/api/connect/story-audiences');
  assert.equal(response.status, 200);
  assert.equal(response.body.audiences[0].members[0].public_username, 'friend_one');
  assert.equal(JSON.stringify(response.body).includes('user_id'), false);
  assert.equal(JSON.stringify(response.body).includes('"id"'), false);
  assert.ok(h.calls.some((x) => x.sql.includes("set_config('howdi.connect_actor_user_id'" ) && x.args[0] === '41'));
  assert.ok(h.calls.some((x) => x.sql.includes('WHERE l.owner_user_id=$1') && x.args[0] === 41));
});

test('contact search is restricted to active followed discoverable accounts without blocks', async () => {
  const h = createHarness({ clientQuery(sql) {
    if (sql.includes('FROM howdi_connect_follows f')) return { rows: [{ public_username: 'friend_one', display_name: 'Friend', avatar_url: null, selected: true, user_id: 88 }] };
    return { rows: [], rowCount: 0 };
  } });
  const response = await h.request('/api/connect/story-audiences/contacts?q=friend');
  assert.equal(response.status, 200);
  assert.deepEqual(response.body.contacts, [{ public_username: 'friend_one', display_name: 'Friend', avatar_url: null, selected: true }]);
  const sql = h.calls.find((x) => x.sql.includes('FROM howdi_connect_follows f')).sql;
  assert.match(sql, /u\.is_active IS TRUE/);
  assert.match(sql, /cp\.discoverable IS TRUE/);
  assert.match(sql, /NOT EXISTS\(SELECT 1 FROM howdi_connect_profile_blocks/);
  assert.match(sql, /f\.follower_user_id=\$1/);
});

test('creating a list ignores browser owner identity and stores only server-resolved selected accounts', async () => {
  let createdOwner;
  const h = createHarness({ clientQuery(sql, args) {
    if (sql.includes('SELECT u.id AS user_id, cp.public_username')) return { rows: [{ user_id: 77, public_username: 'friend_one', display_name: 'Friend', avatar_url: null }] };
    if (sql.includes('INSERT INTO howdi_connect_story_audience_lists')) {
      createdOwner = args[1];
      return { rows: [{ id: 9, audience_code: args[0], name: args[2], emoji: args[3], show_label_to_recipients: false, updated_at: new Date() }] };
    }
    if (sql.includes('INSERT INTO howdi_connect_story_audience_members')) { assert.equal(args[0], 9); assert.deepEqual(args[1], [77]); return { rows: [], rowCount: 1 }; }
    return { rows: [], rowCount: 0 };
  } });
  const response = await h.request('/api/connect/story-audiences', 'POST', { userId: 999, name: 'Circle', emoji: '💙', members: ['friend_one'] });
  assert.equal(response.status, 201);
  assert.equal(createdOwner, 41);
  assert.equal(response.body.audience.memberCount, 1);
  assert.equal(JSON.stringify(response.body).includes('user_id'), false);
});

test('empty audience lists are rejected before any list write', async () => {
  const h = createHarness();
  const response = await h.request('/api/connect/story-audiences', 'POST', { name: 'Empty', members: [] });
  assert.equal(response.status, 400);
  assert.equal(response.body.code, 'EMPTY_STORY_AUDIENCE');
  assert.equal(h.calls.some((x) => x.sql.startsWith('INSERT INTO howdi_connect_story_audience_lists')), false);
  assert.ok(h.calls.some((x) => x.sql === 'ROLLBACK'));
});

test('cross-owner update is hidden as not found and rolls back', async () => {
  const h = createHarness({ clientQuery(sql) {
    if (sql.includes('SELECT id,audience_code,name,emoji')) return { rows: [] };
    return { rows: [], rowCount: 0 };
  } });
  const response = await h.request('/api/connect/story-audiences/aud_' + 'z'.repeat(32), 'PUT', { name: 'Circle', members: [] });
  assert.equal(response.status, 404);
  assert.equal(response.body.code, 'AUDIENCE_NOT_FOUND');
  assert.ok(h.calls.some((x) => x.sql === 'ROLLBACK'));
  assert.equal(h.calls.some((x) => x.sql.startsWith('UPDATE howdi_connect_story_audience_lists')), false);
});

test('saved-list edits after selection are rejected instead of silently changing recipients', async () => {
  let inserts = 0;
  const h = createHarness({ clientQuery(sql) {
    if (sql.includes('SELECT r.payload_fingerprint')) return { rows: [] };
    if (sql.includes('FROM howdi_connect_story_audience_lists WHERE owner_user_id=$1')) return { rows: [{ id: 4, audience_code: 'aud_' + 'a'.repeat(32), name: 'Circle', emoji: '', version: 2 }] };
    return { rows: [], rowCount: 0 };
  } });
  const result = await h.service.preparePublish(41, 'aud_' + 'a'.repeat(32), async () => { inserts++; return { id: 501 }; }, publishOptions);
  assert.equal(result.ok, false);
  assert.equal(result.code, 'AUDIENCE_CHANGED_REVIEW');
  assert.equal(inserts, 0);
  assert.ok(h.calls.some((x) => x.sql === 'ROLLBACK'));
});

test('named Story publication snapshots exactly the locked list recipients in one transaction', async () => {
  let inserted = false; let snapshotArgs;
  const h = createHarness({ clientQuery(sql, args) {
    if (sql.includes('SELECT r.payload_fingerprint')) return { rows: [] };
    if (sql.includes('FROM howdi_connect_story_audience_lists WHERE owner_user_id=$1')) return { rows: [{ id: 4, audience_code: 'aud_' + 'a'.repeat(32), name: 'Circle', emoji: '💙', version: 1 }] };
    if (sql.includes('SELECT m.member_user_id AS user_id')) return { rows: [{ user_id: 77 }, { user_id: 78 }] };
    if (sql.includes('SELECT COUNT(*)::int AS n')) return { rows: [{ n: 2 }] };
    if (sql.includes('INSERT INTO howdi_connect_story_audience_snapshots')) { snapshotArgs = args; return { rows: [], rowCount: 2 }; }
    if (sql.includes('INSERT INTO howdi_connect_story_publish_requests')) return { rows: [], rowCount: 1 };
    return { rows: [], rowCount: 0 };
  } });
  const result = await h.service.preparePublish(41, 'aud_' + 'a'.repeat(32), async (client) => {
    inserted = true;
    assert.equal(client, await Promise.resolve(client));
    return { id: 501, content: 'hello' };
  }, publishOptions);
  assert.equal(result.ok, true);
  assert.equal(inserted, true);
  assert.equal(result.story.recipientCount, 2);
  assert.equal(snapshotArgs[0], 501);
  assert.equal(snapshotArgs[1], 41);
  assert.ok(h.calls.findIndex((x) => x.sql.includes('FOR UPDATE')) < h.calls.findIndex((x) => x.sql.includes('INSERT INTO howdi_connect_story_audience_snapshots')));
  assert.ok(h.calls.some((x) => x.sql === 'COMMIT'));
});

test('empty, blocked or incomplete recipient lists cannot publish and always roll back', async (t) => {
  for (const scenario of [
    { name: 'empty', rows: [], total: 0, code: 'EMPTY_PRIVATE_AUDIENCE' },
    { name: 'blocked recipient', rows: [{ user_id: 77 }], total: 2, code: 'AUDIENCE_CHANGED_REVIEW' },
  ]) {
    await t.test(scenario.name, async () => {
      let inserts = 0;
      const h = createHarness({ clientQuery(sql) {
        if (sql.includes('SELECT r.payload_fingerprint')) return { rows: [] };
        if (sql.includes('FROM howdi_connect_story_audience_lists WHERE owner_user_id=$1')) return { rows: [{ id: 4, audience_code: 'aud_' + 'a'.repeat(32), name: 'Circle', emoji: '', version: 1 }] };
        if (sql.includes('SELECT m.member_user_id AS user_id')) return { rows: scenario.rows };
        if (sql.includes('SELECT COUNT(*)::int AS n')) return { rows: [{ n: scenario.total }] };
        return { rows: [], rowCount: 0 };
      } });
      const result = await h.service.preparePublish(41, 'aud_' + 'a'.repeat(32), async () => { inserts++; return { id: 501 }; }, publishOptions);
      assert.equal(result.ok, false);
      assert.equal(result.code, scenario.code);
      assert.equal(inserts, 0);
      assert.ok(h.calls.some((x) => x.sql === 'ROLLBACK'));
    });
  }
});

test('incomplete snapshot write rolls back the new Story rather than confirming publication', async () => {
  const h = createHarness({ clientQuery(sql) {
    if (sql.includes('SELECT r.payload_fingerprint')) return { rows: [] };
    if (sql.includes('FROM howdi_connect_story_audience_lists WHERE owner_user_id=$1')) return { rows: [{ id: 4, audience_code: 'aud_' + 'a'.repeat(32), name: 'Circle', emoji: '', version: 1 }] };
    if (sql.includes('SELECT m.member_user_id AS user_id')) return { rows: [{ user_id: 77 }, { user_id: 78 }] };
    if (sql.includes('SELECT COUNT(*)::int AS n')) return { rows: [{ n: 2 }] };
    if (sql.includes('INSERT INTO howdi_connect_story_audience_snapshots')) return { rows: [], rowCount: 1 };
    return { rows: [], rowCount: 0 };
  } });
  const result = await h.service.preparePublish(41, 'aud_' + 'a'.repeat(32), async () => ({ id: 501 }), publishOptions);
  assert.equal(result.ok, false);
  assert.equal(result.code, 'STORY_AUDIENCE_PUBLISH_FAILED');
  assert.ok(h.calls.some((x) => x.sql === 'ROLLBACK'));
  assert.equal(h.calls.some((x) => x.sql === 'COMMIT'), false);
});

test('retry after an uncertain network result returns the original Story for the same owner and payload', async () => {
  const existing = { payload_fingerprint: payloadFingerprint, audience_name: 'Circle', audience_emoji: '💙', recipient_count: 2,
    id: 501, content: 'hello', media_data: null, media_type: null, music_track: '', filter_name: 'None', audience: 'Named list',
    created_at: new Date(Date.now() - 1000), expires_at: new Date(Date.now() + 86400000), prompt_id: null };
  const h = createHarness({ clientQuery(sql) {
    if (sql.includes('SELECT r.payload_fingerprint')) return { rows: [existing] };
    return { rows: [], rowCount: 0 };
  } });
  let inserts = 0;
  const result = await h.service.preparePublish(41, 'aud_' + 'a'.repeat(32), async () => { inserts++; return { id: 502 }; }, publishOptions);
  assert.equal(result.ok, true);
  assert.equal(result.story.replayed, true);
  assert.equal(result.story.created.id, 501);
  assert.equal(result.story.recipientCount, 2);
  assert.equal(inserts, 0);
  assert.ok(h.calls.some((x) => x.sql === 'COMMIT'));
});

test('retry-key reuse with a different payload is rejected and never publishes a second Story', async () => {
  const existing = { payload_fingerprint: 'b'.repeat(64), audience_name: 'Circle', audience_emoji: '', recipient_count: 2,
    id: 501, content: 'original', created_at: new Date(Date.now() - 1000), expires_at: new Date(Date.now() + 86400000), audience: 'Named list' };
  const h = createHarness({ clientQuery(sql) {
    if (sql.includes('SELECT r.payload_fingerprint')) return { rows: [existing] };
    return { rows: [], rowCount: 0 };
  } });
  let inserts = 0;
  const result = await h.service.preparePublish(41, 'aud_' + 'a'.repeat(32), async () => { inserts++; return { id: 502 }; }, publishOptions);
  assert.equal(result.ok, false);
  assert.equal(result.code, 'STORY_PUBLISH_KEY_REUSED');
  assert.equal(inserts, 0);
  assert.ok(h.calls.some((x) => x.sql === 'ROLLBACK'));
});
