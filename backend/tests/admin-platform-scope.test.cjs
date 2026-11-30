'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createAdminAuthz } = require('../admin-authz.cjs');
const { createAdminStaff, staffEnforced } = require('../admin-staff.cjs');

async function runGate({ method, path, action, grants = [], role = 'operations', shared = false, stepUp = true }) {
  const checks = [];
  const env = { NODE_ENV: 'production', MONEY_DISABLED: 'true' };
  const pool = {
    async query(sql, params) {
      if (sql.includes('FROM howdi_staff_grants')) {
        const [, requestedAction, scope] = params;
        checks.push({ action: requestedAction, scope });
        return { rows: grants.filter((grant) => grant.action === requestedAction
          && (grant.organization_id === null || grant.organization_id === scope)) };
      }
      if (/^INSERT INTO howdi_admin_audit/.test(sql.trim())) return { rows: [] };
      assert.fail('Unexpected SQL from route policy');
    },
  };
  const authz = createAdminAuthz({ pool, env, getOrgPool: () => {
    assert.fail('Platform authorization must not look up a requested tenant');
  } });
  const res = {};
  const gate = createAdminStaff({
    pool, authz, env,
    sendJSON: (out, status, body) => Object.assign(out, { status, body }),
    getBody: async () => ({ organisation_id: 9 }),
    getRequestIp: () => null,
  });
  const req = { method, url: path + '?organization_id=9', headers: {} };
  const session = { id: 'fixture-session', auth_method: shared ? 'shared' : 'staff',
    staff_id: 1, staff_role: role, mfa_verified_at: stepUp ? new Date().toISOString() : null };
  const allowed = await gate.routeGate(req, res, path, session);
  assert.ok(checks.every((check) => check.action === action && check.scope === null));
  return { allowed, status: res.status, code: res.body?.code, checks };
}

const platformRoutes = [
  ['GET', '/api/admin/boosts', 'boost.read'],
  ['POST', '/api/admin/boosts/BST-42/decide', 'boost.review'],
  ['POST', '/api/admin/boosts/BST-42/state', 'boost.manage'],
  ['GET', '/api/admin/categories', 'catalog.read'],
  ['POST', '/api/admin/subcategories', 'catalog.write'],
  ['PUT', '/api/admin/products/example', 'catalog.write'],
  ['GET', '/api/admin/vendors/applications', 'vendors.review'],
  ['GET', '/api/admin/vendors/applications/HOWDI-VA-0123456789ABCDEF01234567', 'vendors.review'],
  ['PUT', '/api/admin/vendors/applications/1/status', 'vendors.review'],
  ['GET', '/api/admin/works/applications/HOWDI-WA-1234567890', 'works.read'],
  ['GET', '/api/admin/learn-earn/teachers', 'learn.read'],
  ['POST', '/api/admin/learn-earn/teachers/abc/approve', 'learn.teacher.review'],
  ['GET', '/api/admin/payments/transactions', 'finance.read'],
  ['GET', '/api/admin/payments/transactions/1/refunds', 'finance.read'],
  ['GET', '/api/admin/v8/works/applications', 'works.read'],
  ['GET', '/api/admin/v8/works/applications/WAP-ABCDEF000001', 'works.read'],
  ['GET', '/api/admin/v8/works/applications/WAP-ABCDEF000001/document/id', 'works.read'],
  ['POST', '/api/admin/v8/works/applications/WAP-ABCDEF000001/decide', 'works.manage'],
  ['GET', '/api/admin/v8/rides/applications', 'rides.read'],
  ['GET', '/api/admin/v8/rides/applications/RA-ABCDEF123456/documents', 'rides.read'],
];

for (const [method, path, action] of platformRoutes) {
  test(`${method} ${path} requires its explicit platform grant`, async () => {
    const route = { method, path, action };
    assert.equal((await runGate({ ...route, grants: [{ action, organization_id: 9 }] })).code, 'FORBIDDEN');
    assert.equal((await runGate({ ...route, role: 'super_admin' })).code, 'FORBIDDEN');
    assert.equal((await runGate({ ...route, grants: [{ action, organization_id: null }] })).allowed, true);
    assert.equal((await runGate({ ...route, shared: true })).code, 'SHARED_IDENTITY_NOT_AUTHORISED');
  });
}

test('money writes remain disabled even with a platform grant and fresh MFA', async () => {
  const action = 'finance.read';
  const result = await runGate({ method: 'PUT', path: '/api/admin/payments/transactions/1/status',
    action, grants: [{ action, organization_id: null }] });
  assert.equal(result.code, 'MONEY_DISABLED');
  assert.deepEqual(result.checks, []);
});

test('platform catalogue writes still require recent MFA and production refuses shared access', async () => {
  const action = 'catalog.write';
  const result = await runGate({ method: 'POST', path: '/api/admin/categories', action,
    grants: [{ action, organization_id: null }], stepUp: false });
  assert.equal(result.code, 'STEP_UP_REQUIRED');
  assert.equal(staffEnforced({ NODE_ENV: 'production', HOWDI_ADMIN_SHARED_ALLOWED: '1' }), true);
});

test('organization authorization validates the authoritative tenant schema before reading grants and fails closed when unavailable', async () => {
  const mainQueries = [];
  const pool = { async query(sql) { mainQueries.push(sql); assert.fail('grant table must not be queried before scope validation'); } };
  const authz = createAdminAuthz({ pool, getOrgPool: () => ({ async query() { throw new Error('relation howdi_org.howdi_org_tenants does not exist'); } }) });
  const result = await authz.can({ id: 's', staff_id: 3, auth_method: 'staff' }, 'catalog.read', { organizationId: 42 });
  assert.deepEqual(result, { allowed: false, reason: 'ORG_VALIDATION_UNAVAILABLE' });
  assert.deepEqual(mainQueries, []);
});
