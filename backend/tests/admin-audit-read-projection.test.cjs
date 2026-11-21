'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { projectAdminAuditRows } = require('../admin-audit-read-projection.cjs');
const { classify } = require('../admin-route-policy.cjs');

test('platform audit projection returns only display fields and bounds labels', () => {
  const result = projectAdminAuditRows([{
    id: 4, admin_user_id: 'private-user-id', entity_id: 'private-entity-id', session_id: 'private-session-id',
    action: ' ROLE_GRANT_CHANGED ', entity_type: 'staff', metadata: { email: 'private@example.test' },
    ip_address: '192.0.2.4', created_at: '2026-11-22T00:00:00.000Z',
  }]);
  assert.deepEqual(result, [{ action: 'ROLE_GRANT_CHANGED', entity_type: 'staff', created_at: '2026-11-22T00:00:00.000Z' }]);
  const wire = JSON.stringify(result);
  for (const secret of ['private-user-id', 'private-entity-id', 'private-session-id', 'private@example.test', '192.0.2.4', 'metadata']) {
    assert.ok(!wire.includes(secret), `audit projection leaked ${secret}`);
  }
  const bounded = projectAdminAuditRows(Array.from({ length: 105 }, (_, index) => ({ action: `ACTION_${index}` })));
  assert.equal(bounded.length, 100);
});

test('platform audit route selects only UI fields and preserves cache protection', () => {
  const source = fs.readFileSync(require.resolve('../server.js'), 'utf8');
  const start = source.indexOf('app.get("/api/admin/v165c/audit"');
  const end = source.indexOf('\n});', start);
  assert.ok(start >= 0 && end > start);
  const route = source.slice(start, end);
  assert.match(route, /SELECT action,entity_type,created_at/i);
  assert.doesNotMatch(route, /admin_user_id|entity_id|session_id|metadata|ip_address/i);
  assert.match(route, /projectAdminAuditRows\(r\.rows\)/);
  assert.match(route, /Cache-Control','no-store/);
  assert.match(route, /Unable to load audit events/);
});

test('platform audit route remains limited to individual staff with platform audit.read', () => {
  const policy = classify('GET', '/api/admin/v165c/audit');
  assert.equal(policy.kind, 'action');
  assert.equal(policy.action, 'audit.read');
  assert.equal(policy.staffOnly, true);
  assert.equal(policy.platformOnly, true);
});

test('audit UI does not require or render internal event identifiers', () => {
  const source = fs.readFileSync(require.resolve('../../apps/admin/src/screens/AuditSecurity.jsx'), 'utf8');
  assert.doesNotMatch(source, /event\.id/);
  assert.match(source, /event\.created_at \|\| "unknown"/);
});
