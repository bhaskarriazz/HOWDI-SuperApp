'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const test = require('node:test');
const { createFcmPushRoutes } = require('../fcm-push-routes.cjs');
const { revokeCustomerSession } = require('../customer-session-revocation.cjs');
const { hashSessionToken } = require('../security-sr04.cjs');

const bearer = 'synthetic-customer-session';
const token = 'synthetic-fcm-token:123456';

test('logout revokes only a device on the account returned by the session update', async () => {
  const devices = [{ userId: '8', revoked: false }, { userId: '9', revoked: false }];
  const pool = { async query(sql, params) {
    if (sql.includes('UPDATE user_sessions')) {
      assert.match(sql, /is_active = TRUE\s+RETURNING user_id/);
      assert.deepEqual(params, [bearer, hashSessionToken(bearer)]);
      return { rows: [{ user_id: '8' }] };
    }
    assert.match(sql, /WHERE user_id = \$1 AND fcm_token = \$2/);
    assert.deepEqual(params, ['8', token]);
    for (const device of devices) if (device.userId === params[0]) device.revoked = true;
    return { rowCount: 1 };
  } };
  assert.deepEqual(await revokeCustomerSession(pool, bearer, token), { userId: '8', deviceCleanupFailed: false });
  assert.deepEqual(devices.map((device) => device.revoked), [true, false]);
});

test('unknown and previously revoked bearers cannot cause device cleanup', async () => {
  let queries = 0;
  const pool = { async query(sql) {
    assert.match(sql, /UPDATE user_sessions/);
    queries++;
    return { rows: [] };
  } };
  assert.deepEqual(await revokeCustomerSession(pool, bearer, token), { userId: null, deviceCleanupFailed: false });
  assert.equal(queries, 1);
});

test('an unavailable device table cannot undo a successful session revocation', async () => {
  const pool = { async query(sql) {
    if (sql.includes('user_sessions')) return { rows: [{ user_id: '8' }] };
    throw Object.assign(new Error('device storage unavailable'), { code: '42P01' });
  } };
  assert.deepEqual(await revokeCustomerSession(pool, bearer, token), { userId: '8', deviceCleanupFailed: true });
});

function registration({ active = true, existing = false, rate = 0, sessionId = 'fixture-session-8' } = {}) {
  const calls = [];
  const saved = [];
  const handlers = new Map();
  const pool = {
    async query() { return { rows: [] }; }, // read-only initial schema check
    async connect() {
      return {
        async query(sql, params) {
          calls.push(sql);
          if (sql.includes('FROM user_sessions')) {
            assert.match(sql, /is_active=TRUE AND s.expires_at>NOW\(\)/);
            assert.match(sql, /FOR SHARE OF s/);
            assert.deepEqual(params, [sessionId, '8']);
            return { rows: active ? [{}] : [] };
          }
          if (sql.includes('pg_advisory_xact_lock')) assert.match(params[0], /^-?\d+$/);
          if (sql.includes('user_id<>')) {
            assert.equal(calls.filter((q) => q.includes('pg_advisory_xact_lock')).length, 2);
            assert.deepEqual(params, [token, '8']);
            return { rows: existing ? [{}] : [] };
          }
          if (sql.includes('SELECT COUNT')) return { rows: [{ cnt: rate }] };
          if (sql.includes('INSERT INTO')) saved.push(params);
          return { rows: [] };
        },
        release(error) { assert.equal(error, undefined); calls.push('RELEASE'); },
      };
    },
  };
  createFcmPushRoutes({
    app: {
      post: (path, handler) => handlers.set(path, handler),
      delete() {},
      get() {},
    },
    pool,
    getSessionUserFromRequest: async () => ({ id: '8', __sr04SessionId: sessionId }),
  });
  return {
    calls, saved,
    async register() {
      const res = { code: 200, status(code) { this.code = code; return this; }, json(dto) { this.dto = dto; } };
      await handlers.get('/api/push/v1/tokens')({ body: { token, user_id: '9', platform: 'WEB' } }, res);
      return { status: res.code, dto: res.dto };
    },
  };
}

test('device registration uses the active session and commits before returning success', async () => {
  const h = registration();
  assert.deepEqual(await h.register(), { status: 200, dto: { ok: true, registered: true, platform: 'WEB' } });
  assert.deepEqual(h.saved, [['8', token, 'WEB', null]]);
  assert.deepEqual(h.calls.slice(-2), ['COMMIT', 'RELEASE']);
});

for (const [options, status, error] of [
  [{ existing: true }, 409, 'DEVICE_TOKEN_IN_USE'],
  [{ active: false }, 401, 'AUTH_REQUIRED'],
  [{ rate: 20 }, 429, 'RATE_LIMIT_EXCEEDED'],
]) {
  test(`device write is refused with ${error}`, async () => {
    const h = registration(options);
    assert.deepEqual(await h.register(), { status, dto: { ok: false, error } });
    assert.deepEqual(h.saved, []);
    assert.deepEqual(h.calls.slice(-2), ['ROLLBACK', 'RELEASE']);
  });
}

test('deliveries exclude legacy tokens with multiple active account associations', () => {
  const source = readFileSync(require.resolve('../fcm-push.cjs'), 'utf8');
  assert.match(source, /NOT EXISTS\s*\(\s*SELECT 1 FROM howdi_device_tokens other\s+WHERE other\.fcm_token=device\.fcm_token AND other\.user_id<>device\.user_id AND other\.revoked_at IS NULL/);
});
