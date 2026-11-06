'use strict';

const assert = require('node:assert/strict');
const { handle, createLinkRequest, reportIdentityFailure } = require('../identity-core.cjs');

function responseCapture() {
  const out = {};
  return { out, sendJSON(_res, status, body) { out.status = status; out.body = body; } };
}

async function duplicateCheckAuditFailure() {
  const calls = [];
  const pool = { query: async (sql) => {
    calls.push(sql);
    if (sql.includes('FROM users')) return { rows: [{ id: 8 }] };
    throw Object.assign(new Error('audit insert failed phone=9999999999'), { code: '42501' });
  } };
  const cap = responseCapture();
  await handle({ method: 'POST' }, {}, '/api/me/identity/duplicates/check', {
    pool, sendJSON: cap.sendJSON, getBody: async () => ({ phone: '9999999999', email: 'secret@example.test' }),
    requireSelf: async () => 7
  });
  assert.equal(cap.out.status, 503);
  assert.equal(cap.out.body.code, 'IDENTITY_AUDIT_UNAVAILABLE');
  assert.doesNotMatch(JSON.stringify(cap.out.body), /9999999999|secret@example|audit insert/i);
  assert.equal(calls.length, 3);
}

async function duplicateCheckLookupFailure() {
  const pool = { query: async () => { throw Object.assign(new Error('SQL phone=9999999999'), { code: '42P01' }); } };
  const cap = responseCapture();
  await handle({ method: 'POST' }, {}, '/api/me/identity/duplicates/check', {
    pool, sendJSON: cap.sendJSON, getBody: async () => ({ phone: '9999999999' }), requireSelf: async () => 7
  });
  assert.equal(cap.out.status, 503);
  assert.doesNotMatch(JSON.stringify(cap.out.body), /9999999999|SQL|42P01/i);
}

async function duplicateCheckAuditSuccess() {
  const pool = { query: async (sql) => sql.includes('FROM users') ? { rows: [{ id: 8 }] } : { rows: [] } };
  const cap = responseCapture();
  await handle({ method: 'POST' }, {}, '/api/me/identity/duplicates/check', {
    pool, sendJSON: cap.sendJSON, getBody: async () => ({ phone: '9999999999' }), requireSelf: async () => 7
  });
  assert.equal(cap.out.status, 200);
  assert.equal(cap.out.body.phone.duplicate, true);
}

function txClient({ failAt = null, pending = false, failRollback = false } = {}) {
  const calls = [];
  const client = {
    async query(sql) {
      calls.push(sql);
      if (sql === 'BEGIN' && failAt === 'begin') throw Object.assign(new Error('begin failed'), { code: '08006' });
      if (sql === 'COMMIT' && (failAt === 'commit' || failAt === 'commit-replay')) throw Object.assign(new Error('commit failed'), { code: failAt === 'commit-replay' ? '57P03' : '08006' });
      if (sql === 'ROLLBACK' && failRollback) throw Object.assign(new Error('rollback failed'), { code: '08006' });
      if (sql.includes('SELECT id FROM users')) return { rows: [{ id: 7 }] };
      if (sql.includes('SELECT public_code')) return { rows: pending ? [{ public_code: 'ILR-REPLAY' }] : [] };
      if (sql.includes('INSERT INTO identity_link_requests') && failAt === 'unique') throw Object.assign(new Error('duplicate key phone=9999999999'), { code: '23505' });
      if (sql.includes('INSERT INTO identity_audit') && failAt === 'audit') throw Object.assign(new Error('audit failed email=secret@example.test'), { code: '42501' });
      return { rows: [] };
    },
    release(destroy) { calls.push(['RELEASE', Boolean(destroy)]); }
  };
  return { client, calls, pool: { connect: async () => client } };
}

const linkArgs = { userId: 7, otherUserId: '8', matchedOn: 'email', note: 'n', actor: 'user:**07' };

async function linkRequestFailureModes() {
  const auditFailed = txClient({ failAt: 'audit' });
  await assert.rejects(() => createLinkRequest(auditFailed.pool, linkArgs), (e) => e.auditStage === 'audit_write');
  assert.ok(auditFailed.calls.includes('ROLLBACK'));
  assert.deepEqual(auditFailed.calls.at(-1), ['RELEASE', false]);

  const beginFailed = txClient({ failAt: 'begin' });
  await assert.rejects(() => createLinkRequest(beginFailed.pool, linkArgs), (e) => e.auditStage === 'transaction_begin');
  assert.deepEqual(beginFailed.calls.at(-1), ['RELEASE', true]);

  const commitFailed = txClient({ failAt: 'commit' });
  await assert.rejects(() => createLinkRequest(commitFailed.pool, linkArgs), (e) => e.auditStage === 'transaction_commit');
  assert.equal(commitFailed.calls.includes('ROLLBACK'), false);
  assert.deepEqual(commitFailed.calls.at(-1), ['RELEASE', true]);

  const replayCommitFailed = txClient({ failAt: 'commit-replay', pending: true });
  await assert.rejects(() => createLinkRequest(replayCommitFailed.pool, linkArgs), (e) => e.auditStage === 'transaction_commit');
  assert.equal(replayCommitFailed.calls.includes('ROLLBACK'), false);
  assert.deepEqual(replayCommitFailed.calls.at(-1), ['RELEASE', true]);

  const rollbackFailed = txClient({ failAt: 'audit', failRollback: true });
  await assert.rejects(() => createLinkRequest(rollbackFailed.pool, { ...linkArgs, note: 'rollback' }), (e) => e.auditStage === 'transaction_rollback');
  assert.deepEqual(rollbackFailed.calls.at(-1), ['RELEASE', true]);

  const uniqueFailed = txClient({ failAt: 'unique' });
  await assert.rejects(() => createLinkRequest(uniqueFailed.pool, linkArgs), (e) => e.auditStage === 'transaction_sql');
  assert.deepEqual(uniqueFailed.calls.at(-1), ['RELEASE', false]);

  const unknownDriver = txClient({ failAt: 'audit' });
  unknownDriver.client.query = async function (sql) {
    unknownDriver.calls.push(sql);
    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
    if (sql.includes('SELECT id FROM users')) return { rows: [{ id: 7 }] };
    if (sql.includes('SELECT public_code')) return { rows: [] };
    if (sql.includes('INSERT INTO identity_link_requests')) return { rows: [] };
    if (sql.includes('INSERT INTO identity_audit')) throw new Error('driver lost without a code');
    return { rows: [] };
  };
  await assert.rejects(() => createLinkRequest(unknownDriver.pool, linkArgs), (e) => e.auditStage === 'audit_write');
  assert.deepEqual(unknownDriver.calls.at(-1), ['RELEASE', true]);
}

async function linkRequestSuccessAndReplay() {
  const success = txClient();
  const result = await createLinkRequest(success.pool, linkArgs);
  assert.equal(result.replayed, false);
  assert.ok(success.calls.includes('COMMIT'));
  assert.equal(success.calls.filter((x) => String(x).includes('INSERT INTO identity_link_requests')).length, 1);

  const replay = txClient({ pending: true });
  const replayed = await createLinkRequest(replay.pool, linkArgs);
  assert.deepEqual(replayed, { replayed: true, request: 'ILR-REPLAY' });
  assert.equal(replay.calls.some((x) => String(x).includes('INSERT INTO identity_link_requests')), false);

  const acquisition = { pool: { connect: async () => { throw Object.assign(new Error('pool unavailable'), { code: '57P01' }); } } };
  await assert.rejects(() => createLinkRequest(acquisition.pool, linkArgs), (e) => e.auditStage === 'client');
}

async function linkLookupFailureAndUnauthenticated() {
  const pool = { query: async () => { throw Object.assign(new Error('raw SQL email=secret@example.test'), { code: '42P01' }); } };
  const cap = responseCapture();
  await handle({ method: 'POST' }, {}, '/api/me/identity/link-requests', {
    pool, sendJSON: cap.sendJSON, getBody: async () => ({ email: 'secret@example.test' }), requireSelf: async () => 7
  });
  assert.equal(cap.out.status, 503);
  assert.doesNotMatch(JSON.stringify(cap.out.body), /secret@example|raw SQL|42P01/i);

  let queried = false;
  await handle({ method: 'POST' }, {}, '/api/me/identity/link-requests', {
    pool: { query: async () => { queried = true; return { rows: [] }; } }, sendJSON: cap.sendJSON,
    getBody: async () => ({ email: 'secret@example.test' }), requireSelf: async () => null
  });
  assert.equal(queried, false);
}

async function diagnosticStages() {
  const entries = [];
  const logger = { error(...args) { entries.push(args); } };
  assert.deepEqual(reportIdentityFailure('lookup', Object.assign(new Error('phone=9999999999'), { code: '42P01' }), logger), { stage: 'lookup', category: 'SCHEMA_MISSING' });
  assert.deepEqual(reportIdentityFailure('audit_write', Object.assign(new Error('email=secret@example.test'), { code: '42501' }), logger), { stage: 'audit_write', category: 'PERMISSION' });
  assert.doesNotMatch(JSON.stringify(entries), /9999999999|secret@example|phone=|email=/i);
}

async function main() {
  const tests = [duplicateCheckAuditFailure, duplicateCheckLookupFailure, duplicateCheckAuditSuccess, linkRequestFailureModes, linkRequestSuccessAndReplay, linkLookupFailureAndUnauthenticated, diagnosticStages];
  let passed = 0;
  for (const test of tests) { await test(); passed += 1; }
  console.log(`identity-audit-contract: ${passed}/${tests.length} PASS`);
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
