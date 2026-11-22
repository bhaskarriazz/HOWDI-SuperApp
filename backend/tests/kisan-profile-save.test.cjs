'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { handle } = require('../kisan-profile.cjs');

function setup({ userId = '174', persona = true, updateError, rollbackError } = {}) {
  const calls = [];
  const res = {};
  const deps = {
    pool: {
      async query(sql, params) {
        assert.match(sql, /FROM user_personas/);
        assert.deepEqual(params, [userId]);
        return { rowCount: persona ? 1 : 0 };
      },
      async connect() {
        return {
          async query(sql, params) {
            const command = sql.split(' ')[0];
            calls.push({ command, sql, params });
            if (command === 'UPDATE') {
              if (updateError) throw updateError;
              return { rows: [{ language_code: 'te', location_text: null, onboarding_step: 'DONE' }] };
            }
            if (command === 'ROLLBACK' && rollbackError) throw rollbackError;
          },
          release(error) { calls.push({ command: 'release', error }); },
        };
      },
    },
    getBody: async () => ({ language_code: 'TE', user_id: '999', latitude: 10, longitude: 20 }),
    requireSelf: async () => userId,
    sendJSON: (_res, status, body) => Object.assign(res, { status, body }),
  };
  return { calls, res, put: () => handle({ method: 'PUT' }, res, '/api/kisan/profile', deps) };
}

test('Kisan profile saves atomically and returns the session account snapshot', async () => {
  const h = setup();
  assert.equal(await h.put(), true);
  assert.deepEqual(h.calls.map(({ command }) => command), ['BEGIN', 'INSERT', 'UPDATE', 'COMMIT', 'release']);
  assert.deepEqual(h.calls[1].params, ['174']);
  assert.deepEqual(h.calls[2].params, ['174', 'te', 'LOCATION']);
  assert.match(h.calls[2].sql, /WHERE user_id = \$1\s+RETURNING language_code, location_text, onboarding_step/);
  assert.match(h.calls[2].sql, /AND onboarding_step = 'LANGUAGE'/);
  assert.deepEqual(h.res, {
    status: 200,
    body: { status: 'success', profile: { language_code: 'te', location_text: null, onboarding_step: 'DONE' } },
  });
});

test('Kisan save failure rolls back first profile initialization and releases the connection', async () => {
  const failure = new Error('fixture update failed');
  const h = setup({ updateError: failure });
  await assert.rejects(h.put, (error) => error === failure);
  assert.deepEqual(h.calls.map(({ command }) => command), ['BEGIN', 'INSERT', 'UPDATE', 'ROLLBACK', 'release']);
  assert.deepEqual(h.res, {});

  const rollbackFailure = new Error('fixture lost connection');
  const brokenConnection = setup({ updateError: failure, rollbackError: rollbackFailure });
  await assert.rejects(brokenConnection.put, (error) => error === failure);
  assert.equal(brokenConnection.calls.at(-1).error, rollbackFailure);
});

test('an account without the Kisan persona cannot write', async () => {
  const h = setup({ persona: false });
  await h.put();
  assert.equal(h.res.status, 403);
  assert.deepEqual(h.calls, []);
});
