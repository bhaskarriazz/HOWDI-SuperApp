'use strict';

const crypto = require('node:crypto');
const SAFE_ACTIONS = new Set([
  'finance.pricing.read', 'finance.pricing.draft', 'finance.pricing.review', 'finance.pricing.approve',
  'finance.coupon.read', 'finance.coupon.create', 'finance.coupon.edit', 'finance.coupon.review', 'finance.coupon.approve', 'finance.coupon.pause',
]);

class FinancePersistenceError extends Error {
  constructor(code, status = 503) { super(code); this.name = 'FinancePersistenceError'; this.code = code; this.status = status; }
}
function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])]));
}
function digest(value) { return crypto.createHash('sha256').update(value).digest('hex'); }
function canonicalHash(value) { return digest(JSON.stringify(stable(value))); }
function validUuid(value) { return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value); }
function fatalConnection(error) {
  return Boolean(error && (String(error.code || '').startsWith('08') ||
    ['57P01', '57P02', '57P03', '57P04', '58030'].includes(error.code) ||
    /connection terminated|socket hang up|protocol violation|connection reset/i.test(String(error.message || ''))));
}
function storageError(error) {
  if (error instanceof FinancePersistenceError) return error;
  // Route/domain validation failures can occur after a row lock has been taken.
  // Preserve their bounded code/status after rolling the transaction back;
  // arbitrary PostgreSQL and runtime errors still map to sanitized 503s.
  const safeCode = typeof error?.code === 'string' && /^[A-Z][A-Z0-9_]{1,79}$/.test(error.code);
  if (safeCode && error.name === 'FinanceDomainError') return error;
  if (safeCode && error.name === 'FinanceRouteError' && Number.isInteger(error.status) && error.status >= 400 && error.status < 500) return error;
  if (['42P01', '3F000', '42883', '42501'].includes(error?.code)) return new FinancePersistenceError('FINANCE_STORAGE_NOT_READY', 503);
  if (['23505', '40001', '40P01', '55P03'].includes(error?.code)) return new FinancePersistenceError('FINANCE_WRITE_CONFLICT', 409);
  return new FinancePersistenceError('FINANCE_STORAGE_UNAVAILABLE', 503);
}
function requireActor(sessionId, action) {
  if (!validUuid(sessionId)) throw new FinancePersistenceError('ADMIN_SESSION_REQUIRED', 401);
  if (!SAFE_ACTIONS.has(action)) throw new FinancePersistenceError('FINANCE_ACTION_NOT_ALLOWED', 403);
}
function requireRef(ref) {
  if (typeof ref !== 'string' || !/^[A-Za-z][A-Za-z0-9._:-]{2,119}$/.test(ref) || /^\d+$/.test(ref) || /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(ref)) {
    throw new FinancePersistenceError('INVALID_PUBLIC_REFERENCE', 400);
  }
}
function requireKind(kind) {
  if (kind !== 'pricing' && kind !== 'coupon') throw new FinancePersistenceError('INVALID_FINANCE_KIND', 400);
}
function createFinanceDraftStore({ pool }) {
  if (!pool || typeof pool.connect !== 'function') throw new TypeError('Finance draft store requires a PostgreSQL pool');

  async function withAuthorizedTransaction({ sessionId, action }, run) {
    requireActor(sessionId, action);
    const client = await pool.connect();
    let began = false;
    let destroy = false;
    try {
      await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
      began = true;
      await client.query("SELECT set_config('howdi.finance.session_id',$1,true), set_config('howdi.finance.action',$2,true)", [sessionId, action]);
      const auth = await client.query('SELECT howdi_finance.authorized_staff($1::uuid,$2::text) AS staff_id', [sessionId, action]);
      const staffId = auth.rows?.[0]?.staff_id;
      if (staffId == null) throw new FinancePersistenceError('PLATFORM_FINANCE_GRANT_REQUIRED', 403);
      const result = await run(client, String(staffId));
      await client.query('COMMIT');
      began = false;
      return result;
    } catch (error) {
      if (began) {
        try { await client.query('ROLLBACK'); }
        catch { destroy = true; }
      }
      destroy = destroy || fatalConnection(error);
      throw storageError(error);
    } finally {
      client.release(destroy);
    }
  }

  async function read({ sessionId, action }, query, params = []) {
    return withAuthorizedTransaction({ sessionId, action }, async client => {
      const result = await client.query(query, params);
      return result.rows || [];
    });
  }

  async function getDraft({ sessionId, action, kind, publicRef }) {
    requireKind(kind); requireRef(publicRef);
    const rows = await read({ sessionId, action }, `SELECT public_ref,kind,status,activation_state,version,revision,payload,payload_hash,
      maker_staff_id,maker_session_id,reviewer_staff_id,reviewer_session_id,approver_staff_id,approver_session_id,
      review_reason,approval_reason,created_at,updated_at
      FROM howdi_finance.drafts WHERE kind=$1 AND public_ref=$2`, [kind, publicRef]);
    return rows[0] || null;
  }

  async function listDrafts({ sessionId, action, kind, status = null, limit = 50, cursor = null }) {
    requireKind(kind);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new FinancePersistenceError('INVALID_LIMIT', 400);
    if (status != null && !['DRAFT','SUBMITTED_FOR_REVIEW','REVIEWED','CHANGES_REQUESTED','APPROVED_INACTIVE','REJECTED','PAUSED_INACTIVE'].includes(status)) throw new FinancePersistenceError('INVALID_STATUS_FILTER', 400);
    let cursorTuple = null;
    if (cursor != null) {
      try {
        const parsed = JSON.parse(Buffer.from(String(cursor), 'base64url').toString('utf8'));
        if (!Array.isArray(parsed) || parsed.length !== 2 || !Number.isFinite(Date.parse(parsed[0]))) throw new Error();
        requireRef(parsed[1]); cursorTuple = parsed;
      } catch { throw new FinancePersistenceError('INVALID_CURSOR', 400); }
    }
    const rows = await withAuthorizedTransaction({ sessionId, action }, async client => {
      const result = await client.query(`SELECT public_ref,kind,status,activation_state,version,revision,payload,payload_hash,
        maker_staff_id,maker_session_id,reviewer_staff_id,reviewer_session_id,approver_staff_id,approver_session_id,
        review_reason,approval_reason,created_at,updated_at
        FROM howdi_finance.drafts
        WHERE kind=$1 AND ($2::text IS NULL OR status=$2)
          AND ($3::timestamptz IS NULL OR (created_at,public_ref)<($3::timestamptz,$4::text))
        ORDER BY created_at DESC,public_ref DESC LIMIT $5`, [kind, status, cursorTuple?.[0] || null, cursorTuple?.[1] || null, limit + 1]);
      return result.rows || [];
    });
    const hasMore = rows.length > limit;
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    const nextCursor = hasMore && last ? Buffer.from(JSON.stringify([new Date(last.created_at).toISOString(), last.public_ref])).toString('base64url') : null;
    return { rows: page, nextCursor };
  }

  async function mutate({ sessionId, action, idempotencyKey, requestPayload, work }) {
    if (typeof idempotencyKey !== 'string' || !/^[A-Za-z0-9._:-]{16,128}$/.test(idempotencyKey)) throw new FinancePersistenceError('IDEMPOTENCY_KEY_REQUIRED', 400);
    if (typeof work !== 'function') throw new TypeError('Finance mutation work callback required');
    const payloadHash = canonicalHash(requestPayload);
    const keyHash = digest(idempotencyKey);
    return withAuthorizedTransaction({ sessionId, action }, async (client, staffId) => {
      await client.query("SELECT set_config('howdi.finance.idempotency_key_hash',$1,true)", [keyHash]);
      await client.query(`INSERT INTO howdi_finance.idempotency (actor_staff_id,action,key_hash,payload_hash)
        VALUES($1::bigint,$2,$3,$4) ON CONFLICT (actor_staff_id,action,key_hash) DO NOTHING`, [staffId, action, keyHash, payloadHash]);
      const prior = (await client.query(`SELECT payload_hash,response_status,response_body,response_etag FROM howdi_finance.idempotency
        WHERE actor_staff_id=$1::bigint AND action=$2 AND key_hash=$3 FOR UPDATE`, [staffId, action, keyHash])).rows?.[0];
      if (!prior) throw new FinancePersistenceError('FINANCE_IDEMPOTENCY_UNAVAILABLE', 503);
      if (prior.payload_hash !== payloadHash) throw new FinancePersistenceError('IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD', 409);
      if (prior.response_body != null) return { httpStatus: Number(prior.response_status), response: prior.response_body, etag: prior.response_etag || null, replayed: true };
      if (prior.response_status != null) throw new FinancePersistenceError('IDEMPOTENCY_IN_PROGRESS', 409);

      const result = await work(client, staffId);
      if (!result || !Number.isInteger(result.httpStatus) || !result.response || !result.audit) throw new FinancePersistenceError('INVALID_FINANCE_MUTATION_RESULT', 500);
      await client.query(`INSERT INTO howdi_finance.audit_events
        (draft_ref,kind,event_type,from_status,to_status,version,actor_staff_id,actor_session_id,payload_hash,metadata,idempotency_key_hash)
        VALUES($1,$2,$3,$4,$5,$6,$7::bigint,$8::uuid,$9,$10::jsonb,$11)`, [
        result.audit.draftRef, result.audit.kind, result.audit.eventType, result.audit.fromStatus || null, result.audit.toStatus,
        result.audit.version, staffId, sessionId, result.audit.payloadHash, JSON.stringify(result.audit.metadata || {}), keyHash,
      ]);
      await client.query(`UPDATE howdi_finance.idempotency SET response_status=$4,response_body=$5::jsonb,response_etag=$6,completed_at=clock_timestamp()
        WHERE actor_staff_id=$1::bigint AND action=$2 AND key_hash=$3`, [staffId, action, keyHash, result.httpStatus, JSON.stringify(result.response), result.etag || null]);
      return { ...result, replayed: false };
    });
  }

  return Object.freeze({ getDraft, listDrafts, mutate });
}

module.exports = { createFinanceDraftStore, FinancePersistenceError, canonicalHash, stable, fatalConnection };
