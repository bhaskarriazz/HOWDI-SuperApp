'use strict';

const assert = require('node:assert/strict');
const { handle, createLinkRequest } = require('../identity-core.cjs');

function responseCapture() {
  const out = {};
  return { out, sendJSON(_res, status, body) { out.status = status; out.body = body; } };
}

async function duplicateCheckAuditFailure() {
  const calls = [];
  const pool = { query: async (sql) => {
    calls.push(sql);
    if (sql.includes('FROM users')) return { rows: [{ id: 8 }] };
    throw Object.assign(new Error('audit insert failed'), { code: '42501' });
  } };
  const cap = responseCapture();
  await handle({ method: 'POST' }, {}, '/api/me/identity/duplicates/check', {
    pool, sendJSON: cap.sendJSON, getBody: async () => ({ phone: '9999999999' }),
    requireSelf: async () => 7
  });
  assert.equal(cap.out.status, 503);
  assert.equal(cap.out.body.code, 'IDENTITY_AUDIT_UNAVAILABLE');
  assert.equal('phone' in cap.out.body, false);
  assert.equal(calls.length, 2);
}

async function duplicateCheckAuditSuccess() {
  const pool = { query: async (sql) => sql.includes('FROM users') ? { rows: [{ id: 8 }] } : { rows: [] } };
  const cap = responseCapture();
  await handle({ method: 'POST' }, {}, '/api/me/identity/duplicates/check', {
    pool, sendJSON: cap.sendJSON, getBody: async () => ({ phone: '9999999999' }),
    requireSelf: async () => 7
  });
  assert.equal(cap.out.status, 200);
  assert.equal(cap.out.body.phone.duplicate, true);
}

function txClient({ failAudit = false } = {}) {
  const calls = [];
  const client = {
    async query(sql) {
      calls.push(sql);
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
      if (sql.includes('SELECT id FROM users')) return { rows: [{ id: 7 }] };
      if (sql.includes('SELECT public_code')) return { rows: [] };
      if (sql.includes('INSERT INTO identity_audit') && failAudit) throw Object.assign(new Error('audit failed'), { code: '42501' });
      return { rows: [] };
    },
    release() { calls.push('RELEASE'); }
  };
  return { client, calls, pool: { connect: async () => client } };
}

async function linkRequestIsAtomic() {
  const failed = txClient({ failAudit: true });
  await assert.rejects(() => createLinkRequest(failed.pool, { userId: 7, otherUserId: '8', matchedOn: 'email', note: 'n', actor: 'user:**07' }));
  assert.ok(failed.calls.includes('BEGIN'));
  assert.ok(failed.calls.some((x) => String(x).includes('INSERT INTO identity_link_requests')));
  assert.ok(failed.calls.includes('ROLLBACK'));
  assert.equal(failed.calls.includes('COMMIT'), false);
  assert.equal(failed.calls.at(-1), 'RELEASE');

  const success = txClient();
  const result = await createLinkRequest(success.pool, { userId: 7, otherUserId: '8', matchedOn: 'email', note: 'n', actor: 'user:**07' });
  assert.equal(result.replayed, false);
  assert.ok(success.calls.includes('COMMIT'));
  assert.equal(success.calls.includes('ROLLBACK'), false);
}

async function linkClientFailureIsGeneric() {
  const pool = {
    query: async (sql) => sql.includes('FROM users') ? { rows: [{ id: 8 }] } : { rows: [] },
    connect: async () => { throw new Error('pool unavailable'); }
  };
  const cap = responseCapture();
  await handle({ method: 'POST' }, {}, '/api/me/identity/link-requests', {
    pool, sendJSON: cap.sendJSON, getBody: async () => ({ phone: '9999999999', note: 'n' }),
    requireSelf: async () => 7
  });
  assert.equal(cap.out.status, 503);
  assert.equal(cap.out.body.code, 'IDENTITY_AUDIT_UNAVAILABLE');
  assert.equal('request' in cap.out.body, false);
}

async function main() {
  await duplicateCheckAuditFailure();
  await duplicateCheckAuditSuccess();
  await linkRequestIsAtomic();
  await linkClientFailureIsGeneric();
  console.log('identity-audit-contract: 8/8 PASS');
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
