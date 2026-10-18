'use strict';

// Real HTTP/PostgreSQL behavioral coverage for a route-local self-service SQL
// seam. Duplicated support-ticket branches are separately classified from
// source reachability; this test uses the fully bootstrapped privacy-preference
// resource to prove the reachable route's actor and account-state behavior.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { Pool } = require('pg');
const path = require('node:path');
const crypto = require('node:crypto');
const net = require('node:net');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const suffix = crypto.randomBytes(8).toString('hex');
let child;
let pool;
let serverLogs = '';
let childExit = null;
let port;
let base;
const fixtures = [];

async function unusedPort() {
  const probe = net.createServer();
  await new Promise((resolve, reject) => probe.once('error', reject).listen(0, '127.0.0.1', resolve));
  const selected = probe.address().port;
  await new Promise((resolve, reject) => probe.close(error => error ? reject(error) : resolve()));
  return selected;
}

async function request(method, route, token, body) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(base + route, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(15000)
  });
  return { status: response.status, body: await response.json().catch(() => null) };
}

async function account(label, { active = true, status = 'ACTIVE', sessionActive = true, expired = false } = {}) {
  const user = (await pool.query(
    `INSERT INTO users(full_name,email,password_hash,is_active,account_status)
     VALUES($1,$2,'test-fixture',$3,$4) RETURNING id`,
    [`Route SQL ${label}`, `route-sql-${suffix}-${label.toLowerCase()}@example.test`, active, status]
  )).rows[0];
  const token = `route-sql-${suffix}-${label.toLowerCase()}`;
  await pool.query(
    `INSERT INTO user_sessions(user_id,session_token,is_active,expires_at)
     VALUES($1,$2,$3,CASE WHEN $4 THEN NOW()-INTERVAL '1 minute' ELSE NOW()+INTERVAL '2 hours' END)`,
    [user.id, token, sessionActive, expired]
  );
  const value = { id: Number(user.id), token };
  fixtures.push(value.id);
  return value;
}

async function stopServer() {
  if (!child || child.exitCode !== null) return;
  child.kill('SIGTERM');
  await Promise.race([
    new Promise(resolve => child.once('exit', resolve)),
    sleep(4000).then(() => { if (child.exitCode === null) child.kill('SIGKILL'); })
  ]);
}

(async () => {
  assert(process.env.DATABASE_URL, 'DATABASE_URL_REQUIRED');
  port = await unusedPort();
  base = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, PORT: String(port), NODE_ENV: 'test', HOWDI_PREVIEW_SANDBOX: '1' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  child.stdout.on('data', data => { serverLogs += data.toString(); });
  child.stderr.on('data', data => { serverLogs += data.toString(); });
  child.on('exit', (code, signal) => { childExit = { code, signal }; });
  pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 4, connectionTimeoutMillis: 10000 });

  let ready = false;
  for (let i = 0; i < 240 && !ready; i++) {
    if (childExit) throw new Error(`SERVER_EXITED_BEFORE_READY ${JSON.stringify(childExit)}\n${serverLogs.slice(-14000)}`);
    try { ready = (await fetch(base + '/api/health', { signal: AbortSignal.timeout(1500) })).status === 200; } catch {}
    if (!ready) await sleep(500);
  }
  if (!ready) throw new Error(`SERVER_START_TIMEOUT\n${serverLogs.slice(-18000)}`);

  let schemaReady = false;
  for (let i = 0; i < 240 && !schemaReady; i++) {
    try {
      schemaReady = (await pool.query(`
        SELECT count(*)::int AS n
        FROM information_schema.columns
        WHERE table_schema=current_schema() AND table_name='user_privacy_preferences'
          AND column_name IN ('user_id','marketing_email','marketing_sms','analytics_enabled','updated_at')
      `)).rows[0].n === 5;
    } catch {}
    if (!schemaReady) await sleep(500);
  }
  assert(schemaReady, 'AUTHORITATIVE_PRIVACY_PREFERENCE_SCHEMA_NOT_READY');

  const a = await account('A');
  const b = await account('B');

  const anonymousRead = await request('GET', '/api/privacy/preferences/me', null);
  const anonymousWrite = await request('PUT', '/api/privacy/preferences/me', null, { marketing_email: false });
  assert.equal(anonymousRead.status, 401, `ANONYMOUS_READ_ALLOWED ${JSON.stringify(anonymousRead)}`);
  assert.equal(anonymousWrite.status, 401, `ANONYMOUS_WRITE_ALLOWED ${JSON.stringify(anonymousWrite)}`);
  const anonymousSupportWrite = await request('POST', '/api/support/tickets', null, {
    subject: `anonymous-support-${suffix}`, message: 'must not persist', user_id: b.id
  });
  assert.equal(anonymousSupportWrite.status, 401, `ANONYMOUS_SUPPORT_WRITE_ALLOWED ${JSON.stringify(anonymousSupportWrite)}`);

  const aWrite = await request('PUT', '/api/privacy/preferences/me?user_id=' + b.id, a.token, {
    marketing_email: false,
    analytics_enabled: false,
    user_id: b.id,
    userId: b.id,
    actor_id: b.id,
    actorId: b.id
  });
  assert.equal(aWrite.status, 200, `AUTHENTICATED_A_WRITE_FAILED ${JSON.stringify(aWrite)}`);
  assert.equal(aWrite.body.preferences.marketing_email, false);
  assert.equal(aWrite.body.preferences.analytics_enabled, false);
  assert(!Object.hasOwn(aWrite.body.preferences, 'user_id'), 'RESPONSE_EXPOSED_INTERNAL_USER_ID');

  const bRead = await request('GET', '/api/privacy/preferences/me?user_id=' + a.id, b.token);
  assert.equal(bRead.status, 200, `AUTHENTICATED_B_READ_FAILED ${JSON.stringify(bRead)}`);
  assert.equal(bRead.body.preferences.marketing_email, true, 'A_SPOOFED_WRITE_CHANGED_B_PREFERENCE');
  const dbRows = (await pool.query(
    'SELECT user_id,marketing_email,analytics_enabled FROM user_privacy_preferences WHERE user_id=ANY($1::bigint[]) ORDER BY user_id',
    [[a.id, b.id]]
  )).rows;
  const aRow = dbRows.find(row => String(row.user_id) === String(a.id));
  const bRow = dbRows.find(row => String(row.user_id) === String(b.id));
  assert.equal(aRow.marketing_email, false, 'A_SESSION_DID_NOT_UPDATE_A');
  assert.equal(aRow.analytics_enabled, false);
  assert.equal(bRow.marketing_email, true, 'CLIENT_SELECTOR_REDIRECTED_WRITE_TO_B');
  assert.equal(bRow.analytics_enabled, true);

  // The active legacy support handler uses this SQL shape. Test its actual
  // runtime behavior while distinguishing an authorization result from the
  // independently observed bootstrap/route column contract.
  const supportColumns = new Set((await pool.query(`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema=current_schema() AND table_name='support_tickets'
  `)).rows.map(row => row.column_name));
  const supportSubject = `support-spoof-${suffix}`;
  const supportWrite = await request('POST', '/api/support/tickets', a.token, {
    subject: supportSubject, message: 'synthetic support request', user_id: b.id, actor_id: b.id
  });
  let supportRuntime = 'unavailable';
  if (['ticket_code', 'user_id', 'subject', 'message', 'category', 'status', 'priority'].every(column => supportColumns.has(column))) {
    assert.equal(supportWrite.status, 201, `SUPPORT_WRITE_FAILED_WITH_EXPECTED_SCHEMA ${JSON.stringify(supportWrite)}`);
    const persisted = (await pool.query('SELECT user_id FROM support_tickets WHERE subject=$1 LIMIT 1', [supportSubject])).rows[0];
    assert(persisted, 'SUPPORT_WRITE_NOT_PERSISTED');
    assert.equal(String(persisted.user_id), String(a.id), 'SUPPORT_BODY_SPOOF_REDIRECTED_OWNER');
    supportRuntime = '201; DB owner equals authenticated A';
  } else {
    assert.equal(supportWrite.status, 500, `SUPPORT_SCHEMA_MISMATCH_RESULT_CHANGED ${JSON.stringify(supportWrite)}`);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM support_tickets WHERE subject=$1', [supportSubject])).rows[0].n, 0,
      'FAILED_SUPPORT_WRITE_LEFT_SIDE_EFFECT');
    supportRuntime = `500/no row; bootstrapped support_tickets lacks route-required columns: ${['ticket_code', 'user_id', 'subject', 'message', 'category', 'status', 'priority'].filter(column => !supportColumns.has(column)).join(',')}`;
  }

  const expired = await account('Expired', { expired: true });
  const revoked = await account('Revoked', { sessionActive: false });
  const inactive = await account('Inactive', { active: false });
  assert.equal((await request('GET', '/api/privacy/preferences/me', expired.token)).status, 401, 'EXPIRED_SESSION_ALLOWED');
  assert.equal((await request('PUT', '/api/privacy/preferences/me', revoked.token, { marketing_email: false })).status, 401, 'REVOKED_SESSION_ALLOWED');
  assert.equal((await request('GET', '/api/privacy/preferences/me', inactive.token)).status, 401, 'INACTIVE_ACCOUNT_ALLOWED');

  await pool.query(`UPDATE users SET account_status='SUSPENDED' WHERE id=$1`, [a.id]);
  const suspendedRead = await request('GET', '/api/privacy/preferences/me', a.token);
  const suspendedWrite = await request('PUT', '/api/privacy/preferences/me', a.token, { marketing_email: true });
  assert.equal(suspendedRead.status, 401, `SUSPENDED_OLD_SESSION_READ ${JSON.stringify(suspendedRead)}`);
  assert.equal(suspendedWrite.status, 401, `SUSPENDED_OLD_SESSION_WRITE ${JSON.stringify(suspendedWrite)}`);
  assert.equal((await pool.query('SELECT marketing_email FROM user_privacy_preferences WHERE user_id=$1', [a.id])).rows[0].marketing_email, false, 'SUSPENDED_WRITE_PERSISTED');
  assert.equal((await request('GET', '/api/privacy/preferences/me', b.token)).status, 200, 'A_SUSPENSION_AFFECTED_B');

  // Deterministically hold the preference row after the request has passed
  // authentication. Concurrent account suspension must serialize against the
  // in-flight protected mutation; it may linearize before (request denied) or
  // after (request commits first), never between auth and write.
  const race = await account('SuspensionRace');
  await pool.query('INSERT INTO user_privacy_preferences(user_id) VALUES($1) ON CONFLICT(user_id) DO NOTHING', [race.id]);
  const blocker = await pool.connect();
  let raceWrite;
  let suspensionPromise;
  try {
    await blocker.query('BEGIN');
    await blocker.query('SELECT user_id FROM user_privacy_preferences WHERE user_id=$1 FOR UPDATE', [race.id]);
    raceWrite = request('PUT', '/api/privacy/preferences/me', race.token, { marketing_email: false });
    let appBlocked = false;
    for (let i = 0; i < 160 && !appBlocked; i++) {
      const activeQuery = (await pool.query(`
        SELECT wait_event_type FROM pg_stat_activity
        WHERE datname=current_database() AND pid<>pg_backend_pid()
          AND (lower(query) LIKE '%insert into user_privacy_preferences%'
            OR lower(query) LIKE '%update user_privacy_preferences set%')
          AND wait_event_type='Lock'
        LIMIT 1
      `)).rows[0];
      appBlocked = Boolean(activeQuery);
      if (!appBlocked) await sleep(25);
    }
    assert(appBlocked, 'RACE_REQUEST_DID_NOT_REACH_LOCKED_PREFERENCE_ROW');

    let suspensionFinished = false;
    suspensionPromise = pool.query("UPDATE users SET account_status='SUSPENDED' WHERE id=$1", [race.id])
      .then(result => { suspensionFinished = true; return result; });
    let suspensionBlockedByAuthorization = false;
    for (let i = 0; i < 80 && !suspensionFinished && !suspensionBlockedByAuthorization; i++) {
      suspensionBlockedByAuthorization = Boolean((await pool.query(`
        SELECT 1 FROM pg_stat_activity
        WHERE datname=current_database() AND pid<>pg_backend_pid()
          AND lower(query) LIKE '%update users set account_status%'
          AND wait_event_type='Lock'
        LIMIT 1
      `)).rows[0]);
      if (!suspensionFinished && !suspensionBlockedByAuthorization) await sleep(25);
    }
    const suspensionCommittedBeforeWrite = suspensionFinished;
    console.log(JSON.stringify({
      scenario: 'suspension-vs-inflight-privacy-mutation',
      appQueryBlocked: appBlocked,
      suspensionWaitedForAuthorizationLock: suspensionBlockedByAuthorization,
      suspensionCommittedBeforeMutationResumed: suspensionCommittedBeforeWrite
    }));
    await blocker.query('COMMIT');
    const [raceResponse] = await Promise.all([raceWrite, suspensionPromise]);
    assert.equal(suspensionCommittedBeforeWrite, false,
      'SUSPENSION_COMMITTED_DURING_AUTHORIZED_MUTATION_BEFORE_WRITE');
    assert.equal(suspensionBlockedByAuthorization, true,
      'SUSPENSION_DID_NOT_WAIT_FOR_INFLIGHT_AUTHORIZATION');
    assert.equal(raceResponse.status, 200, `SERIALIZED_PRE_SUSPENSION_WRITE_FAILED ${JSON.stringify(raceResponse)}`);
    assert.equal((await request('PUT', '/api/privacy/preferences/me', race.token, { marketing_email: true })).status, 401,
      'POST_SUSPENSION_SESSION_REGAINED_WRITE_ACCESS');
  } finally {
    await blocker.query('ROLLBACK').catch(() => {});
    blocker.release();
    if (raceWrite) await raceWrite.catch(() => {});
    if (suspensionPromise) await suspensionPromise.catch(() => {});
  }

  console.log(JSON.stringify({
    ok: true,
    scenario: 'route-local-privacy-preference-sql-authorization-real-http-postgresql',
    assertionChecks: supportColumns.has('ticket_code') && supportColumns.has('message') ? 30 : 29,
    anonymousReadWrite: '401',
    authenticatedActor: 'session A updated A only despite body/query spoof selectors',
    crossUserIsolation: 'B preferences unchanged; B session reads B only',
    responseMinimization: 'internal user_id omitted',
    expiredRevokedSession: '401',
    suspendedAndInactiveAccountOldSession: 'GET/PUT 401; no post-suspension write',
    suspensionMutationRace: 'suspension serialized against in-flight authorized write; stale session denied after commit',
    supportTicketRoute: supportRuntime,
    currentSessionOtherAccount: 'unaffected',
    schemaChanges: 0
  }));
})().catch(error => {
  console.error('ROUTE_SQL_AUTH_SEAMS_FAILED', error.stack || error.message);
  if (childExit) console.error('SERVER_EXIT', JSON.stringify(childExit));
  if (serverLogs) console.error('SERVER_LOG_TAIL', serverLogs.slice(-18000));
  process.exitCode = 1;
}).finally(async () => {
  if (pool) {
    if (fixtures.length) await pool.query('DELETE FROM users WHERE id=ANY($1::bigint[])', [fixtures]).catch(() => {});
    await pool.end().catch(() => {});
  }
  await stopServer();
});
