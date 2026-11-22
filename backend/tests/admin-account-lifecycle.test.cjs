'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createAdminConsoleUsers } = require('../admin-console-users.cjs');
const { classify } = require('../admin-route-policy.cjs');

const staff = { auth_method: 'staff', staff_id: 42, username: 'synthetic-reviewer' };
const sourceRows = [{
  id: '73001', full_name: 'Synthetic Person', email: 'person@example.test', phone: '+1 555 123 4567',
  public_username: 'safe_handle', account_status: 'DELETION_PENDING', action: 'DELETION_REQUESTED',
  from_status: 'ACTIVE', to_status: 'DELETION_PENDING', created_at: '2026-11-20T10:00:00Z',
  window_ends_at: '2026-12-20T10:00:00Z',
  obligations: { items: [{ kind: 'open_orders', count: 2 }, { kind: 'private_note', count: 99 }],
    unconfirmed: ['open_disputes', 'secret'], retention: { classes: 10, approved: 4, unapproved: ['orders', 'private'] } },
}];

function makeHarness({ available = true, allowed = true, rows = sourceRows, auditFailure = null } = {}) {
  const calls = [];
  const audits = [];
  let response;
  const api = createAdminConsoleUsers({
    pool: { query: async (sql, values) => {
      calls.push({ sql: String(sql), values });
      if (String(sql).includes("to_regclass('public.account_lifecycle_events')")) return { rows: [{ available }] };
      return { rows };
    } },
    authz: { can: async (_session, action, scope) => ({ allowed: allowed && action === 'users.read.masked', reason: 'NO_GRANT', scope }) },
    audit: async (_req, session, action, metadata) => {
      if (auditFailure) throw auditFailure;
      audits.push({ session, action, metadata });
    },
    opaqueUserRef: (id) => Number(id) + 800000,
    resolveUserRef: (ref) => Number(ref) - 800000,
    sendJSON: (_res, status, body) => { response = { status, body }; },
  });
  const headers = new Map();
  return {
    calls, audits, headers, response: () => response,
    request: (url, session = staff) => api.handle({ method: 'GET', adminSession: session },
      { setHeader: (name, value) => headers.set(name, value) }, new URL(url, 'http://local')),
  };
}

test('lifecycle queue returns masked, opaque, bounded DTOs and never exposes raw obligations', async () => {
  const h = makeHarness();
  assert.equal(await h.request('/api/admin/users/lifecycle?status=DELETION_PENDING'), true);
  assert.equal(h.response().status, 200);
  const body = h.response().body;
  assert.equal(body.final_deletion_actions_enabled, false);
  assert.deepEqual(body.records[0], {
    account_ref: '873001', display_name: 'Synthetic Person', public_handle: '@safe_handle',
    email: 'p***@example.test', phone: '••••4567', account_status: 'DELETION_PENDING',
    latest_action: 'DELETION_REQUESTED', from_status: 'ACTIVE', to_status: 'DELETION_PENDING',
    requested_at: '2026-11-20T10:00:00Z', window_ends_at: '2026-12-20T10:00:00Z',
    obligations: { items: [{ kind: 'open_orders', count: 2 }], unconfirmed: ['open_disputes'],
      retention: { classes: 10, approved: 4, unapproved_count: 2 }, final_deletion_blocked: true },
  });
  assert.doesNotMatch(JSON.stringify(body), /person@example\.test|private_note|secret|"id"|"user_id"/);
  assert.deepEqual(h.calls[1].values, [['DELETION_PENDING']]);
  assert.equal(h.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(h.audits[0].metadata, { count: 1, status: 'DELETION_PENDING', counts: { DELETION_PENDING: 1 } });
});

test('lifecycle queue permits only known states and refuses absent schema without fallback data', async () => {
  const invalid = makeHarness();
  await invalid.request('/api/admin/users/lifecycle?status=DELETED');
  assert.equal(invalid.response().status, 400);
  assert.equal(invalid.calls.length, 0);

  const missing = makeHarness({ available: false });
  await missing.request('/api/admin/users/lifecycle');
  assert.equal(missing.response().status, 503);
  assert.equal(missing.response().body.code, 'LIFECYCLE_SCHEMA_NOT_READY');
  assert.equal(missing.calls.length, 1);
  assert.equal(missing.audits[0].action, 'ADMIN_ACCOUNT_LIFECYCLE_UNAVAILABLE');
});

test('lifecycle queue requires native staff, masked global grant and required audit', async () => {
  for (const session of [null, { auth_method: 'shared' }]) {
    const h = makeHarness();
    await h.request('/api/admin/users/lifecycle', session);
    assert.equal(h.response().status, 401);
    assert.equal(h.calls.length, 0);
  }
  const denied = makeHarness({ allowed: false });
  await denied.request('/api/admin/users/lifecycle');
  assert.equal(denied.response().status, 403);
  assert.equal(denied.calls.length, 0);
  const auditUnavailable = makeHarness({ auditFailure: new Error('audit unavailable') });
  await assert.rejects(auditUnavailable.request('/api/admin/users/lifecycle'), /audit unavailable/);
  assert.equal(auditUnavailable.response(), undefined);
});

test('route policy keeps lifecycle access under the existing platform user-read grant', () => {
  const read = classify('GET', '/api/admin/users/lifecycle');
  assert.equal(read.kind, 'action');
  assert.equal(read.action, 'users.read.masked');
  assert.equal(read.staffOnly, true);
  assert.equal(read.platformOnly, true);
  const source = fs.readFileSync(path.resolve(__dirname, '../../apps/admin/src/screens/AccountLifecycle.jsx'), 'utf8');
  assert.match(source, /\/api\/admin\/users\/lifecycle\?status=/);
  assert.match(source, /final_deletion_actions_enabled !== false/);
  assert.match(source, /cannot reactivate accounts, finalize deletion/);
  assert.doesNotMatch(source, /method\s*:\s*["'](?:POST|PUT|PATCH|DELETE)["']/i);
});
