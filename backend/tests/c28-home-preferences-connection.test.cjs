'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createFounderHomePreferences } = require('../founder-home-preferences.cjs');

function harness({ beginFailure, rollbackFailure } = {}) {
  const queries = [];
  const releases = [];
  const preferences = new Map();
  let scope;
  let inTransaction = false;
  let persistedScope;
  const client = {
    async query(sql, params) {
      queries.push(sql);
      if (sql === 'BEGIN') {
        assert.equal(inTransaction, false);
        inTransaction = true;
        if (beginFailure) throw beginFailure;
        return {};
      }
      if (sql === 'ROLLBACK' || sql === 'COMMIT') {
        assert.equal(inTransaction, true);
        if (sql === 'ROLLBACK' && rollbackFailure) throw rollbackFailure;
        inTransaction = false;
        scope = undefined;
        return {};
      }
      assert.equal(inTransaction, true);
      if (sql.includes('FROM users')) return { rows: [{ id: params[0] }] };
      if (sql.includes('to_regclass')) return { rows: [{ tbl: 'howdi_customer_home_preferences' }] };
      if (sql.includes('set_config')) {
        scope = params[0];
        return {};
      }
      assert.equal(scope, String(params[0]));
      if (sql.includes('INSERT INTO')) {
        persistedScope = scope;
        const row = { selected_pillars: params[1], aura: params[2], nickname: params[3] };
        preferences.set(scope, row);
        return { rows: [row] };
      }
      return { rows: [preferences.get(scope)].filter(Boolean) };
    },
    release(error) {
      releases.push(error);
      if (!error) {
        assert.equal(inTransaction, false, 'returned client must be idle');
        assert.equal(scope, undefined, 'returned client must have no account context');
      }
    },
  };
  const handle = createFounderHomePreferences({
    pool: { connect: async () => client },
    getSessionUserFromRequest: async (req) => req.user,
    sendJSON: (res, status, body) => Object.assign(res, { status, body }),
    getBody: async (req) => req.body,
  });
  async function request(method, account, body) {
    const res = {};
    await handle({ method, user: account ? { id: account } : null, body }, res);
    return res;
  }
  return { request, queries, releases, persistedScope: () => persistedScope };
}

test('invalid Account A preferences roll back before Account B receives the client', async () => {
  const h = harness();
  const invalid = await h.request('PUT', 1, { selectedPillars: [] });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.code, 'INVALID_HOME_PREFERENCES');
  assert.equal(h.queries.at(-1), 'ROLLBACK');
  assert.equal(h.persistedScope(), undefined);
  const valid = await h.request('PUT', 2, { user_id: 1, selectedPillars: ['Work'], aura: 'blue', nickname: 'Companion B' });
  assert.equal(valid.status, 200);
  assert.equal(h.persistedScope(), '2');
  assert.equal((await h.request('GET', 1)).body.configured, false);
  assert.equal((await h.request('GET', 2)).body.preferences.nickname, 'Companion B');
});

test('unauthenticated preferences do not acquire a database session', async () => {
  const h = harness();
  assert.equal((await h.request('GET')).status, 401);
  assert.deepEqual(h.queries, []);
  assert.deepEqual(h.releases, []);
});

for (const key of ['beginFailure', 'rollbackFailure']) {
  test(`${key} discards the connection and sends a sanitized error`, async () => {
    const error = new Error('private driver error');
    const h = harness({ [key]: error });
    const res = await h.request('PUT', 1, {});
    assert.equal(res.status, 500);
    assert.equal(res.body.code, 'HOME_PREFERENCES_FAILED');
    assert.doesNotMatch(JSON.stringify(res), /private driver error/);
    assert.deepEqual(h.releases, [error]);
  });
}
