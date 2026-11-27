'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createAdminCases, SCHEMA_PREFLIGHT_SQL, safeText } = require('../admin-cases.cjs');
const { classify } = require('../admin-route-policy.cjs');

const session = { id: '3c78c1ab-d3eb-4bf0-94b3-d932251aafae', auth_method: 'staff', staff_id: 101,
  staff_code: 'STF-TEST01', mfa_verified_at: new Date().toISOString() };
const schemaReady = { relations_exist: true, columns_exist: true, queue_privileges: true, event_privileges: true,
  staff_read: true, audit_insert: true, queue_delete_denied: true, event_mutation_denied: true, audit_mutation_denied: true,
  event_sequence_usage: true, runtime_role_restricted: true, runtime_not_object_owner: true, schema_usage_without_create: true,
  no_owner_role_membership: true, staff_audit_append_only: true, event_append_only: true };

function harness({ schema = schemaReady, can = true, rows = {}, failAudit = false } = {}) {
  const calls = [];
  const makeResult = async (sql, params = []) => {
    const q = String(sql).replace(/\s+/g, ' ').trim();
    calls.push({ sql: q, params });
    if (q === SCHEMA_PREFLIGHT_SQL.replace(/\s+/g, ' ').trim()) return { rows: [schema] };
    if (/^BEGIN(?: ISOLATION LEVEL REPEATABLE READ)?$|^COMMIT$|^ROLLBACK$/.test(q)) return { rows: [] };
    if (q.includes('SELECT COUNT(*)::int AS count')) return { rows: [{ count: 1 }] };
    if (q.includes('FROM howdi_admin_support_queue_v165c c LEFT JOIN howdi_staff') && q.includes('LIMIT $7 OFFSET $8')) return { rows: rows.list || [] };
    if (q.includes('FROM howdi_admin_support_queue_v165c c LEFT JOIN howdi_staff') && q.includes('WHERE c.id=$1')) return { rows: rows.detail || [] };
    if (q.includes('FROM howdi_admin_support_queue_v165c WHERE id=$1 FOR UPDATE')) return { rows: rows.locked || [] };
    if (q.startsWith('INSERT INTO howdi_admin_support_queue_v165c')) return { rows: [{ id: '44' }] };
    if (q.startsWith('INSERT INTO howdi_admin_support_events_v165c')) return { rows: [{ id: '71' }] };
    if (q.startsWith('INSERT INTO howdi_staff_audit')) { if (failAudit) throw new Error('test audit failure'); return { rows: [] }; }
    if (q.startsWith('UPDATE howdi_admin_support_queue_v165c')) return { rows: [] };
    if (q.includes('FROM howdi_admin_support_events_v165c')) return { rows: rows.events || [] };
    throw new Error(`Unexpected test SQL: ${q}`);
  };
  const pool = { query: makeResult, connect: async () => ({ query: makeResult, release() {} }) };
  const authz = { can: async (...args) => { calls.push({ authz: args }); return can ? { allowed: true } : { allowed: false, reason: 'NO_GRANT' }; } };
  const responses = [];
  const sendJSON = (_res, status, body) => responses.push({ status, body });
  const api = createAdminCases({ pool, authz, sendJSON, getRequestIp: () => '127.0.0.1' });
  const res = {};
  return { api, calls, responses, pool, req: (extra = {}) => ({ adminSession: session, query: {}, params: {}, body: {}, method: 'GET', url: '/api/admin/v165c/support', ...extra }), res };
}

test('support endpoints are covered by staff RBAC policy at platform scope', () => {
  assert.deepEqual(classify('GET', '/api/admin/v165c/support').action, 'support.case.read');
  assert.deepEqual(classify('PATCH', '/api/admin/v165c/support/44').action, 'support.case.update');
  assert.equal(classify('PATCH', '/api/admin/v165c/support/44').staffOnly, true);
});

test('schema preflight is read-only and schema absence fails closed', async () => {
  assert.doesNotMatch(SCHEMA_PREFLIGHT_SQL, /\b(?:CREATE\s+TABLE|ALTER\s+TABLE|DROP\s+TABLE|GRANT\s+|REVOKE\s+|INSERT\s+INTO|UPDATE\s+[a-z_]+\s+SET|DELETE\s+FROM)\b/i);
  const h = harness({ schema: { ...schemaReady, event_append_only: false } });
  await h.api.list(h.req(), h.res);
  assert.equal(h.responses[0].status, 503);
  assert.equal(h.responses[0].body.code, 'ADMIN_CASE_SCHEMA_NOT_READY');
  assert.equal(h.calls.filter((x) => x.sql).length, 1);
});

test('non-staff and missing-grant requests are rejected before database access', async () => {
  const notStaff = harness();
  await notStaff.api.list(notStaff.req({ adminSession: { ...session, auth_method: 'shared' } }), notStaff.res);
  assert.equal(notStaff.responses[0].status, 403);
  assert.equal(notStaff.calls.length, 0);

  const noGrant = harness({ can: false });
  await noGrant.api.list(noGrant.req(), noGrant.res);
  assert.equal(noGrant.responses[0].status, 403);
  assert.equal(noGrant.calls.filter((x) => x.sql).length, 0);

  const noMfa = harness();
  await noMfa.api.list(noMfa.req({ adminSession: { ...session, mfa_verified_at: null } }), noMfa.res);
  assert.equal(noMfa.responses[0].status, 403);
  assert.equal(noMfa.calls.length, 0);
});

test('queue DTO omits internal user/staff IDs and masks sensitive text', async () => {
  const h = harness({ rows: { list: [{ case_id: '44', module: 'CONNECT', reference_type: 'REPORT',
    reference_id: '0e026b4c-3c5e-4e1b-a65b-328604d6ff4c', subject: 'Contact user@example.com at 9876543210', priority: 'HIGH', status: 'OPEN',
    assigned_staff_id: '102', user_id: 'internal-user-id', assigned_staff_code: 'STF-TEST02', assigned_staff_name: 'Staff Two',
    sla_due_at: null, created_at: '2026-11-22T00:00:00Z', updated_at: '2026-11-22T00:00:00Z' }] } });
  await h.api.list(h.req(), h.res);
  assert.equal(h.responses[0].status, 200);
  const item = h.responses[0].body.cases[0];
  assert.equal(item.assigned_staff_code, 'STF-TEST02');
  assert.equal(item.assigned_to_me, false);
  assert.equal(Object.hasOwn(item, 'assigned_staff_id'), false);
  assert.equal(Object.hasOwn(item, 'user_id'), false);
  assert.equal(item.reference_id, '[identifier]');
  assert.match(item.subject, /\[email\]/);
  assert.match(item.subject, /\[phone\]/);
  assert.equal(h.calls.some((x) => x.sql?.includes('c.user_id')), false);
});

test('queue filters, subject search and pagination share a consistent scoped snapshot', async () => {
  const h = harness();
  const search = 'Invoice 50%_off';
  await h.api.list(h.req({ query: { status: 'open', module: 'shop', priority: 'urgent', assignment: 'me',
    q: search, limit: '500', offset: '1500000', staff_id: '42' } }), h.res);
  assert.deepEqual(h.calls[0].authz, [session, 'support.case.read', { organizationId: null }]);
  assert.equal(h.responses[0].status, 200);
  assert.deepEqual(h.responses[0].body, { status: 'success', count: 1, cases: [], limit: 100, offset: 1000000 });
  assert.ok(h.calls.some((x) => x.sql === 'BEGIN ISOLATION LEVEL REPEATABLE READ'));
  const count = h.calls.find((x) => x.sql?.startsWith('SELECT COUNT(*)::int AS count'));
  const page = h.calls.find((x) => x.sql?.includes('LIMIT $7 OFFSET $8'));
  assert.equal(count.sql.split(' WHERE ')[1], page.sql.split(' WHERE ')[1].split(' ORDER BY ')[0]);
  assert.deepEqual(count.params, ['OPEN', 'SHOP', 'URGENT', 'me', search, session.staff_id]);
  assert.deepEqual(page.params, [...count.params, 100, 1000000]);
  assert.match(page.sql, /c\.assigned_staff_id=\$6::bigint/);
  assert.match(page.sql, /strpos\(lower\(/);
  assert.match(page.sql, /regexp_replace\(c\.subject/);
  assert.doesNotMatch(page.sql, /internal_notes|50%_off|LIKE/i);
  const audit = h.calls.find((x) => x.sql?.startsWith('INSERT INTO howdi_staff_audit'));
  assert.equal(JSON.stringify(audit.params).includes(search), false);
  assert.deepEqual(JSON.parse(audit.params.at(-1)), { count: 0, status: 'OPEN', module: 'SHOP',
    priority: 'URGENT', assignment: 'me', subject_search: true });
});

test('invalid filters return specific 400 codes after authorization and before queue I/O', async () => {
  for (const [query, code] of [
    [{ status: 'UNKNOWN' }, 'INVALID_STATUS'],
    [{ module: 'UNKNOWN' }, 'INVALID_MODULE'],
    [{ priority: 'UNKNOWN' }, 'INVALID_PRIORITY'],
    [{ assignment: '42' }, 'INVALID_ASSIGNMENT'],
    [{ q: 'x' }, 'INVALID_SEARCH'],
    [{ q: 'a'.repeat(101) }, 'INVALID_SEARCH'],
  ]) {
    const h = harness();
    await h.api.list(h.req({ query }), h.res);
    assert.equal(h.responses[0].status, 400);
    assert.equal(h.responses[0].body.code, code);
    assert.equal(h.calls.length, 1);
    assert.ok(h.calls[0].authz);
  }
});

test('queue results are withheld when the read audit cannot be appended', async () => {
  const h = harness({ failAudit: true });
  await h.api.list(h.req({ query: { assignment: 'all' } }), h.res);
  assert.equal(h.responses[0].status, 500);
  assert.equal(h.responses[0].body.code, 'SERVER_ERROR');
  assert.equal(h.calls.at(-1).sql, 'ROLLBACK');
});

test('case creation rejects browser-supplied customer identity and internal reference IDs', async () => {
  const h = harness();
  await h.api.create(h.req({ method: 'POST', body: { module: 'CONNECT', subject: 'Review report', user_id: 'spoofed' } }), h.res);
  assert.equal(h.responses[0].status, 400);
  assert.equal(h.responses[0].body.code, 'CLIENT_IDENTITY_FORBIDDEN');
  assert.equal(h.calls.some((x) => x.sql?.startsWith('INSERT INTO')), false);

  const h2 = harness();
  await h2.api.create(h2.req({ method: 'POST', body: { module: 'CONNECT', subject: 'Review report', referenceId: '0012345' } }), h2.res);
  assert.equal(h2.responses[0].body.code, 'INVALID_CASE');
  assert.equal(h2.calls.some((x) => x.sql?.startsWith('INSERT INTO')), false);
});

test('create commits queue row, event and append-only staff audit in one transaction', async () => {
  const h = harness();
  await h.api.create(h.req({ method: 'POST', body: { module: 'CONNECT', referenceType: 'REPORT', referenceId: 'MOD-77', subject: 'Review report', priority: 'HIGH', userId: null } }), h.res);
  assert.equal(h.responses[0].status, 201);
  assert.deepEqual(h.calls.filter((x) => ['BEGIN', 'COMMIT', 'ROLLBACK'].includes(x.sql)).map((x) => x.sql), ['BEGIN', 'COMMIT']);
  assert.equal(h.calls.filter((x) => x.sql?.startsWith('INSERT INTO howdi_admin_support_queue_v165c')).length, 1);
  assert.equal(h.calls.filter((x) => x.sql?.startsWith('INSERT INTO howdi_admin_support_events_v165c')).length, 1);
  assert.equal(h.calls.filter((x) => x.sql?.startsWith('INSERT INTO howdi_staff_audit')).length, 1);
  assert.equal(h.calls.find((x) => x.sql?.startsWith('INSERT INTO howdi_admin_support_queue_v165c')).sql.includes('user_id'), false);
});

test('case write rolls back if append-only audit recording fails', async () => {
  const h = harness({ failAudit: true });
  await h.api.create(h.req({ method: 'POST', body: { module: 'CONNECT', subject: 'Review report' } }), h.res);
  assert.equal(h.responses[0].status, 500);
  assert.deepEqual(h.calls.filter((x) => ['BEGIN', 'COMMIT', 'ROLLBACK'].includes(x.sql)).map((x) => x.sql), ['BEGIN', 'ROLLBACK']);
  assert.equal(h.calls.filter((x) => x.sql?.startsWith('INSERT INTO howdi_admin_support_queue_v165c')).length, 1);
  assert.equal(h.calls.filter((x) => x.sql?.startsWith('INSERT INTO howdi_admin_support_events_v165c')).length, 1);
  assert.equal(h.responses.some((x) => x.status === 201), false);
});

test('claim uses a row lock and refuses a case owned by another staff member', async () => {
  const h = harness({ rows: { locked: [{ id: '44', status: 'OPEN', assigned_staff_id: '102', priority: 'NORMAL', internal_notes: '' }] } });
  await h.api.update(h.req({ method: 'PATCH', params: { caseId: '44' }, body: { action: 'claim' } }), h.res);
  assert.equal(h.responses[0].status, 409);
  assert.equal(h.responses[0].body.code, 'CASE_OWNED');
  assert.match(h.calls.find((x) => x.sql?.includes('FOR UPDATE')).sql, /FOR UPDATE/);
  assert.equal(h.calls.some((x) => x.sql?.startsWith('UPDATE howdi_admin_support_queue_v165c')), false);
  assert.equal(h.calls.at(-1).sql, 'ROLLBACK');
});

test('safe text filter removes email, phone, UUID and long numeric identifiers', () => {
  assert.equal(safeText('mail x@y.example phone 1234567890 uuid 0e026b4c-3c5e-4e1b-a65b-328604d6ff4c ref 123456789012'),
    'mail [email] phone [phone] uuid [identifier] ref [identifier]');
});
