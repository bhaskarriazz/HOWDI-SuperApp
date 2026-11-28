'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createFinanceDraftStore } = require('../finance-draft-store.cjs');

const sessionId = 'd5055d2a-8b92-4f46-92a8-e0b35566c1a7';
function harness({ authorize = true, fatal = false, rollbackFailure = false } = {}) {
  const calls = [];
  const releases = [];
  const state = { idempotency: null, audits: [] };
  const client = {
    async query(sql, params = []) {
      calls.push({ sql: String(sql).trim(), params });
      if (/^BEGIN/.test(sql)) return { rows: [] };
      if (/^ROLLBACK/.test(sql) && rollbackFailure) throw new Error('rollback failed');
      if (/^COMMIT/.test(sql) || /^ROLLBACK/.test(sql)) return { rows: [] };
      if (sql.includes("set_config('howdi.finance.session_id")) return { rows: [] };
      if (sql.includes('authorized_staff')) {
        if (fatal) throw Object.assign(new Error('connection terminated'), { code: '08006' });
        return { rows: authorize ? [{ staff_id: '42' }] : [] };
      }
      if (sql.includes("set_config('howdi.finance.idempotency_key_hash")) return { rows: [] };
      if (sql.includes('INSERT INTO howdi_finance.idempotency')) {
        if (!state.idempotency) state.idempotency = { actor: params[0], action: params[1], keyHash: params[2], payloadHash: params[3], response_status: null, response_body: null, response_etag: null };
        return { rows: [] };
      }
      if (sql.includes('FROM howdi_finance.idempotency')) return { rows: state.idempotency ? [{ payload_hash: state.idempotency.payloadHash, response_status: state.idempotency.response_status, response_body: state.idempotency.response_body, response_etag: state.idempotency.response_etag }] : [] };
      if (sql.includes('INSERT INTO howdi_finance.audit_events')) { state.audits.push(params); return { rows: [] }; }
      if (sql.includes('UPDATE howdi_finance.idempotency')) {
        state.idempotency.response_status = params[3]; state.idempotency.response_body = JSON.parse(params[4]); state.idempotency.response_etag = params[5];
        return { rows: [] };
      }
      throw new Error(`Unexpected SQL in fake pool: ${sql}`);
    },
    release: destroy => releases.push(Boolean(destroy)),
  };
  const store = createFinanceDraftStore({ pool: { connect: async () => client } });
  return { store, calls, releases, state };
}

const input = { sessionId, action: 'finance.pricing.draft', idempotencyKey: 'finance-request-key-0001', requestPayload: { operation: 'create', code: 'FEE' } };
const result = { httpStatus: 201, response: { status: 'success', draft: { publicRef: 'FPR-123' } }, etag: '"fin-FPR-123-r1"', audit: { draftRef: 'FPR-123', kind: 'pricing', eventType: 'DRAFT_CREATED', toStatus: 'DRAFT', version: 1, payloadHash: 'a'.repeat(64) } };

test('persistent mutation runs under a serializable, transaction-local authorized context and stores audit/idempotent response atomically', async () => {
  const h = harness();
  const first = await h.store.mutate({ ...input, work: async (_client, staffId) => { assert.equal(staffId, '42'); return result; } });
  assert.deepEqual(first, { ...result, replayed: false });
  assert.ok(h.calls.some(call => call.sql === 'BEGIN ISOLATION LEVEL SERIALIZABLE'));
  assert.ok(h.calls.some(call => call.sql.includes("set_config('howdi.finance.session_id")));
  assert.ok(h.calls.some(call => call.sql.includes("set_config('howdi.finance.idempotency_key_hash")));
  assert.equal(h.state.audits.length, 1);
  assert.ok(h.calls.some(call => call.sql === 'COMMIT'));
  assert.deepEqual(h.releases, [false]);
});

test('identical idempotency replay returns the original response shape without rerunning work', async () => {
  const h = harness();
  await h.store.mutate({ ...input, work: async () => result });
  const replay = await h.store.mutate({ ...input, work: async () => { assert.fail('replay must not rerun mutation'); } });
  assert.deepEqual(replay, { httpStatus: 201, response: result.response, etag: result.etag, replayed: true });
  assert.equal(h.state.audits.length, 1);
});

test('reused idempotency key with changed payload is rejected and rolled back', async () => {
  const h = harness();
  await h.store.mutate({ ...input, work: async () => result });
  await assert.rejects(h.store.mutate({ ...input, requestPayload: { operation: 'create', code: 'OTHER' }, work: async () => result }), error => error.code === 'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD');
  assert.ok(h.calls.some(call => call.sql === 'ROLLBACK'));
  assert.equal(h.state.audits.length, 1);
});

test('database uniqueness conflicts are surfaced as controlled 409 and rolled back', async () => {
  const h = harness();
  await assert.rejects(h.store.mutate({ ...input, work: async () => { throw Object.assign(new Error('duplicate unique code'), { code: '23505' }); } }), error => error.code === 'FINANCE_WRITE_CONFLICT' && error.status === 409);
  assert.ok(h.calls.some(call => call.sql === 'ROLLBACK'));
  assert.equal(h.state.audits.length, 0);
});

test('typed route/domain authorization failures survive transaction rollback with safe status', async () => {
  const routeFailure = harness();
  const makerDenied = Object.assign(new Error('DRAFT_MAKER_REQUIRED'), { name: 'FinanceRouteError', code: 'DRAFT_MAKER_REQUIRED', status: 403 });
  await assert.rejects(routeFailure.store.mutate({ ...input, work: async () => { throw makerDenied; } }), error => error.code === 'DRAFT_MAKER_REQUIRED' && error.status === 403);
  assert.ok(routeFailure.calls.some(call => call.sql === 'ROLLBACK'));
  assert.equal(routeFailure.state.audits.length, 0);

  const domainFailure = harness();
  const invalidTransition = Object.assign(new Error('CHANGES_NOT_REQUESTED'), { name: 'FinanceDomainError', code: 'CHANGES_NOT_REQUESTED' });
  await assert.rejects(domainFailure.store.mutate({ ...input, work: async () => { throw invalidTransition; } }), error => error.code === 'CHANGES_NOT_REQUESTED' && error.name === 'FinanceDomainError');
  assert.ok(domainFailure.calls.some(call => call.sql === 'ROLLBACK'));
  assert.equal(domainFailure.state.audits.length, 0);
});

test('connection is destroyed when rollback itself fails', async () => {
  const h = harness({ rollbackFailure: true });
  const routeFailure = Object.assign(new Error('DRAFT_MAKER_REQUIRED'), { name: 'FinanceRouteError', code: 'DRAFT_MAKER_REQUIRED', status: 403 });
  await assert.rejects(h.store.mutate({ ...input, work: async () => { throw routeFailure; } }), error => error.code === 'DRAFT_MAKER_REQUIRED');
  assert.deepEqual(h.releases, [true]);
});

test('missing database authorization fails closed and fatal protocol connections are destroyed', async () => {
  const denied = harness({ authorize: false });
  await assert.rejects(denied.store.getDraft({ sessionId, action: 'finance.pricing.read', kind: 'pricing', publicRef: 'FPR-123' }), error => error.code === 'PLATFORM_FINANCE_GRANT_REQUIRED');
  const broken = harness({ fatal: true });
  await assert.rejects(broken.store.getDraft({ sessionId, action: 'finance.pricing.read', kind: 'pricing', publicRef: 'FPR-123' }), error => error.code === 'FINANCE_STORAGE_UNAVAILABLE');
  assert.deepEqual(broken.releases, [true]);
});
