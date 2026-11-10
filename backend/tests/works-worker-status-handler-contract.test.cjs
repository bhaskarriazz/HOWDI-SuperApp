'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createWorksV8 } = require('../works-v8.cjs');

function harness({ row = {}, replay = null, update = { availability_status: 'online', status_version: 8 }, schemaError = null } = {}) {
  const calls = [];
  const me = {
    id: 7, user_id: 42, status_version: 7, availability_status: 'offline',
    kyc_status: 'verified', skill_status: 'verified', account_status: 'active', active: true, live: true,
  };
  const workerRow = { ...me, ...row };
  const pool = {
    async query(sql) {
      calls.push(['pool', sql]);
      if (/SELECT w\.\*, \(.*live FROM works_workers/.test(sql)) return { rows: [workerRow] };
      if (/SELECT w\.wid|SELECT w\./.test(sql) && /works_workers/.test(sql)) return { rows: [{ ...workerRow, wid: 7, avail: workerRow.availability_status, reviews: 0, services: [], primary_service: null }] };
      if (/COUNT\(\*\) n/.test(sql)) return { rows: [{ n: '0' }] };
      if (/SELECT COALESCE\(SUM/.test(sql)) return { rows: [{ s: '0' }] };
      if (/SELECT txn_code, direction/.test(sql) || /SELECT amount, status, txn_code/.test(sql)) return { rows: [] };
      return { rows: [], rowCount: 0 };
    },
    async connect() {
      const client = {
        async query(sql) {
          calls.push(['client', sql]);
          if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [], rowCount: 0 };
          if (/SELECT w\.id, w\.user_id/.test(sql)) {
            if (schemaError) { const e = new Error('missing schema'); e.code = schemaError; throw e; }
            return { rows: [{ ...workerRow, is_active: true, account_status: 'ACTIVE', worker_account_status: workerRow.account_status, worker_active: workerRow.active, has_public_profile: true }] };
          }
          if (/FROM howdi_v8_works_status_idempotency/.test(sql)) {
            if (schemaError) { const e = new Error('missing schema'); e.code = schemaError; throw e; }
            return { rows: replay ? [replay] : [] };
          }
          if (/UPDATE works_workers/.test(sql)) return { rows: [update], rowCount: 1 };
          return { rows: [], rowCount: 1 };
        },
        release() { calls.push(['client', 'RELEASE']); },
      };
      return client;
    },
  };
  const result = { status: null, body: null };
  const helpers = {
    authorCols: () => 'NULL::text AS a_name',
    authorJoins: () => '',
    authorDto: () => ({ handle: '@worker' }),
    blockedSql: () => 'FALSE',
    viewer: async () => ({ id: 42 }),
    limited: () => false,
    ok: (res, body, status = 200) => { result.status = status; result.body = body; },
    fail: (res, status, code, message) => { result.status = status; result.body = { code, message }; },
  };
  const messages = { issue() {}, resolve() {}, checkPin() {}, money: (x) => Number(x || 0), line: (x) => String(x || ''), text: (x) => String(x || ''), iso: (x) => x };
  const api = createWorksV8({ pool, getBody: async (req) => req.body || {}, notify: async () => {}, wallet: async () => ({ balance: 0 }), sandboxEnabled: () => true, helpers, messages });
  return { api, calls, result };
}

test('worker/me exposes the authoritative status version through the real handler', async () => {
  const h = harness();
  const req = { method: 'GET', body: {} };
  assert.equal(await h.api.handle(req, {}, new URL('http://howdi/api/v8/works/worker/me')), true);
  assert.equal(h.result.status, 200);
  assert.equal(h.result.body.worker.status.version, 7);
});

test('locked online mutation revalidates current worker eligibility, not only the stale preflight snapshot', async () => {
  const h = harness({ row: { kyc_status: 'pending' } });
  const req = { method: 'POST', body: { status: 'online', expected_version: 7, idempotency_key: 'eligibility-7' } };
  assert.equal(await h.api.handle(req, {}, new URL('http://howdi/api/v8/works/worker/status')), true);
  assert.equal(h.result.status, 409);
  assert.equal(h.result.body.code, 'NOT_VERIFIED');
  assert.equal(h.calls.filter(([, sql]) => /UPDATE works_workers/.test(sql)).length, 0);
});

test('malformed stored replay fails closed instead of fabricating a response', async () => {
  const requestHash = crypto.createHash('sha256').update(JSON.stringify({ status: 'online', expected_version: 7 })).digest('hex');
  const h = harness({ replay: { request_hash: requestHash, response_json: { status: 'online', version: '8', message: 'You’re online.' } } });
  const req = { method: 'POST', body: { status: 'online', expected_version: 7, idempotency_key: 'replay-777' } };
  await h.api.handle(req, {}, new URL('http://howdi/api/v8/works/worker/status'));
  assert.equal(h.result.status, 503);
  assert.equal(h.result.body.code, 'WORKER_STATUS_UNAVAILABLE');
  assert.equal(h.calls.filter(([, sql]) => /UPDATE works_workers/.test(sql)).length, 0);
});

test('well-formed replay returns the stored response exactly without another write', async () => {
  const requestHash = crypto.createHash('sha256').update(JSON.stringify({ status: 'online', expected_version: 7 })).digest('hex');
  const replay = { status: 'online', version: 8, message: 'You’re online.' };
  const h = harness({ replay: { request_hash: requestHash, response_json: replay } });
  const req = { method: 'POST', body: { status: 'online', expected_version: 7, idempotency_key: 'replay-888' } };
  await h.api.handle(req, {}, new URL('http://howdi/api/v8/works/worker/status'));
  assert.equal(h.result.status, 200);
  assert.deepEqual(h.result.body, { ...replay, replayed: true });
  assert.equal(h.calls.filter(([, sql]) => /UPDATE works_workers/.test(sql)).length, 0);
});

test('invalid stored replay versions fail closed without replay or worker/event mutation', async () => {
  const requestHash = crypto.createHash('sha256').update(JSON.stringify({ status: 'online', expected_version: 7 })).digest('hex');
  const invalidVersions = [null, false, '', [], '7'];
  for (const version of invalidVersions) {
    const h = harness({ replay: { request_hash: requestHash, response_json: { status: 'online', version, message: 'You’re online.' } } });
    const req = { method: 'POST', body: { status: 'online', expected_version: 7, idempotency_key: `replay-invalid-${String(version)}` } };
    await h.api.handle(req, {}, new URL('http://howdi/api/v8/works/worker/status'));
    assert.equal(h.result.status, 503, `version ${JSON.stringify(version)} must fail closed`);
    assert.equal(h.result.body.code, 'WORKER_STATUS_UNAVAILABLE');
    assert.equal(h.calls.filter(([, sql]) => /UPDATE works_workers/.test(sql)).length, 0);
    assert.equal(h.calls.filter(([, sql]) => /INSERT INTO howdi_v8_works_status_idempotency/.test(sql)).length, 0);
    assert.equal(h.calls.filter(([, sql]) => /INSERT INTO works_worker_availability_events/.test(sql)).length, 0);
  }
});

test('numeric stored replay version remains a valid positive control after invalid-version rejection', async () => {
  const requestHash = crypto.createHash('sha256').update(JSON.stringify({ status: 'online', expected_version: 7 })).digest('hex');
  const replay = { status: 'online', version: 8, message: 'You’re online.' };
  const h = harness({ replay: { request_hash: requestHash, response_json: replay } });
  const req = { method: 'POST', body: { status: 'online', expected_version: 7, idempotency_key: 'replay-valid-positive-control' } };
  await h.api.handle(req, {}, new URL('http://howdi/api/v8/works/worker/status'));
  assert.equal(h.result.status, 200);
  assert.deepEqual(h.result.body, { ...replay, replayed: true });
  assert.equal(h.calls.filter(([, sql]) => /UPDATE works_workers/.test(sql)).length, 0);
  assert.equal(h.calls.filter(([, sql]) => /INSERT INTO howdi_v8_works_status_idempotency/.test(sql)).length, 0);
  assert.equal(h.calls.filter(([, sql]) => /INSERT INTO works_worker_availability_events/.test(sql)).length, 0);
});

test('missing ordering schema returns 503 and rolls back through the real handler', async () => {
  const h = harness({ schemaError: '42P01' });
  const req = { method: 'POST', body: { status: 'offline', expected_version: 7, idempotency_key: 'schema-777' } };
  await h.api.handle(req, {}, new URL('http://howdi/api/v8/works/worker/status'));
  assert.equal(h.result.status, 503);
  assert.equal(h.result.body.code, 'WORKER_STATUS_UNAVAILABLE');
  assert.ok(h.calls.some(([, sql]) => sql === 'ROLLBACK'));
});

test('successful handler response carries the resulting authoritative version', async () => {
  const h = harness();
  const req = { method: 'POST', body: { status: 'online', expected_version: 7, idempotency_key: 'success-777' } };
  await h.api.handle(req, {}, new URL('http://howdi/api/v8/works/worker/status'));
  assert.equal(h.result.status, 200);
  assert.equal(h.result.body.version, 8);
  assert.ok(h.calls.some(([, sql]) => sql === 'COMMIT'));
});
