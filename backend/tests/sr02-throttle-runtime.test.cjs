'use strict';
const assert = require('node:assert/strict');
const { createAuthThrottle } = require('../security-sr02.cjs');

async function main() {
  const calls = [];
  const pool = {
    async query(sql, params) {
      calls.push({ sql: String(sql).trim(), params });
      if (/^SELECT 1 FROM howdi_auth_throttle LIMIT 0$/.test(String(sql).trim())) return { rows: [] };
      if (/INSERT INTO howdi_auth_throttle/.test(sql)) return { rows: [{ attempts: 1, locked_until: null, retry: null }] };
      throw new Error(`Unexpected SQL in focused runtime test: ${sql}`);
    },
  };
  const throttle = createAuthThrottle(pool);
  const result = await throttle.attempt([{ scope: 'identifier', key: 'synthetic-user' }]);
  assert.deepEqual(result, { blocked: false, retryAfterSec: 0 });
  assert.equal(calls.length, 2);
  assert.match(calls[0].sql, /^SELECT 1 FROM howdi_auth_throttle LIMIT 0$/);
  assert.match(calls[1].sql, /INSERT INTO howdi_auth_throttle/);
  assert.ok(calls.every(({ sql }) => !/\b(CREATE|ALTER|DROP)\b/i.test(sql)), 'restricted runtime must perform no DDL');
  process.stdout.write('SR-02 restricted-runtime throttle: PASS (verification + atomic attempt, no DDL)\n');
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
