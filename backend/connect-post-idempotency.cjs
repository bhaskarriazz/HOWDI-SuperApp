'use strict';

const crypto = require('crypto');

const KEY_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

class PostOperationError extends Error {
  constructor(code, message, status = 409) {
    super(message);
    this.name = 'PostOperationError';
    this.code = code;
    this.status = status;
  }
}

function normalizeOperationKey(raw) {
  if (raw == null || String(raw).trim() === '') return null;
  const key = String(raw).trim();
  if (!KEY_RE.test(key)) throw new PostOperationError('INVALID_OPERATION_ID', 'Invalid post operation identity.', 400);
  return key;
}

function canonicalize(value, root = false) {
  if (Array.isArray(value)) return value.map((item) => canonicalize(item, false));
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) {
      if (root && ['user_id', 'userId', 'client_operation_id', 'clientOperationId'].includes(key)) continue;
      out[key] = canonicalize(value[key], false);
    }
    return out;
  }
  return value;
}

function payloadFingerprint(body) {
  return crypto.createHash('sha256').update(JSON.stringify(canonicalize(body, true))).digest('hex');
}

async function lookupPostOperation(queryable, userId, operationId, fingerprint, { forUpdate = false } = {}) {
  const suffix = forUpdate ? ' FOR UPDATE' : '';
  const row = (await queryable.query(`
    SELECT payload_sha256, result_post_id, completed_at
    FROM howdi_connect_post_operations
    WHERE user_id=$1 AND client_operation_id=$2${suffix}
  `, [userId, operationId])).rows[0];
  if (!row) return null;
  if (row.payload_sha256 !== fingerprint) {
    throw new PostOperationError('IDEMPOTENCY_KEY_COLLISION', 'This post operation identity was already used for different content.');
  }
  if (!row.result_post_id || !row.completed_at) {
    throw new PostOperationError('POST_OUTCOME_UNRESOLVED', 'This post operation is still being reconciled. Do not submit it again.');
  }
  return { replayed: true, postId: String(row.result_post_id) };
}

async function claimPostOperation(client, userId, operationId, fingerprint) {
  const inserted = await client.query(`
    INSERT INTO howdi_connect_post_operations(user_id,client_operation_id,payload_sha256)
    VALUES($1,$2,$3)
    ON CONFLICT(user_id,client_operation_id) DO NOTHING
    RETURNING client_operation_id
  `, [userId, operationId, fingerprint]);
  if (inserted.rowCount === 1) return { claimed: true, replayed: false };
  const prior = await lookupPostOperation(client, userId, operationId, fingerprint, { forUpdate: true });
  if (!prior) throw new PostOperationError('POST_OPERATION_RETRY', 'Post operation state could not be read safely.');
  return { claimed: false, ...prior };
}

async function completePostOperation(client, userId, operationId, fingerprint, postId) {
  try {
    await client.query(`SELECT public.howdi_connect_complete_post_operation($1,$2,$3,$4)`, [userId, operationId, fingerprint, postId]);
  } catch {
    throw new PostOperationError('POST_OPERATION_FINALIZATION_FAILED', 'Post operation could not be finalized safely.');
  }
}

module.exports = {
  PostOperationError,
  normalizeOperationKey,
  payloadFingerprint,
  lookupPostOperation,
  claimPostOperation,
  completePostOperation,
};
