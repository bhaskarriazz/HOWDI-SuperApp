'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createAdminConsoleUsers } = require('../admin-console-users.cjs');
const { classify } = require('../admin-route-policy.cjs');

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
  public_username: 'alice',
  howdi_id: 'HOW-123', identity_uuid: 'synthetic-uuid', master_id: 'master-key',
  account_reference: 'account-link', account_type_id: '1', account_type_code: 'CUSTOMER',
  account_type_name: 'Customer', account_status: 'suspended', is_active: true, role: 'customer',
};

function harness({ read = true, pii = false, rows = [fixture], count = '1', auditError = null,
  statusRows = [], historyRows = [] } = {}) {
  const queries = [];
  const checks = [];
  const events = [];
  const headers = new Map();
  let response = null;
  const api = createAdminConsoleUsers({
    opaqueUserRef: (id) => Number(id) + 900000,
    resolveUserRef: (ref) => Number(ref) - 900000,
    pool: { query: async (sql, values) => {
      queries.push({ sql, values });
      if (String(sql).includes('howdi_account_status_reviews')) return { rows: statusRows };
      if (String(sql).includes('identity_status_history')) return { rows: historyRows };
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
    public_handle: '@alice',
    account_ref: '900017',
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

test('opaque account detail and history resolve through the shared reference without returning internal IDs', async () => {
  const h = harness({ pii: false, historyRows: [{ id: '7', user_id: '17', previous_status: 'PENDING', new_status: 'ACTIVE',
    created_at: '2026-11-22T00:00:00Z', changed_by_user_id: 'secret', identity_master_id: '1' }] });
  await h.request('/api/admin/users/ref/900017');
  assert.equal(h.response().status, 200);
  assert.equal(h.response().body.user.display_name, 'Synthetic User');
  assert.equal(h.response().body.user.email, 'a***@example.test');
  assert.equal(h.response().body.user.account_ref, '900017');
  for (const key of ['id', 'user_id', 'howdi_id', 'identity_uuid', 'master_id', 'identity_master_row_id']) {
    assert.equal(Object.hasOwn(h.response().body.user, key), false);
  }

  await h.request('/api/admin/users/ref/900017/status-history');
  assert.equal(h.response().status, 200);
  assert.deepEqual(h.response().body.history, [{ previous_status: 'PENDING', new_status: 'ACTIVE', created_at: '2026-11-22T00:00:00Z' }]);
  assert.equal(JSON.stringify(h.response().body).includes('secret'), false);

  const invalid = harness();
  await invalid.request('/api/admin/users/ref/7');
  assert.equal(invalid.response().status, 404);
  assert.equal(invalid.queries.length, 0);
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
  assert.match(h.queries[1].sql, /cp\.public_username ILIKE \$1/);
  assert.match(h.queries[1].sql, /LIMIT \$3 OFFSET \$4/);
  assert.equal(h.response().body.count, 101);
  assert.deepEqual(h.events[0].metadata, { count: 1, pii: false });
  const invalid = harness();
  await invalid.request('/api/admin/users?status=invalid');
  assert.equal(invalid.response().status, 400);
  assert.equal(invalid.queries.length, 0);
});

test('public @handle search resolves only the established public username', async () => {
  const h = harness();
  await h.request('/api/admin/users?q=%40alice');
  assert.deepEqual(h.queries[0].values, ['%alice%']);
  assert.match(h.queries[0].sql, /cp\.public_username ILIKE \$1/);
  assert.doesNotMatch(h.queries[0].sql, /u\.(?:email|phone|howdi_id|id)\s+ILIKE/i);
  assert.equal(h.response().body.users[0].public_handle, '@alice');
  assert.equal(Object.hasOwn(h.response().body.users[0], 'id'), false);

  const invalid = harness();
  await invalid.request('/api/admin/users?q=%40');
  assert.equal(invalid.response().status, 400);
  assert.equal(invalid.response().body.code, 'INVALID_SEARCH');
  assert.equal(invalid.queries.length, 0);
});

test('unknown stored account status does not become Active', async () => {
  const h = harness({ rows: [{ ...fixture, account_status: null }] });
  await h.request('/api/admin/users');
  assert.equal(h.response().body.users[0].account_status, null);
});

test('invalid identities are rejected while status mutation remains with its existing handler', async () => {
  const h = harness();
  for (const path of ['/api/admin/users/%', '/api/admin/users/not-a-number', '/api/admin/users/9223372036854775808']) {
    assert.equal(await h.request(path), true);
    assert.equal(h.response().status, 400);
  }
  assert.equal(await h.request('/api/admin/users/status-review'), true);
  assert.equal(h.response().status, 200);
  assert.equal(await h.request('/api/admin/users/17/status-history'), true);
  assert.equal(h.response().status, 200);
  assert.equal(await h.request('/api/admin/users/17/status', { method: 'PUT' }), false);
  assert.equal(h.queries.length, 2);
});

test('status review and history DTOs are audited and never return internal identity identifiers', async () => {
  const reviewRow = { ...fixture, user_id: '17', howdi_id: 'HOW-123', current_status: null,
    current_is_active: null, observed_status: null, observed_is_active: true,
    detected_at: '2026-11-22T00:00:00.000Z', last_seen_at: '2026-11-22T00:00:00.000Z',
    resolved_at: null, resolved_status: null, resolved_by: 'STF-SECRET', resolution_reason: 'private text' };
  const historyRow = { id: '123', user_id: '17', identity_master_id: '44', identity_account_id: '45',
    changed_by_user_id: '99', previous_status: null, new_status: 'ACTIVE',
    change_reason: 'Verified by staff', created_at: '2026-11-22T00:00:00.000Z' };
  const h = harness({ statusRows: [reviewRow], historyRows: [historyRow] });

  await h.request('/api/admin/users/status-review');
  assert.equal(h.response().body.pending, 1);
  assert.deepEqual(h.response().body.reviews[0], {
    display_name: 'Synthetic User', email: 'a***@example.test', phone: '\u2022\u2022\u2022\u2022' + '3210',
    current_status: null, current_is_active: null, observed_status: null, observed_is_active: true,
    detected_at: reviewRow.detected_at, last_seen_at: reviewRow.last_seen_at, resolved_at: null, resolved_status: null,
  });
  assert.deepEqual(h.events[0], { session: staff, action: 'ADMIN_ACCOUNT_STATUS_REVIEW_READ', metadata: { count: 1, pending: 1 } });
  for (const key of ['user_id', 'howdi_id', 'resolved_by', 'resolution_reason']) assert.equal(Object.hasOwn(h.response().body.reviews[0], key), false);
  assert.doesNotMatch(h.queries[0].sql, /r\.user_id\s*,|u\.howdi_id|resolved_by|resolution_reason/);

  await h.request('/api/admin/users/17/status-history');
  assert.deepEqual(h.response().body.history, [{ previous_status: null, new_status: 'ACTIVE', created_at: historyRow.created_at }]);
  assert.deepEqual(h.events[1], { session: staff, action: 'ADMIN_ACCOUNT_STATUS_HISTORY_READ', metadata: { count: 1 } });
  for (const key of ['id', 'user_id', 'identity_master_id', 'identity_account_id', 'changed_by_user_id']) {
    assert.equal(Object.hasOwn(h.response().body.history[0], key), false);
  }
});

test('legacy status mutation derives actor identity from staff session, audits atomically and returns a safe DTO', () => {
  const source = fs.readFileSync(require.resolve('../server.js'), 'utf8');
  const start = source.indexOf('const changedByUserId = null');
  const end = source.indexOf('if(req.method==="POST" && pathname==="/api/vendor/auth/register")', start);
  assert.ok(start >= 0 && end > start);
  const route = source.slice(start, end);
  assert.match(route, /const changedByUserId = null/);
  assert.ok(source.includes("(?:\\d+|ref\\/\\d+)\\/status"));
  assert.match(source, /connectUserIdFromRef\(userId\.slice\(4\)\)/);
  assert.match(route, /changeReason\.length < 5/);
  assert.doesNotMatch(route, /body\.changed_by_user_id/);
  assert.match(route, /INSERT INTO howdi_admin_security_audit[\s\S]*?await client\.query\("COMMIT"\)/);
  assert.match(route, /user: \{\s*display_name:[\s\S]*?account_status:[\s\S]*?is_active:[\s\S]*?updated_at:/);
  assert.doesNotMatch(route, /user: updateResult\.rows\[0\]/);
});

test('all account identity routes require native staff and a platform grant', () => {
  for (const method of ['GET', 'PUT']) {
    const route = classify(method, '/api/admin/users/ref/900017/status');
    assert.equal(route.staffOnly, true);
    assert.equal(route.platformOnly, true);
    assert.equal(route.action, method === 'GET' ? 'users.read.masked' : 'users.manage');
  }
});

test('failed audit produces no successful data response', async () => {
  const h = harness({ auditError: new Error('audit unavailable') });
  await assert.rejects(h.request('/api/admin/users'), /audit unavailable/);
  assert.equal(h.response(), null);
});
