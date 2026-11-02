'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { withMembershipTransaction, normalizeAutoRenew } = require('../q011-membership-transaction.cjs');

function fixture({ failAt } = {}) {
  const calls = [];
  let released = 0;
  const client = {
    async query(sql, params) {
      calls.push({ sql: String(sql).trim(), params });
      if (failAt && String(sql).includes(failAt)) throw new Error('injected database failure');
      return { rows: [] };
    },
    release() { released += 1; },
  };
  return { pool: { async connect() { return client; } }, calls, released: () => released };
}

test('membership transaction locks the session account and commits once', async () => {
  const f = fixture();
  const result = await withMembershipTransaction(f.pool, 42, async (client) => {
    await client.query('UPDATE user_memberships SET status=$1 WHERE user_id=$2', ['CANCELLED', 42]);
    await client.query('INSERT INTO membership_activity(user_membership_id) VALUES($1)', [9]);
    return 'ok';
  });
  assert.equal(result, 'ok');
  assert.deepEqual(f.calls.map((x) => x.sql), [
    'BEGIN',
    `SELECT pg_advisory_xact_lock(hashtextextended('q011.membership:' || $1::text, 0))`,
    'UPDATE user_memberships SET status=$1 WHERE user_id=$2',
    'INSERT INTO membership_activity(user_membership_id) VALUES($1)',
    'COMMIT',
  ]);
  assert.deepEqual(f.calls[1].params, [42]);
  assert.equal(f.released(), 1);
});

test('activity failure rolls back membership mutation and releases the client', async () => {
  const f = fixture({ failAt: 'INSERT INTO membership_activity' });
  await assert.rejects(withMembershipTransaction(f.pool, 42, async (client) => {
    await client.query('UPDATE user_memberships SET status=$1 WHERE user_id=$2', ['CANCELLED', 42]);
    await client.query('INSERT INTO membership_activity(user_membership_id) VALUES($1)', [9]);
  }), /injected database failure/);
  assert.equal(f.calls.at(-1).sql, 'ROLLBACK');
  assert.equal(f.calls.filter((x) => x.sql === 'COMMIT').length, 0);
  assert.equal(f.released(), 1);
});

test('invalid or non-session-shaped actor ids fail before acquiring a client', async () => {
  let connections = 0;
  const pool = { async connect() { connections += 1; throw new Error('must not connect'); } };
  for (const id of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, 'not-an-id']) {
    await assert.rejects(withMembershipTransaction(pool, id, async () => {}), /valid session user id/);
  }
  assert.equal(connections, 0);
});

test('auto-renew normalization accepts booleans and explicit true/false strings', () => {
  assert.deepEqual(normalizeAutoRenew(true), { ok: true, value: true });
  assert.deepEqual(normalizeAutoRenew(false), { ok: true, value: false });
  assert.deepEqual(normalizeAutoRenew('true'), { ok: true, value: true });
  assert.deepEqual(normalizeAutoRenew(' FALSE '), { ok: true, value: false });
});

test('auto-renew normalization defaults only omitted legacy PUT input and rejects malformed values', () => {
  assert.deepEqual(normalizeAutoRenew(undefined, true), { ok: true, value: true });
  for (const value of [undefined, null, 0, 1, 'yes', 'false please', '', [], {}]) {
    assert.deepEqual(normalizeAutoRenew(value), { ok: false, value: null }, `value ${String(value)}`);
  }
  assert.deepEqual(normalizeAutoRenew(null, true), { ok: false, value: null });
});
