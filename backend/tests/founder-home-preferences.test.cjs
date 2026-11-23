'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createFounderHomePreferences, normalizePreferences } = require('../founder-home-preferences.cjs');

const saved = { selected_pillars: ['Connect', 'Spark'], aura: 'violet', nickname: 'Ask Meera' };
function harness({ user = { id: 17 }, table = 'howdi_customer_home_preferences', customer = true } = {}) {
  const calls = [];
  let body = {};
  const query = async (sql, params = []) => {
    calls.push({ sql: String(sql), params });
    if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(String(sql))) return { rows: [] };
    if (String(sql).includes("set_config('howdi.customer_user_id'")) return { rows: [{ set_config: params[0] }] };
    if (String(sql).includes('to_regclass')) return { rows: [{ tbl: table }] };
    if (String(sql).includes('FROM users u')) return { rows: customer ? [{ id: 17 }] : [] };
    if (String(sql).startsWith('SELECT selected_pillars')) return { rows: [saved] };
    if (String(sql).startsWith('INSERT INTO howdi_customer_home_preferences')) return { rows: [{
      selected_pillars: params[1], aura: params[2], nickname: params[3],
    }] };
    throw new Error('Unexpected query in test');
  };
  const pool = { query, connect: async () => ({ query, release() {} }) };
  const responses = [];
  const handler = createFounderHomePreferences({ pool, getSessionUserFromRequest: async () => user,
    sendJSON: (_res, status, data) => responses.push({ status, data }), getBody: async () => body });
  return { handler, calls, responses, setBody(value) { body = value; } };
}

test('normalizes the exact six-pillar allowlist and rejects spoofable/invalid values', () => {
  assert.deepEqual(normalizePreferences({ selectedPillars: ['Learn', 'Connect'], aura: 'blue', nickname: 'A' }), {
    selected_pillars: ['Connect', 'Learn'], aura: 'blue', nickname: 'A',
  });
  assert.equal(normalizePreferences({ selectedPillars: ['Admin'], aura: 'blue', nickname: 'A' }), null);
  assert.equal(normalizePreferences({ selectedPillars: ['Connect', 'Connect'], aura: 'blue', nickname: 'A' }), null);
  assert.equal(normalizePreferences({ selectedPillars: ['Connect'], aura: 'red', nickname: 'A' }), null);
  assert.equal(normalizePreferences({ selectedPillars: ['Connect'], aura: 'blue', nickname: 'x'.repeat(33) }), null);
});

test('unauthenticated and non-Customer sessions cannot read or write preferences', async () => {
  for (const options of [{ user: null }, { customer: false }]) {
    const h = harness(options);
    await h.handler({ method: 'GET', headers: {} }, {});
    assert.ok([401, 403].includes(h.responses[0].status));
    assert.ok(!h.calls.some(c => c.sql.includes('howdi_customer_home_preferences')));
  }
});

test('GET returns only the signed-in Customer account row and never an internal identifier', async () => {
  const h = harness();
  await h.handler({ method: 'GET', headers: {} }, {});
  assert.equal(h.responses[0].status, 200);
  assert.deepEqual(h.responses[0].data.preferences, saved);
  assert.equal(JSON.stringify(h.responses[0].data).includes('user_id'), false);
  assert.deepEqual(h.calls.find(c => c.sql.startsWith('SELECT selected_pillars')).params, [17]);
});

test('PUT binds identity to the session and ignores body account identifiers', async () => {
  const h = harness();
  h.setBody({ selectedPillars: ['Spark', 'Connect'], aura: 'mint', nickname: 'Companion', userId: 999, user_id: 999 });
  await h.handler({ method: 'PUT', headers: {} }, {});
  assert.equal(h.responses[0].status, 200);
  const write = h.calls.find(c => c.sql.startsWith('INSERT INTO howdi_customer_home_preferences'));
  assert.deepEqual(write.params, [17, ['Connect', 'Spark'], 'mint', 'Companion']);
  assert.equal(JSON.stringify(h.responses[0].data).includes('user_id'), false);
});

test('missing schema fails closed instead of claiming local-only preferences were synchronized', async () => {
  const h = harness({ table: null });
  h.setBody({ selectedPillars: ['Connect'], aura: 'blue', nickname: 'Ask HOWDI' });
  await h.handler({ method: 'PUT', headers: {} }, {});
  assert.equal(h.responses[0].status, 503);
  assert.equal(h.responses[0].data.code, 'HOME_PREFERENCES_UNAVAILABLE');
  assert.ok(!h.calls.some(c => c.sql.startsWith('INSERT INTO howdi_customer_home_preferences')));
});
