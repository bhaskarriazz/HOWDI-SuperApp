'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createAdminCases } = require('../admin-cases.cjs');
const routePolicy = require('../admin-route-policy.cjs');

const session = { auth_method: 'staff', staff_id: 7, staff_code: 'STF-7', id: '11111111-1111-4111-8111-111111111111' };
function harness({ allowed = true, owner = null, auditFails = false } = {}) {
  const queries = []; const calls = []; let response;
  const client = { async query(sql, values) {
    calls.push({ sql: String(sql), values });
    if (auditFails && String(sql).includes('INSERT INTO howdi_admin_security_audit')) throw new Error('audit unavailable');
    if (String(sql).includes('SELECT id,status,assigned_staff_id,priority,internal_notes')) return { rows: [{ id: '24', status: 'OPEN', assigned_staff_id: owner, priority: 'NORMAL', internal_notes: null }] };
    if (String(sql).includes('INSERT INTO howdi_admin_support_queue_v165c')) return { rows: [{ id: '25' }] };
    if (String(sql).includes('INSERT INTO howdi_admin_support_events_v165c')) return { rows: [{ id: '51' }] };
    return { rows: [] };
  }, release() {} };
  const pool = { async query(sql, values) {
    queries.push({ sql: String(sql), values });
    if (String(sql).includes('COUNT(*)::int')) return { rows: [{ count: 1 }] };
    if (String(sql).includes('LEFT JOIN howdi_staff')) return { rows: [{ case_id: '24', module: 'PLATFORM', subject: 'Example', status: 'OPEN', assigned_staff_id: null }] };
    return { rows: [] };
  }, async connect() { return client; } };
  const authzCalls = [];
  const api = createAdminCases({ pool, authz: { can: async (s, action, scope) => { authzCalls.push({ s, action, scope }); return { allowed, reason: 'NO_GRANT' }; } },
    sendJSON: (_res, status, body) => { response = { status, body }; }, getBody: async (req) => req.body });
  return { api, queries, calls, authzCalls, response: () => response };
}
const req = (method, body = {}, adminSession = session) => ({ method, body, adminSession, url: '/api/admin/v165c/support', socket: {} });
const invoke = (h, request, url = 'http://local/api/admin/v165c/support') => h.api.handle(request, {}, new URL(url));

test('support case access requires an individual staff identity and makes no database calls when absent', async () => {
  const h = harness();
  await invoke(h, req('GET', {}, null));
  assert.equal(h.response().status, 403);
  assert.equal(h.response().body.code, 'STAFF_IDENTITY_REQUIRED');
  assert.equal(h.queries.length, 0);
  assert.equal(h.authzCalls.length, 0);
});

test('invalid or non-positive staff identifiers fail before authorization and database access', async () => {
  for (const staffId of [0, -1, 'not-a-number']) {
    const h = harness();
    await invoke(h, req('GET', {}, { ...session, staff_id: staffId }));
    assert.equal(h.response().status, 403);
    assert.equal(h.response().body.code, 'STAFF_IDENTITY_REQUIRED');
    assert.equal(h.queries.length, 0);
    assert.equal(h.authzCalls.length, 0);
  }
});

test('global permission is checked for the selected operation; denied calls do not read queue data', async () => {
  const h = harness({ allowed: false });
  await invoke(h, req('GET'));
  assert.equal(h.response().status, 403);
  assert.equal(h.authzCalls[0].action, 'support.case.read');
  assert.equal(h.authzCalls[0].scope, undefined);
  assert.equal(h.queries.length, 0);
});

test('case list returns a minimized DTO and never selects applicant user identifiers', async () => {
  const h = harness();
  await invoke(h, req('GET'));
  assert.equal(h.response().status, 200);
  assert.equal(h.response().body.count, 1);
  assert.equal(h.response().body.cases[0].case_id, '24');
  const select = h.queries.find((q) => q.sql.includes('LEFT JOIN howdi_staff'));
  assert.ok(select);
  assert.doesNotMatch(select.sql, /c\.user_id|howdi_id|identity_uuid/i);
});

test('staff can claim an unowned case with atomic event and security audit writes', async () => {
  const h = harness();
  await invoke(h, req('PATCH', { action: 'claim' }), 'http://local/api/admin/v165c/support/24');
  assert.equal(h.response().status, 200);
  assert.equal(h.response().body.action, 'CLAIMED');
  assert.ok(h.calls.some((q) => q.sql === 'BEGIN'));
  assert.ok(h.calls.some((q) => q.sql.includes('INSERT INTO howdi_admin_support_events_v165c')));
  assert.ok(h.calls.some((q) => q.sql.includes('INSERT INTO howdi_admin_security_audit')));
  assert.ok(h.calls.some((q) => q.sql === 'COMMIT'));
});

test('case creation ignores caller-supplied user identifiers and persists creator audit history', async () => {
  const h = harness();
  await invoke(h, req('POST', { module: 'SHOP', subject: 'Order help', userId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', referenceType: 'ORDER', referenceId: 'ORD-1' }));
  assert.equal(h.response().status, 201);
  const insert = h.calls.find((q) => q.sql.includes('INSERT INTO howdi_admin_support_queue_v165c'));
  assert.ok(insert);
  assert.equal(insert.values.includes('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), false);
  assert.ok(h.calls.some((q) => q.sql.includes("'CASE_CREATED'")));
  assert.ok(h.calls.some((q) => q.sql.includes('INSERT INTO howdi_admin_security_audit')));
});

test('a staff member cannot update another staff member’s case', async () => {
  const h = harness({ owner: 9 });
  await invoke(h, req('PATCH', { action: 'status', status: 'RESOLVED' }), 'http://local/api/admin/v165c/support/24');
  assert.equal(h.response().status, 409);
  assert.equal(h.response().body.code, 'NOT_CASE_OWNER');
  assert.ok(h.calls.some((q) => q.sql === 'ROLLBACK'));
  assert.equal(h.calls.some((q) => q.sql.includes('INSERT INTO howdi_admin_support_events_v165c')), false);
});

test('invalid status transitions fail without event or audit writes', async () => {
  const h = harness({ owner: 7 });
  await invoke(h, req('PATCH', { action: 'status', status: 'CLOSED' }), 'http://local/api/admin/v165c/support/24');
  assert.equal(h.response().status, 409);
  assert.equal(h.response().body.code, 'INVALID_TRANSITION');
  assert.equal(h.calls.some((q) => q.sql.includes('INSERT INTO howdi_admin_support_events_v165c')), false);
  assert.equal(h.calls.some((q) => q.sql.includes('INSERT INTO howdi_admin_security_audit')), false);
});

test('mandatory audit failure rolls back the case change and returns no success', async () => {
  const h = harness({ auditFails: true });
  await invoke(h, req('PATCH', { action: 'claim' }), 'http://local/api/admin/v165c/support/24');
  assert.equal(h.response().status, 500);
  assert.equal(h.response().body.code, 'SERVER_ERROR');
  assert.ok(h.calls.some((q) => q.sql === 'ROLLBACK'));
  assert.equal(h.calls.some((q) => q.sql === 'COMMIT'), false);
});

test('mandatory audit failure rolls back case creation and returns no case reference', async () => {
  const h = harness({ auditFails: true });
  await invoke(h, req('POST', { module: 'PLATFORM', subject: 'Audit must persist' }));
  assert.equal(h.response().status, 500);
  assert.equal(h.response().body.case_id, undefined);
  assert.ok(h.calls.some((q) => q.sql === 'ROLLBACK'));
  assert.equal(h.calls.some((q) => q.sql === 'COMMIT'), false);
});

test('unsupported write methods fail closed', async () => {
  const h = harness();
  await invoke(h, req('DELETE'), 'http://local/api/admin/v165c/support/24');
  assert.equal(h.response().status, 405);
  assert.equal(h.authzCalls.length, 0);
  assert.equal(h.queries.length, 0);
});

test('central route policy distinguishes support case reads from updates', () => {
  assert.equal(routePolicy.classify('GET', '/api/admin/v165c/support').action, 'support.case.read');
  assert.equal(routePolicy.classify('PATCH', '/api/admin/v165c/support/24').action, 'support.case.update');
  assert.equal(routePolicy.classify('POST', '/api/admin/v165c/support').action, 'support.case.update');
});
