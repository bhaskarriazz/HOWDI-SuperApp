'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createAdminStaff } = require('../admin-staff.cjs');

const REQUIRED_SCHEMA = {
  howdi_staff: ['id', 'staff_code', 'email', 'display_name', 'role', 'status', 'password_hash', 'invite_token_hash', 'invite_expires_at', 'mfa_secret_enc', 'mfa_pending_enc', 'mfa_enrolled_at', 'mfa_last_step', 'failed_attempts', 'locked_until', 'organization_id'],
  howdi_staff_pending: ['id', 'token_hash', 'staff_id', 'step', 'tries', 'expires_at', 'used'],
  howdi_staff_audit: ['id', 'at', 'actor_staff_id', 'actor_label', 'session_id', 'action', 'target_staff_id', 'organization_id', 'ip_address', 'metadata'],
  howdi_staff_recovery_codes: ['id', 'staff_id', 'code_hash', 'key_id', 'used_at'],
  howdi_break_glass_custodians: ['id', 'staff_id', 'designated_by', 'designated_at', 'expires_at', 'revoked_at', 'revoked_by'],
  howdi_admin_sessions: ['id', 'username', 'token_hash', 'ip_address', 'user_agent', 'is_active', 'created_at', 'last_seen_at', 'expires_at', 'revoked_at', 'revoked_reason', 'staff_id', 'auth_method', 'mfa_verified_at'],
  howdi_admin_security_audit: ['id', 'session_id', 'username', 'action', 'method', 'path', 'ip_address', 'metadata', 'created_at'],
  howdi_staff_grants: ['id', 'staff_id', 'action', 'organization_id', 'granted_by_staff_id', 'granted_by_shared', 'granted_at', 'revoked_at', 'revoked_by_staff_id'],
  howdi_admin_approvals: ['id', 'action', 'organization_id', 'payload', 'payload_hash', 'status', 'maker_staff_id', 'maker_session_id', 'checker_staff_id', 'checker_session_id', 'decided_at', 'decision_note', 'expires_at', 'created_at'],
};

function setup({ omitTable, omitColumn } = {}) {
  const calls = [];
  const pool = {
    async query(sql, params = []) {
      const text = String(sql);
      calls.push({ text, params });
      if (!text.includes('information_schema.columns')) throw new Error('Unexpected non-readiness query');
      const names = params[0];
      const rows = [];
      for (const table_name of names) {
        if (table_name === omitTable) continue;
        for (const column_name of REQUIRED_SCHEMA[table_name] || []) {
          if (table_name === omitColumn?.table && column_name === omitColumn?.column) continue;
          rows.push({ table_name, column_name });
        }
      }
      return { rows };
    },
  };
  let response = null;
  const staff = createAdminStaff({
    pool,
    authz: { ensureSchema: async () => {} },
    sendJSON: (_res, status, body) => { response = { status, body }; },
    getBody: async () => ({}),
    getRequestIp: () => null,
    adminTokenHash: (token) => `hash:${token}`,
    newAdminSessionToken: () => 'fixture-token',
    getAdminSessionFromRequest: async () => null,
    env: { NODE_ENV: 'production', MONEY_DISABLED: 'true' },
  });
  return { staff, calls, get response() { return response; } };
}

test('Admin auth readiness covers staff, MFA, session, audit, grants, approval and staff-scope columns', async () => {
  const { staff, calls } = setup();
  assert.equal(await staff.ensureBootstrapReady({}, {}), true);
  assert.equal(calls.length, 1, 'one read-only catalog query proves the required shape');
  const checkedTables = calls[0].params[0];
  for (const table of Object.keys(REQUIRED_SCHEMA)) assert.ok(checkedTables.includes(table), `checks ${table}`);
  assert.match(calls[0].text, /information_schema\.columns/);
  assert.doesNotMatch(calls[0].text, /CREATE|ALTER|INSERT|UPDATE|DELETE/i);
  assert.equal(await staff.ensureBootstrapReady({}, {}), true);
  assert.equal(calls.length, 1, 'successful readiness is cached for this process');
});

test('missing RBAC or approval schema returns 503 before a protected staff handler can run', async (t) => {
  for (const omitTable of ['howdi_staff_grants', 'howdi_admin_approvals']) {
    await t.test(omitTable, async () => {
      const fixture = setup({ omitTable });
      const res = {};
      const handled = await fixture.staff.handle({ method: 'GET', url: '/api/admin/staff/me', headers: {} }, res, '/api/admin/staff/me', null);
      assert.equal(handled, true);
      assert.equal(fixture.response.status, 503);
      assert.equal(fixture.response.body.code, 'ADMIN_SCHEMA_NOT_READY');
      assert.equal(fixture.calls.length, 1, 'no session, auth or permission query follows the failed readiness check');
    });
  }
});

test('missing staff organization scope column returns 503 without running Admin authorization', async () => {
  const fixture = setup({ omitColumn: { table: 'howdi_staff', column: 'organization_id' } });
  const res = {};
  assert.equal(await fixture.staff.handle({ method: 'GET', url: '/api/admin/staff/me', headers: {} }, res, '/api/admin/staff/me', null), true);
  assert.equal(fixture.response.status, 503);
  assert.equal(fixture.response.body.code, 'ADMIN_SCHEMA_NOT_READY');
  assert.equal(fixture.calls.length, 1);
});

test('server checks Admin schema readiness before session lookup for every Admin surface, including sign-in', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const readiness = source.indexOf('if (adminSurfacePath && adminStaffInst && !(await adminStaffInst.ensureBootstrapReady(req, res))) return;');
  const sessionLookup = source.indexOf('adminSession=await getAdminSessionFromRequest(req)', readiness);
  assert.ok(readiness >= 0, 'Admin surface has a preflight readiness check');
  assert.ok(sessionLookup > readiness, 'readiness precedes protected session lookup');
  const pathDefinition = source.lastIndexOf('const adminSurfacePath =', readiness);
  assert.ok(pathDefinition >= 0 && pathDefinition < readiness, 'login and protected routes share the preflight path classification');
});

test('app-route Admin dispatcher checks schema readiness before its separate session lookup', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const start = source.indexOf('async function howdiDispatchAppRouteR2(req,res){');
  const end = source.indexOf('    // SERVER', start);
  assert.ok(start >= 0 && end > start, 'app-route dispatcher is located');
  const dispatcher = source.slice(start, end);
  const readiness = dispatcher.indexOf('adminStaffInst.ensureBootstrapReady(req,res)');
  const sessionLookup = dispatcher.indexOf('getAdminSessionFromRequest(req)');
  assert.ok(readiness >= 0, 'R2 Admin routes run schema readiness');
  assert.ok(sessionLookup > readiness, 'R2 Admin readiness runs before authentication');
});
