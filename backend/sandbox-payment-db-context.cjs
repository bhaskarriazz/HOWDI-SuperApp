'use strict';

const crypto = require('node:crypto');

const ACTOR_PREFIX = 'howdi-payment-sandbox-actor-v1';
const WEBHOOK_PREFIX = 'howdi-payment-sandbox-webhook-v1';
const MAX_CONTEXT_AGE_SECONDS = 60;
const SECRET_ENV = 'HOWDI_SANDBOX_DB_ACTOR_HMAC_SECRET';
const KEY_ID_ENV = 'HOWDI_SANDBOX_DB_ACTOR_KEY_ID';
const FATAL_CONNECTION_CODES = new Set([
  'ECONNRESET', 'EPIPE', 'ETIMEDOUT', 'ECONNREFUSED', 'ENOTCONN', 'EHOSTUNREACH',
  'EHOSTDOWN', 'ERR_STREAM_DESTROYED', 'ERR_SOCKET_CLOSED',
  '57P01', '57P02', '57P03', '57P04',
]);
const FATAL_PROTOCOL_MESSAGE = /^(?:connection terminated unexpectedly|connection terminated due to connection timeout|invalid message length\b|unexpected message type\b|protocol violation\b)/i;
const fail = (status, code, message) => Object.assign(new Error(message), { status, code });

function isFatalDatabaseError(error) {
  const code = typeof error?.code === 'string' ? error.code : '';
  const message = typeof error?.message === 'string' ? error.message.trim() : '';
  return code.startsWith('08') || FATAL_CONNECTION_CODES.has(code) || FATAL_PROTOCOL_MESSAGE.test(message);
}

function trackClient(client) {
  let connectionError = null;
  let released = false;
  const onError = error => { connectionError ||= error || new Error('PostgreSQL client emitted an error.'); };
  if (typeof client.on === 'function') client.on('error', onError);
  return {
    get connectionError() { return connectionError; },
    release(error = null) {
      if (released) return;
      released = true;
      if (typeof client.removeListener === 'function') client.removeListener('error', onError);
      const discardError = error || connectionError;
      client.release(discardError && (connectionError || isFatalDatabaseError(discardError)) ? discardError : undefined);
    },
  };
}

async function rollbackAndGetDiscardError(client, tracked, originalError) {
  try {
    await client.query('ROLLBACK');
  } catch (rollbackError) {
    // A failed rollback leaves transaction/protocol state unknown; never pool it.
    return rollbackError;
  }
  if (tracked.connectionError) return tracked.connectionError;
  return isFatalDatabaseError(originalError) ? originalError : null;
}

function secretBytes(env = process.env) {
  const value = env[SECRET_ENV];
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/i.test(value)) {
    throw fail(503, 'DB_ACTOR_CONTEXT_UNAVAILABLE', 'Sandbox database actor context is not configured.');
  }
  return Buffer.from(value, 'hex');
}

function keyId(env = process.env) {
  const value = env[KEY_ID_ENV] || 'sandbox-v1';
  if (typeof value !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,63}$/.test(value)) {
    throw fail(503, 'DB_ACTOR_CONTEXT_UNAVAILABLE', 'Sandbox database actor context is not configured.');
  }
  return value;
}

function signActorContext(userId, env = process.env, nowMs = Date.now(), nonce = crypto.randomUUID()) {
  const uid = Number(userId);
  if (!Number.isSafeInteger(uid) || uid <= 0) throw fail(401, 'SIGN_IN_REQUIRED', 'A verified account is required.');
  if (!/^[0-9a-f-]{36}$/i.test(nonce)) throw fail(500, 'DB_ACTOR_CONTEXT_INVALID', 'Sandbox actor context could not be created.');
  const issuedAt = String(Math.floor(nowMs / 1000));
  const id = keyId(env);
  const canonical = `${ACTOR_PREFIX}\n${id}\n${uid}\n${issuedAt}\n${nonce.toLowerCase()}`;
  const signature = crypto.createHmac('sha256', secretBytes(env)).update(canonical, 'utf8').digest('hex');
  return { keyId: id, userId: String(uid), issuedAt, nonce: nonce.toLowerCase(), signature };
}

function signWebhookContext(provider, providerOrderId, env = process.env, nowMs = Date.now(), nonce = crypto.randomUUID()) {
  if (!['razorpay_test', 'cashfree_sandbox'].includes(provider) || typeof providerOrderId !== 'string' ||
      providerOrderId.length < 3 || providerOrderId.length > 100 || /[\u0000-\u001f\u007f]/.test(providerOrderId)) {
    throw fail(400, 'WEBHOOK_CONTEXT_INVALID', 'Provider order context is invalid.');
  }
  if (!/^[0-9a-f-]{36}$/i.test(nonce)) throw fail(500, 'DB_ACTOR_CONTEXT_INVALID', 'Sandbox webhook context could not be created.');
  const issuedAt = String(Math.floor(nowMs / 1000));
  const id = keyId(env);
  const canonical = `${WEBHOOK_PREFIX}\n${id}\n${provider}\n${providerOrderId}\n${issuedAt}\n${nonce.toLowerCase()}`;
  const signature = crypto.createHmac('sha256', secretBytes(env)).update(canonical, 'utf8').digest('hex');
  return { keyId: id, provider, providerOrderId, issuedAt, nonce: nonce.toLowerCase(), signature };
}

async function beginActorTransaction(client, userId, env = process.env) {
  const context = signActorContext(userId, env);
  await client.query('BEGIN');
  await client.query(`SELECT
    set_config('howdi.payment_actor_key_id',$1,true),
    set_config('howdi.payment_actor_user_id',$2,true),
    set_config('howdi.payment_actor_issued_at',$3,true),
    set_config('howdi.payment_actor_nonce',$4,true),
    set_config('howdi.payment_actor_signature',$5,true)`,
  [context.keyId, context.userId, context.issuedAt, context.nonce, context.signature]);
  const authorized = await client.query('SELECT public.howdi_sandbox_payment_authorize_actor_context() AS authorized');
  if (authorized.rows[0]?.authorized !== true) {
    throw fail(503, 'DB_ACTOR_CONTEXT_REJECTED', 'Sandbox database actor context was rejected.');
  }
  return context;
}

async function beginWebhookTransaction(client, provider, providerOrderId, env = process.env) {
  const context = signWebhookContext(provider, providerOrderId, env);
  await client.query('BEGIN');
  await client.query(`SELECT
    set_config('howdi.payment_webhook_key_id',$1,true),
    set_config('howdi.payment_webhook_provider',$2,true),
    set_config('howdi.payment_webhook_order_id',$3,true),
    set_config('howdi.payment_webhook_issued_at',$4,true),
    set_config('howdi.payment_webhook_nonce',$5,true),
    set_config('howdi.payment_webhook_signature',$6,true)`,
  [context.keyId, context.provider, context.providerOrderId, context.issuedAt, context.nonce, context.signature]);
  const authorized = await client.query('SELECT public.howdi_sandbox_payment_authorize_webhook_context() AS authorized');
  if (authorized.rows[0]?.authorized !== true) {
    throw fail(503, 'DB_WEBHOOK_CONTEXT_REJECTED', 'Sandbox database webhook context was rejected.');
  }
  return context;
}

async function withTransaction(pool, begin, fn) {
  const client = await pool.connect();
  const tracked = trackClient(client);
  let discardError = null;
  try {
    await begin(client);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    discardError = await rollbackAndGetDiscardError(client, tracked, error);
    throw error;
  } finally {
    tracked.release(discardError);
  }
}

function withActorTransaction(pool, userId, env, fn) {
  return withTransaction(pool, client => beginActorTransaction(client, userId, env), fn);
}

function withWebhookTransaction(pool, provider, providerOrderId, env, fn) {
  return withTransaction(pool, client => beginWebhookTransaction(client, provider, providerOrderId, env), fn);
}

function actorContextConfigured(env = process.env) {
  return typeof env[SECRET_ENV] === 'string' && /^[a-f0-9]{64}$/i.test(env[SECRET_ENV]) &&
    /^[a-z0-9][a-z0-9._-]{0,63}$/.test(env[KEY_ID_ENV] || 'sandbox-v1');
}

module.exports = {
  ACTOR_PREFIX, WEBHOOK_PREFIX, MAX_CONTEXT_AGE_SECONDS, SECRET_ENV, KEY_ID_ENV,
  isFatalDatabaseError, trackClient, rollbackAndGetDiscardError,
  actorContextConfigured, signActorContext, signWebhookContext,
  beginActorTransaction, beginWebhookTransaction, withActorTransaction, withWebhookTransaction,
};
