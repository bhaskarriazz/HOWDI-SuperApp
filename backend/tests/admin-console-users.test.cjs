'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createAdminConsoleUsers } = require('../admin-console-users.cjs');

test('server dispatches the mounted directory after the staff route gate and requires its audit', () => {
  const source = fs.readFileSync(require.resolve('../server.js'), 'utf8');
  const guard = source.indexOf('adminStaffInst.routeGate(req,res,pathname,adminSession)');
  const handler = source.indexOf('if (await adminUsersInst.handle(req, res, url)) return;');
  assert.ok(guard >= 0 && handler > guard);
  assert.match(source, /audit: \(req, session, action, metadata\) => auditAdminSecurity\(req, session, action, metadata, \{ required: true \}\)/);
  assert.match(source, /if \(required\) throw new Error\("ADMIN_SECURITY_AUDIT_UNAVAILABLE"\)/);
});

const staff = { auth_method: 'staff', staff_id: 27 };
const fixture = {
  id: '17', full_name: 'Synthetic User', email: 'alice@example.test', phone: '+91 9876543210',
  howdi_id: 'HOW-123', identity_uuid: 'synthetic-uuid', master_id: 'master-key',
  account_reference: 'account-link', account_type_id: '1', account_type_code: 'CUSTOMER',
  account_type_name: 'Customer', account_status: 'suspended', is_active: true, role: 'customer',
};

function harness({ read = true, pii = false, rows = [fixture], count = '1', auditError = null } = {}) {
  const queries = [];
  const checks = [];
  const events = [];
  const headers = new Map();
  let response = null;
  const api = createAdminConsoleUsers({
    pool: { query: async (sql, values) => {
      queries.push({ sql, values });
      return { rows: sql.includes('count(*)') ? [{ count }] : rows };
    } },
    authz: { can: async (session, action, scope) => {
      checks.push({ session, action, scope });
      return { allowed: action === 'users.read.masked' ? read : pii, reason: 'NO_GRANT' };
    } },
    audit: async (_req, session, action, metadata) => {
      if (auditError) throw auditError;
      events.push({ session, action, metadata });
    },
    sendJSON: (_res, status, body) => { response = { status, body }; },
  });
  return { queries, checks, events, headers, response: () => response,
    request: (path, { method = 'GET', session = staff } = {}) => api.handle({ method, adminSession: session },
      { setHeader: (key, value) => headers.set(key, value) }, new URL(path, 'http://local')) };
}

test('masked directory returns only the canonical DTO and records a private, audited read', async () => {
  const h = harness();
  assert.equal(await h.request('/api/admin/users?limit=25'), true);
  assert.equal(h.response().status, 200);
  assert.deepEqual(h.response().body, { status: 'success', users: [{ display_name: 'Synthetic User',
    email: 'a***@example.test', phone: '••••3210', account_type: { code: 'CUSTOMER', name: 'Customer' },
    account_status: 'SUSPENDED', role: 'customer', created_at: null, updated_at: null }], count: 1, limit: 25, offset: 0 });
  assert.equal(h.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(h.events, [{ session: staff, action: 'ADMIN_USERS_READ', metadata: { count: 1, pii: false } }]);
});

test('direct account detail permits contacts only with the separate platform PII grant and preserves 404', async () => {
  const h = harness({ pii: true });
  await h.request('/api/admin/users/17');
  assert.equal(h.response().body.user.email, fixture.email);
  assert.equal(h.response().body.user.phone, fixture.phone);
  for (const privateKey of ['id', 'user_id', 'howdi_id', 'identity_uuid', 'master_id', 'account_reference', 'account_type_id']) {
    assert.equal(Object.hasOwn(h.response().body.user, privateKey), false);
  }
  assert.deepEqual(h.checks.map(({ action, scope }) => [action, scope.organizationId]),
    [['users.read.masked', null], ['users.read.pii', null]]);
  assert.deepEqual(h.queries[0].values, ['17']);
  const absent = harness({ rows: [] });
  await absent.request('/api/admin/users/17');
  assert.equal(absent.response().status, 404);
});

test('no session, shared credentials and missing platform grant leave customer records untouched', async () => {
  for (const session of [null, { auth_method: 'shared' }]) {
    const h = harness();
    await h.request('/api/admin/users', { session });
    assert.equal(h.response().status, 401);
    assert.equal(h.checks.length, 0);
    assert.equal(h.queries.length, 0);
  }
  const denied = harness({ read: false, pii: true });
  await denied.request('/api/admin/users?organization_id=42');
  assert.equal(denied.response().status, 403);
  assert.equal(denied.queries.length, 0);
  assert.deepEqual(denied.checks, [{ session: staff, action: 'users.read.masked', scope: { organizationId: null } }]);
  assert.equal(denied.events[0].action, 'ADMIN_USERS_READ_DENIED');
});

test('search, canonical status aliases and pagination stay bounded and parameterized', async () => {
  const h = harness({ count: '101' });
  await h.request('/api/admin/users?q=Ali%25_ce&status=suspended&limit=9999&offset=9999999');
  assert.deepEqual(h.queries[0].values, ['%Ali\\%\\_ce%', ['SUSPENDED', 'RESTRICTED']]);
  assert.deepEqual(h.queries[1].values, ['%Ali\\%\\_ce%', ['SUSPENDED', 'RESTRICTED'], 100, 1000000]);
  assert.match(h.queries[1].sql, /u\.full_name ILIKE \$1/);
  assert.match(h.queries[1].sql, /LIMIT \$3 OFFSET \$4/);
  assert.equal(h.response().body.count, 101);
  assert.deepEqual(h.events[0].metadata, { count: 1, pii: false });
  const invalid = harness();
  await invalid.request('/api/admin/users?status=invalid');
  assert.equal(invalid.response().status, 400);
  assert.equal(invalid.queries.length, 0);
});

test('unknown stored account status does not become Active', async () => {
  const h = harness({ rows: [{ ...fixture, account_status: null }] });
  await h.request('/api/admin/users');
  assert.equal(h.response().body.users[0].account_status, null);
});

test('invalid identities are rejected while status review and existing mutations stay with their handlers', async () => {
  const h = harness();
  for (const path of ['/api/admin/users/%', '/api/admin/users/not-a-number', '/api/admin/users/9223372036854775808']) {
    assert.equal(await h.request(path), true);
    assert.equal(h.response().status, 400);
  }
  assert.equal(await h.request('/api/admin/users/status-review'), false);
  assert.equal(await h.request('/api/admin/users/17/status-history'), false);
  assert.equal(await h.request('/api/admin/users/17/status', { method: 'PUT' }), false);
  assert.equal(h.queries.length, 0);
});

test('failed audit produces no successful data response', async () => {
  const h = harness({ auditError: new Error('audit unavailable') });
  await assert.rejects(h.request('/api/admin/users'), /audit unavailable/);
  assert.equal(h.response(), null);
});
