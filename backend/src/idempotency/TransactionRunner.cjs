'use strict';

const {
  ActionRegistry,
  DomainActionError,
  SIDE_EFFECT_POLICIES,
} = require('./ActionRegistry.cjs');
const {
  validateEnvelopeHeaders,
  canonicalizeJsonStrict,
  computePayloadHash,
} = require('./CanonicalHasher.cjs');

async function safeRollback(client) {
  try { await client.query('ROLLBACK'); } catch (_) {}
}

async function withIdempotencyTransaction(pool, userId, envelope, handler) {
  const { clientOpId, idempotencyKey, actionType } = validateEnvelopeHeaders(
    envelope.clientOpId,
    envelope.idempotencyKey,
    envelope.actionType
  );

  const policy = ActionRegistry.get(actionType);
  if (!policy || policy.sideEffectPolicy === SIDE_EFFECT_POLICIES.NOT_OFFLINE_QUEUEABLE) {
    throw new DomainActionError(400, 'UNSUPPORTED_OFFLINE_ACTION', `Action ${actionType} is not offline-queueable`);
  }

  if (!Number.isInteger(envelope.rawPayloadBytes) || envelope.rawPayloadBytes < 0) {
    throw new DomainActionError(400, 'INVALID_PAYLOAD_SIZE', 'rawPayloadBytes must be a non-negative integer');
  }
  if (envelope.rawPayloadBytes > policy.maxPayloadBytes) {
    throw new DomainActionError(413, 'PAYLOAD_TOO_LARGE', `Payload exceeds maximum boundary of ${policy.maxPayloadBytes} bytes`);
  }

  const canonicalPayload = policy.canonicalizePayload(envelope.rawPayload);
  const canonicalJson = canonicalizeJsonStrict(canonicalPayload);
  const requestHash = computePayloadHash(actionType, canonicalJson);

  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL lock_timeout = '2500ms'");
    await client.query("SET LOCAL statement_timeout = '5000ms'");

    const insertRes = await client.query(
      `INSERT INTO core_idempotency_records (
        user_id, client_op_id, idempotency_key, action_type, request_hash, status, expires_at
      ) VALUES ($1, $2, $3, $4, $5, 'PROCESSING', NOW() + ($6 || ' hours')::INTERVAL)
      ON CONFLICT DO NOTHING
      RETURNING status, request_hash`,
      [userId, clientOpId, idempotencyKey, actionType, requestHash, String(policy.ttlHours)]
    );

    if (insertRes.rowCount === 0) {
      const inspectRes = await client.query(
        `SELECT client_op_id::text, idempotency_key, request_hash, status,
                response_status_code, response_body, response_ref_id, error_code
         FROM core_idempotency_records
         WHERE user_id = $1
           AND (client_op_id = $2::uuid OR (action_type = $3 AND idempotency_key = $4))
         FOR SHARE`,
        [userId, clientOpId, actionType, idempotencyKey]
      );

      if (inspectRes.rows.length === 0) {
        throw new DomainActionError(500, 'INTERNAL_IDEMPOTENCY_INCONSISTENCY', 'Conflict occurred but row unobservable');
      }
      if (inspectRes.rows.length > 1) {
        throw new DomainActionError(409, 'IDEMPOTENCY_IDENTITY_CONFLICT', 'Dual-uniqueness space collision across multiple records');
      }

      const existing = inspectRes.rows[0];

      if (existing.client_op_id !== clientOpId && existing.idempotency_key === idempotencyKey) {
        throw new DomainActionError(409, 'IDEMPOTENCY_KEY_COLLISION', 'Transport idempotency key consumed by another operation');
      }

      if (existing.request_hash !== requestHash) {
        throw new DomainActionError(409, 'IDEMPOTENCY_KEY_REUSED', 'Payload does not match original canonical hash');
      }

      if (existing.status === 'COMPLETED') {
        let finalBody = existing.response_body;
        if (finalBody == null && existing.response_ref_id) {
          if (typeof policy.rehydrateResponseReference !== 'function') {
            throw new Error(`Cannot rehydrate reference ${existing.response_ref_id}: missing hook`);
          }
          finalBody = await policy.rehydrateResponseReference(client, existing.response_ref_id, userId);
        }
        await client.query('COMMIT');
        return {
          isReplay: true,
          replayed: true,
          statusCode: Number(existing.response_status_code),
          body: finalBody,
        };
      }

      if (existing.status === 'FAILED') {
        const errPayload = existing.response_body || {};
        await client.query('COMMIT');
        throw new DomainActionError(
          Number(existing.response_status_code),
          existing.error_code,
          errPayload.message || 'Previous deterministic failure recorded',
          errPayload.details
        );
      }

      throw new DomainActionError(503, 'IDEMPOTENCY_STATE_INCONSISTENT', 'Committed PROCESSING reservation detected; retry required');
    }

    let outboxOrdinal = 0;
    const outbox = {
      append: async (eventType, eventPayload) => {
        if (policy.sideEffectPolicy === SIDE_EFFECT_POLICIES.DATABASE_ONLY) {
          throw new DomainActionError(500, 'POLICY_VIOLATION', `Action ${actionType} is DATABASE_ONLY; outbox append forbidden`);
        }
        if (typeof eventType !== 'string' || !eventType || eventType.length > 64) {
          throw new DomainActionError(500, 'INVALID_OUTBOX_EVENT', 'Invalid outbox event type');
        }
        outboxOrdinal += 1;
        const deterministicKey = `${clientOpId}:${eventType}:${outboxOrdinal}`;
        await client.query(
          `INSERT INTO core_outbox_events (user_id, event_key, event_type, payload)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (user_id, event_key) DO NOTHING`,
          [userId, deterministicKey, eventType, eventPayload]
        );
      },
    };

    await client.query('SAVEPOINT domain_mutation_attempt');

    let domainOutput;
    try {
      domainOutput = await handler({
        tx: client,
        userId,
        payload: canonicalPayload,
        clientOpId,
        outbox,
      });

      if (!domainOutput || domainOutput.statusCode < 200 || domainOutput.statusCode > 299) {
        throw new Error(`Handler returned non-2xx status (${domainOutput && domainOutput.statusCode}). Handlers must throw DomainActionError.`);
      }

      await client.query('RELEASE SAVEPOINT domain_mutation_attempt');
    } catch (err) {
      if (err instanceof DomainActionError && policy.cacheableFailureCodes.includes(err.code)) {
        await client.query('ROLLBACK TO SAVEPOINT domain_mutation_attempt');

        const failurePayload = err.toResponsePayload();
        const failureJson = canonicalizeJsonStrict(failurePayload);
        if (Buffer.byteLength(failureJson, 'utf8') > policy.maxResponseBytes) {
          await safeRollback(client);
          throw new Error(`Failure payload exceeds response ceiling for ${actionType}`);
        }

        await client.query(
          `UPDATE core_idempotency_records
           SET status = 'FAILED',
               response_status_code = $1,
               error_code = $2,
               response_body = $3,
               updated_at = NOW()
           WHERE user_id = $4 AND client_op_id = $5::uuid`,
          [err.statusCode, err.code, failurePayload, userId, clientOpId]
        );

        await client.query('COMMIT');
      } else {
        await safeRollback(client);
      }
      throw err;
    }

    const serializedData = canonicalizeJsonStrict(domainOutput.data);
    const byteLength = Buffer.byteLength(serializedData, 'utf8');

    let responseBodyToStore = domainOutput.data;
    let responseRefId = null;

    if (byteLength > policy.maxResponseBytes) {
      if (typeof policy.extractResponseReference !== 'function') {
        throw new Error(`Output (${byteLength}b) exceeds ceiling without extractResponseReference defined`);
      }
      responseBodyToStore = null;
      responseRefId = policy.extractResponseReference(domainOutput.data);
      if (typeof responseRefId !== 'string' || !responseRefId || responseRefId.length > 128) {
        throw new Error('extractResponseReference must return a non-empty string <= 128 characters');
      }
      if (typeof policy.rehydrateResponseReference !== 'function') {
        throw new Error('Oversized replay response requires rehydrateResponseReference');
      }
    }

    await client.query(
      `UPDATE core_idempotency_records
       SET status = 'COMPLETED',
           response_status_code = $1,
           response_body = $2,
           response_ref_id = $3,
           updated_at = NOW()
       WHERE user_id = $4 AND client_op_id = $5::uuid`,
      [domainOutput.statusCode, responseBodyToStore, responseRefId, userId, clientOpId]
    );

    await client.query('COMMIT');

    return {
      isReplay: false,
      replayed: false,
      statusCode: domainOutput.statusCode,
      body: domainOutput.data,
    };
  } catch (err) {
    await safeRollback(client);

    if (err && err.code === '55P03') {
      throw new DomainActionError(429, 'LOCK_TIMEOUT', 'Resource lock wait timed out; retry shortly.');
    }
    if (err && err.code === '57014') {
      throw new DomainActionError(504, 'STATEMENT_TIMEOUT', 'Execution ceiling reached; retry later.');
    }
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  withIdempotencyTransaction,
};
