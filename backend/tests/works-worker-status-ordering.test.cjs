'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const source = fs.readFileSync(require.resolve('../works-v8.cjs'), 'utf8');

test('worker status route now has a server-side ordering predicate', () => {
  const route = source.slice(source.indexOf("if (p === '/api/v8/works/worker/status'"), source.indexOf("if (p === '/api/v8/works/worker/hours'"));
  assert.match(route, /UPDATE works_workers\s+SET availability_status=\$2/);
  assert.match(route, /status_version=status_version\+1/);
  assert.match(route, /expected_version/);
  assert.match(route, /idempotency_key/);
  assert.match(route, /FOR UPDATE/);
});

test('mocked opposite-arrival fixture demonstrates stale last-writer-wins behavior', () => {
  const requests = [
    { device: 'A', sequence: 1, status: 'online' },
    { device: 'B', sequence: 2, status: 'offline' },
  ];
  let persisted = 'offline';
  // Offline arrives first, then the older Online request arrives later.
  for (const request of [requests[1], requests[0]]) persisted = request.status;
  assert.equal(persisted, 'online', 'the older request incorrectly wins under current last-writer-wins persistence');
  assert.equal(requests[0].sequence < requests[1].sequence, true);
});

test('proposed CAS contract rejects stale replay and makes retries idempotent', () => {
  let row = { status: 'offline', version: 4 };
  const seen = new Map();
  let writes = 0;
  const hash = ({ status, expectedVersion }) => JSON.stringify({ expectedVersion, status });
  const apply = ({ status, expectedVersion, key }) => {
    const requestHash = hash({ status, expectedVersion });
    if (seen.has(key)) {
      const prior = seen.get(key);
      if (prior.requestHash !== requestHash) return { http: 409, code: 'IDEMPOTENCY_CONFLICT' };
      return { ...prior.result, replay: true };
    }
    if (expectedVersion !== row.version) return { http: 409, current: { ...row } };
    row = { status, version: row.version + 1 };
    writes += 1;
    const result = { http: 200, ...row };
    seen.set(key, { requestHash, result });
    return result;
  };
  assert.deepEqual(apply({ status: 'online', expectedVersion: 4, key: 'a' }), { http: 200, status: 'online', version: 5 });
  assert.deepEqual(apply({ status: 'offline', expectedVersion: 4, key: 'b' }), { http: 409, current: { status: 'online', version: 5 } });
  assert.deepEqual(apply({ status: 'online', expectedVersion: 4, key: 'a' }), { http: 200, status: 'online', version: 5, replay: true });
  assert.deepEqual(apply({ status: 'offline', expectedVersion: 4, key: 'a' }), { http: 409, code: 'IDEMPOTENCY_CONFLICT' });
  assert.deepEqual(apply({ status: 'online', expectedVersion: 5, key: 'a' }), { http: 409, code: 'IDEMPOTENCY_CONFLICT' });
  assert.equal(writes, 1, 'replay and conflicting reuse never create another write or history event');
});
