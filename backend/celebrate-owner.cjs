'use strict';

// CELEB-01 owner-only CRUD. This route does not perform sharing, wishing,
// reminders or notification dispatch. The serving instance stays disabled
// until its review-only schema proposal is installed and accepted separately.
const { createHash, createHmac, randomBytes } = require('node:crypto');
const policy = require('./connect-celebrations.cjs');

const PREFIX = '/api/v8/me/important-dates';
const REF = /^oc_[A-Za-z0-9_-]{22}$/;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SCHEMA = 'howdi_celebrate_owner';

class OwnerError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function requireOwner(condition, status, code, message) {
  if (!condition) throw new OwnerError(status, code, message);
}

function normalizeOwnerInput(body) {
  const result = policy.normalizeOccasion(body);
  requireOwner(result.ok, 400, result.code || 'INVALID_OCCASION', 'Check the occasion fields.');
  const value = result.value;
  // Do not enable any external audience or dispatch surface through the
  // owner editor. A later sharing feature needs its own consent and safety gate.
  requireOwner(value.audience === 'only_me' && value.share_consent === false &&
    value.wishes_enabled === false && value.reminders_enabled === false,
  400, 'PRIVATE_OWNER_DATES_ONLY', 'These dates are private; sharing and notices are unavailable.');
  requireOwner(body.share_consent === undefined || body.share_consent === false,
    400, 'PRIVATE_OWNER_DATES_ONLY', 'These dates are private; sharing consent is unavailable.');
  requireOwner(value.type !== 'birthday' || (value.recurrence === 'annual' && value.year === null),
    400, 'BIRTHDAY_YEAR_NOT_ALLOWED', 'Birthday dates store month and day only.');
  return value;
}

function actorId(session) {
  const id = String(session?.id ?? '');
  requireOwner(/^[1-9]\d{0,18}$/.test(id) && session?.is_active === true &&
    String(session?.account_status || '').trim().toUpperCase() === 'ACTIVE' &&
    session?.__sr04SessionId != null,
  401, 'SIGN_IN_REQUIRED', 'Sign in to continue.');
  return id;
}

function etag(version) {
  const value = Number(version);
  requireOwner(Number.isSafeInteger(value) && value > 0, 503, 'IMPORTANT_DATES_UNAVAILABLE', 'Important dates are temporarily unavailable.');
  return `"ocv1-${value}"`;
}

function ifMatch(raw) {
  requireOwner(typeof raw === 'string', 428, 'ETAG_REQUIRED', 'Reload this date before saving changes.');
  const match = /^"ocv1-([1-9]\d{0,9})"$/.exec(raw);
  requireOwner(match, 400, 'INVALID_ETAG', 'Use the date version supplied by the server.');
  const version = Number(match[1]);
  requireOwner(Number.isSafeInteger(version) && version <= 2147483647, 400, 'INVALID_ETAG', 'Use the date version supplied by the server.');
  return version;
}

function itemDto(row, userId) {
  const ownerView = policy.projectOwnedOccasion({ active: true, accountId: userId }, {
    owner_user_id: String(row.owner_user_id), public_ref: row.public_ref, deleted_at: row.deleted_at ?? null,
    type: row.type, label: row.label, recurrence: row.recurrence,
    month: Number(row.month), day: Number(row.day), year: row.year == null ? null : Number(row.year),
    time_zone: row.time_zone, audience: row.audience, share_consent: row.share_consent,
    wishes_enabled: row.wishes_enabled, reminders_enabled: row.reminders_enabled,
  });
  requireOwner(ownerView, 404, 'OCCASION_NOT_FOUND', 'This date is unavailable.');
  return { ...ownerView, version: Number(row.version), version_etag: etag(row.version) };
}

function canonicalHash(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function makeOperationHashes(rawKey, secret, request) {
  requireOwner(typeof rawKey === 'string' && UUID_V4.test(rawKey), 400,
    'INVALID_IDEMPOTENCY_KEY', 'Provide a valid Idempotency-Key.');
  requireOwner(typeof secret === 'string' && Buffer.byteLength(secret, 'utf8') >= 32, 503,
    'IMPORTANT_DATES_UNAVAILABLE', 'Important dates are temporarily unavailable.');
  return {
    keyHash: createHash('sha256').update(rawKey.toLowerCase()).digest('hex'),
    requestHash: createHmac('sha256', secret).update('howdi-celebrate-owner-v1:').update(canonicalHash(request)).digest('hex'),
  };
}

function schemaUnavailable(error) {
  return ['3F000', '42P01', '42703', '42501', '42883'].includes(error?.code);
}

function createCelebrateOwner({
  pool, sendJSON, getBody, getSessionUserFromRequest, enabled = () => false,
  idempotencySecret = process.env.HOWDI_CELEBRATE_OWNER_IDEMPOTENCY_KEY,
  now = () => new Date(), refFactory = () => `oc_${randomBytes(16).toString('base64url')}`,
}) {
  const reply = (res, status, body, headers = {}) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Authorization');
    for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
    return sendJSON(res, status, body);
  };

  async function withTransaction(userId, readOnly, action) {
    const db = await pool.connect();
    let releaseError;
    try {
      await db.query(readOnly ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN');
      await db.query("SELECT pg_catalog.set_config('howdi.celebrate_owner_user', $1, true)", [userId]);
      await db.query("SET LOCAL statement_timeout = '5s'");
      await db.query("SET LOCAL lock_timeout = '3s'");
      const result = await action(db);
      await db.query('COMMIT');
      return result;
    } catch (error) {
      try { await db.query('ROLLBACK'); } catch (rollbackError) { releaseError = rollbackError; }
      throw error;
    } finally {
      db.release(releaseError);
    }
  }

  async function list(db, userId) {
    const rows = (await db.query(`SELECT owner_user_id,public_ref,type,label,recurrence,month,day,year,time_zone,
      audience,share_consent,wishes_enabled,reminders_enabled,version,deleted_at
      FROM ${SCHEMA}.important_dates WHERE owner_user_id=$1 AND deleted_at IS NULL
      ORDER BY created_at DESC,public_ref`, [userId])).rows;
    return rows.map((row) => itemDto(row, userId));
  }

  async function claim(db, userId, keyHash, requestHash) {
    const inserted = await db.query(`INSERT INTO ${SCHEMA}.operations(owner_user_id,key_hash,request_hash)
      VALUES($1,$2,$3) ON CONFLICT(owner_user_id,key_hash) DO NOTHING RETURNING key_hash`,
    [userId, keyHash, requestHash]);
    if (inserted.rowCount === 1) return null;
    const prior = (await db.query(`SELECT request_hash,http_status,result_ref,result_version,result_etag
      FROM ${SCHEMA}.operations WHERE owner_user_id=$1 AND key_hash=$2 FOR UPDATE`, [userId, keyHash])).rows[0];
    requireOwner(prior?.http_status != null, 503, 'IDEMPOTENCY_STATE_UNAVAILABLE', 'The previous save could not be verified. Retry using the same key.');
    requireOwner(prior.request_hash === requestHash, 409, 'IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was already used for another request.');
    if (Number(prior.http_status) === 204) return { status: 204, body: null, etag: prior.result_etag, replayed: true };
    const row = (await db.query(`SELECT owner_user_id,public_ref,type,label,recurrence,month,day,year,time_zone,
      audience,share_consent,wishes_enabled,reminders_enabled,version,deleted_at
      FROM ${SCHEMA}.important_dates WHERE owner_user_id=$1 AND public_ref=$2 AND deleted_at IS NULL`,
    [userId, prior.result_ref])).rows[0];
    requireOwner(row && Number(row.version) === Number(prior.result_version) && etag(row.version) === prior.result_etag,
      409, 'IDEMPOTENCY_RESULT_SUPERSEDED', 'This saved date changed after the original request. Reload it before continuing.');
    return { status: Number(prior.http_status), body: { occasion: itemDto(row, userId) }, etag: prior.result_etag, replayed: true };
  }

  async function finish(db, userId, keyHash, receipt) {
    const result = await db.query(`UPDATE ${SCHEMA}.operations SET http_status=$3,result_ref=$4,
      result_version=$5,result_etag=$6,completed_at=pg_catalog.now()
      WHERE owner_user_id=$1 AND key_hash=$2 AND http_status IS NULL RETURNING key_hash`,
    [userId, keyHash, receipt.status, receipt.ref, receipt.version, receipt.etag]);
    requireOwner(result.rowCount === 1, 503, 'IDEMPOTENCY_STATE_UNAVAILABLE', 'The save could not be recorded. Retry using the same key.');
  }

  async function ensureSameSession(req, original, userId) {
    const current = await getSessionUserFromRequest(req, { readOnly: true });
    requireOwner(current && String(current.id) === userId &&
      String(current.__sr04SessionId) === String(original.__sr04SessionId) &&
      current.is_active === true && String(current.account_status || '').trim().toUpperCase() === 'ACTIVE',
    401, 'SESSION_REVOKED', 'Sign in again to continue.');
  }

  async function handle(req, res, url) {
    if (url.pathname !== PREFIX && !url.pathname.startsWith(`${PREFIX}/`)) return false;
    try {
      const session = await getSessionUserFromRequest(req);
      const userId = actorId(session);
      requireOwner(enabled(), 503, 'IMPORTANT_DATES_UNAVAILABLE', 'Important dates are temporarily unavailable.');
      const suffix = url.pathname === PREFIX ? '' : url.pathname.slice(PREFIX.length + 1);
      const ref = suffix || null;
      requireOwner(ref === null || REF.test(ref), 404, 'OCCASION_NOT_FOUND', 'This date is unavailable.');
      requireOwner(url.search === '', 400, 'INVALID_OCCASION_REQUEST', 'This action accepts no query fields.');

      if (req.method === 'GET') {
        requireOwner(ref === null, 404, 'OCCASION_NOT_FOUND', 'This date is unavailable.');
        const items = await withTransaction(userId, true, (db) => list(db, userId));
        await ensureSameSession(req, session, userId);
        reply(res, 200, { items });
        return true;
      }

      const collectionWrite = req.method === 'POST' && ref === null;
      const itemWrite = (req.method === 'PUT' || req.method === 'DELETE') && ref !== null;
      requireOwner(collectionWrite || itemWrite, 405, 'METHOD_NOT_ALLOWED', 'This action is not supported.');
      const version = itemWrite ? ifMatch(req.headers?.['if-match']) : null;
      const body = req.method === 'DELETE' ? null : await getBody(req).catch(() => {
        throw new OwnerError(400, 'INVALID_OCCASION', 'Check the occasion fields.');
      });
      const input = req.method === 'DELETE' ? null : normalizeOwnerInput(body);
      const operation = { method: req.method, ref, ifMatch: version, input };
      const { keyHash, requestHash } = makeOperationHashes(req.headers?.['idempotency-key'], idempotencySecret, operation);
      const receipt = await withTransaction(userId, false, async (db) => {
        const prior = await claim(db, userId, keyHash, requestHash);
        if (prior) return prior;
        let row;
        if (req.method === 'POST') {
          const publicRef = refFactory();
          requireOwner(REF.test(publicRef), 503, 'IMPORTANT_DATES_UNAVAILABLE', 'Important dates are temporarily unavailable.');
          row = (await db.query(`INSERT INTO ${SCHEMA}.important_dates(owner_user_id,public_ref,type,label,recurrence,month,day,year,
            time_zone,audience,share_consent,wishes_enabled,reminders_enabled)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'only_me',FALSE,FALSE,FALSE)
            RETURNING owner_user_id,public_ref,type,label,recurrence,month,day,year,time_zone,audience,share_consent,
              wishes_enabled,reminders_enabled,version,deleted_at`,
          [userId, publicRef, input.type, input.label, input.recurrence, input.month, input.day, input.year, input.time_zone])).rows[0];
          requireOwner(row, 503, 'IMPORTANT_DATES_UNAVAILABLE', 'Important dates are temporarily unavailable.');
        } else {
          const current = (await db.query(`SELECT owner_user_id,public_ref,type,label,recurrence,month,day,year,time_zone,
            audience,share_consent,wishes_enabled,reminders_enabled,version,deleted_at
            FROM ${SCHEMA}.important_dates WHERE owner_user_id=$1 AND public_ref=$2 AND deleted_at IS NULL FOR UPDATE`,
          [userId, ref])).rows[0];
          requireOwner(current, 404, 'OCCASION_NOT_FOUND', 'This date is unavailable.');
          requireOwner(Number(current.version) === version, 412, 'ETAG_MISMATCH', 'This date changed. Reload it before saving.');
          if (req.method === 'DELETE') {
            row = (await db.query(`UPDATE ${SCHEMA}.important_dates SET deleted_at=pg_catalog.now(),version=version+1,
              updated_at=pg_catalog.now() WHERE owner_user_id=$1 AND public_ref=$2 AND version=$3 AND deleted_at IS NULL
              RETURNING owner_user_id,public_ref,type,label,recurrence,month,day,year,time_zone,audience,share_consent,
                wishes_enabled,reminders_enabled,version,deleted_at`, [userId, ref, version])).rows[0];
            requireOwner(row, 412, 'ETAG_MISMATCH', 'This date changed. Reload it before deleting.');
          } else {
            row = (await db.query(`UPDATE ${SCHEMA}.important_dates SET type=$3,label=$4,recurrence=$5,month=$6,day=$7,year=$8,
              time_zone=$9,audience='only_me',share_consent=FALSE,wishes_enabled=FALSE,reminders_enabled=FALSE,
              version=version+1,updated_at=pg_catalog.now()
              WHERE owner_user_id=$1 AND public_ref=$2 AND version=$10 AND deleted_at IS NULL
              RETURNING owner_user_id,public_ref,type,label,recurrence,month,day,year,time_zone,audience,share_consent,
                wishes_enabled,reminders_enabled,version,deleted_at`,
            [userId, ref, input.type, input.label, input.recurrence, input.month, input.day, input.year, input.time_zone, version])).rows[0];
            requireOwner(row, 412, 'ETAG_MISMATCH', 'This date changed. Reload it before saving.');
          }
        }
        const dto = req.method === 'DELETE' ? null : itemDto(row, userId);
        const tag = etag(row.version);
        const result = { status: req.method === 'POST' ? 201 : req.method === 'PUT' ? 200 : 204,
          ref: row.public_ref, version: Number(row.version), etag: tag,
          body: dto === null ? null : { occasion: dto }, replayed: false };
        await finish(db, userId, keyHash, result);
        return result;
      });
      await ensureSameSession(req, session, userId);
      if (receipt.etag) res.setHeader('ETag', receipt.etag);
      if (receipt.status === 204) reply(res, 204, {});
      else reply(res, receipt.status, receipt.body);
      return true;
    } catch (error) {
      if (error instanceof OwnerError) reply(res, error.status, { status: 'error', code: error.code, message: error.message });
      else if (schemaUnavailable(error)) reply(res, 503, { status: 'error', code: 'IMPORTANT_DATES_SCHEMA_UNAVAILABLE', message: 'Important dates are temporarily unavailable.' });
      else reply(res, 503, { status: 'error', code: 'IMPORTANT_DATES_UNAVAILABLE', message: 'Important dates are temporarily unavailable.' });
      return true;
    }
  }

  return { handle };
}

module.exports = { createCelebrateOwner, normalizeOwnerInput, etag, ifMatch, REF, PREFIX };
