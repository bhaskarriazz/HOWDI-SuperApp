'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { classify } = require('../admin-route-policy.cjs');
const { createAdminStaff } = require('../admin-staff.cjs');

test('Users & Accounts reads require masked permission; mutations retain manage permission', () => {
  assert.equal(classify('GET', '/api/admin/users').action, 'users.read.masked');
  assert.equal(classify('GET', '/api/admin/users/42').action, 'users.read.masked');
  assert.equal(classify('POST', '/api/admin/users/42').action, 'users.manage');
});
test('Organisation API reads and actions have distinct explicit permissions', () => {
  assert.equal(classify('GET', '/api/admin/v1/org/applications').action, 'verification.review');
  assert.equal(classify('GET', '/api/admin/v1/org/tenants/ORG-ABCDEF/audit').action, 'audit.read');
  assert.equal(classify('POST', '/api/admin/v1/org/tenants/ORG-ABCDEF/transitions').action, 'org.admin');
});
test('financial API remains classified as money-disabled', () => {
  assert.equal(classify('POST', '/api/shop/v162d/admin/refunds').kind, 'money');
});

test('legacy Works booking reads require individual staff identity and works.manage', async () => {
  const authzCalls = [];
  const staffApi = createAdminStaff({
    pool: { query: async () => ({ rows: [], rowCount: 1 }) },
    sendJSON: (res, status, body) => { res.status = status; res.body = body; },
    getBody: async () => ({}), getRequestIp: () => null, adminTokenHash: () => '',
    newAdminSessionToken: () => '', getAdminSessionFromRequest: async () => null,
    authz: { ensureSchema: async () => {}, can: async (_session, action) => { authzCalls.push(action); return { allowed: false }; } },
  });
  for (const path of ['/api/admin/works/bookings', '/api/admin/works/work-orders', '/api/admin/works/live-operations']) {
    const sharedRes = {};
    await staffApi.routeGate({ method: 'GET', url: path, headers: {} }, sharedRes, path, { auth_method: 'shared', username: 'legacy' });
    assert.equal(sharedRes.status, 403, path); assert.equal(sharedRes.body.code, 'STAFF_IDENTITY_REQUIRED', path);
  }
  assert.deepEqual(authzCalls, []);

  const noGrantRes = {};
  await staffApi.routeGate({ method: 'GET', url: '/api/admin/works/work-orders', headers: {} }, noGrantRes, '/api/admin/works/work-orders', { auth_method: 'staff', id: 'staff-1' });
  assert.equal(noGrantRes.status, 403); assert.equal(noGrantRes.body.code, 'FORBIDDEN');
  assert.deepEqual(authzCalls, ['works.manage']);
});
test('Batch B Shop endpoints use separate read and write grants', () => {
  assert.equal(classify('GET', '/api/admin/batch-b/shop/products').action, 'catalog.read');
  assert.equal(classify('POST', '/api/admin/batch-b/shop/products/42/moderation').action, 'catalog.write');
  assert.equal(classify('GET', '/api/admin/batch-b/shop/orders').action, 'orders.read');
  assert.equal(classify('POST', '/api/admin/batch-b/shop/orders/42/refund').kind, 'money');
  assert.equal(classify('POST', '/api/shop/v162c/products/42/moderation').action, 'catalog.write');
  assert.equal(classify('POST', '/api/admin/v8/rides/cases/RC-12345678').kind, 'money');
  assert.equal(classify('GET', '/api/admin/batch-b/work/applications').action, 'works.read');
  assert.equal(classify('GET', '/api/admin/batch-b/work/jobs').action, 'works.read');
  for (const path of [
    '/api/admin/works/bookings',
    '/api/admin/works/bookings/HOWDI-WORK-123',
    '/api/admin/works/work-orders',
    '/api/admin/works/offers',
    '/api/admin/works/live-operations',
  ]) {
    assert.deepEqual(
      (({ action, staffOnly }) => ({ action, staffOnly }))(classify('GET', path)),
      { action: 'works.manage', staffOnly: true },
      path,
    );
  }
  assert.equal(classify('GET', '/api/admin/works/applications').action, 'works.manage');
});
