import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { call, callBlob, hasToken, setOnExpired, setToken } from '../src/live.js';

const originalFetch = globalThis.fetch;
const json = (value, status = 200) => Response.json(value, { status });

afterEach(() => {
  globalThis.fetch = originalFetch;
  setToken(null);
  setOnExpired(() => {});
});

test('Admin calls accept native JSON and keep the session header on the original request', async () => {
  setToken('synthetic-test');
  globalThis.fetch = async (path, options) => {
    assert.equal(path, '/api/admin/staff/me');
    assert.equal(options.headers['x-howdi-admin-token'], 'synthetic-test');
    assert.equal(options.redirect, 'manual');
    return json({ identity: { type: 'staff' } });
  };
  assert.deepEqual(await call('/api/admin/staff/me'), { ok: true, status: 200, kind: 'ok', data: { identity: { type: 'staff' } } });
});

test('Access redirects and an HTML fallback cannot confirm an Admin read or write', async () => {
  let requests = 0;
  globalThis.fetch = async (_, options) => {
    requests++;
    assert.equal(options.redirect, 'manual');
    return { status: 0, type: 'opaqueredirect' };
  };
  assert.equal((await call('/api/admin/staff/me')).code, 'ADMIN_API_REDIRECT');
  assert.equal(requests, 1);
  globalThis.fetch = async () => new Response('<html>Fallback</html>', { headers: { 'content-type': 'text/html' } });
  assert.equal((await call('/api/admin/staff/me')).code, 'ADMIN_API_INVALID_RESPONSE');
  const write = await call('/api/admin/example', { method: 'POST' });
  assert.equal(write.ok, false);
  assert.match(write.message, /could not be confirmed/);
});

test('proxy 5xx responses are service failures, never bad-password errors, and hide proxy bodies', async () => {
  globalThis.fetch = async () => new Response('<html>upstream connection refused</html>', {
    status: 502, headers: { 'content-type': 'text/html' },
  });
  const gateway = await call('/api/admin/staff/login', {
    method: 'POST', auth: false, body: { email: 'synthetic@example.test', password: 'synthetic-only' },
  });
  assert.equal(gateway.kind, 'unavailable');
  assert.equal(gateway.status, 502);
  assert.equal(gateway.code, 'ADMIN_SERVICE_UNAVAILABLE');
  assert.match(gateway.message, /Admin service is temporarily unavailable/);
  assert.doesNotMatch(JSON.stringify(gateway), /upstream connection refused|synthetic-only/);

  globalThis.fetch = async () => Response.json({
    code: 'STAFF_AUTH_NOT_CONFIGURED', message: 'Staff sign-in is not configured on this server.',
  }, { status: 503 });
  const configured = await call('/api/admin/staff/mfa/enroll', { method: 'POST', auth: false, body: {} });
  assert.equal(configured.kind, 'unavailable');
  assert.equal(configured.code, 'STAFF_AUTH_NOT_CONFIGURED');
  assert.equal(configured.message, 'Staff sign-in is not configured on this server.');
});

test('a delayed evidence rejection cannot expire the next staff session', async () => {
  setToken('synthetic-a');
  let settle;
  let expirations = 0;
  setOnExpired(() => { expirations++; setToken(null); });
  globalThis.fetch = () => new Promise((resolve) => { settle = resolve; });
  const old = callBlob('/api/admin/v1/org/tenants/example/evidence/ref');
  setToken('synthetic-b');
  settle(json({ code: 'ADMIN_AUTH_REQUIRED' }, 401));
  assert.equal((await old).code, 'STALE_ADMIN_SESSION');
  assert.equal(expirations, 0);
  assert.equal(hasToken(), true);
});

test('evidence only uses the active session and rejects an HTML success body', async () => {
  const path = '/api/admin/v1/org/tenants/example/evidence/ref';
  globalThis.fetch = async (_, options) => {
    assert.equal(options.cache, 'no-store');
    assert.equal(options.redirect, 'manual');
    return new Response('<html>Access</html>', { headers: { 'content-type': 'text/html' } });
  };
  assert.equal((await callBlob(path)).code, 'ADMIN_API_INVALID_RESPONSE');
  globalThis.fetch = async () => new Response('fixture', { headers: { 'content-type': 'application/pdf' } });
  const good = await callBlob(path);
  assert.equal(good.ok, true);
  assert.equal(good.type, 'application/pdf');
});
