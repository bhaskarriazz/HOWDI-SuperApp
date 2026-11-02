'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { decideJoin } = require('../org/org-membership.cjs');

test('an organisation join approval cannot bypass a suspended membership through a second role', async () => {
  const calls = [];
  const q = {
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (/pg_advisory_xact_lock\(hashtextextended\('howdi_org_membership:'/.test(sql)) return { rows: [], rowCount: 1 };
      if (/FROM howdi_org\.howdi_org_join_requests/.test(sql)) {
        return { rows: [{ id: 17, user_id: 42, status: 'pending' }] };
      }
      if (/FROM howdi_org\.howdi_org_memberships WHERE tenant_id = \$1 AND user_id = \$2 AND status = 'suspended'/.test(sql)) {
        return { rows: [{ id: 81 }] };
      }
      throw new Error(`Unexpected query: ${sql}`);
    },
  };
  const db = { asTenant: (_ctx, fn) => fn(q) };
  const ctx = { tenantId: 9, userId: 7, bundles: ['owner'], can: () => true };

  await assert.rejects(
    decideJoin(db, ctx, { id: '17', decision: 'approve', role: 'employee' }),
    (error) => error.http === 403 && error.code === 'MEMBERSHIP_SUSPENDED',
  );
  assert.match(calls[0].sql, /pg_advisory_xact_lock/);
  assert.deepEqual(calls[0].params, ['9'], 'approval shares the tenant membership serialization lock');
  assert.ok(calls.some((c) => /status = 'suspended' FOR UPDATE/.test(c.sql)), 'the target suspended rows are locked and checked');
  assert.equal(calls.some((c) => /INSERT INTO howdi_org\.howdi_org_memberships|UPDATE howdi_org\.howdi_org_join_requests|INSERT INTO howdi_org\.howdi_org_audit_events/.test(c.sql)), false,
    'refusal changes neither role, request state nor audit state');
});
