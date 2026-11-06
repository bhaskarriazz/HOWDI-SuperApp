'use strict';
// R-U4 offline contract tests. Mocked pg Pool only; never starts the backend or connects to PostgreSQL.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const sr02 = require('../security-sr02.cjs');

const COLUMNS = [
  { column_name: 'scope', data_type: 'character varying', character_maximum_length: 20, is_nullable: 'NO' },
  { column_name: 'key_hash', data_type: 'character', character_maximum_length: 64, is_nullable: 'NO' },
  { column_name: 'attempts', data_type: 'integer', character_maximum_length: null, is_nullable: 'NO' },
  { column_name: 'window_start', data_type: 'timestamp with time zone', character_maximum_length: null, is_nullable: 'NO' },
  { column_name: 'locked_until', data_type: 'timestamp with time zone', character_maximum_length: null, is_nullable: 'YES' },
  { column_name: 'updated_at', data_type: 'timestamp with time zone', character_maximum_length: null, is_nullable: 'NO' },
];
const PRIMARY_KEY = [
  { column_name: 'scope', is_deferrable: 'NO', initially_deferred: 'NO' },
  { column_name: 'key_hash', is_deferrable: 'NO', initially_deferred: 'NO' },
];
const INDEXDEF = 'CREATE INDEX howdi_auth_throttle_updated_idx ON public.howdi_auth_throttle USING btree (updated_at)';
const readinessResults = () => [
  { rows: [] },
  { rows: COLUMNS.map((r) => ({ ...r })) },
  { rows: PRIMARY_KEY.map((r) => ({ ...r })) },
  { rows: [{ indexdef: INDEXDEF }] },
];
function sequencePool(results) {
  const calls = [];
  return {
    calls,
    async query(sql) {
      calls.push(String(sql));
      const next = results.shift();
      if (next instanceof Error) throw next;
      if (!next) throw new Error('unexpected mocked query');
      return next;
    },
  };
}

test('R-U4 readiness is read-only and attempt/success preserve qualified DML behavior', async () => {
  const pool = sequencePool([...readinessResults(),
    { rows: [{ attempts: 1, locked_until: null, retry: null }] },
    { rows: [], rowCount: 1 },
    { rows: [], rowCount: 1 },
  ]);
  const originalRandom = Math.random;
  Math.random = () => 1; // deterministic: skip the existing 1% stale-row cleanup branch
  try {
    const throttle = sr02.createAuthThrottle(pool);
    assert.deepEqual(await throttle.attempt([{ scope: 'identifier', key: 'User@example.test' }]), { blocked: false, retryAfterSec: 0 });
    await throttle.success([{ scope: 'ip', key: '127.0.0.1' }, { scope: 'identifier', key: 'User@example.test' }]);
  } finally {
    Math.random = originalRandom;
  }
  assert.equal(pool.calls.length, 7);
  assert.match(pool.calls[0], /^SELECT scope,key_hash,attempts,window_start,locked_until,updated_at FROM public\.howdi_auth_throttle LIMIT 0$/);
  assert.match(pool.calls[4], /INSERT INTO public\.howdi_auth_throttle AS throttle/);
  assert.match(pool.calls[5], /UPDATE public\.howdi_auth_throttle/);
  assert.match(pool.calls[6], /DELETE FROM public\.howdi_auth_throttle/);
  assert.match(pool.calls[4], /ON CONFLICT\(scope,key_hash\)/);
  assert.match(pool.calls[4], /attempts \+ 1 > \$4::int/);
  assert.match(pool.calls[4], /INTERVAL '1 millisecond'/);
  assert.match(pool.calls[5], /UPDATE public\.howdi_auth_throttle SET attempts=GREATEST\(attempts-1,0\)/);
  assert.match(pool.calls[5], /locked_until IS NULL OR locked_until<=NOW\(\)/);
  assert.match(pool.calls[6], /DELETE FROM public\.howdi_auth_throttle WHERE scope=\$1 AND key_hash=\$2/);
  assert.match(pool.calls[6], /locked_until IS NULL OR locked_until<=NOW\(\)/);
  assert.ok(pool.calls.slice(0, 4).every((sql) => !/\b(CREATE|ALTER|DROP|TRUNCATE|INSERT|UPDATE|DELETE)\b/i.test(sql)));
  assert.ok(pool.calls.every((sql) => !/CREATE\s+(TABLE|INDEX)/i.test(sql)));
});

test('stale-row cleanup remains best-effort and limited to expired unlocked rows', async () => {
  const pool = sequencePool([...readinessResults(),
    { rows: [{ attempts: 1, locked_until: null, retry: null }] },
    { rows: [], rowCount: 1 },
  ]);
  const originalRandom = Math.random;
  Math.random = () => 0; // exercise the existing 1% cleanup branch without timing/network/database dependencies
  try {
    await sr02.createAuthThrottle(pool).attempt([{ scope: 'identifier', key: 'cleanup-test' }]);
  } finally {
    Math.random = originalRandom;
  }
  assert.equal(pool.calls.length, 6);
  assert.match(pool.calls[5], /DELETE FROM public\.howdi_auth_throttle WHERE updated_at < NOW\(\) - INTERVAL '1 day'/);
  assert.match(pool.calls[5], /locked_until IS NULL OR locked_until < NOW\(\)/);
});

test('missing throttle relation fails readiness before any attempt write', async () => {
  const missing = Object.assign(new Error('relation does not exist'), { code: '42P01' });
  const pool = sequencePool([missing]);
  const throttle = sr02.createAuthThrottle(pool);
  await assert.rejects(throttle.attempt([{ scope: 'identifier', key: 'victim' }]), (e) => e === missing);
  assert.equal(pool.calls.length, 1);
  assert.match(pool.calls[0], /FROM public\.howdi_auth_throttle/);
});

test('inaccessible throttle relation fails readiness before credential-path DML', async () => {
  const denied = Object.assign(new Error('permission denied'), { code: '42501' });
  const pool = sequencePool([denied]);
  await assert.rejects(sr02.createAuthThrottle(pool).attempt([{ scope: 'identifier', key: 'victim' }]), (e) => e === denied);
  assert.equal(pool.calls.length, 1);
});

test('metadata inspection denial or unavailability fails readiness before writes', async () => {
  for (const failedStep of [1, 2, 3]) {
    const unavailable = Object.assign(new Error('catalog unavailable'), { code: '42501' });
    const results = readinessResults().slice(0, failedStep);
    results.push(unavailable);
    const pool = sequencePool(results);
    await assert.rejects(sr02.createAuthThrottle(pool).attempt([{ scope: 'identifier', key: 'victim' }]), (e) => e === unavailable);
    assert.equal(pool.calls.length, failedStep + 1);
    assert.ok(pool.calls.every((sql) => !/\\b(INSERT|UPDATE|DELETE)\\b/i.test(sql)));
  }
});

test('incorrect columns fail readiness closed before writes', async () => {
  const pool = sequencePool([{ rows: [] }, { rows: COLUMNS.slice(1).map((r) => ({ ...r })) }]);
  await assert.rejects(sr02.createAuthThrottle(pool).ensure(), { code: 'SR02_THROTTLE_SCHEMA_INVALID' });
  assert.equal(pool.calls.length, 2);
});

test('incorrect primary key and index definitions fail readiness closed', async () => {
  const wrongPk = sequencePool([{ rows: [] }, { rows: COLUMNS.map((r) => ({ ...r })) }, { rows: [{ column_name: 'scope', is_deferrable: 'NO', initially_deferred: 'NO' }] }]);
  await assert.rejects(sr02.createAuthThrottle(wrongPk).ensure(), { code: 'SR02_THROTTLE_SCHEMA_INVALID' });
  assert.equal(wrongPk.calls.length, 3);

  const wrongIndex = sequencePool([{ rows: [] }, { rows: COLUMNS.map((r) => ({ ...r })) }, { rows: PRIMARY_KEY.map((r) => ({ ...r })) }, { rows: [{ indexdef: 'CREATE INDEX howdi_auth_throttle_updated_idx ON public.howdi_auth_throttle USING hash (updated_at)' }] }]);
  await assert.rejects(sr02.createAuthThrottle(wrongIndex).ensure(), { code: 'SR02_THROTTLE_SCHEMA_INVALID' });
  assert.equal(wrongIndex.calls.length, 4);
});

test('a failed readiness check is retried; successful readiness is memoized', async () => {
  const missing = Object.assign(new Error('relation does not exist'), { code: '42P01' });
  const pool = sequencePool([missing, ...readinessResults()]);
  const throttle = sr02.createAuthThrottle(pool);
  await assert.rejects(throttle.ensure(), (e) => e === missing);
  await throttle.ensure();
  await throttle.ensure();
  assert.equal(pool.calls.length, 5);
});

test('server source preserves six gates, five success paths, and readiness before listening', () => {
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const gateCalls = server.split(/\r?\n/).filter((line) => line.includes('sr02ThrottleGate(') && !line.includes('function sr02ThrottleGate'));
  const successCalls = server.split(/\r?\n/).filter((line) => line.includes('sr02ThrottleSuccess(') && !line.includes('function sr02ThrottleSuccess'));
  assert.equal(gateCalls.length, 6);
  assert.equal(successCalls.length, 5);
  assert.match(server, /const vrKeys=sr02LoginKeys\(req,user,email\);[\s\S]{0,180}sr02ThrottleGate\(res,vrKeys\)[\s\S]{0,500}sr02ThrottleSuccess\(vrKeys\)/);
  assert.match(server, /const vlKeys=sr02LoginKeys\(req,user,identifier\);[\s\S]{0,180}sr02ThrottleGate\(res,vlKeys\)[\s\S]{0,260}sr02ThrottleSuccess\(vlKeys\)/);
  assert.match(server, /sr02ThrottleSuccess\(\[otpKeys\[0\]\]\)/);
  assert.match(server, /await sr02Throttle\(\)\.ensure\(\);[\s\S]{0,1200}server\.listen\(/);
  assert.match(server, /sendJSON\(res, 503, sr02\.THROTTLE_UNAVAILABLE\)/);
  assert.match(server, /sendJSON\(res, 429, sr02\.TOO_MANY_ATTEMPTS\)/);
  assert.match(server, /Retry-After/);
  const passwordChange = server.match(/sr02ThrottleGate\(res, \[\{ scope: "pw_change"[\s\S]{0,500}?verifyPassword/);
  assert.ok(passwordChange);
  assert.doesNotMatch(passwordChange[0], /sr02ThrottleSuccess/);
  const source = fs.readFileSync(path.join(__dirname, '..', 'security-sr02.cjs'), 'utf8');
  const throttleBlock = source.slice(source.indexOf('function createAuthThrottle('), source.indexOf('// ---------------------------------------------------------------- A'));
  assert.doesNotMatch(throttleBlock, /CREATE\s+(TABLE|INDEX)/i);
});
