'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createConnectPrompts } = require('../connect-prompts.cjs');

function setup({ audience = 'everyone', method = 'POST', limitedSchemaReady = true } = {}) {
  const poolCalls = [];
  const clientCalls = [];
  const future = new Date(Date.now() + 60_000).toISOString();
  const pool = {
    query: async (sql, args = []) => {
      poolCalls.push({ sql: String(sql), args });
      if (String(sql).includes("to_regclass('public.howdi_connect_story_prompts')")) return { rows: [{ ready: true }] };
      if (String(sql).includes('pg_get_constraintdef')) return { rows: limitedSchemaReady ? [{ definition: "CHECK (audience IN ('everyone','following','close_friends'))" }] : [] };
      if (String(sql).includes('SELECT p.id,p.text')) return { rows: [{ id: '15', text: 'Prompt', kind: 'personal', audience, duration_hours: 24, starts_at: new Date().toISOString(), ends_at: future, removed_at: null, created_at: new Date().toISOString(), creator_user_id: 8, mine: true, creator_name: 'Synthetic', creator_username: 'synthetic', community_name: null, participant_count: 0, following_participant_count: 0, joined_by_viewer: false, participant_preview: [], recent_24h: 0 }] };
      return { rows: [], rowCount: 0 };
    },
    connect: async () => ({
      query: async (sql, args = []) => {
        clientCalls.push({ sql: String(sql), args });
        if (String(sql).includes('COUNT(*)::int n FROM howdi_connect_story_prompts')) return { rows: [{ n: 0 }] };
        if (String(sql).includes('INSERT INTO howdi_connect_story_prompts')) return { rows: [{ id: '15' }], rowCount: 1 };
        return { rows: [], rowCount: 0 };
      },
      release() {},
    }),
  };
  let result;
  const res = { setHeader() {} };
  const inst = createConnectPrompts({
    pool,
    sendJSON: (_res, status, body) => { result = { status, body }; return result; },
    getBody: async () => ({ text: 'Find a study partner', audience, duration_hours: 24 }),
    getSessionUserFromRequest: async () => ({ id: 8, is_active: true }),
    clean: (v) => String(v ?? ''),
    storyVisibleSql: (alias, viewer) => `(${alias}.expires_at>NOW() AND (${alias}.audience='Everyone' OR ${alias}.user_id=${viewer}))`,
    blockedBetweenSql: (a, b) => `blocked_between(${a},${b})`,
    privateOkSql: (a, b) => `profile_visible(${a},${b})`,
  });
  return { poolCalls, clientCalls, inst, res, result: () => result, request: { method, headers: {} } };
}

test('limited prompt audiences persist as selected, rather than being widened to everyone', async () => {
  for (const audience of ['following', 'close_friends']) {
    const x = setup({ audience });
    await x.inst.handle(x.request, x.res, new URL('http://local/api/connect/prompts'));
    assert.equal(x.result().status, 201);
    const insert = x.clientCalls.find((c) => c.sql.includes('INSERT INTO howdi_connect_story_prompts'));
    assert.ok(insert);
    assert.equal(insert.args[4], audience);
    assert.match(insert.sql, /VALUES\(\$1,\$2,\$3,\$4,\$5,\$6/);
  }
});

test('prompt and every participant projection enforce the creator-selected audience and Story visibility', async () => {
  const x = setup({ method: 'GET' });
  await x.inst.handle({ method: 'GET', headers: {} }, x.res, new URL('http://local/api/connect/prompts?tab=trending'));
  const list = x.poolCalls.find((c) => c.sql.includes('SELECT * FROM ('));
  assert.ok(list);
  assert.match(list.sql, /p\.audience='following'.*paf\.follower_user_id=p\.creator_user_id/s);
  assert.match(list.sql, /p\.audience='close_friends'.*pacf\.user_id=p\.creator_user_id/s);
  assert.match(list.sql, /COUNT\(DISTINCT ps\.user_id\).*ps\.expires_at>NOW\(\)/s);
  assert.match(list.sql, /participant_preview/s);
  assert.match(list.sql, /recent_24h/s);
});

test('unsupported limited audience is rejected instead of defaulting to everyone', async () => {
  const x = setup({ audience: 'all_except_owner' });
  await x.inst.handle(x.request, x.res, new URL('http://local/api/connect/prompts'));
  assert.equal(x.result().status, 400);
  assert.equal(x.result().body.code, 'INVALID_AUDIENCE');
  assert.equal(x.clientCalls.some((c) => c.sql.includes('INSERT INTO howdi_connect_story_prompts')), false);
});

test('limited prompt creation fails closed until the explicit schema migration is installed', async () => {
  for (const audience of ['following', 'close_friends']) {
    const x = setup({ audience, limitedSchemaReady: false });
    await x.inst.handle(x.request, x.res, new URL('http://local/api/connect/prompts'));
    assert.equal(x.result().status, 503);
    assert.equal(x.result().body.code, 'PROMPT_AUDIENCE_SCHEMA_NOT_READY');
    assert.equal(x.clientCalls.some((c) => c.sql.includes('INSERT INTO howdi_connect_story_prompts')), false);
    assert.equal(x.poolCalls.some((c) => /DROP CONSTRAINT|ADD CONSTRAINT/.test(c.sql)), false);
  }
});

test('prompt requests perform only read-only schema readiness checks', async () => {
  const x = setup({ method: 'GET' });
  await x.inst.handle({ method: 'GET', headers: {} }, x.res, new URL('http://local/api/connect/prompts?tab=trending'));
  assert.ok(x.poolCalls.some((c) => c.sql.includes("to_regclass('public.howdi_connect_story_prompts')")));
  assert.equal(x.poolCalls.some((c) => /\b(CREATE|ALTER|DROP|GRANT|REVOKE)\b/i.test(c.sql)), false);
});
