'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createAdminAuthz, hashPayload } = require('../admin-authz.cjs');

const proposalPayload = { operation: 'banner', config: { enabled: true, text: 'Status' } };
const makerSession = '7c7fe88b-647a-43c0-8a84-352245ae3e1c';
const checker = { staff_id: 22, id: '36c4e056-6b45-4a54-a959-71acda3c398d', auth_method: 'staff' };
const legacyHash = (payload) => crypto.createHash('sha256')
  .update(JSON.stringify(payload, Object.keys(payload).sort())).digest('hex');

function fixture({ payload = proposalPayload, hash = hashPayload(payload), grants = [7], writeStatus = 'approved' } = {}) {
  const calls = [];
  const approval = { id: 50, organization_id: 7, action: 'ops.config.change.initiate', payload, payload_hash: hash,
    maker_staff_id: 21, maker_session_id: makerSession, status: 'pending' };
  const pool = {
    async query(text, values) {
      calls.push({ text, values });
      if (text.startsWith('SELECT * FROM howdi_admin_approvals')) return { rows: [approval] };
      if (text.startsWith('SELECT g.organization_id')) {
        assert.deepEqual(values, [checker.staff_id, 'ops.config.change.approve', 7]);
        return { rows: grants.filter((org) => org === null || org === values[2]).map((org) => ({ organization_id: org })) };
      }
      if (text.startsWith('WITH locked AS MATERIALIZED')) {
        return { rows: writeStatus ? [{ ...approval, status: writeStatus }] : [] };
      }
      assert.fail('Unexpected approval query');
    },
  };
  const orgPool = { async query(_text, values) {
    assert.deepEqual(values, [7]);
    return { rows: [{ status: 'active' }] };
  } };
  return { authz: createAdminAuthz({ pool, getOrgPool: () => orgPool }), calls, approval };
}

test('binds complete nested data and preserves key-order independence across JSONB', () => {
  const reordered = { config: { text: 'Status', enabled: true }, operation: 'banner' };
  assert.equal(hashPayload(reordered), hashPayload(proposalPayload));
  assert.notEqual(hashPayload(proposalPayload), hashPayload({ ...proposalPayload, config: { ...proposalPayload.config, enabled: false } }));
  assert.notEqual(hashPayload({ steps: ['one', 'two'] }), hashPayload({ steps: ['two', 'one'] }));
  assert.notEqual(hashPayload(proposalPayload), legacyHash(proposalPayload));
});

test('decisions reject altered nested or unverifiable legacy nested payloads before writing', async () => {
  const inputs = [
    { payload: { ...proposalPayload, config: { enabled: false } }, hash: hashPayload(proposalPayload) },
    { payload: proposalPayload, hash: legacyHash(proposalPayload) },
    { payload: { operation: 'banner', config: {} }, hash: legacyHash(proposalPayload) },
  ];
  for (const options of inputs) {
    const { authz, calls } = fixture(options);
    assert.deepEqual(await authz.decide(checker, 50, 'approve'), { error: 'PAYLOAD_ALTERED', status: 409 });
    assert.equal(calls.length, 2);
  }
});

test('legacy flat payloads and new canonical payloads remain approvable in the correct scope', async () => {
  const flat = { operation: 'banner', enabled: true };
  for (const options of [{}, { payload: flat, hash: legacyHash(flat) }]) {
    const { authz, calls, approval } = fixture(options);
    assert.equal((await authz.decide(checker, 50, 'approve', 'Verified')).row.status, 'approved');
    const { text, values } = calls.at(-1);
    assert.match(text, /FOR UPDATE\s+\), decision AS MATERIALIZED \(\s+SELECT id,expires_at>clock_timestamp\(\) AS live FROM locked/);
    assert.match(text, /status='pending' AND maker_staff_id<>\$3/);
    assert.match(text, /payload_hash=\$6 AND payload=\$7::jsonb AND action=\$8/);
    assert.match(text, /organization_id IS NOT DISTINCT FROM \$9::bigint/);
    assert.match(text, /maker_session_id IS DISTINCT FROM \$4::uuid/);
    assert.deepEqual(values, [50, 'approved', checker.staff_id, checker.id, 'Verified', approval.payload_hash,
      JSON.stringify(approval.payload), approval.action, 7, 21, makerSession]);
  }
});

test('different-tenant, revoked or missing grant and same-session checker are denied without a write', async () => {
  for (const [options, actor, reason] of [
    [{ grants: [8] }, checker, 'NO_GRANT'],
    [{ grants: [] }, checker, 'NO_GRANT'],
    [{}, { ...checker, id: makerSession }, 'SELF_APPROVAL_FORBIDDEN'],
  ]) {
    const { authz, calls } = fixture(options);
    assert.deepEqual(await authz.decide(actor, 50, 'approve'), { error: reason, status: 403,
      audit: { action: 'ops.config.change.initiate', approval: 50 } });
    assert.equal(calls.length, 2);
    assert.match(calls[1].text, /g.revoked_at IS NULL AND s.status='active'/);
  }
});

test('a decision expired at the write returns a conflict without recording a checker decision', async () => {
  const { authz, calls } = fixture({ writeStatus: 'expired' });
  assert.deepEqual(await authz.decide(checker, 50, 'approve'), { error: 'EXPIRED', status: 409 });
  assert.match(calls.at(-1).text, /CASE WHEN d.live THEN \$2 ELSE 'expired' END/);
  assert.match(calls.at(-1).text, /checker_staff_id=CASE WHEN d.live THEN \$3 ELSE NULL END/);
});

test('a concurrent decision or version change cannot overwrite the locked proposal', async () => {
  const { authz } = fixture({ writeStatus: null });
  assert.deepEqual(await authz.decide(checker, 50, 'reject'), { error: 'ALREADY_DECIDED', status: 409 });
});
