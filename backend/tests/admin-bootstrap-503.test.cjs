'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createAdminStaff } = require('../admin-staff.cjs');

test('admin staff bootstrap fails closed with 503 when required tables or columns are missing', async () => {
  const calls = [];
  let sent = null;
  const pool = {
    async query(sql, params = []) {
      const text = String(sql);
      calls.push(text);
      if (text.includes('information_schema.tables')) {
        return { rows: [] };
      }
      if (text.includes('information_schema.columns')) {
        return { rows: [] };
      }
      if (text.includes('CREATE TABLE') || text.includes('ALTER TABLE') || text.includes('INSERT INTO howdi_admin_sessions')) {
        throw new Error('UNSAFE_DDL');
      }
      return { rows: [] };
    }
  };

  const adminStaff = createAdminStaff({
    pool,
    sendJSON: (res, status, body) => { sent = { status, body }; },
    getBody: async () => ({}),
    getRequestIp: () => '127.0.0.1',
    adminTokenHash: (token) => `hash:${token}`,
    newAdminSessionToken: () => 'session-token',
    getAdminSessionFromRequest: () => null,
    authz: { ensureSchema: async () => {} },
    env: {
      ...process.env,
      HOWDI_STAFF_SECRET_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      HOWDI_ADMIN_SHARED_ALLOWED: '',
      NODE_ENV: 'development'
    }
  });

  const handled = await adminStaff.handle({ method: 'GET', url: '/api/admin/staff/me', headers: {} }, {}, '/api/admin/staff/me', null);

  assert.equal(handled, true);
  assert.equal(sent.status, 503);
  assert.equal(sent.body.code, 'STAFF_BOOTSTRAP_UNAVAILABLE');
  assert.ok(calls.some((sql) => sql.includes('information_schema.tables')));
  assert.ok(!calls.some((sql) => sql.includes('CREATE TABLE')));
  assert.ok(!calls.some((sql) => sql.includes('ALTER TABLE')));
  assert.ok(!calls.some((sql) => sql.includes('INSERT INTO howdi_admin_sessions')));
});
