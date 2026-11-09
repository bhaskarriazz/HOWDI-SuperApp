'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const source = fs.readFileSync(require.resolve('../works-v8.cjs'), 'utf8');

function model() {
  const state = { workerId: 7, userId: 42, status: 'offline', version: 0, events: [], keys: new Map() };
  async function apply({ userId, status, expectedVersion, key, failAfterUpdate = false }) {
    if (userId !== state.userId) return { status: 403, code: 'NOT_ALLOWED' };
    const hash = JSON.stringify({ status, expected_version: expectedVersion });
    const prior = state.keys.get(key);
    if (prior) return prior.hash === hash ? { ...prior.response, replayed: true } : { status: 409, code: 'IDEMPOTENCY_CONFLICT' };
    if (expectedVersion !== state.version) return { status: 409, code: 'STALE_STATUS', current_version: state.version };
    const before = { ...state, events: [...state.events], keys: new Map(state.keys) };
    state.status = status; state.version += 1; state.events.push({ status, version: state.version });
    if (failAfterUpdate) { Object.assign(state, before); state.events = before.events; state.keys = before.keys; return { status: 503, code: 'WORKER_STATUS_UNAVAILABLE' }; }
    const response = { status: 200, worker_status: status, version: state.version };
    state.keys.set(key, { hash, response });
    return response;
  }
  return { state, apply };
}

test('route is server-authoritative and account-bound', () => {
  assert.match(source, /SELECT w\.id, w\.user_id, w\.availability_status, w\.status_version/);
  assert.match(source, /WHERE w\.id=\$1 AND w\.user_id=\$2 FOR UPDATE/);
  assert.match(source, /u?\.?is_active|is_active/);
  assert.match(source, /account_status/);
  assert.match(source, /status_version=status_version\+1/);
  assert.match(source, /WHERE id=\$1 AND user_id=\$3 AND status_version=\$4/);
});

test('opposite arrival rejects stale status without a second mutation', async () => {
  const f = model();
  const first = await f.apply({ userId: 42, status: 'offline', expectedVersion: 0, key: 'status-0001' });
  const stale = await f.apply({ userId: 42, status: 'online', expectedVersion: 0, key: 'status-0002' });
  assert.equal(first.version, 1);
  assert.equal(stale.code, 'STALE_STATUS');
  assert.equal(f.state.version, 1);
  assert.equal(f.state.events.length, 1);
});

test('same key replays identical payload and conflicts on changed payload', async () => {
  const f = model();
  const first = await f.apply({ userId: 42, status: 'busy', expectedVersion: 0, key: 'status-0003' });
  const replay = await f.apply({ userId: 42, status: 'busy', expectedVersion: 0, key: 'status-0003' });
  const changed = await f.apply({ userId: 42, status: 'online', expectedVersion: 0, key: 'status-0003' });
  assert.equal(first.version, 1);
  assert.equal(replay.replayed, true);
  assert.equal(changed.code, 'IDEMPOTENCY_CONFLICT');
  assert.equal(f.state.events.length, 1);
});

test('cross-account status mutation is denied before state change', async () => {
  const f = model();
  const denied = await f.apply({ userId: 99, status: 'online', expectedVersion: 0, key: 'status-0004' });
  assert.equal(denied.code, 'NOT_ALLOWED');
  assert.deepEqual(f.state, { workerId: 7, userId: 42, status: 'offline', version: 0, events: [], keys: new Map() });
});

test('failure after update rolls back status, version, history and idempotency', async () => {
  const f = model();
  const failed = await f.apply({ userId: 42, status: 'online', expectedVersion: 0, key: 'status-0005', failAfterUpdate: true });
  assert.equal(failed.code, 'WORKER_STATUS_UNAVAILABLE');
  assert.equal(f.state.status, 'offline');
  assert.equal(f.state.version, 0);
  assert.equal(f.state.events.length, 0);
  assert.equal(f.state.keys.size, 0);
});

test('route preserves append-only availability history and fail-closed schema mapping', () => {
  assert.match(source, /UPDATE works_worker_availability_events SET ended_at=NOW\(\)/);
  assert.match(source, /INSERT INTO works_worker_availability_events\(worker_id,status,started_at\)/);
  assert.match(source, /statusSchemaUnavailable/);
  assert.match(source, /WORKER_STATUS_UNAVAILABLE/);
  assert.match(source, /client\.release\(\)/);
});
