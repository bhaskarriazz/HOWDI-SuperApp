'use strict';

const { createHash, createHmac, randomBytes } = require('node:crypto');
const { payloadFingerprint } = require('./connect-post-idempotency.cjs');

const PREFIX = '/api/v8/me/personal-goals';
const CONSENT = 'personal-goals.v1';
const RETENTION_DAYS = 180;
const BACKFILL_DAYS = 28;
const DAY_MS = 86400000;
const RETRY_MS = 7 * DAY_MS;
const SCHEMA = 'howdi_personal_goals';
const TYPES = new Set(['walking', 'learning']);
const REF = /^goal_[0-9a-f]{32}$/;
const DATE = /^[1-9]\d{3}-\d{2}-\d{2}$/;
const KEY = /^(\d{13})-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

class GoalError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function requireGoal(condition, status, code, message) {
  if (!condition) throw new GoalError(status, code, message);
}

function validDate(value) {
  if (typeof value !== 'string' || !DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function addDays(value, days) {
  return new Date(Date.parse(`${value}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

function periodStart(day, cadence) {
  if (cadence === 'daily') return day;
  const dow = new Date(`${day}T00:00:00Z`).getUTCDay();
  return addDays(day, -((dow + 6) % 7));
}

function timezone(value) {
  requireGoal(typeof value === 'string' && /^(UTC|[A-Za-z][A-Za-z0-9_+.-]*(\/[A-Za-z0-9_+.-]+)+)$/.test(value) && value.length <= 64,
    400, 'INVALID_TIMEZONE', 'Choose a supported IANA time zone.');
  try {
    return new Intl.DateTimeFormat('en', { timeZone: value }).resolvedOptions().timeZone;
  } catch {
    throw new GoalError(400, 'INVALID_TIMEZONE', 'Choose a supported IANA time zone.');
  }
}

function localDay(now, zone) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function exactObject(value, fields) {
  requireGoal(value != null && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).every((key) => fields.includes(key)), 400, 'INVALID_GOAL', 'Check the goal fields.');
  return value;
}

function validateTarget(value, cadence) {
  requireGoal(Number.isInteger(value) && value >= 1 && value <= (cadence === 'daily' ? 1440 : 10080),
    400, 'INVALID_GOAL', 'Target minutes are outside the allowed range.');
  return value;
}

function normalizeCreate(value) {
  const body = exactObject(value, ['type', 'cadence', 'targetMinutes', 'timezone', 'consentVersion']);
  requireGoal(TYPES.has(body.type), 400, 'UNSUPPORTED_CHALLENGE_TYPE', 'Choose walking or learning.');
  requireGoal(body.cadence === 'daily' || body.cadence === 'weekly', 400, 'INVALID_GOAL', 'Choose a daily or weekly goal.');
  requireGoal(body.consentVersion === CONSENT, 400, 'GOAL_CONSENT_REQUIRED', 'Consent is required to store private activity.');
  return { type: body.type, cadence: body.cadence, targetMinutes: validateTarget(body.targetMinutes, body.cadence), timezone: timezone(body.timezone), consentVersion: CONSENT };
}

function normalizeUpdate(value) {
  const body = exactObject(value, ['targetMinutes', 'state']);
  requireGoal(Object.keys(body).length > 0, 400, 'INVALID_GOAL', 'Choose a goal change.');
  if (body.state !== undefined) {
    requireGoal(body.state === 'active' || body.state === 'paused', 400, 'INVALID_GOAL', 'Choose active or paused.');
  }
  const patch = {};
  if (body.targetMinutes !== undefined) patch.targetMinutes = validateTarget(body.targetMinutes, 'weekly');
  if (body.state !== undefined) patch.state = body.state;
  return patch;
}

function normalizeEntry(value) {
  const body = exactObject(value, ['kind', 'minutes']);
  if (body.kind === 'rest' && body.minutes === undefined) return { kind: 'rest', minutes: null };
  if (body.kind === 'progress' && Number.isInteger(body.minutes) && body.minutes >= 1 && body.minutes <= 1440) {
    return { kind: 'progress', minutes: body.minutes };
  }
  throw new GoalError(400, 'INVALID_PROGRESS', 'Provide manual minutes or explicitly select a rest day.');
}

function getOperationKey(raw, now) {
  const match = typeof raw === 'string' && KEY.exec(raw);
  requireGoal(match, 400, 'INVALID_IDEMPOTENCY_KEY', 'A timestamped idempotency key is required.');
  const issued = Number(match[1]);
  requireGoal(issued <= now + 5 * 60 * 1000 && issued >= now - RETRY_MS,
    409, 'IDEMPOTENCY_KEY_EXPIRED', 'This operation key is outside the retry window.');
  return createHash('sha256').update(raw).digest('hex');
}

function getIfMatch(raw) {
  const match = typeof raw === 'string' && /^"([1-9]\d{0,9})"$/.exec(raw);
  const version = match && Number(match[1]);
  requireGoal(version && version <= 2147483647, 428, 'GOAL_VERSION_REQUIRED', 'Use the current goal version.');
  return version;
}

function dto(goal) {
  return {
    goalRef: goal.goal_ref, type: goal.goal_type, unit: 'minutes', source: 'self_reported',
    cadence: goal.cadence, targetMinutes: goal.target_minutes, timezone: goal.timezone,
    state: goal.state, startsOn: goal.starts_on, version: goal.version, consentVersion: CONSENT,
  };
}

function publicDay(row) {
  return { date: row.day, kind: row.kind, ...(row.kind === 'progress' ? { minutes: row.minutes, source: 'self_reported' } : {}) };
}

function dateWindow(params, today, earliest) {
  const from = params.get('from') ?? [periodStart(today, 'weekly'), earliest].sort()[1];
  const to = params.get('to') ?? today;
  requireGoal([...params.keys()].every((key) => key === 'from' || key === 'to')
    && params.getAll('from').length <= 1 && params.getAll('to').length <= 1
    && validDate(from) && validDate(to) && from <= to && from >= earliest && to <= today,
  400, 'INVALID_GOAL_DATE_RANGE', 'Choose an ordered range within available private history.');
  return { from, to };
}

function summarizeProgress(goal, rows, today, earliest) {
  const cadence = goal.cadence;
  const step = cadence === 'daily' ? 1 : 7;
  const first = periodStart(earliest, cadence);
  const current = periodStart(today, cadence);
  const byPeriod = new Map();
  for (const row of rows) {
    const start = periodStart(row.day, cadence);
    const period = byPeriod.get(start) || { minutes: 0, restDays: 0, targetMinutes: row.period_target };
    if (row.kind === 'rest') period.restDays++;
    else period.minutes += row.minutes;
    byPeriod.set(start, period);
  }
  let streak = 0;
  let completedPeriods = 0;
  let currentPeriod;
  for (let start = first; start <= current; start = addDays(start, step)) {
    const end = addDays(start, step - 1);
    const eligibleStart = [earliest, start].sort()[1];
    const eligibleDays = Math.round((Date.parse(end) - Date.parse(eligibleStart)) / DAY_MS) + 1;
    const period = byPeriod.get(start) || { minutes: 0, restDays: 0, targetMinutes: goal.target_minutes };
    const qualified = period.minutes >= period.targetMinutes;
    const allRest = period.restDays === eligibleDays;
    if (qualified) {
      streak++;
      completedPeriods++;
    } else if (!allRest && end < today) {
      streak = 0;
    }
    if (start === current) {
      currentPeriod = { start, end, ...period, state: qualified ? 'qualified' : allRest ? 'rest' : 'open' };
    }
  }
  return {
    currentPeriod,
    streak,
    completedPeriods,
    badgeEligibility: [{ code: 'FIRST_QUALIFYING_PERIOD', eligible: completedPeriods > 0, financialValue: false }],
  };
}

const GOAL_FIELDS = "goal_ref,goal_type,cadence,target_minutes,timezone,state,to_char(starts_on,'YYYY-MM-DD') AS starts_on,version";

function createPersonalGoals({
  pool, sendJSON, getBody, getSessionUserFromRequest, enabled = () => false,
  idempotencySecret = process.env.HOWDI_CONNECT_REF_SECRET, now = () => new Date(),
}) {
  const reply = (res, status, body) => {
    res.setHeader('Cache-Control', 'private, no-store');
    return sendJSON(res, status, body);
  };

  async function transaction(userId, readOnly, action) {
    const db = await pool.connect();
    let failure;
    try {
      await db.query(readOnly ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN');
      await db.query("SELECT pg_catalog.set_config('howdi.personal_goals_user', $1, true)", [userId]);
      await db.query("SET LOCAL statement_timeout = '5s'");
      await db.query("SET LOCAL lock_timeout = '3s'");
      const result = await action(db);
      await db.query('COMMIT');
      return result;
    } catch (error) {
      try { await db.query('ROLLBACK'); } catch (rollbackError) { failure = rollbackError; }
      throw error;
    } finally {
      db.release(failure);
    }
  }

  async function goalRow(db, userId, goalRef, lock = false) {
    const result = await db.query(`SELECT ${GOAL_FIELDS} FROM ${SCHEMA}.goals WHERE user_id=$1 AND goal_ref=$2${lock ? ' FOR UPDATE' : ''}`, [userId, goalRef]);
    requireGoal(result.rows[0], 404, 'GOAL_NOT_FOUND', 'This goal is unavailable.');
    return result.rows[0];
  }

  async function claim(db, userId, keyHash, fingerprint) {
    const result = await db.query(`INSERT INTO ${SCHEMA}.operations(user_id,key_hash,request_hash)
      VALUES($1,$2,$3) ON CONFLICT(user_id,key_hash) DO NOTHING RETURNING key_hash`, [userId, keyHash, fingerprint]);
    if (result.rowCount === 1) return null;

    const prior = (await db.query(`SELECT request_hash,http_status,result_ref,result_version
      FROM ${SCHEMA}.operations WHERE user_id=$1 AND key_hash=$2 FOR UPDATE`, [userId, keyHash])).rows[0];
    requireGoal(prior && prior.http_status, 503, 'GOAL_RETRY_UNAVAILABLE', 'This operation could not be verified. Retry with the same key.');
    requireGoal(prior.request_hash === fingerprint, 409, 'IDEMPOTENCY_KEY_COLLISION', 'This key already identifies different content.');
    return { status: prior.http_status, goalRef: prior.result_ref, version: prior.result_version, replayed: true };
  }

  async function detail(db, userId, goalRef, url, instant) {
    const goal = await goalRow(db, userId, goalRef);
    const today = localDay(instant, goal.timezone);
    const earliest = [goal.starts_on, addDays(today, -(RETENTION_DAYS - 1))].sort()[1];
    const range = dateWindow(url.searchParams, today, earliest);
    const rows = (await db.query(`SELECT to_char(d.day,'YYYY-MM-DD') AS day,d.kind,d.minutes,p.target_minutes AS period_target
      FROM ${SCHEMA}.days d JOIN ${SCHEMA}.periods p
        ON p.user_id=d.user_id AND p.goal_ref=d.goal_ref AND p.period_start=d.period_start
      WHERE d.user_id=$1 AND d.goal_ref=$2 AND d.day BETWEEN $3::date AND $4::date ORDER BY d.day`,
    [userId, goalRef, earliest, today])).rows;
    return {
      goal: dto(goal), ...range, today,
      history: rows.filter((row) => row.day >= range.from && row.day <= range.to).map(publicDay),
      progress: summarizeProgress(goal, rows, today, earliest),
    };
  }

  async function writeGoal(db, userId, operation, input, instant) {
    const { method, goalRef, day, version } = operation;
    if (method === 'POST') {
      const ref = `goal_${randomBytes(16).toString('hex')}`;
      const result = await db.query(`INSERT INTO ${SCHEMA}.goals(user_id,goal_ref,goal_type,cadence,target_minutes,timezone,starts_on,consent_version)
        VALUES($1,$2,$3,$4,$5,$6,$7::date,$8) ON CONFLICT(user_id,goal_type) DO NOTHING RETURNING version`,
      [userId, ref, input.type, input.cadence, input.targetMinutes, input.timezone, localDay(instant, input.timezone), CONSENT]);
      requireGoal(result.rowCount === 1, 409, 'GOAL_TYPE_EXISTS', 'An existing goal already tracks this activity.');
      return { status: 201, goalRef: ref, version: result.rows[0].version };
    }

    const goal = await goalRow(db, userId, goalRef, true);
    requireGoal(goal.version === version, 412, 'GOAL_VERSION_CONFLICT', 'The goal changed. Load it again before editing.');
    if (method === 'DELETE' && day === null) {
      await db.query(`DELETE FROM ${SCHEMA}.goals WHERE user_id=$1 AND goal_ref=$2`, [userId, goalRef]);
      return { status: 200, goalRef, version };
    }

    if (day !== null) {
      const today = localDay(instant, goal.timezone);
      requireGoal(validDate(day) && day >= goal.starts_on && day >= addDays(today, -BACKFILL_DAYS) && day <= today,
        400, 'GOAL_DATE_INELIGIBLE', 'Choose today or an eligible recent goal date.');
      if (method === 'DELETE') {
        await db.query(`DELETE FROM ${SCHEMA}.days WHERE user_id=$1 AND goal_ref=$2 AND day=$3::date`, [userId, goalRef, day]);
      } else {
        requireGoal(goal.state === 'active', 409, 'GOAL_PAUSED', 'Resume this goal before recording activity.');
        const period = periodStart(day, goal.cadence);
        await db.query(`INSERT INTO ${SCHEMA}.periods(user_id,goal_ref,period_start,target_minutes)
          VALUES($1,$2,$3::date,$4) ON CONFLICT(user_id,goal_ref,period_start) DO NOTHING`, [userId, goalRef, period, goal.target_minutes]);
        await db.query(`INSERT INTO ${SCHEMA}.days(user_id,goal_ref,day,period_start,kind,minutes)
          VALUES($1,$2,$3::date,$4::date,$5,$6) ON CONFLICT(user_id,goal_ref,day)
          DO UPDATE SET kind=EXCLUDED.kind,minutes=EXCLUDED.minutes`, [userId, goalRef, day, period, input.kind, input.minutes]);
      }
    }
    const target = input.targetMinutes === undefined ? goal.target_minutes : validateTarget(input.targetMinutes, goal.cadence);
    const updated = (await db.query(`UPDATE ${SCHEMA}.goals SET target_minutes=$3,state=$4,version=version+1
      WHERE user_id=$1 AND goal_ref=$2 RETURNING version`, [userId, goalRef, target, input.state ?? goal.state])).rows[0];
    return { status: 200, goalRef, version: updated.version };
  }

  async function handle(req, res, url) {
    if (url.pathname !== PREFIX && !url.pathname.startsWith(`${PREFIX}/`)) return false;
    try {
      const session = await getSessionUserFromRequest(req);
      const userId = String(session?.id ?? '');
      requireGoal(/^[1-9]\d{0,18}$/.test(userId), 401, 'SIGN_IN_REQUIRED', 'Sign in to continue.');
      requireGoal(enabled(), 503, 'PERSONAL_GOALS_UNAVAILABLE', 'Personal goals are unavailable.');

      const segments = url.pathname === PREFIX ? [] : url.pathname.slice(PREFIX.length + 1).split('/');
      const goalRef = segments[0] ?? null;
      const day = segments[2] ?? null;
      requireGoal(segments.length === 0 || (REF.test(goalRef) && (segments.length === 1 || (segments.length === 3 && segments[1] === 'days' && validDate(day)))),
        404, 'GOAL_NOT_FOUND', 'This goal is unavailable.');
      const methods = day !== null ? ['PUT', 'DELETE'] : goalRef ? ['GET', 'PATCH', 'DELETE'] : ['GET', 'POST'];
      requireGoal(methods.includes(req.method), 405, 'METHOD_NOT_ALLOWED', 'This action is not supported.');
      const instant = now();
      if (req.method === 'GET') {
        if (!goalRef) requireGoal(url.search === '', 400, 'INVALID_GOAL', 'This action accepts no query fields.');
        const data = await transaction(userId, true, async (db) => {
          if (goalRef) return detail(db, userId, goalRef, url, instant);
          const result = await db.query(`SELECT ${GOAL_FIELDS} FROM ${SCHEMA}.goals WHERE user_id=$1 ORDER BY goal_type`, [userId]);
          return { goals: result.rows.map(dto), consentVersion: CONSENT };
        });
        reply(res, 200, { status: 'success', ...data });
        return true;
      }

      requireGoal(url.search === '', 400, 'INVALID_GOAL', 'This action accepts no query fields.');
      requireGoal(typeof idempotencySecret === 'string' && idempotencySecret.length >= 32, 503, 'PERSONAL_GOALS_UNAVAILABLE', 'Personal goals are unavailable.');
      const keyHash = getOperationKey(req.headers['idempotency-key'], instant.getTime());
      const version = goalRef ? getIfMatch(req.headers['if-match']) : null;
      let input = {};
      if (req.method !== 'DELETE') {
        let body;
        try { body = await getBody(req); } catch { throw new GoalError(400, 'INVALID_GOAL', 'Check the request body.'); }
        input = req.method === 'POST' ? normalizeCreate(body) : req.method === 'PATCH' ? normalizeUpdate(body) : normalizeEntry(body);
      }
      const operation = { method: req.method, goalRef, day, version };
      const hash = createHmac('sha256', idempotencySecret)
        .update('howdi-personal-goals-v1:').update(payloadFingerprint({ operation, input })).digest('hex');
      const result = await transaction(userId, false, async (db) => {
        const replay = await claim(db, userId, keyHash, hash);
        if (replay) return replay;
        const receipt = await writeGoal(db, userId, operation, input, instant);
        const finished = await db.query(`UPDATE ${SCHEMA}.operations SET http_status=$3,result_ref=$4,result_version=$5
          WHERE user_id=$1 AND key_hash=$2 AND http_status IS NULL`, [userId, keyHash, receipt.status, receipt.goalRef, receipt.version]);
        requireGoal(finished.rowCount === 1, 503, 'GOAL_RETRY_UNAVAILABLE', 'This operation could not be recorded. Retry with the same key.');
        return receipt;
      });
      reply(res, result.status, { status: 'success', goalRef: result.goalRef, version: result.version, replayed: result.replayed === true });
    } catch (error) {
      if (error instanceof GoalError) reply(res, error.status, { status: 'error', code: error.code, message: error.message });
      else if (['3F000', '42P01', '42703', '42501'].includes(error?.code)) {
        reply(res, 503, { status: 'error', code: 'PERSONAL_GOALS_SCHEMA_UNAVAILABLE', message: 'Personal goals storage is unavailable.' });
      } else {
        reply(res, 503, { status: 'error', code: 'PERSONAL_GOALS_UNAVAILABLE', message: 'Personal goals are temporarily unavailable.' });
      }
    }
    return true;
  }
  return { handle };
}

module.exports = { createPersonalGoals, summarizeProgress };
