'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const test = require('node:test');
const { runInNewContext } = require('node:vm');

const source = readFileSync(require.resolve('../server.js'), 'utf8');
const path = '/api/profile/me/settings';
const marker = 'pathname === "' + path + '"';
const first = source.indexOf(marker);
const second = source.indexOf(marker, first + marker.length);
assert.ok(first > 0 && second > first);
const start = source.lastIndexOf('            if (', first);
const end = source.indexOf('            // =====================================================', second);
assert.ok(start > 0 && end > second);
const handler = runInNewContext(`(async (deps) => {
  const {req, res, pathname, getSessionUserFromRequest, getBody, pool, clean, k5eOmitUserId, sendJSON} = deps;
  ${source.slice(start, end)}
})`);

const A = '9007199254740992';
const B = '9007199254740993';
const fields = ['profile_image', 'profile_status', 'order_updates', 'offers', 'wallet_alerts',
  'learning_updates', 'login_alerts', 'new_device_alerts', 'password_alerts'];
const defaults = ['', 'Available', true, true, true, true, true, true, true];

function harness() {
  const accounts = new Map();
  const queries = [];
  const pool = {
    async query(sql, params) {
      queries.push({ sql, params });
      const [id, ...values] = params;
      assert.ok([A, B].includes(id), 'native bigint identity must be preserved in PostgreSQL inputs');
      if (sql.includes('SELECT id FROM users')) return { rows: [{ id }] };
      assert.match(sql, /INSERT INTO user_profile_settings/);
      const row = accounts.get(id) || { user_id: id };
      for (const [i, field] of fields.entries()) {
        if (values.length) assert.ok(sql.includes(field + ' = COALESCE($' + (i + 2)));
        row[field] = values[i] ?? row[field] ?? defaults[i];
      }
      accounts.set(id, row);
      return { rows: [row] };
    },
  };
  return {
    queries,
    async call(method, actor, body = {}) {
      const headers = {};
      const res = { setHeader: (key, value) => { headers[key] = value; } };
      await handler({
        req: { method }, res, pathname: path, pool,
        getSessionUserFromRequest: async () => actor ? { id: actor } : null,
        getBody: async () => body,
        clean: (value) => String(value).trim(),
        k5eOmitUserId: ({ user_id, ...settings }) => settings,
        sendJSON: (_res, status, dto) => Object.assign(res, { status, dto }),
      });
      return { status: res.status, dto: res.dto, headers };
    },
  };
}

test('adjacent bigint accounts remain separate and requests cannot select another owner', async () => {
  const h = harness();
  await h.call('PUT', A, { user_id: B, profileStatus: 'A only', offers: false });
  await h.call('PUT', B, { profile_status: 'B only' });
  const a = await h.call('GET', A);
  const b = await h.call('GET', B);
  assert.equal(a.dto.settings.profile_status, 'A only');
  assert.equal(a.dto.settings.offers, false);
  assert.equal(b.dto.settings.profile_status, 'B only');
  assert.equal(b.dto.settings.offers, true);
  assert.equal('user_id' in a.dto.settings, false);
  assert.equal('user_id' in b.dto.settings, false);
});

test('independent settings changes use single-statement updates with omitted fields intact', async () => {
  const h = harness();
  await Promise.all([
    h.call('PUT', A, { profile_image: '', orderUpdates: false }),
    h.call('PUT', A, { offers: false, wallet_alerts: 'invalid' }),
  ]);
  assert.equal(h.queries.length, 2);
  const result = await h.call('GET', A);
  assert.equal(result.dto.settings.order_updates, false);
  assert.equal(result.dto.settings.offers, false);
  assert.equal(result.dto.settings.wallet_alerts, true);
  assert.equal(result.headers['Cache-Control'], 'private, no-store');
});

test('unauthenticated GET and PUT do not query settings and are not cacheable', async () => {
  const h = harness();
  for (const m of ['GET', 'PUT']) {
    const result = await h.call(m, null);
    assert.equal(result.status, 401);
    assert.equal(result.headers['Cache-Control'], 'private, no-store');
  }
  assert.deepEqual(h.queries, []);
});
