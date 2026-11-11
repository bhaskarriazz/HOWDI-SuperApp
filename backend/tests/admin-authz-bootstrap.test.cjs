'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createAdminAuthz } = require('../admin-authz.cjs');

test('admin schema bootstrap is fail-closed and performs no serving-role DDL', async () => {
  const calls = [];
  const authz = createAdminAuthz({ pool: { query: async (...args) => { calls.push(args); return { rows: [] }; } } });
  await assert.rejects(() => authz.ensureSchema(), (err) => err && err.code === 'ADMIN_SCHEMA_BOOTSTRAP_REQUIRED');
  assert.equal(calls.length, 0, 'serving-role path must not issue DDL');
});

test('admin schema readiness accepts only an explicit successful owner attestation', async () => {
  const authz = createAdminAuthz({ pool: { query: async () => ({ rows: [] }) } });
  await assert.rejects(() => authz.ensureSchema({ attest: async () => ({ ok: false, reason: 'SCHEMA_MISMATCH' }) }), /ADMIN_SCHEMA_BOOTSTRAP_REQUIRED/);
  const result = await authz.ensureSchema({ attest: async () => ({ ok: true, source: 'owner-attestation' }) });
  assert.deepEqual(result, { ok: true, source: 'owner-attestation' });
});
