'use strict';

const { createHash } = require('node:crypto');
const { normalizeScheduleCommand, checkNewScheduleTime } = require('./connect-scheduled-post-policy.cjs');

// This adapter depends on the reviewed, unapplied storage contract in
// docs/HOWDI-CONNECT-SCHEDULED-POSTS-CONTRACT.md. It is intentionally unmounted.
const SQL = Object.freeze({
  lockPost: `
    SELECT p.id::text AS id, p.post_status, p.scheduled_for, p.schedule_revision,
           p.schedule_managed, p.schedule_published_at
    FROM public.howdi_public_refs r
    JOIN public.howdi_community_posts p ON p.id::text = r.entity_key
    JOIN public.users u ON u.id = p.user_id
    WHERE r.public_code = $1 AND r.entity_type = 'POST'
      AND p.user_id = $2::bigint AND p.post_type = 'POST' AND p.post_status <> 'DELETED'
      AND u.is_active IS TRUE AND UPPER(TRIM(COALESCE(u.account_status, ''))) = 'ACTIVE'
    FOR UPDATE OF p FOR SHARE OF u`,
  receipt: `
    SELECT payload_sha256, result_status, result_revision, result_scheduled_for, completed_at
    FROM public.howdi_connect_schedule_operations
    WHERE owner_user_id = $1::bigint AND key_sha256 = $2
    FOR UPDATE`,
  claim: `
    INSERT INTO public.howdi_connect_schedule_operations (owner_user_id, key_sha256, payload_sha256)
    VALUES ($1::bigint, $2, $3)
    ON CONFLICT (owner_user_id, key_sha256) DO NOTHING`,
  clock: 'SELECT pg_catalog.clock_timestamp() AS now',
  updatePending: `
    UPDATE public.howdi_community_posts
    SET post_status = CASE WHEN $4::timestamptz IS NULL THEN 'DRAFT' ELSE 'SCHEDULED' END,
        scheduled_for = $4::timestamptz, schedule_revision = schedule_revision + 1,
        updated_at = pg_catalog.clock_timestamp()
    WHERE id = $1::bigint AND user_id = $2::bigint AND schedule_revision = $3::integer
      AND post_type = 'POST' AND post_status = 'SCHEDULED' AND schedule_managed IS TRUE
      AND schedule_published_at IS NULL AND scheduled_for IS NOT NULL
      AND ($4::timestamptz IS NULL OR $4::timestamptz > pg_catalog.clock_timestamp())
    RETURNING post_status AS result_status, schedule_revision AS result_revision,
              scheduled_for AS result_scheduled_for`,
  finish: `
    UPDATE public.howdi_connect_schedule_operations
    SET result_status = $4, result_revision = $5::integer, result_scheduled_for = $6::timestamptz,
        completed_at = pg_catalog.clock_timestamp()
    WHERE owner_user_id = $1::bigint AND key_sha256 = $2 AND payload_sha256 = $3 AND completed_at IS NULL`,
});

class ScheduleError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

function requireSchedule(ok, status, code) {
  if (!ok) throw new ScheduleError(status, code);
}

function actorId(value) {
  const id = String(value ?? '');
  return /^[1-9]\d{0,18}$/.test(id) && BigInt(id) <= 9223372036854775807n ? id : null;
}

function success(command, row, replayed) {
  const canceled = command.action === 'cancel';
  const scheduledFor = row.result_scheduled_for;
  const date = scheduledFor == null ? null : new Date(scheduledFor);
  requireSchedule(row.result_status === (canceled ? 'DRAFT' : 'SCHEDULED')
    && row.result_revision === command.expected_revision + 1
    && (canceled ? date === null : date && Number.isFinite(date.getTime()) && date.toISOString() === command.scheduled_for),
  503, 'SCHEDULE_RECEIPT_UNAVAILABLE');
  return {
    status: 200,
    body: {
      status: 'success', replayed, action: command.action,
      post: {
        public_key: command.post_ref, post_status: row.result_status, revision: row.result_revision,
        scheduled_for: date?.toISOString() ?? null, published_at: null,
      },
    },
  };
}

function replay(prior, operation) {
  requireSchedule(prior && prior.completed_at, 503, 'SCHEDULE_RECEIPT_UNAVAILABLE');
  requireSchedule(prior.payload_sha256 === operation.payload_sha256, 409, 'IDEMPOTENCY_KEY_COLLISION');
  return success(operation.value, prior, true);
}

function createScheduledPostEdit({ pool, getSessionUserFromRequest }) {
  async function apply(req, input) {
    let db;
    let poisoned;
    try {
      const owner = actorId((await getSessionUserFromRequest(req))?.id);
      requireSchedule(owner, 401, 'SIGN_IN_REQUIRED');
      const operation = normalizeScheduleCommand(input ?? {});
      requireSchedule(operation.ok, operation.status, operation.code);
      const command = operation.value;
      requireSchedule(['cancel', 'reschedule'].includes(command.action), 400, 'INVALID_SCHEDULE_ACTION');
      requireSchedule(command.expected_revision < 2147483647, 400, 'INVALID_SCHEDULE_COMMAND');
      const keyHash = createHash('sha256').update(operation.operation_key).digest('hex');
      const lookup = [owner, keyHash];
      const claim = [...lookup, operation.payload_sha256];

      db = await pool.connect();
      await db.query('BEGIN');
      await db.query("SET LOCAL statement_timeout = '5s'");
      await db.query("SET LOCAL lock_timeout = '3s'");
      const { rows: [post] } = await db.query(SQL.lockPost, [command.post_ref, owner]);
      requireSchedule(post, 404, 'POST_NOT_FOUND');
      const { rows: [prior] } = await db.query(SQL.receipt, lookup);
      if (prior) {
        const result = replay(prior, operation);
        await db.query('COMMIT');
        return result;
      }

      // Publication may have won while this transaction waited for the row.
      requireSchedule(post.post_status !== 'PUBLISHED' && post.schedule_published_at === null,
        409, 'POST_ALREADY_PUBLISHED');
      requireSchedule(post.schedule_managed === true, 409, 'SCHEDULE_NOT_MANAGED');
      requireSchedule(post.post_status === 'SCHEDULED' && post.scheduled_for != null, 409, 'SCHEDULE_NOT_PENDING');
      requireSchedule(post.schedule_revision === command.expected_revision, 409, 'SCHEDULE_VERSION_CONFLICT');
      if (command.action === 'reschedule') {
        const { rows: [clock] } = await db.query(SQL.clock);
        const when = checkNewScheduleTime(command, clock?.now);
        requireSchedule(when.ok, when.status, when.code);
      }

      if ((await db.query(SQL.claim, claim)).rowCount !== 1) {
        // A concurrent command using this key on a different target may have won.
        const { rows: [winner] } = await db.query(SQL.receipt, lookup);
        const result = replay(winner, operation);
        await db.query('COMMIT');
        return result;
      }
      const { rows: [changed] } = await db.query(SQL.updatePending, [
        post.id, owner, command.expected_revision, command.scheduled_for,
      ]);
      requireSchedule(changed, 409, 'SCHEDULE_WRITE_CONFLICT');
      const result = success(command, changed, false);
      requireSchedule((await db.query(SQL.finish, [
        ...claim, changed.result_status, changed.result_revision, changed.result_scheduled_for,
      ])).rowCount === 1, 503, 'SCHEDULE_RECEIPT_UNAVAILABLE');
      await db.query('COMMIT');
      return result;
    } catch (error) {
      if (db) {
        try { await db.query('ROLLBACK'); }
        catch (rollbackError) { poisoned = rollbackError; }
      }
      const status = error instanceof ScheduleError ? error.status : 503;
      const code = error instanceof ScheduleError ? error.code : 'SCHEDULE_UNAVAILABLE';
      return { status, body: { status: 'error', code } };
    } finally {
      db?.release(poisoned);
    }
  }
  return { apply };
}

module.exports = { createScheduledPostEdit };
