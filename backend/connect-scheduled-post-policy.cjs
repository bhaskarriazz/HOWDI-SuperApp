'use strict';

const { normalizeOperationKey, payloadFingerprint, PostOperationError } = require('./connect-post-idempotency.cjs');

const CONNECT_POST_REF = /^PST-[A-Z0-9]{12}$/;
const OFFSET_DATETIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(?:Z|([+-])(\d{2}):(\d{2}))$/;
const ACTIONS = new Set(['schedule', 'reschedule', 'cancel']);
const AUDIENCES = new Set(['EVERYONE', 'FOLLOWERS', 'CLOSE_FRIENDS']);

function preciseInstant(value) {
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.getTime() : null;
  if (typeof value !== 'string') return null;
  const match = OFFSET_DATETIME.exec(value);
  if (!match) return null;
  const [, y, m, d, hours, minutes, seconds, sign, offsetHours = '0', offsetMinutes = '0'] = match;
  if (Number(y) < 2000 || Number(m) < 1 || Number(m) > 12 || Number(d) < 1 || Number(d) > 31 ||
      Number(hours) > 23 || Number(minutes) > 59 || Number(seconds) > 59 ||
      Number(offsetHours) > 14 || Number(offsetMinutes) > 59 ||
      (Number(offsetHours) === 14 && Number(offsetMinutes) !== 0) || (sign === '-' && offsetHours === '00' && offsetMinutes === '00')) return null;
  if (new Date(Date.UTC(Number(y), Number(m) - 1, Number(d))).getUTCDate() !== Number(d)) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

function validRevision(value) {
  return Number.isSafeInteger(value) && value > 0;
}

function normalizeScheduleCommand({ action, postRef, body, idempotencyKey }) {
  const reject = (status, code) => ({ ok: false, status, code });
  if (!ACTIONS.has(action)) return reject(400, 'INVALID_SCHEDULE_ACTION');
  if (typeof postRef !== 'string' || !CONNECT_POST_REF.test(postRef)) return reject(404, 'POST_NOT_FOUND');
  const allowed = action === 'cancel' ? ['expected_revision'] : ['expected_revision', 'scheduled_for'];
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some((field) => !allowed.includes(field)) || !validRevision(body.expected_revision)) {
    return reject(400, 'INVALID_SCHEDULE_COMMAND');
  }
  let operationKey;
  try {
    // The HTTP adapter passes a single header string. Do not coerce lists, numbers or objects.
    if (idempotencyKey != null && typeof idempotencyKey !== 'string') return reject(400, 'INVALID_OPERATION_ID');
    operationKey = normalizeOperationKey(idempotencyKey);
  } catch (error) {
    if (error instanceof PostOperationError) return reject(error.status, error.code);
    throw error;
  }
  if (!operationKey) return reject(428, 'IDEMPOTENCY_REQUIRED');
  let scheduledFor = null;
  if (action !== 'cancel') {
    if (typeof body.scheduled_for !== 'string') return reject(400, 'INVALID_SCHEDULE_TIME');
    const requestedAt = preciseInstant(body.scheduled_for);
    if (requestedAt === null) return reject(400, 'INVALID_SCHEDULE_TIME');
    scheduledFor = new Date(requestedAt).toISOString();
  }
  const value = { action, post_ref: postRef, expected_revision: body.expected_revision, scheduled_for: scheduledFor };
  return { ok: true, operation_key: operationKey, payload_sha256: payloadFingerprint(value), value };
}

// A replay is identified before this clock-based check. An already committed
// schedule remains replayable even when its original timestamp has passed.
function checkNewScheduleTime(command, now) {
  if (command?.action === 'cancel') return { ok: true };
  const currentTime = preciseInstant(now);
  if (currentTime === null) return { ok: false, status: 503, code: 'SCHEDULE_CLOCK_UNAVAILABLE' };
  const requestedAt = preciseInstant(command?.scheduled_for);
  if (requestedAt === null || requestedAt <= currentTime) return { ok: false, status: 400, code: 'INVALID_SCHEDULE_TIME' };
  return { ok: true };
}

function checkScheduledRelease({ post, author, eligibility, now }) {
  const reject = (code) => ({ eligible: false, code });
  if (!post || post.post_status !== 'SCHEDULED' || post.publication_committed !== false) {
    return reject('NOT_PENDING_PUBLICATION');
  }
  const due = preciseInstant(post.scheduled_for);
  const currentTime = preciseInstant(now);
  if (due === null || currentTime === null || due > currentTime) return reject('NOT_DUE');
  if (post.post_type !== 'POST' || post.is_plain_text_post !== true || !AUDIENCES.has(post.audience_scope)) {
    return reject('UNSUPPORTED_POST_SCOPE');
  }
  if (!author || typeof author.account_id !== 'string' || !/^[1-9]\d*$/.test(author.account_id) ||
      author.account_id !== post.owner_account_id || author.account_status !== 'ACTIVE' ||
      author.is_active !== true || author.current_publish_authority !== true) return reject('AUTHOR_UNAVAILABLE');
  if (typeof post.public_key !== 'string' || !CONNECT_POST_REF.test(post.public_key) ||
      !validRevision(post.revision) || !eligibility || post.public_key !== eligibility.post_ref ||
      post.revision !== eligibility.revision || eligibility.moderation_status !== 'APPROVED' ||
      eligibility.audience_allowed !== true || eligibility.safety_allowed !== true) {
    return reject('PUBLICATION_ELIGIBILITY_UNVERIFIED');
  }
  return { eligible: true };
}

module.exports = { normalizeScheduleCommand, checkNewScheduleTime, checkScheduledRelease };
