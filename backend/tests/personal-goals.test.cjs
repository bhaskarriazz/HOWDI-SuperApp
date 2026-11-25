'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { createPersonalGoals, summarizeProgress } = require('../personal-goals.cjs');

const BASE = '/api/v8/me/personal-goals';
const createBody = { type: 'walking', cadence: 'daily', targetMinutes: 30, timezone: 'Asia/Kolkata', consentVersion: 'personal-goals.v1' };

// Transaction model for the route tests. Concurrency and actual PostgreSQL RLS are
// acceptance gates. This test double verifies owner predicates, bind parameters,
// and the HTTP flow without credentials, sockets, DDL or a database server.
function fixture({ enabled = true } = {}) {
  let date = new Date('2026-11-25T06:00:00Z');
  let records = { goals: new Map(), periods: new Map(), days: new Map(), operations: new Map() };
  let previous = Promise.resolve();
  let connects = 0;
  let loseCommitAck = false;
  let rejectQueryWith;
  const key = () => `${date.getTime()}-${randomUUID()}`;
  const pgResult = (...rows) => ({ rowCount: rows.length, rows });

  const pool = {
    async connect() {
      connects++;
      let release;
      const waiting = previous;
      previous = new Promise((resolve) => { release = resolve; });
      await waiting;
      let actor = null;
      let pending = null;
      let readOnly = false;
      return {
        release,
        async query(sql, values = []) {
          sql = sql.replace(/\s+/g, ' ').trim();
          if (sql.startsWith('BEGIN')) {
            pending = structuredClone(records);
            readOnly = sql.includes('READ ONLY');
            return pgResult();
          }
          if (sql === 'COMMIT') {
            records = pending;
            if (loseCommitAck) {
              loseCommitAck = false;
              throw Error('simulated lost commit response');
            }
            return pgResult();
          }
          if (sql === 'ROLLBACK' || sql.startsWith('SET LOCAL')) return pgResult();
          if (sql.startsWith('SELECT pg_catalog.set_config(')) {
            actor = values[0];
            return pgResult({ set_config: actor });
          }
          assert.equal(values[0], actor, 'SQL binds only the authenticated actor');
          if (sql.startsWith('SELECT')) assert.match(sql, /\b(?:WHERE|AND) (?:d\.)?user_id=\$1/);
          else assert.equal(readOnly, false, 'GET requests cannot perform a write');
          if (rejectQueryWith) throw Object.assign(new Error('private SQL and error details'), { code: rejectQueryWith });
          const [userId, ref, third, fourth, fifth, sixth, seventh] = values;
          const goalKey = `${userId}/${ref}`;
          if (sql.startsWith('INSERT INTO howdi_personal_goals.operations')) {
            if (pending.operations.has(goalKey)) return pgResult();
            pending.operations.set(goalKey, { request_hash: third, http_status: null });
            return pgResult({ key_hash: ref });
          }
          if (sql.startsWith('SELECT request_hash')) return pgResult(pending.operations.get(goalKey));
          if (sql.startsWith('UPDATE howdi_personal_goals.operations')) {
            const op = pending.operations.get(goalKey);
            assert.equal(op.http_status, null);
            Object.assign(op, { http_status: third, result_ref: fourth, result_version: fifth });
            return { rowCount: 1, rows: [] };
          }
          if (sql.startsWith('INSERT INTO howdi_personal_goals.goals')) {
            if ([...pending.goals.values()].some((r) => r.user_id === userId && r.goal_type === third)) return pgResult();
            pending.goals.set(goalKey, {
              user_id: userId, goal_ref: ref, goal_type: third, cadence: fourth, target_minutes: fifth,
              timezone: sixth, starts_on: seventh, version: 1, state: 'active',
            });
            return pgResult({ version: 1 });
          }
          if (sql.startsWith('SELECT goal_ref,')) {
            if (values.length === 1) return pgResult(...[...pending.goals.values()].filter((goal) => goal.user_id === userId));
            if (pending.goals.has(goalKey)) return pgResult(pending.goals.get(goalKey));
            return pgResult();
          }
          if (sql.startsWith('SELECT to_char(d.day,')) {
            return pgResult(...[...pending.days.values()].filter((row) => row.goalKey === goalKey && row.day >= third && row.day <= fourth)
              .sort((a, b) => a.day.localeCompare(b.day)));
          }
          if (sql.startsWith('INSERT INTO howdi_personal_goals.periods')) {
            const periodKey = `${goalKey}/${third}`;
            if (!pending.periods.has(periodKey)) pending.periods.set(periodKey, fourth);
            return pgResult();
          }
          if (sql.startsWith('INSERT INTO howdi_personal_goals.days')) {
            pending.days.set(`${goalKey}/${third}`, {
              goalKey, day: third, kind: fifth, minutes: sixth, period_target: pending.periods.get(`${goalKey}/${fourth}`),
            });
            return pgResult();
          }
          if (sql.startsWith('UPDATE howdi_personal_goals.goals')) {
            const goal = pending.goals.get(goalKey);
            Object.assign(goal, { target_minutes: third, state: fourth, version: goal.version + 1 });
            return pgResult({ version: goal.version });
          }
          if (sql.startsWith('DELETE FROM howdi_personal_goals.days')) {
            pending.days.delete(`${goalKey}/${third}`);
            return pgResult();
          }
          if (sql.startsWith('DELETE FROM howdi_personal_goals.goals')) {
            pending.goals.delete(goalKey);
            for (const table of [pending.periods, pending.days]) {
              for (const k of table.keys()) if (k.startsWith(`${goalKey}/`)) table.delete(k);
            }
            return pgResult();
          }
          throw Error(`Unexpected query in test model: ${sql}`);
        },
      };
    },
  };
  const app = createPersonalGoals({
    pool,
    sendJSON(res, status, body) { Object.assign(res, { status, body }); },
    getBody: async (req) => req.body,
    getSessionUserFromRequest: async (req) => req.session,
    enabled: () => enabled,
    idempotencySecret: 'synthetic-goals-key-with-sufficient-length',
    now: () => date,
  });

  return {
    key, connects: () => connects, advance: (value) => { date = new Date(value); },
    loseCommitAck: () => { loseCommitAck = true; },
    setQueryError: (value) => { rejectQueryWith = value; },
    async request(method, suffix = '', { actor = 1001, body, version, operationId = key() } = {}) {
      const url = new URL(BASE + suffix, 'http://localhost');
      const req = { method, body, session: actor == null ? null : { id: actor }, headers: { 'idempotency-key': operationId } };
      if (version !== undefined) req.headers['if-match'] = `"${version}"`;
      const headers = {};
      const response = { setHeader(name, value) { headers[name] = value; } };
      assert.equal(await app.handle(req, response, url), true);
      assert.equal(headers['Cache-Control'], 'private, no-store');
      return { httpStatus: response.status, ...response.body };
    },
  };
}

test('signed-out, disabled, invalid timezone and missing consent checks precede storage', async () => {
  const app = fixture();
  assert.equal((await app.request('POST', '', { actor: null, body: createBody })).code, 'SIGN_IN_REQUIRED');
  const disabled = fixture({ enabled: false });
  assert.equal((await disabled.request('GET')).httpStatus, 503);
  assert.equal(disabled.connects(), 0);
  assert.equal((await app.request('POST', '', { body: { ...createBody, timezone: 'Mars/Olympus_Mons' } })).code, 'INVALID_TIMEZONE');
  assert.equal((await app.request('POST', '', { body: { ...createBody, consentVersion: undefined } })).code, 'GOAL_CONSENT_REQUIRED');
  assert.equal((await app.request('POST', '', { body: { ...createBody, accountId: 1002 } })).code, 'INVALID_GOAL');
  assert.equal((await app.request('POST', '', { body: { ...createBody, type: 'calories' } })).code, 'UNSUPPORTED_CHALLENGE_TYPE');
  assert.equal(app.connects(), 0);
});

test('goal creation, listing and history never expose internal identities and preserve owner isolation', async () => {
  const app = fixture();
  const created = await app.request('POST', '', { body: createBody });
  assert.equal(created.httpStatus, 201);
  assert.match(created.goalRef, /^goal_[0-9a-f]{32}$/);
  const mine = await app.request('GET');
  assert.equal(mine.goals.length, 1);
  assert.equal(mine.goals[0].version, 1);
  assert.equal(mine.goals[0].source, 'self_reported');
  assert.equal(Object.hasOwn(mine.goals[0], 'user_id'), false);
  assert.deepEqual((await app.request('GET', '', { actor: 1002 })).goals, []);
  assert.equal((await app.request('GET', `/${created.goalRef}`, { actor: 1002 })).code, 'GOAL_NOT_FOUND');
  assert.equal((await app.request('PATCH', `/${created.goalRef}`, { actor: 1002, version: 1, body: { state: 'paused' } })).code, 'GOAL_NOT_FOUND');
  assert.equal((await app.request('PUT', `/${created.goalRef}/days/2026-11-25`, { actor: 1002, version: 1, body: { kind: 'progress', minutes: 60 } })).code, 'GOAL_NOT_FOUND');
  assert.equal((await app.request('GET', `/${created.goalRef}?from=2026-11-25&to=2026-11-24`)).code, 'INVALID_GOAL_DATE_RANGE');
  assert.equal((await app.request('GET', `/${created.goalRef}?from=2026-11-25&from=2026-11-24`)).code, 'INVALID_GOAL_DATE_RANGE');
});

test('one operation key produces one manual progress record and returns the persisted receipt on retry', async () => {
  const app = fixture();
  const { goalRef } = await app.request('POST', '', { body: createBody });
  const put = `/${goalRef}/days/2026-11-25`;
  const operationId = app.key();
  const input = { operationId, version: 1, body: { kind: 'progress', minutes: 34 } };
  const responses = await Promise.all([app.request('PUT', put, input), app.request('PUT', put, input)]);
  assert.deepEqual(responses.map((x) => x.replayed), [false, true]);
  assert.deepEqual(responses.map((x) => x.version), [2, 2]);
  assert.equal((await app.request('PUT', put, { ...input, body: { kind: 'progress', minutes: 90 } })).code, 'IDEMPOTENCY_KEY_COLLISION');
  const detail = await app.request('GET', `/${goalRef}`);
  assert.deepEqual(detail.history, [{ date: '2026-11-25', kind: 'progress', minutes: 34, source: 'self_reported' }]);
  assert.equal(detail.progress.completedPeriods, 1);
  assert.equal(detail.progress.badgeEligibility[0].financialValue, false);
  assert.equal((await app.request('PATCH', `/${goalRef}`, { version: 1, body: { state: 'paused' } })).code, 'GOAL_VERSION_CONFLICT');
});

test('lost acknowledgement, pause/resume, deletion and old replay preserve durable intent', async () => {
  const app = fixture();
  const createKey = app.key();
  app.loseCommitAck();
  assert.equal((await app.request('POST', '', { operationId: createKey, body: createBody })).code, 'PERSONAL_GOALS_UNAVAILABLE');
  const created = await app.request('POST', '', { operationId: createKey, body: createBody });
  assert.equal(created.replayed, true);
  const goal = `/${created.goalRef}`;
  const day = `${goal}/days/2026-11-25`;
  assert.equal((await app.request('PATCH', goal, { version: 1, body: { state: 'paused' } })).version, 2);
  assert.equal((await app.request('PUT', day, { version: 2, body: { kind: 'rest' } })).code, 'GOAL_PAUSED');
  assert.equal((await app.request('PATCH', goal, { version: 2, body: { state: 'active' } })).version, 3);
  assert.equal((await app.request('PUT', day, { version: 3, body: { kind: 'rest' } })).version, 4);
  assert.equal((await app.request('DELETE', day, { version: 4 })).version, 5);
  assert.deepEqual((await app.request('GET', goal)).history, []);
  const deletion = { operationId: app.key(), version: 5 };
  assert.equal((await app.request('DELETE', goal, deletion)).replayed, false);
  assert.equal((await app.request('DELETE', goal, deletion)).replayed, true);
  assert.equal((await app.request('PUT', day, { version: 5, body: { kind: 'progress', minutes: 35 } })).code, 'GOAL_NOT_FOUND');
  assert.equal((await app.request('POST', '', { operationId: createKey, body: createBody })).goalRef, created.goalRef);
  assert.deepEqual((await app.request('GET')).goals, [], 'replay after deletion cannot recreate goal');
  app.advance('2026-12-03T06:00:00Z');
  assert.equal((await app.request('POST', '', { operationId: createKey, body: createBody })).code, 'IDEMPOTENCY_KEY_EXPIRED');
});

test('civil calendar is fixed per goal and changing a target leaves the recorded period unchanged', async () => {
  const app = fixture();
  app.advance('2026-11-25T19:00:00Z');
  const { goalRef } = await app.request('POST', '', { body: createBody });
  const goal = `/${goalRef}`;
  assert.equal((await app.request('GET', goal)).goal.startsOn, '2026-11-26');
  assert.equal((await app.request('PUT', `${goal}/days/2026-11-25`, { version: 1, body: { kind: 'progress', minutes: 25 } })).code, 'GOAL_DATE_INELIGIBLE');
  assert.equal((await app.request('PUT', `${goal}/days/2026-11-26`, { version: 1, body: { kind: 'progress', minutes: 25 } })).version, 2);
  assert.equal((await app.request('PATCH', goal, { version: 2, body: { targetMinutes: 20 } })).version, 3);
  assert.equal((await app.request('GET', goal)).progress.currentPeriod.targetMinutes, 30);
  assert.equal((await app.request('PATCH', goal, { version: 3, body: { timezone: 'UTC' } })).code, 'INVALID_GOAL');
});

test('explicit rest preserves daily streaks, missing days break them, weekly totals use one manual ledger', () => {
  const daily = { cadence: 'daily', target_minutes: 30 };
  const days = [
    { day: '2026-11-20', kind: 'progress', minutes: 35, period_target: 30 },
    { day: '2026-11-21', kind: 'rest', period_target: 30 },
    { day: '2026-11-22', kind: 'progress', minutes: 30, period_target: 30 },
  ];
  assert.equal(summarizeProgress(daily, days, '2026-11-23', '2026-11-20').streak, 2);
  assert.equal(summarizeProgress(daily, days, '2026-11-24', '2026-11-20').streak, 0);
  const weekly = summarizeProgress({ cadence: 'weekly', target_minutes: 60 },
    days.map((x) => ({ ...x, period_target: 60 })), '2026-11-22', '2026-11-20');
  assert.equal(weekly.currentPeriod.state, 'qualified');
  assert.equal(weekly.currentPeriod.minutes, 65);
  assert.equal(weekly.completedPeriods, 1);
});

test('missing schema and permission failures return generic errors; proposal carries ownership and replay constraints', async () => {
  const app = fixture();
  for (const code of ['3F000', '42P01', '42501']) {
    app.setQueryError(code);
    const result = await app.request('GET');
    assert.equal(result.code, 'PERSONAL_GOALS_SCHEMA_UNAVAILABLE');
    assert.doesNotMatch(JSON.stringify(result), /private SQL|42501|1001/);
  }
  const sql = fs.readFileSync(path.join(__dirname, '../schema-proposals/personal-goals-v1.sql'), 'utf8');
  assert.equal((sql.match(/FORCE ROW LEVEL SECURITY/g) || []).length, 4);
  assert.match(sql, /PRIMARY KEY \(user_id, goal_ref, day\)/);
  assert.match(sql, /PRIMARY KEY \(user_id, key_hash\)/);
  assert.match(sql, /UNIQUE \(user_id, goal_type\)/);
  assert.match(sql, /REFERENCES public\.users\(id\) ON DELETE CASCADE/);
  assert.doesNotMatch(sql, /GRANT .*\bTO PUBLIC\b/);
});
