'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const {
  actorContextConfigured, isFatalDatabaseError, signActorContext, signWebhookContext,
  withActorTransaction, withWebhookTransaction,
} = require('../sandbox-payment-db-context.cjs');

const ENV = { HOWDI_SANDBOX_DB_ACTOR_HMAC_SECRET: 'a'.repeat(64) };

test('actor context is signed and account-bound without exposing the signing key', () => {
  const first = signActorContext(17, ENV, 1_800_000_000_000, '11111111-1111-4111-8111-111111111111');
  const other = signActorContext(18, ENV, 1_800_000_000_000, '11111111-1111-4111-8111-111111111111');
  assert.equal(first.userId, '17');
  assert.equal(first.signature.length, 64);
  assert.notEqual(first.signature, other.signature);
  assert.equal(JSON.stringify(first).includes(ENV.HOWDI_SANDBOX_DB_ACTOR_HMAC_SECRET), false);
  assert.equal(actorContextConfigured(ENV), true);
  assert.equal(actorContextConfigured({}), false);
  assert.throws(() => signActorContext(0, ENV), { code: 'SIGN_IN_REQUIRED' });
  assert.throws(() => signActorContext(17, { HOWDI_SANDBOX_DB_ACTOR_HMAC_SECRET: 'short' }),
    { code: 'DB_ACTOR_CONTEXT_UNAVAILABLE' });
});

test('webhook context signature is bound to provider and exact provider order', () => {
  const a = signWebhookContext('cashfree_sandbox', 'cf-order-a', ENV, 1_800_000_000_000,
    '22222222-2222-4222-8222-222222222222');
  const b = signWebhookContext('cashfree_sandbox', 'cf-order-b', ENV, 1_800_000_000_000,
    '22222222-2222-4222-8222-222222222222');
  const c = signWebhookContext('razorpay_test', 'cf-order-a', ENV, 1_800_000_000_000,
    '22222222-2222-4222-8222-222222222222');
  assert.notEqual(a.signature, b.signature);
  assert.notEqual(a.signature, c.signature);
  assert.throws(() => signWebhookContext('unknown', 'cf-order-a', ENV),
    { code: 'WEBHOOK_CONTEXT_INVALID' });
});

test('actor and webhook DB scopes use transaction-local set_config and always close transactions', async () => {
  const calls = [];
  const client = {
    async query(sql, values) {
      calls.push({ sql, values });
      if (sql.includes('howdi_sandbox_payment_authorize_')) return { rows: [{ authorized: true }] };
      return { rows: [{ ok: true }] };
    },
    release() { calls.push({ sql: 'RELEASE' }); },
  };
  const pool = { async connect() { return client; } };
  await withActorTransaction(pool, 17, ENV, async db => db.query('SELECT owner rows'));
  await withWebhookTransaction(pool, 'cashfree_sandbox', 'cf-order-a', ENV,
    async db => db.query('SELECT one webhook order'));
  const configStatements = calls.filter(call => call.sql.includes('set_config('));
  assert.equal(configStatements.length, 2);
  assert.equal(configStatements.every(call => call.sql.includes(',true)')), true,
    'all scope GUC values must be transaction-local');
  assert.ok(calls.some(call => call.sql.includes('authorize_actor_context')));
  assert.ok(calls.some(call => call.sql.includes('authorize_webhook_context')));
  assert.equal(configStatements[0].values.includes('17'), true);
  assert.equal(configStatements[0].values.includes(ENV.HOWDI_SANDBOX_DB_ACTOR_HMAC_SECRET), false);
  assert.ok(calls.some(call => call.sql === 'BEGIN'));
  assert.equal(calls.filter(call => call.sql === 'COMMIT').length, 2);
  assert.equal(calls.filter(call => call.sql === 'ROLLBACK').length, 0);
  assert.equal(calls.filter(call => call.sql === 'RELEASE').length, 2);
});

test('failed actor transaction rolls back before releasing the connection', async () => {
  const calls = [];
  const client = {
    async query(sql) {
      calls.push(sql);
      if (sql.includes('howdi_sandbox_payment_authorize_')) return { rows: [{ authorized: true }] };
      if (sql === 'SELECT boom') throw new Error('synthetic db failure');
      return { rows: [] };
    },
    release() { calls.push('RELEASE'); },
  };
  const pool = { async connect() { return client; } };
  await assert.rejects(withActorTransaction(pool, 17, ENV, db => db.query('SELECT boom')),
    /synthetic db failure/);
  assert.deepEqual(calls.slice(-2), ['ROLLBACK', 'RELEASE']);
});

test('database rejection of actor context fails closed and rolls back before release', async () => {
  const calls = [];
  const client = {
    async query(sql) {
      calls.push(sql);
      if (sql.includes('authorize_actor_context')) return { rows: [{ authorized: false }] };
      return { rows: [] };
    },
    release() { calls.push('RELEASE'); },
  };
  const pool = { async connect() { return client; } };
  await assert.rejects(withActorTransaction(pool, 17, ENV, async () => 'should not run'),
    { code: 'DB_ACTOR_CONTEXT_REJECTED' });
  assert.deepEqual(calls.slice(-2), ['ROLLBACK', 'RELEASE']);
});

test('fatal PostgreSQL connection and protocol failures discard pooled clients', async () => {
  const connectionError = Object.assign(new Error('socket reset'), { code: 'ECONNRESET' });
  const protocolError = new Error('Connection terminated unexpectedly');
  assert.equal(isFatalDatabaseError(connectionError), true);
  assert.equal(isFatalDatabaseError(Object.assign(new Error('server rejected statement'), { code: '23505' })), false);
  assert.equal(isFatalDatabaseError(protocolError), true);

  const calls = [];
  class Client extends EventEmitter {
    async query(sql) {
      calls.push(sql);
      if (sql.includes('authorize_actor_context')) return { rows: [{ authorized: true }] };
      if (sql === 'SELECT socket failure') { this.emit('error', connectionError); throw connectionError; }
      return { rows: [] };
    }
    release(error) { calls.push({ releaseError: error }); }
  }
  const client = new Client();
  const pool = { async connect() { return client; } };
  await assert.rejects(withActorTransaction(pool, 17, ENV, db => db.query('SELECT socket failure')), connectionError);
  assert.equal(calls.at(-2), 'ROLLBACK');
  assert.equal(calls.at(-1).releaseError, connectionError);
});

test('protocol parser failure is passed to pg-pool release for disposal', async () => {
  const protocolError = new Error('invalid message length');
  const calls = [];
  const client = {
    async query(sql) {
      calls.push(sql);
      if (sql.includes('authorize_actor_context')) return { rows: [{ authorized: true }] };
      if (sql === 'SELECT protocol failure') throw protocolError;
      return { rows: [] };
    },
    release(error) { calls.push({ releaseError: error }); },
  };
  const pool = { async connect() { return client; } };
  await assert.rejects(withActorTransaction(pool, 17, ENV, db => db.query('SELECT protocol failure')), protocolError);
  assert.equal(calls.at(-1).releaseError, protocolError);
});

test('failed rollback discards the pooled connection even after a recoverable statement error', async () => {
  const statementError = Object.assign(new Error('constraint violation'), { code: '23514' });
  const rollbackError = Object.assign(new Error('connection lost during rollback'), { code: '08006' });
  const calls = [];
  const client = {
    async query(sql) {
      calls.push(sql);
      if (sql.includes('authorize_actor_context')) return { rows: [{ authorized: true }] };
      if (sql === 'SELECT statement failure') throw statementError;
      if (sql === 'ROLLBACK') throw rollbackError;
      return { rows: [] };
    },
    release(error) { calls.push({ releaseError: error }); },
  };
  const pool = { async connect() { return client; } };
  await assert.rejects(withActorTransaction(pool, 17, ENV, db => db.query('SELECT statement failure')), statementError);
  assert.equal(calls.at(-1).releaseError, rollbackError);
});
