'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createAdminConsoleUsers } = require('../admin-console-users.cjs');

const sample = { id: 17, full_name: 'A User', email: 'alice@example.test', phone: '+91 9876543210', howdi_id: 'HOW-123', identity_uuid: 'secret', master_id: 'internal-master', identity_master_row_id: 1, identity_account_row_id: 2, account_reference: 'internal-ref', account_type_code: 'customer', account_type_name: 'Customer', account_status: 'active', role: 'customer', is_active: true, created_at: '2026-01-01T00:00:00Z', updated_at: null };
function harness({ masked = true, pii = false } = {}) {
  const calls = []; let response;
  const pool = { query: async (sql, values) => { calls.push({ sql, values }); return { rows: sql.includes('count(*)') ? [{ count: 1 }] : [sample] }; } };
  const authz = { can: async (_session, action) => ({ allowed: action === 'users.read.masked' ? masked : pii, reason: 'NO_GRANT' }) };
  const api = createAdminConsoleUsers({ pool, authz, sendJSON: (_res, status, body) => { response = { status, body }; } });
  return { api, calls, response: () => response };
}

test('masked account list is paginated and omits internal identity join keys', async () => {
  const h = harness();
  assert.equal(await h.api.handle({ method: 'GET', adminSession: { auth_method: 'staff' } }, {}, new URL('http://local/api/admin/users?limit=25')) , true);
  const { status, body } = h.response(); assert.equal(status, 200); assert.equal(body.count, 1);
  assert.equal(body.users[0].email, 'a***@example.test'); assert.equal(body.users[0].phone, '••••3210');
  assert.equal('user_id' in body.users[0], false, 'masked list does not return the internal database identifier');
  for (const key of ['identity_uuid','master_id','identity_master_row_id','identity_account_row_id','account_reference']) assert.equal(key in body.users[0], false);
  assert.equal('howdi_id' in body.users[0], false);
  assert.match(h.calls[1].sql, /LIMIT \$1 OFFSET \$2/);
});

test('PII requires the separate explicit grant', async () => {
  const h = harness({ pii: true });
  await h.api.handle({ method: 'GET', adminSession: { auth_method: 'staff' } }, {}, new URL('http://local/api/admin/users/17'));
  assert.equal(h.response().body.user.email, sample.email); assert.equal(h.response().body.user.phone, sample.phone);
  assert.equal('user_id' in h.response().body.user, false, 'explicit PII access does not grant internal identifier access');
  assert.equal('identity_uuid' in h.response().body.user, false);
  assert.equal('howdi_id' in h.response().body.user, false);
});

test('missing masked grant is denied before querying users', async () => {
  const h = harness({ masked: false });
  await h.api.handle({ method: 'GET', adminSession: { auth_method: 'staff' } }, {}, new URL('http://local/api/admin/users'));
  assert.equal(h.response().status, 403); assert.equal(h.calls.length, 0);
});

test('mutation methods are not exposed by the read-only Users API', async () => {
  const h = harness();
  await h.api.handle({ method: 'DELETE', adminSession: { auth_method: 'staff' } }, {}, new URL('http://local/api/admin/users/17'));
  assert.equal(h.response().status, 405); assert.equal(h.calls.length, 0);
});
