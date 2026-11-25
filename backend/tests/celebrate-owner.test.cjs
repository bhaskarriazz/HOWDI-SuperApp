'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const test = require('node:test');
const { createCelebrateOwner, PREFIX } = require('../celebrate-owner.cjs');

const privateDate = { type: 'birthday', label: null, recurrence: 'annual', month: 2, day: 29, year: null,
  time_zone: 'Asia/Kolkata', audience: 'only_me', share_consent: false, wishes_enabled: false, reminders_enabled: false };
const result = (...rows) => { const kept = rows.filter((row) => row !== undefined); return { rows: kept, rowCount: kept.length }; };
const clone = (value) => structuredClone(value);
function session(id) {
  const value = { id: String(id), is_active: true, account_status: 'ACTIVE' };
  Object.defineProperty(value, '__sr04SessionId', { value: `session-${id}` });
  return value;
}

function fixture({ enabled = true, dbCode = null } = {}) {
  let state = { dates: new Map(), operations: new Map() };
  let queue = Promise.resolve();
  let refCount = 0;
  let connections = 0;
  const pool = { async connect() {
    connections++;
    let unlock;
    const waiting = queue;
    queue = new Promise((resolve) => { unlock = resolve; });
    await waiting;
    let tx;
    let actor;
    let readOnly = false;
    return {
      async query(sql, values = []) {
        sql = sql.replace(/\s+/g, ' ').trim();
        if (sql.startsWith('BEGIN')) { tx = clone(state); readOnly = sql.includes('READ ONLY'); return result(); }
        if (sql === 'COMMIT') { state = tx; return result(); }
        if (sql === 'ROLLBACK' || sql.startsWith('SET LOCAL')) return result();
        if (sql.startsWith('SELECT pg_catalog.set_config')) { actor = values[0]; return result(); }
        if (dbCode) throw Object.assign(new Error('private SQL detail'), { code: dbCode });
        if (sql.startsWith('SELECT')) { assert.equal(String(values[0]), actor); assert.match(sql, /owner_user_id=\$1/); }
        else { assert.equal(readOnly, false); assert.equal(String(values[0]), actor); }
        if (sql.startsWith('SELECT owner_user_id,public_ref')) {
          if (sql.includes('ORDER BY created_at')) return result(...[...tx.dates.values()].filter((row) => row.owner_user_id === actor && row.deleted_at === null));
          const row = tx.dates.get(`${values[0]}/${values[1]}`);
          return result(row && row.deleted_at === null ? row : undefined);
        }
        if (sql.startsWith('INSERT INTO howdi_celebrate_owner.operations')) {
          const [userId, keyHash, requestHash] = values;
          if (tx.operations.has(`${userId}/${keyHash}`)) return result();
          tx.operations.set(`${userId}/${keyHash}`, { request_hash: requestHash, http_status: null });
          return result({ key_hash: keyHash });
        }
        if (sql.startsWith('SELECT request_hash,http_status')) return result(tx.operations.get(`${values[0]}/${values[1]}`));
        if (sql.startsWith('INSERT INTO howdi_celebrate_owner.important_dates')) {
          const [owner_user_id, public_ref, type, label, recurrence, month, day, year, time_zone] = values;
          const row = { owner_user_id, public_ref, type, label, recurrence, month, day, year, time_zone,
            audience: 'only_me', share_consent: false, wishes_enabled: false, reminders_enabled: false, version: 1, deleted_at: null };
          tx.dates.set(`${owner_user_id}/${public_ref}`, row);
          return result({ ...row });
        }
        if (sql.startsWith('UPDATE howdi_celebrate_owner.important_dates SET deleted_at=')) {
          const row = tx.dates.get(`${values[0]}/${values[1]}`);
          if (!row || row.deleted_at !== null || Number(row.version) !== Number(values[2])) return result();
          row.deleted_at = 'deleted'; row.version++;
          return result({ ...row });
        }
        if (sql.startsWith('UPDATE howdi_celebrate_owner.important_dates SET type=')) {
          const [userId, ref, type, label, recurrence, month, day, year, time_zone, version] = values;
          const row = tx.dates.get(`${userId}/${ref}`);
          if (!row || row.deleted_at !== null || Number(row.version) !== Number(version)) return result();
          Object.assign(row, { type, label, recurrence, month, day, year, time_zone, version: row.version + 1 });
          return result({ ...row });
        }
        if (sql.startsWith('UPDATE howdi_celebrate_owner.operations')) {
          const [userId, keyHash, http_status, result_ref, result_version, result_etag] = values;
          const row = tx.operations.get(`${userId}/${keyHash}`);
          if (!row || row.http_status !== null) return result();
          Object.assign(row, { http_status, result_ref, result_version, result_etag });
          return result({ key_hash: keyHash });
        }
        throw new Error(`Unexpected SQL: ${sql}`);
      },
      release() { unlock(); },
    };
  } };
  const app = createCelebrateOwner({
    pool, sendJSON(res, status, body) { Object.assign(res, { status, body }); },
    getBody: async (req) => req.body,
    getSessionUserFromRequest: async (req) => {
      req.authCalls = (req.authCalls || 0) + 1;
      return req.authCalls === 1 ? req.session : (req.nextSession === undefined ? req.session : req.nextSession);
    },
    enabled: () => enabled,
    idempotencySecret: 'synthetic-celebrate-owner-secret-over-32-bytes',
    refFactory: () => `oc_${Buffer.from(String(++refCount).padStart(32, '0'), 'hex').toString('base64url')}`,
  });
  return { state: () => state, connections: () => connections, async request(method, suffix = '', { actor = 7, body, match, key = randomUUID(), sessionValue, nextSession } = {}) {
    const req = { method, body, headers: { 'idempotency-key': key }, session: sessionValue === undefined ? session(actor) : sessionValue, nextSession };
    if (match !== undefined) req.headers['if-match'] = match;
    const headers = {};
    const res = { setHeader(name, value) { headers[name] = value; } };
    assert.equal(await app.handle(req, res, new URL(PREFIX + suffix, 'https://howdi.test')), true);
    assert.equal(headers['Cache-Control'], 'private, no-store');
    return { status: res.status, body: res.body, headers };
  } };
}

test('owner DTO uses opaque refs, private defaults, no internal identifiers and a per-item strong ETag', async () => {
  const f = fixture();
  const created = await f.request('POST', '', { body: privateDate });
  assert.equal(created.status, 201);
  const item = created.body.occasion;
  assert.match(item.ref, /^oc_[A-Za-z0-9_-]{22}$/);
  assert.equal(item.year, null);
  assert.equal(item.audience, 'only_me');
  assert.equal(item.version_etag, '"ocv1-1"');
  assert.equal(created.headers.ETag, item.version_etag);
  for (const key of ['id', 'owner_user_id', 'user_id']) assert.equal(key in item, false);
  assert.deepEqual((await f.request('GET')).body.items, [item]);
});

test('birthday year, invalid date/timezone, non-private audience, dispatch and unknown fields are rejected', async () => {
  const f = fixture();
  const invalid = [{ ...privateDate, year: 1990 }, { ...privateDate, day: 30 }, { ...privateDate, time_zone: 'Mars/Olympus_Mons' },
    { ...privateDate, share_consent: true },
    { ...privateDate, audience: 'public', share_consent: true }, { ...privateDate, wishes_enabled: true },
    { ...privateDate, reminders_enabled: true }, { ...privateDate, stray: true }];
  for (const body of invalid) assert.equal((await f.request('POST', '', { body })).status, 400);
  assert.equal(f.state().dates.size, 0);
});

test('five supported types accept normalized dates and labels are restricted to milestones', async () => {
  const f = fixture();
  for (const type of ['birthday', 'anniversary', 'graduation', 'certification', 'milestone']) {
    const body = { ...privateDate, type, month: 6, day: 12, label: type === 'milestone' ? 'Personal milestone' : null };
    assert.equal((await f.request('POST', '', { body })).status, 201);
  }
  assert.equal((await f.request('POST', '', { body: { ...privateDate, label: 'should not be here' } })).status, 400);
});

test('If-Match is mandatory, strong and versioned; stale writes are rejected', async () => {
  const f = fixture();
  const ref = (await f.request('POST', '', { body: privateDate })).body.occasion.ref;
  assert.equal((await f.request('PUT', `/${ref}`, { body: { ...privateDate, month: 3 } })).status, 428);
  assert.equal((await f.request('PUT', `/${ref}`, { body: privateDate, match: 'W/"ocv1-1"' })).status, 400);
  const update = await f.request('PUT', `/${ref}`, { body: { ...privateDate, month: 3 }, match: '"ocv1-1"' });
  assert.equal(update.body.occasion.version, 2);
  assert.equal(update.headers.ETag, '"ocv1-2"');
  assert.equal((await f.request('PUT', `/${ref}`, { body: { ...privateDate, month: 4 }, match: '"ocv1-1"' })).status, 412);
  assert.equal((await f.request('GET')).body.items[0].month, 3);
});

test('idempotent mutations replay safely and reject key reuse for changed content', async () => {
  const f = fixture();
  const key = randomUUID();
  const first = await f.request('POST', '', { body: privateDate, key });
  assert.deepEqual((await f.request('POST', '', { body: privateDate, key })).body, first.body);
  assert.equal(f.state().dates.size, 1);
  const collision = await f.request('POST', '', { body: { ...privateDate, month: 3 }, key });
  assert.equal(collision.status, 409);
  assert.equal(collision.body.code, 'IDEMPOTENCY_KEY_REUSED');
});

test('Account A cannot read/update/delete Account B items; DELETE is a replay-safe soft delete', async () => {
  const f = fixture();
  const b = await f.request('POST', '', { actor: 8, body: privateDate });
  const ref = b.body.occasion.ref;
  assert.deepEqual((await f.request('GET', '', { actor: 7 })).body.items, []);
  assert.equal((await f.request('PUT', `/${ref}`, { actor: 7, body: privateDate, match: '"ocv1-1"' })).status, 404);
  assert.equal((await f.request('DELETE', `/${ref}`, { actor: 7, match: '"ocv1-1"' })).status, 404);
  const key = randomUUID();
  assert.equal((await f.request('DELETE', `/${ref}`, { actor: 8, match: '"ocv1-1"', key })).status, 204);
  assert.equal((await f.request('DELETE', `/${ref}`, { actor: 8, match: '"ocv1-1"', key })).status, 204);
  assert.deepEqual((await f.request('GET', '', { actor: 8 })).body.items, []);
  assert.notEqual([...f.state().dates.values()][0].deleted_at, null);
});

test('signed-out, revoked, switched, disabled and unavailable-schema cases fail closed', async () => {
  const held = fixture({ enabled: false });
  assert.equal((await held.request('GET', '', { sessionValue: null })).status, 401);
  assert.equal((await held.request('GET')).status, 503);
  assert.equal(held.connections(), 0);
  const f = fixture();
  await f.request('POST', '', { body: privateDate });
  const original = session(7);
  assert.equal((await f.request('GET', '', { sessionValue: original, nextSession: null })).status, 401);
  assert.equal((await f.request('GET', '', { sessionValue: original, nextSession: session(8) })).status, 401);
  const broken = fixture({ dbCode: '42P01' });
  const error = await broken.request('GET');
  assert.equal(error.status, 503);
  assert.equal(error.body.code, 'IMPORTANT_DATES_SCHEMA_UNAVAILABLE');
  assert.doesNotMatch(JSON.stringify(error.body), /private SQL|SELECT|important_dates/);
});

test('server CORS contract allows If-Match and exposes ETag for the owner editor', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(source, /Access-Control-Allow-Headers[\s\S]{0,260}If-Match/);
  assert.match(source, /Access-Control-Expose-Headers[\s\S]{0,80}ETag/);
});
