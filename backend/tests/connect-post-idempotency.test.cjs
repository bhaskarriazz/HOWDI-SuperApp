'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  PostOperationError,
  normalizeOperationKey,
  payloadFingerprint,
  lookupPostOperation,
  claimPostOperation,
  completePostOperation,
} = require('../connect-post-idempotency.cjs');

test('operation keys are bounded and reject unsafe values', () => {
  assert.equal(normalizeOperationKey('  op-123  '), 'op-123');
  assert.equal(normalizeOperationKey(undefined), null);
  assert.throws(() => normalizeOperationKey('bad key'), (e) => e.code === 'INVALID_OPERATION_ID');
  assert.throws(() => normalizeOperationKey('x'.repeat(129)), (e) => e.code === 'INVALID_OPERATION_ID');
});

test('migration grants only claim columns to runtime and keeps finalization owner-controlled', () => {
  const migration = fs.readFileSync(path.join(__dirname, '..', 'migrations', '0039_connect_p0_post_operations.up.sql'), 'utf8');
  assert.match(migration, /GRANT INSERT \(user_id,client_operation_id,payload_sha256\)/);
  assert.match(migration, /REVOKE ALL ON TABLE howdi_connect_post_operations FROM howdi_b0_runtime/);
  assert.match(migration, /SECURITY DEFINER[\s\S]*SET search_path = pg_catalog/);
  assert.match(migration, /p\.id=p_result_post_id AND p\.user_id=p_user_id/);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.howdi_connect_complete_post_operation/);
});

test('fingerprints are stable and exclude session identity and operation id', () => {
  assert.equal(
    payloadFingerprint({ content: 'hello', userId: 7, client_operation_id: 'one', nested: { b: 2, a: 1 } }),
    payloadFingerprint({ nested: { a: 1, b: 2 }, content: 'hello', user_id: 7, clientOperationId: 'two' }),
  );
  assert.notEqual(payloadFingerprint({ content: 'hello' }), payloadFingerprint({ content: 'changed' }));
});

test('lookup rejects a reused operation key with different content', async () => {
  const queryable = { query: async () => ({ rows: [{ payload_sha256: 'a'.repeat(64), result_post_id: '7', completed_at: new Date() }] }) };
  await assert.rejects(lookupPostOperation(queryable, 1, 'op-1', 'b'.repeat(64)),
    (e) => e instanceof PostOperationError && e.code === 'IDEMPOTENCY_KEY_COLLISION');
});

test('lookup refuses to authorize replay from an incomplete operation row', async () => {
  const queryable = { query: async () => ({ rows: [{ payload_sha256: 'a'.repeat(64), result_post_id: null, completed_at: null }] }) };
  await assert.rejects(lookupPostOperation(queryable, 1, 'op-1', 'a'.repeat(64)),
    (e) => e.code === 'POST_OUTCOME_UNRESOLVED');
});

test('claim and finalization use one transaction-scoped owner/key/fingerprint', async () => {
  const calls = [];
  const client = { query: async (sql, args) => {
    calls.push({ sql, args });
    if (sql.includes('INSERT INTO howdi_connect_post_operations')) return { rowCount: 1, rows: [{ client_operation_id: 'op-1' }] };
    if (sql.includes('howdi_connect_complete_post_operation')) return { rowCount: 1, rows: [] };
    return { rows: [] };
  } };
  assert.deepEqual(await claimPostOperation(client, 9, 'op-1', 'c'.repeat(64)), { claimed: true, replayed: false });
  await completePostOperation(client, 9, 'op-1', 'c'.repeat(64), 42);
  assert.deepEqual(calls[0].args, [9, 'op-1', 'c'.repeat(64)]);
  assert.deepEqual(calls[1].args, [9, 'op-1', 'c'.repeat(64), 42]);
  assert.match(calls[1].sql, /howdi_connect_complete_post_operation/);
});

test('ordinary post creation cannot derive its actor from an unauthenticated body', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const start = source.indexOf('if (req.method === "POST" && pathname === "/api/connect/posts")');
  const end = source.indexOf('if (\n              req.method === "POST" &&\n              /^\\/api\\/connect\\/posts', start);
  const route = source.slice(start, end);
  assert.match(route, /if \(!sessionUser\).*LOGIN_REQUIRED/s);
  assert.match(route, /const userId = Number\(sessionUser\.id\)/);
  assert.match(route, /ACCOUNT_MISMATCH/);
  assert.match(route, /IDEMPOTENCY_REQUIRED/);
  assert.match(route, /ARTICLE_ROUTE_REQUIRED/);
  assert.match(route, /INVALID_POST_AUDIENCE/);
  assert.match(route, /public_key: publicKey, is_owner: true/);
  assert.match(route, /user_id: _internalUserId, collaborator_user_id: _internalCollaboratorId/);
  assert.match(route, /POST_PUBLIC_REFERENCE_PENDING/);
});

test('all post creation replay paths return the same validated public DTO', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const start = source.indexOf('if (req.method === "POST" && pathname === "/api/connect/posts")');
  const end = source.indexOf('if (\n              req.method === "POST" &&\n              /^\\/api\\/connect\\/posts', start);
  const route = source.slice(start, end);
  assert.match(route, /const postDto = createdPostDto\(replayPost, refs\)/);
  assert.equal((route.match(/createdPostDto\(result\.rows\[0\], refs\)/g) || []).length, 1);
  assert.doesNotMatch(route, /post: \{ \.\.\.replayPost/);
});
