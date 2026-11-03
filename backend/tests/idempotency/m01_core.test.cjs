'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');

const {
  SIDE_EFFECT_POLICIES,
  DomainActionError,
  registerActionPolicy,
  clearActionPoliciesForTests,
} = require('../../src/idempotency/ActionRegistry.cjs');
const {
  canonicalizeJsonStrict,
  computePayloadHash,
} = require('../../src/idempotency/CanonicalHasher.cjs');
const {
  withIdempotencyTransaction,
} = require('../../src/idempotency/TransactionRunner.cjs');

const connectionString = process.env.M01_PG_URL;
if (!connectionString) {
  throw new Error('M01_PG_URL is required and must point to a disposable HOWDI PostgreSQL database.');
}
const pool = new Pool({ connectionString });

const ACTION = 'M01_TEST_ACTION';
const OUTBOX_ACTION = 'M01_TEST_OUTBOX';
const DB_ONLY_ACTION = 'M01_TEST_DB_ONLY';
const FAIL_ACTION = 'M01_TEST_FAILURE';

function uuid() {
  return crypto.randomUUID();
}

function idemKey(prefix='idem') {
  return `${prefix}-${crypto.randomBytes(12).toString('hex')}`;
}

function envelope(actionType, payload, overrides={}) {
  return {
    clientOpId: overrides.clientOpId || uuid(),
    idempotencyKey: overrides.idempotencyKey || idemKey(),
    actionType,
    rawPayload: payload,
    rawPayloadBytes: Buffer.byteLength(JSON.stringify(payload), 'utf8'),
  };
}

async function mkUser(label) {
  const tag = crypto.randomBytes(6).toString('hex');
  const hid = `M01-${label}-${tag}`;
  const row = (await pool.query(
    `INSERT INTO users(full_name,email,phone,password_hash,howdi_id,master_id)
     VALUES($1,$2,$3,'x',$4,$5)
     RETURNING id`,
    [
      `M01 ${label}`,
      `m01-${label}-${tag}@example.test`,
      '9' + String(Math.floor(Math.random()*1e9)).padStart(9,'0'),
      hid,
      `MST-${hid}`,
    ]
  )).rows[0];
  return BigInt(row.id);
}

async function resetCore() {
  await pool.query('DELETE FROM core_outbox_events');
  await pool.query('DELETE FROM core_idempotency_records');
  await pool.query('DELETE FROM howdi_m01_test_domain');
}

test.before(async () => {
  await pool.query('DROP TABLE IF EXISTS core_outbox_events CASCADE');
  await pool.query('DROP TABLE IF EXISTS core_idempotency_records CASCADE');
  await pool.query('DROP TYPE IF EXISTS idempotency_status CASCADE');

  const migration = fs.readFileSync(
    path.join(__dirname, '../../migrations/001_core_offline_idempotency.sql'),
    'utf8'
  );
  await pool.query(migration);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS howdi_m01_test_domain (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL REFERENCES users(id),
      op_key TEXT NOT NULL,
      value TEXT NOT NULL,
      UNIQUE(user_id, op_key)
    )
  `);
});

test.beforeEach(async () => {
  clearActionPoliciesForTests();
  await resetCore();
});

test.after(async () => {
  await pool.end();
});

test('M0.1-C/1 concurrent replay arbitration: one row, one handler, one domain mutation, matching results', async () => {
  const userId = await mkUser('concurrent');
  let handlerCalls = 0;

  registerActionPolicy({
    actionType: ACTION,
    sideEffectPolicy: SIDE_EFFECT_POLICIES.DATABASE_ONLY,
    ttlHours: 72,
    maxPayloadBytes: 8192,
    maxResponseBytes: 8192,
    cacheableFailureCodes: [],
    canonicalizePayload: (raw) => raw,
  });

  const env = envelope(ACTION, { value: 'alpha' });

  const handler = async ({ tx, userId: uid, payload, clientOpId }) => {
    handlerCalls += 1;
    await tx.query(
      `INSERT INTO howdi_m01_test_domain(user_id,op_key,value)
       VALUES($1,$2,$3)`,
      [uid, clientOpId, payload.value]
    );
    return { statusCode: 200, data: { ok: true, value: payload.value } };
  };

  const results = await Promise.all(
    Array.from({ length: 5 }, () => withIdempotencyTransaction(pool, userId, env, handler))
  );

  assert.equal(handlerCalls, 1);
  assert.equal(
    Number((await pool.query(
      'SELECT COUNT(*)::int n FROM core_idempotency_records WHERE user_id=$1 AND client_op_id=$2::uuid',
      [userId, env.clientOpId]
    )).rows[0].n),
    1
  );
  assert.equal(
    Number((await pool.query(
      'SELECT COUNT(*)::int n FROM howdi_m01_test_domain WHERE user_id=$1 AND op_key=$2',
      [userId, env.clientOpId]
    )).rows[0].n),
    1
  );
  assert.deepEqual(results.map((r) => r.statusCode), [200,200,200,200,200]);
  for (const r of results) assert.deepEqual(r.body, { ok: true, value: 'alpha' });
  assert.equal(results.filter((r) => r.replayed).length, 4);
});

test('M0.1-C/2A outbox isolation: same client operation UUID across two users produces two independent events', async () => {
  const userA = await mkUser('outbox-a');
  const userB = await mkUser('outbox-b');
  const sharedClientOpId = uuid();

  registerActionPolicy({
    actionType: OUTBOX_ACTION,
    sideEffectPolicy: SIDE_EFFECT_POLICIES.TRANSACTIONAL_OUTBOX,
    ttlHours: 72,
    maxPayloadBytes: 8192,
    maxResponseBytes: 8192,
    cacheableFailureCodes: [],
    canonicalizePayload: (raw) => raw,
  });

  const handler = async ({ outbox }) => {
    await outbox.append('M01_EVENT', { ok: true });
    return { statusCode: 200, data: { ok: true } };
  };

  await withIdempotencyTransaction(
    pool,
    userA,
    envelope(OUTBOX_ACTION, { x: 1 }, { clientOpId: sharedClientOpId, idempotencyKey: 'same-key-12345678' }),
    handler
  );
  await withIdempotencyTransaction(
    pool,
    userB,
    envelope(OUTBOX_ACTION, { x: 1 }, { clientOpId: sharedClientOpId, idempotencyKey: 'same-key-12345678' }),
    handler
  );

  const rows = (await pool.query(
    'SELECT user_id,event_key FROM core_outbox_events WHERE event_type=$1 ORDER BY user_id',
    ['M01_EVENT']
  )).rows;
  assert.equal(rows.length, 2);
  assert.notEqual(String(rows[0].user_id), String(rows[1].user_id));
  assert.equal(rows[0].event_key, rows[1].event_key);
});

test('M0.1-C/2B DATABASE_ONLY action cannot append outbox work', async () => {
  const userId = await mkUser('db-only');

  registerActionPolicy({
    actionType: DB_ONLY_ACTION,
    sideEffectPolicy: SIDE_EFFECT_POLICIES.DATABASE_ONLY,
    ttlHours: 72,
    maxPayloadBytes: 8192,
    maxResponseBytes: 8192,
    cacheableFailureCodes: [],
    canonicalizePayload: (raw) => raw,
  });

  await assert.rejects(
    () => withIdempotencyTransaction(
      pool,
      userId,
      envelope(DB_ONLY_ACTION, { x: 1 }),
      async ({ outbox }) => {
        await outbox.append('FORBIDDEN', { x: 1 });
        return { statusCode: 200, data: { ok: true } };
      }
    ),
    (err) => err instanceof DomainActionError && err.statusCode === 500 && err.code === 'POLICY_VIOLATION'
  );

  assert.equal(Number((await pool.query('SELECT COUNT(*)::int n FROM core_outbox_events')).rows[0].n), 0);
});

test('M0.1-C/3 SAVEPOINT failure isolation preserves FAILED proof and identical replay without handler rerun', async () => {
  const userId = await mkUser('savepoint');
  let handlerCalls = 0;

  registerActionPolicy({
    actionType: FAIL_ACTION,
    sideEffectPolicy: SIDE_EFFECT_POLICIES.DATABASE_ONLY,
    ttlHours: 72,
    maxPayloadBytes: 8192,
    maxResponseBytes: 8192,
    cacheableFailureCodes: ['M01_REJECTED'],
    canonicalizePayload: (raw) => raw,
  });

  const env = envelope(FAIL_ACTION, { value: 'reject-me' });
  const handler = async ({ tx, userId: uid, clientOpId }) => {
    handlerCalls += 1;
    await tx.query(
      'INSERT INTO howdi_m01_test_domain(user_id,op_key,value) VALUES($1,$2,$3)',
      [uid, clientOpId, 'must-rollback']
    );
    throw new DomainActionError(409, 'M01_REJECTED', 'Deterministic rejection', { reason: 'test' });
  };

  let first;
  try {
    await withIdempotencyTransaction(pool, userId, env, handler);
    assert.fail('Expected deterministic rejection');
  } catch (err) {
    first = err;
  }

  assert.equal(handlerCalls, 1);
  assert.equal(Number((await pool.query('SELECT COUNT(*)::int n FROM howdi_m01_test_domain')).rows[0].n), 0);
  const record = (await pool.query(
    'SELECT status,error_code,response_status_code,response_body FROM core_idempotency_records WHERE user_id=$1 AND client_op_id=$2::uuid',
    [userId, env.clientOpId]
  )).rows[0];
  assert.equal(record.status, 'FAILED');
  assert.equal(record.error_code, 'M01_REJECTED');
  assert.equal(Number(record.response_status_code), 409);

  let replay;
  try {
    await withIdempotencyTransaction(pool, userId, env, handler);
    assert.fail('Expected replayed deterministic rejection');
  } catch (err) {
    replay = err;
  }

  assert.equal(handlerCalls, 1);
  assert.equal(replay.statusCode, first.statusCode);
  assert.equal(replay.code, first.code);
  assert.equal(replay.message, first.message);
  assert.deepEqual(replay.details, first.details);
});

test('M0.1-C/4 transient handler failure rolls back domain and idempotency reservation', async () => {
  const userId = await mkUser('transient');

  registerActionPolicy({
    actionType: ACTION,
    sideEffectPolicy: SIDE_EFFECT_POLICIES.DATABASE_ONLY,
    ttlHours: 72,
    maxPayloadBytes: 8192,
    maxResponseBytes: 8192,
    cacheableFailureCodes: [],
    canonicalizePayload: (raw) => raw,
  });

  const env = envelope(ACTION, { value: 'boom' });

  await assert.rejects(
    () => withIdempotencyTransaction(pool, userId, env, async ({ tx, userId: uid, clientOpId }) => {
      await tx.query(
        'INSERT INTO howdi_m01_test_domain(user_id,op_key,value) VALUES($1,$2,$3)',
        [uid, clientOpId, 'must-rollback']
      );
      throw new Error('simulated transient failure');
    }),
    /simulated transient failure/
  );

  assert.equal(Number((await pool.query('SELECT COUNT(*)::int n FROM howdi_m01_test_domain')).rows[0].n), 0);
  assert.equal(
    Number((await pool.query(
      'SELECT COUNT(*)::int n FROM core_idempotency_records WHERE user_id=$1 AND client_op_id=$2::uuid',
      [userId, env.clientOpId]
    )).rows[0].n),
    0
  );
});

test('M0.1-C/5 dual-identity and payload-integrity conflicts are deterministic', async () => {
  const userId = await mkUser('integrity');

  registerActionPolicy({
    actionType: ACTION,
    sideEffectPolicy: SIDE_EFFECT_POLICIES.DATABASE_ONLY,
    ttlHours: 72,
    maxPayloadBytes: 8192,
    maxResponseBytes: 8192,
    cacheableFailureCodes: [],
    canonicalizePayload: (raw) => raw,
  });

  const first = envelope(ACTION, { value: 'A' });
  const handler = async () => ({ statusCode: 200, data: { ok: true } });
  await withIdempotencyTransaction(pool, userId, first, handler);

  await assert.rejects(
    () => withIdempotencyTransaction(
      pool,
      userId,
      envelope(ACTION, { value: 'B' }, { clientOpId: first.clientOpId, idempotencyKey: first.idempotencyKey }),
      handler
    ),
    (err) => err instanceof DomainActionError && err.statusCode === 409 && err.code === 'IDEMPOTENCY_KEY_REUSED'
  );

  await assert.rejects(
    () => withIdempotencyTransaction(
      pool,
      userId,
      envelope(ACTION, { value: 'A' }, { idempotencyKey: first.idempotencyKey }),
      handler
    ),
    (err) => err instanceof DomainActionError && err.statusCode === 409 && err.code === 'IDEMPOTENCY_KEY_COLLISION'
  );
});

test('M0.1-C/6 HOWDI Canonical JSON v1 golden vectors are deterministic and reject illegal values', () => {
  const a1 = canonicalizeJsonStrict({ b: 2, a: 1 });
  const a2 = canonicalizeJsonStrict({ a: 1, b: 2 });
  assert.equal(a1, a2);
  assert.equal(computePayloadHash('VECTOR', a1), computePayloadHash('VECTOR', a2));

  const b1 = canonicalizeJsonStrict({ val: -0 });
  const b2 = canonicalizeJsonStrict({ val: 0 });
  assert.equal(b1, b2);
  assert.equal(computePayloadHash('VECTOR', b1), computePayloadHash('VECTOR', b2));

  assert.throws(
    () => canonicalizeJsonStrict({ bad: undefined }),
    (err) => err instanceof DomainActionError && err.code === 'INVALID_PAYLOAD_JSON'
  );
  assert.throws(
    () => canonicalizeJsonStrict([NaN]),
    (err) => err instanceof DomainActionError && err.code === 'INVALID_PAYLOAD_JSON'
  );
});
