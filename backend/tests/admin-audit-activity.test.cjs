'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createAdminAuditActivity } = require('../admin-audit-activity.cjs');
const { createAdminStaff } = require('../admin-staff.cjs');
const routePolicy = require('../admin-route-policy.cjs');

const session = { auth_method: 'staff', staff_id: 4, staff_code: 'STF-4', id: '44444444-4444-4444-8444-444444444444' };
function make({ allowed = true, failAudit = false } = {}) {
  const calls = []; let response;
  const client = { async query(sql, values) {
    calls.push({ sql: String(sql), values });
    if (failAudit && String(sql).includes("'STAFF_AUDIT_ACTIVITY_READ'")) throw new Error('write failed');
    if (String(sql).includes('COUNT(*)::int')) return { rows: [{ count: 1 }] };
    if (String(sql).includes('SELECT at,action,actor,target,outcome')) return { rows: [{ at: '2026-10-27T10:00:00Z', action: 'STAFF_LOGIN_FAILED', actor: 'Staff · STF-9', target: null, outcome: 'FAILED' }] };
    return { rows: [] };
  }, release() { calls.push({ sql: 'RELEASE' }); } };
  const pool = { async connect() { calls.push({ sql: 'CONNECT' }); return client; } };
  const api = createAdminAuditActivity({ pool,
    authz: { can: async (_session, action) => { calls.push({ sql: 'AUTHZ', action }); return { allowed }; } },
    sendJSON(_res, status, body) { response = { status, body }; },
    getRequestIp: () => '127.0.0.1',
  });
  return { api, calls, response: () => response };
}
const req = (method = 'GET', url = '/api/admin/security/activity?limit=50&offset=0', adminSession = session) => ({ method, url, adminSession });

test('audit activity requires individual staff identity before querying', async () => {
  const h = make();
  assert.equal(await h.api.handle(req('GET', '/api/admin/security/activity', null), {}, '/api/admin/security/activity', null), true);
  assert.equal(h.response().status, 403);
  assert.equal(h.response().body.code, 'STAFF_IDENTITY_REQUIRED');
  assert.equal(h.calls.some((x) => x.sql === 'CONNECT'), false);
});

test('audit activity requires a global audit.read grant before querying', async () => {
  const h = make({ allowed: false });
  await h.api.handle(req(), {}, '/api/admin/security/activity', session);
  assert.equal(h.response().status, 403);
  assert.equal(h.calls.some((x) => x.sql === 'CONNECT'), false);
  assert.equal(h.calls.find((x) => x.sql === 'AUTHZ').action, 'audit.read');
});

test('audit activity returns only sanitized platform events and omits identifiers and metadata', async () => {
  const h = make();
  await h.api.handle(req(), {}, '/api/admin/security/activity', session);
  const body = h.response().body;
  assert.equal(h.response().status, 200);
  assert.equal(body.scope, 'platform_only');
  assert.deepEqual(Object.keys(body.events[0]).sort(), ['action', 'actor', 'at', 'outcome', 'target']);
  assert.equal(body.events[0].actor, 'Staff · STF-9');
  assert.equal(body.events[0].outcome, 'FAILED');
  assert.ok(h.calls.some((x) => x.sql.includes('actor.organization_id IS NULL') && x.sql.includes('target.organization_id IS NULL')));
  assert.ok(h.calls.some((x) => x.sql.includes("COALESCE(a.metadata,'{}'::jsonb)::text !~*")));
  const select = h.calls.find((x) => x.sql.includes('SELECT at,action,actor,target,outcome'))?.sql || '';
  assert.doesNotMatch(select.slice(0, select.indexOf('FROM')), /metadata|ip_address|session_id|event_ref/i);
  assert.ok(h.calls.some((x) => x.sql.includes("'STAFF_AUDIT_ACTIVITY_READ'")));
  assert.equal(routePolicy.classify('GET', '/api/admin/security/activity').action, 'audit.read');
  assert.equal(routePolicy.classify('GET', '/api/admin/security/activity').staffOnly, true);
});

test('failed audit-read persistence rolls back and returns no events', async () => {
  const h = make({ failAudit: true });
  await h.api.handle(req(), {}, '/api/admin/security/activity', session);
  assert.equal(h.response().status, 500);
  assert.equal(h.response().body.events, undefined);
  assert.ok(h.calls.some((x) => x.sql === 'ROLLBACK'));
  assert.equal(h.calls.some((x) => x.sql === 'COMMIT'), false);
});

test('non-read audit activity methods are rejected', async () => {
  const h = make();
  await h.api.handle(req('POST'), {}, '/api/admin/security/activity', session);
  assert.equal(h.response().status, 405);
  assert.equal(h.calls.some((x) => x.sql === 'CONNECT'), false);
});

test('Admin staff router dispatches the new activity endpoint without server.js route wiring', async () => {
  const staffApi = createAdminStaff({ pool: { connect: async () => { throw new Error('not reached'); } },
    sendJSON(_res, status, body) { _res.status = status; _res.body = body; }, getBody: async () => ({}),
    getRequestIp: () => null, adminTokenHash: () => '', newAdminSessionToken: () => '',
    getAdminSessionFromRequest: async () => null, authz: { ensureSchema: async () => {}, can: async () => ({ allowed: false }) },
  });
  const res = {};
  const handled = await staffApi.handle({ method: 'GET', url: '/api/admin/security/activity', headers: {} }, res,
    '/api/admin/security/activity', null);
  assert.equal(handled, true);
  assert.equal(res.status, 403);
  assert.equal(res.body.code, 'STAFF_IDENTITY_REQUIRED');
});
