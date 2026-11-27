'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { decideJoin, respondInvitation } = require('../org/org-membership.cjs');

test('an organisation join approval cannot bypass a suspended membership through a second role', async () => {
  const calls = [];
  const q = {
    async query(sql, params = []) {
      calls.push({ sql, params });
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
  assert.ok(calls.some((c) => /status = 'suspended' FOR UPDATE/.test(c.sql)), 'the target suspended rows are locked and checked');
  assert.equal(calls.some((c) => /INSERT INTO howdi_org\.howdi_org_memberships|UPDATE howdi_org\.howdi_org_join_requests|INSERT INTO howdi_org\.howdi_org_audit_events/.test(c.sql)), false,
    'refusal changes neither role, request state nor audit state');
});

const invitation = { space: 'ORG-ABCD23', role: 'employee' };

function invitationFixture({ suspended = false, updateCount = 1 } = {}) {
  const calls = [];
  let activeScope = 'user';
  const db = { asUser: async (user, fn) => {
    assert.equal(user, '42');
    return fn({
      async setScope(scope, ids) { activeScope = scope; calls.push({ scope, ids }); },
      async query(sql, params) {
        calls.push({ sql, params });
        if (sql.includes('JOIN howdi_org.howdi_org_tenants t')) return { rows: [{ id: 81, tenant_id: 9 }] };
        if (sql.includes('ORDER BY id FOR UPDATE')) {
          assert.equal(activeScope, 'tenant', 'the invited-only RLS scope cannot lock suspended roles');
          return { rows: [
            { id: 81, bundle_id: 2, status: 'invited' },
            { id: 82, bundle_id: 3, status: suspended ? 'suspended' : 'ended' },
          ] };
        }
        if (sql.includes('UPDATE howdi_org.howdi_org_memberships')) return { rowCount: updateCount };
        if (sql.includes('pg_advisory_xact_lock') || sql.includes('SELECT seq, hash FROM')
          || sql.includes('INSERT INTO howdi_org.howdi_org_audit_events')) return { rows: [] };
        assert.fail('Unexpected invitation query');
      },
    });
  } };
  return { db, calls };
}

test('accepting an inline membership invitation cannot bypass a suspended role in the same Space', async () => {
  const { db, calls } = invitationFixture({ suspended: true });
  await assert.rejects(respondInvitation(db, '42', invitation, true), { http: 403, code: 'MEMBERSHIP_SUSPENDED' });
  assert.deepEqual(calls[0].params, ['42', invitation.space, invitation.role]);
  assert.deepEqual(calls[1], { scope: 'tenant', ids: { tenantId: 9, userId: '42' } });
  assert.deepEqual(calls[2].params, [9, '42']);
  assert.match(calls[2].sql, /WHERE tenant_id = \$1 AND user_id = \$2 ORDER BY id FOR UPDATE/);
  assert.equal(calls.length, 3, 'no status update or acceptance audit after a suspension denial');
});

test('an eligible invitee accepts once and records the event inside the selected Space', async () => {
  const { db, calls } = invitationFixture();
  assert.deepEqual(await respondInvitation(db, '42', invitation, true), { ...invitation, status: 'active' });
  assert.deepEqual(calls[3].params, [81, 'active', '42', 9]);
  assert.ok(calls.some((c) => c.params?.includes('membership.invitation_accepted')));
});

test('the suspended invitee may still decline without reopening access', async () => {
  const { db, calls } = invitationFixture({ suspended: true });
  assert.deepEqual(await respondInvitation(db, '42', invitation, false), { ...invitation, status: 'declined' });
  assert.deepEqual(calls[1].params, [81, 'ended', '42', 9]);
  assert.ok(calls.some((c) => c.params?.includes('membership.invitation_declined')));
});

test('a stale invitation cannot be activated and emits no duplicate audit', async () => {
  const { db, calls } = invitationFixture({ updateCount: 0 });
  await assert.rejects(respondInvitation(db, '42', invitation, true), { http: 409, code: 'BAD_TRANSITION' });
  assert.equal(calls.length, 4);
});
