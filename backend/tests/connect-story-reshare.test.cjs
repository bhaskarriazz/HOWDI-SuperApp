// Backend Unit & Service Tests for Q-005 Story Reshare
// Verifies validation precedence, deterministic fingerprints, idempotency,
// nested reshare guard, expiry calculation, and author revocation.

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  ALLOWED_AUDIENCES,
  RESHARE_CODES,
  computeCanonicalFingerprint,
  validateResharePayload,
  calculateReshareExpiry,
  createStoryReshareService,
} = require('../connect-story-reshare.cjs');

test('Backend: Canonical Fingerprint matches 4 deterministic R3 vectors', () => {
  const expected = {
    'Everyone': '02fbfdf80b0e0e8502b33bfbf5c2b82b04379ba96ecb2023705d62914bb5e74a',
    'Friends': '626b6af1ae13f5dd102878a82165c8593f28ac1721312d59255d2e074a8e3e94',
    'Close friends': '5fb6217142a50833a64844102fbba359996b4faa7003f30285c80f846ff931a2',
    'Only me': '590f718d276712fc2049abda21d5a5a47ceb809b8f91685eb1bd176dd2a35200',
  };

  for (const [aud, hash] of Object.entries(expected)) {
    assert.equal(computeCanonicalFingerprint(aud), hash);
  }
});

test('Backend: Validation precedence enforces Priority 1 - 401 Unauthorized', () => {
  const res = validateResharePayload(null, { mentions: ['@someone'], audience: 'Everyone', client_key: 'ck-1' });
  assert.equal(res.ok, false);
  assert.equal(res.status, 401);
  assert.equal(res.code, RESHARE_CODES.UNAUTHORIZED);
});

test('Backend: Validation precedence enforces Priority 2 - Mentions 400', () => {
  const session = { id: 10 };
  const res = validateResharePayload(session, {
    mentions: ['@alice'],
    unknown_field: true,
    audience: 'BadAudience',
    client_key: '',
  });
  assert.equal(res.ok, false);
  assert.equal(res.status, 400);
  assert.equal(res.code, RESHARE_CODES.MENTIONS_NOT_ALLOWED);
});

test('Backend: Validation precedence enforces Priority 3 - Unknown field 400', () => {
  const session = { id: 10 };
  const res = validateResharePayload(session, {
    source_type: 'COPY',
    audience: 'BadAudience',
    client_key: '',
  });
  assert.equal(res.ok, false);
  assert.equal(res.status, 400);
  assert.equal(res.code, RESHARE_CODES.UNKNOWN_FIELD);
});

test('Backend: Validation precedence enforces Priority 4 - Invalid audience 400', () => {
  const session = { id: 10 };
  const res = validateResharePayload(session, {
    audience: 'PublicAll',
    client_key: '',
  });
  assert.equal(res.ok, false);
  assert.equal(res.status, 400);
  assert.equal(res.code, RESHARE_CODES.INVALID_AUDIENCE);
});

test('Backend: Validation precedence enforces Priority 5 - Invalid client_key 400', () => {
  const session = { id: 10 };
  const res = validateResharePayload(session, {
    audience: 'Everyone',
    client_key: '   ',
  });
  assert.equal(res.ok, false);
  assert.equal(res.status, 400);
  assert.equal(res.code, RESHARE_CODES.INVALID_CLIENT_KEY);
});

test('Backend: Valid payload passes validation with correct fingerprint', () => {
  const session = { id: 10 };
  const res = validateResharePayload(session, {
    audience: 'Close friends',
    client_key: 'valid-uuid-key-1',
  });
  assert.equal(res.ok, true);
  assert.equal(res.audience, 'Close friends');
  assert.equal(res.client_key, 'valid-uuid-key-1');
  assert.equal(res.fingerprint, '5fb6217142a50833a64844102fbba359996b4faa7003f30285c80f846ff931a2');
});

test('K5E trusted session context passes strict reshare validator but unknown fields stay denied', () => {
  const session = { id: 10 };
  const body = { audience: 'Everyone', client_key: 'valid-key', userId: 10, user_id: 10 };
  assert.equal(validateResharePayload(session, body).ok, true);
  assert.equal(validateResharePayload(session, { ...body, role: 'admin' }).code, RESHARE_CODES.UNKNOWN_FIELD);
});

test('Backend Service: handleReshare with mock pool handles full lifecycle and gates', async () => {
  let createdReshare = null;
  let savedRequest = null;
  let revokedStories = new Set();

  const mockClient = {
    query: async (sql, params) => {
      if (sql.startsWith('BEGIN') || sql.startsWith('COMMIT') || sql.startsWith('ROLLBACK')) {
        return { rowCount: 1 };
      }
      if (sql.includes('INSERT INTO howdi_connect_story_reshares')) {
        createdReshare = {
          id: 501,
          story_id: params[0],
          user_id: params[1],
          audience: params[2],
          created_at: params[3],
          expires_at: params[4],
        };
        return { rows: [createdReshare], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO howdi_connect_story_reshare_requests')) {
        savedRequest = {
          user_id: params[0],
          story_id: params[1],
          client_key: params[2],
          payload_fingerprint: params[3],
          reshare_id: params[4],
          created_at: params[5],
        };
        return { rowCount: 1 };
      }
      if (sql.includes('INSERT INTO howdi_connect_notifications')) {
        return { rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    },
    release: () => {},
  };

  const mockPool = {
    query: async (sql, params) => {
      if (sql.includes('CREATE TABLE')) return { rowCount: 0 };
      if (sql.includes('SELECT s.id, s.user_id')) {
        const storyId = params[0];
        if (storyId === 999) return { rows: [], rowCount: 0 }; // nonexistent
        if (storyId === 888) {
          // copy as source (nested)
          return {
            rows: [{ id: 888, user_id: 1, audience: 'Everyone', expires_at: new Date(Date.now() + 3600000).toISOString(), is_copy: true }],
            rowCount: 1,
          };
        }
        return {
          rows: [{ id: storyId, user_id: 1, audience: 'Everyone', expires_at: new Date(Date.now() + 86400000).toISOString(), is_copy: false }],
          rowCount: 1,
        };
      }
      if (sql.includes('SELECT 1 FROM howdi_connect_story_revocations')) {
        const storyId = params[0];
        return { rowCount: revokedStories.has(storyId) ? 1 : 0 };
      }
      if (sql.includes('SELECT r.reshare_id, r.payload_fingerprint')) {
        if (savedRequest && savedRequest.client_key === params[2] && savedRequest.story_id === params[1] && savedRequest.user_id === params[0]) {
          return {
            rows: [{
              reshare_id: savedRequest.reshare_id,
              payload_fingerprint: savedRequest.payload_fingerprint,
              audience: createdReshare?.audience || 'Everyone',
              created_at: createdReshare?.created_at,
              expires_at: createdReshare?.expires_at,
            }],
            rowCount: 1,
          };
        }
        return { rows: [], rowCount: 0 };
      }
      return { rows: [], rowCount: 0 };
    },
    connect: async () => mockClient,
  };

  let captured = null;
  const sendJSON = (res, status, data) => {
    captured = { status, data };
    return captured;
  };
  const getBody = async (req) => req.body;
  const getSessionUserFromRequest = async (req) => req.user;

  const service = createStoryReshareService({
    pool: mockPool,
    sendJSON,
    getBody,
    getSessionUserFromRequest,
    storyVisibleSql: () => '1=1',
    blockedBetweenSql: () => 'false',
  });

  // 1. Nested Reshare Rejection (409)
  await service.handleReshare(
    { user: { id: 2 }, body: { audience: 'Everyone', client_key: 'nested-key' } },
    {},
    888
  );
  assert.equal(captured.status, 409);
  assert.equal(captured.data.code, RESHARE_CODES.NESTED_RESHARE_NOT_ALLOWED);

  // 2. Successful Reshare Publication (201)
  await service.handleReshare(
    { user: { id: 2 }, body: { audience: 'Everyone', client_key: 'idem-key-1' } },
    {},
    100
  );
  assert.equal(captured.status, 201);
  assert.equal(captured.data.status, 'success');
  assert.equal(captured.data.reshare.source_story_id, 100);

  // 3. Idempotent Retry with same key & same payload (200 deduplicated)
  await service.handleReshare(
    { user: { id: 2 }, body: { audience: 'Everyone', client_key: 'idem-key-1' } },
    {},
    100
  );
  assert.equal(captured.status, 200);
  assert.equal(captured.data.deduplicated, true);

  // 4. Same key with different payload (409 IDEMPOTENCY_COLLISION)
  await service.handleReshare(
    { user: { id: 2 }, body: { audience: 'Friends', client_key: 'idem-key-1' } },
    {},
    100
  );
  assert.equal(captured.status, 409);
  assert.equal(captured.data.code, RESHARE_CODES.IDEMPOTENCY_COLLISION);

  // 5. Source Revocation: Mark story 100 revoked
  revokedStories.add(100);
  await service.handleReshare(
    { user: { id: 3 }, body: { audience: 'Everyone', client_key: 'new-key-after-revoke' } },
    {},
    100
  );
  assert.equal(captured.status, 404);
  assert.equal(captured.data.code, RESHARE_CODES.STORY_NOT_FOUND);
});

test('reshare list/detail re-check source and resharer audiences, blocks, private profiles, expiry and revocation', async () => {
  let readSql = '';
  let result = null;
  const pool = { query: async (sql) => {
    const text = String(sql);
    if (text.includes('CREATE TABLE')) return { rows: [], rowCount: 0 };
    if (text.includes('SELECT r.id reshare_id')) {
      readSql = text;
      return { rows: [{
        reshare_id: '41', source_story_id: '12', content: 'hello', media_data: 'safe-media', media_type: 'image',
        music_track: '', filter_name: 'None', source_audience: 'Everyone', reshare_audience: 'Friends',
        source_author_name: 'Source', source_author_username: 'source', reshared_by_name: 'Sharer',
        reshared_by_username: 'sharer', created_at: new Date(), expires_at: new Date(Date.now() + 10000),
        viewer_is_resharer: true, viewer_is_source_author: false,
      }] };
    }
    return { rows: [], rowCount: 0 };
  } };
  const service = createStoryReshareService({
    pool,
    sendJSON: (_res, status, data) => { result = { status, data }; return result; },
    getBody: async () => ({}),
    getSessionUserFromRequest: async (req) => req.user || null,
    storyVisibleSql: (story, viewer) => `story_visible(${story},${viewer})`,
    blockedBetweenSql: (viewer, owner) => `blocked_between(${viewer},${owner})`,
    privateOkSql: (owner, viewer) => `profile_visible(${owner},${viewer})`,
  });
  await service.handleList({ user: { id: 7 } }, {}, new URL('http://local/api/connect/story-reshares?story_id=12&limit=10'));
  assert.equal(result.status, 200);
  assert.equal(result.data.reshares[0].source_story_id, '12');
  assert.equal(result.data.reshares[0].can_remove, true);
  assert.equal(Object.hasOwn(result.data.reshares[0], 'user_id'), false);
  assert.match(readSql, /story_visible\(s,\$1::bigint\)/);
  assert.match(readSql, /r\.audience='Friends'/);
  assert.match(readSql, /rf1\.follower_user_id=\$1::bigint/);
  assert.match(readSql, /blocked_between\(\$1::bigint,r\.user_id\)/);
  assert.match(readSql, /profile_visible\(r\.user_id,\$1::bigint\)/);
  assert.match(readSql, /LEAST\(s\.expires_at,r\.expires_at\)/);
  assert.match(readSql, /howdi_connect_story_revocations/);

  await service.handleDetail({ user: { id: 99 } }, {}, '41');
  assert.equal(result.status, 200);
});

test('list accepts K5E actor context but remains strict for unknown query parameters', async () => {
  let result;
  const pool = { query: async (sql) => sql.includes('CREATE TABLE') ? { rows: [], rowCount: 0 } : { rows: [] } };
  const service = createStoryReshareService({ pool,
    sendJSON: (_res, status, data) => { result = { status, data }; return result; },
    getBody: async () => ({}), getSessionUserFromRequest: async () => ({ id: 10 }),
    storyVisibleSql: () => 'TRUE', blockedBetweenSql: () => 'FALSE', privateOkSql: () => 'TRUE' });
  await service.handleList({ user: { id: 10 } }, {}, new URL('http://local/api/connect/story-reshares?userId=10&user_id=10&limit=10'));
  assert.equal(result.status, 200);
  await service.handleList({ user: { id: 10 } }, {}, new URL('http://local/api/connect/story-reshares?userId=10&admin=true'));
  assert.equal(result.status, 400);
  assert.equal(result.data.code, 'INVALID_QUERY');
});

test('reshare removal requires a session and deletes only the active session owner row', async () => {
  const calls = [];
  let result;
  const pool = { query: async (sql, args) => {
    if (sql.includes('CREATE TABLE')) return { rows: [], rowCount: 0 };
    calls.push({ sql, args });
    return { rows: args[1] === 7 ? [{ id: args[0] }] : [], rowCount: args[1] === 7 ? 1 : 0 };
  } };
  let actor = null;
  const service = createStoryReshareService({ pool,
    sendJSON: (_res, status, data) => { result = { status, data }; return result; },
    getBody: async () => ({}), getSessionUserFromRequest: async () => actor,
    storyVisibleSql: () => 'TRUE', blockedBetweenSql: () => 'FALSE', privateOkSql: () => 'TRUE' });
  await service.handleRemove({}, {}, '41');
  assert.equal(result.status, 401);
  actor = { id: 8 };
  await service.handleRemove({}, {}, '41');
  assert.equal(result.status, 404);
  actor = { id: 7 };
  await service.handleRemove({}, {}, '41');
  assert.equal(result.status, 200);
  assert.equal(result.data.removed, true);
  assert.match(calls.at(-1).sql, /DELETE FROM howdi_connect_story_reshares WHERE id=\$1 AND user_id=\$2 RETURNING id/);
  assert.deepEqual(calls.at(-1).args, ['41', 7]);
});
