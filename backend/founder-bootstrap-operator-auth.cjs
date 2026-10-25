'use strict';

const crypto = require('node:crypto');

const CREDENTIAL_TTL_MS = 5 * 60 * 1000;
const ACTIONS = new Set(['issue', 'redeem']);
const sha256 = (value) => crypto.createHash('sha256').update(String(value)).digest('hex');
const b64url = (value) => Buffer.from(value).toString('base64url');

function refuse(code) {
  const error = new Error('Bootstrap operator authorization was refused.');
  error.code = code;
  error.refusal = true;
  return error;
}

function authKey(env = process.env) {
  const raw = String(env.HOWDI_BOOTSTRAP_OPERATOR_AUTH_KEY || '').trim();
  if (!raw) throw refuse('OPERATOR_AUTH_NOT_CONFIGURED');
  let key;
  if (/^[0-9a-f]{64}$/i.test(raw)) key = Buffer.from(raw, 'hex');
  else { try { key = Buffer.from(raw, 'base64'); } catch { key = Buffer.alloc(0); } }
  if (key.length !== 32) throw refuse('OPERATOR_AUTH_NOT_CONFIGURED');
  return key;
}

function environmentHash(env = process.env, databaseUrl) {
  const label = String(env.HOWDI_BOOTSTRAP_ENVIRONMENT || '').trim();
  let url;
  try { url = new URL(databaseUrl); } catch { throw refuse('BOOTSTRAP_DB_NOT_LOCAL'); }
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!label || !host || !url.pathname || url.pathname === '/') throw refuse('BOOTSTRAP_ENVIRONMENT_REQUIRED');
  return sha256(JSON.stringify({
    label,
    nodeEnv: String(env.NODE_ENV || '').toLowerCase(),
    host,
    port: url.port || '5432',
    database: decodeURIComponent(url.pathname.slice(1)),
  }));
}

function signature(key, encodedPayload) {
  return crypto.createHmac('sha256', key).update(`howdi-founder-bootstrap-v1.${encodedPayload}`).digest();
}

function createCredential({ env = process.env, databaseUrl, operator, action, target = null, now = Date.now(), jti = crypto.randomBytes(32).toString('hex') }) {
  const op = String(operator || '').trim().slice(0, 70);
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{1,69}$/.test(op)) throw refuse('OPERATOR_REQUIRED');
  if (!ACTIONS.has(action)) throw refuse('OPERATOR_AUTH_INVALID');
  const key = authKey(env);
  const payload = {
    v: 1,
    action,
    operator: op,
    environment_hash: environmentHash(env, databaseUrl),
    target_hash: target == null ? null : sha256(String(target)),
    issued_at: now,
    expires_at: now + CREDENTIAL_TTL_MS,
    jti: String(jti),
  };
  const encoded = b64url(JSON.stringify(payload));
  const token = `hfb1.${encoded}.${signature(key, encoded).toString('base64url')}`;
  return { token, jti_hash: sha256(payload.jti), payload };
}

function verifyCredential(token, { env = process.env, databaseUrl, operator, action, target = null, now = Date.now() }) {
  try {
    const raw = String(token || '').trim();
    if (raw.length > 4096) throw refuse('OPERATOR_AUTH_INVALID');
    const parts = raw.split('.');
    if (parts.length !== 3 || parts[0] !== 'hfb1') throw refuse('OPERATOR_AUTH_INVALID');
    const key = authKey(env);
    const expected = signature(key, parts[1]);
    const supplied = Buffer.from(parts[2], 'base64url');
    if (expected.length !== supplied.length || !crypto.timingSafeEqual(expected, supplied)) throw refuse('OPERATOR_AUTH_INVALID');
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    if (payload.v !== 1 || payload.action !== action || payload.operator !== String(operator || '').trim().slice(0, 70)) throw refuse('OPERATOR_AUTH_INVALID');
    if (payload.environment_hash !== environmentHash(env, databaseUrl)) throw refuse('OPERATOR_AUTH_ENV_MISMATCH');
    const expectedTarget = target == null ? null : sha256(String(target));
    if (payload.target_hash !== expectedTarget) throw refuse('OPERATOR_AUTH_INVALID');
    if (!Number.isSafeInteger(payload.issued_at) || !Number.isSafeInteger(payload.expires_at) || payload.expires_at <= now || payload.issued_at > now + 30_000 || payload.expires_at - payload.issued_at > CREDENTIAL_TTL_MS) throw refuse('OPERATOR_AUTH_EXPIRED');
    if (!/^[0-9a-f]{64}$/.test(payload.jti || '')) throw refuse('OPERATOR_AUTH_INVALID');
    return { payload, jti_hash: sha256(payload.jti) };
  } catch (error) {
    if (error && error.refusal) throw error;
    throw refuse('OPERATOR_AUTH_INVALID');
  }
}

module.exports = { CREDENTIAL_TTL_MS, createCredential, verifyCredential, environmentHash, authKey };
