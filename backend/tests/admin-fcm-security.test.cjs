'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const policy = require('../admin-route-policy.cjs');
const authz = require('../admin-authz.cjs');
const { createFcmPushRoutes } = require('../fcm-push-routes.cjs');

test('FCM Admin routes require exact staff-only platform policies', () => {
  const status = policy.classify('GET', '/api/push/v1/admin/status');
  assert.equal(status.kind, 'action');
  assert.equal(status.action, 'platform.config.read');
  assert.equal(status.staffOnly, true);
  assert.equal(status.platformOnly, true);

  for (const [method, route] of [
    ['POST', '/api/push/v1/admin/send'],
    ['POST', '/api/push/v1/admin/broadcast'],
    ['DELETE', '/api/push/v1/admin/tokens/prune'],
  ]) {
    const result = policy.classify(method, route);
    assert.equal(result.kind, 'action');
    assert.equal(result.action, 'notifications.manage');
    assert.equal(result.staffOnly, true);
    assert.equal(result.platformOnly, true);
  }
  assert.equal(policy.classify('POST', '/api/push/v1/admin/status').kind, 'unclassified');
  assert.equal(policy.classify('GET', '/api/push/v1/admin/send').kind, 'unclassified');
  assert.equal(authz.CATALOG['notifications.manage'].risk, 'sensitive');
  assert.equal(authz.CATALOG['notifications.manage'].global_only, true);
});

test('role labels alone do not authorize notification management', async () => {
  const { createAdminAuthz } = require('../admin-authz.cjs');
  const gate = createAdminAuthz({
    pool: { query: async () => ({ rows: [] }) },
    env: { HOWDI_ADMIN_REQUIRE_STAFF: '1', MONEY_DISABLED: 'true' },
  });
  const decision = await gate.can({ auth_method: 'staff', staff_id: 7, roles: ['SUPER_ADMIN'] }, 'notifications.manage');
  assert.deepEqual(decision, { allowed: false, reason: 'NO_GRANT' });
});

test('FCM Admin send, broadcast and prune fail closed before database or provider side effects', async () => {
  const handlers = new Map();
  const app = {
    get: (route, fn) => handlers.set(`GET ${route}`, fn),
    post: (route, fn) => handlers.set(`POST ${route}`, fn),
    delete: (route, fn) => handlers.set(`DELETE ${route}`, fn),
  };
  const queries = [];
  const pool = { query: async (sql) => { queries.push(String(sql)); return { rows: [] }; } };
  createFcmPushRoutes({ app, pool, getSessionUserFromRequest: async () => null, sendJSON: () => {} });
  await new Promise((resolve) => setImmediate(resolve)); // finish the non-mutating schema probe
  const queryCount = queries.length;

  for (const [method, route] of [
    ['POST', '/api/push/v1/admin/send'],
    ['POST', '/api/push/v1/admin/broadcast'],
    ['DELETE', '/api/push/v1/admin/tokens/prune'],
  ]) {
    const response = makeResponse();
    await handlers.get(`${method} ${route}`)({ adminSession: { auth_method: 'staff', staff_id: 9 }, body: {} }, response);
    assert.equal(response.statusCode, 503);
    assert.equal(response.body.error, 'PUSH_ADMIN_ACTIONS_DISABLED');
    assert.equal(response.headers['cache-control'], 'no-store, private');
  }
  assert.equal(queries.length, queryCount, 'disabled mutations must not query or mutate the database');

  const denied = makeResponse();
  await handlers.get('POST /api/push/v1/admin/send')({ adminSession: { auth_method: 'shared' }, body: {} }, denied);
  assert.equal(denied.statusCode, 401);
  assert.equal(queries.length, queryCount);
});

test('FCM status is staff-only, no-store, aggregate-only and omits project identity', async () => {
  const handlers = new Map();
  const app = {
    get: (route, fn) => handlers.set(`GET ${route}`, fn),
    post: (route, fn) => handlers.set(`POST ${route}`, fn),
    delete: (route, fn) => handlers.set(`DELETE ${route}`, fn),
  };
  const pool = { query: async (sql) => String(sql).includes('SELECT 1 FROM howdi_device_tokens')
    ? { rows: [] }
    : { rows: [{ active: 2, stale: 1, revoked: 3 }] } };
  createFcmPushRoutes({ app, pool, getSessionUserFromRequest: async () => null, sendJSON: () => {} });
  await new Promise((resolve) => setImmediate(resolve));
  const response = makeResponse();
  await handlers.get('GET /api/push/v1/admin/status')({ adminSession: { auth_method: 'staff', staff_id: 9 } }, response);
  assert.equal(response.statusCode, 200);
  assert.equal(response.headers['cache-control'], 'no-store, private');
  assert.deepEqual(response.body.tokens, { active: 2, stale: 1, revoked: 3 });
  assert.equal(Object.hasOwn(response.body, 'projectId'), false);
  assert.equal(JSON.stringify(response.body).includes('HOWDI_FCM_PRIVATE_KEY'), false);

  const denied = makeResponse();
  await handlers.get('GET /api/push/v1/admin/status')({}, denied);
  assert.equal(denied.statusCode, 401);
});

test('server dispatcher places the FCM Admin namespace behind the central staff route gate', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(source, /pathname\.startsWith\(["']\/api\/push\/v1\/admin\/["']\)\)\s*return true/);
  assert.match(source, /if\(adminStaffInst && !\(await adminStaffInst\.routeGate\(req,res,pathname,session\)\)\) return true/);
});

test('FCM provider failures return stable codes and never log device tokens or provider bodies', () => {
  const modulePath = path.join(__dirname, '..', 'fcm-push.cjs');
  const child = String.raw`
    const https = require('https');
    const { EventEmitter } = require('events');
    const crypto = require('crypto');
    const key = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' });
    process.env.HOWDI_FCM_PROJECT_ID = 'test-project';
    process.env.HOWDI_FCM_CLIENT_EMAIL = 'test@example.invalid';
    process.env.HOWDI_FCM_PRIVATE_KEY = key;
    let call = 0;
    https.request = (_options, callback) => {
      const req = { on() { return this; }, write() {}, end() {
        call++;
        const responses = [
          [500, { error_description: 'OAUTH_PRIVATE_DETAIL' }],
          [200, { access_token: 'ACCESS_PRIVATE_TOKEN', expires_in: 3600 }],
          [400, { error: { status: 'INVALID_ARGUMENT', message: 'PROVIDER_PRIVATE_DETAIL' } }],
        ];
        const [status, body] = responses[call - 1];
        const res = new EventEmitter(); res.statusCode = status; callback(res);
        process.nextTick(() => { res.emit('data', Buffer.from(JSON.stringify(body))); res.emit('end'); });
      } };
      return req;
    };
    const logs = [];
    console.warn = (...args) => logs.push(args.join(' '));
    console.error = (...args) => logs.push(args.join(' '));
    const fcm = require(${JSON.stringify(modulePath)});
    (async () => {
      const first = await fcm.sendToToken('DEVICE_TOKEN_PRIVATE_1234567890', { title: 't', body: 'b' });
      const second = await fcm.sendToToken('DEVICE_TOKEN_PRIVATE_1234567890', { title: 't', body: 'b' });
      process.stdout.write(JSON.stringify({ first, second, logs }));
    })().catch(() => process.exit(2));
  `;
  const run = spawnSync(process.execPath, ['-e', child], { encoding: 'utf8', timeout: 15000 });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stdout.includes('DEVICE_TOKEN_PRIVATE'), false);
  assert.equal(run.stdout.includes('OAUTH_PRIVATE_DETAIL'), false);
  assert.equal(run.stdout.includes('PROVIDER_PRIVATE_DETAIL'), false);
  assert.equal(run.stdout.includes('ACCESS_PRIVATE_TOKEN'), false);
  const result = JSON.parse(run.stdout);
  assert.equal(result.first.error, 'FCM_TOKEN_ENDPOINT_REJECTED');
  assert.equal(result.second.error, 'INVALID_ARGUMENT');
  assert.equal(result.logs.some((entry) => entry.includes('DEVICE_TOKEN_PRIVATE')), false);
});

function makeResponse() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(name, value) { this.headers[String(name).toLowerCase()] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}
