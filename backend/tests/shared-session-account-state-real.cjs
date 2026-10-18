'use strict';
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { Pool } = require('pg');
const path = require('node:path');
const crypto = require('node:crypto');

const port = 5197;
const base = `http://127.0.0.1:${port}`;
const child = spawn(process.execPath, ['server.js'], {
  cwd: path.join(__dirname, '..'),
  env: { ...process.env, PORT: String(port), NODE_ENV: 'test', HOWDI_PREVIEW_SANDBOX: '1' },
  stdio: ['ignore', 'pipe', 'pipe']
});
let logs = '';
let exit = null;
child.stdout.on('data', d => { logs += d.toString(); });
child.stderr.on('data', d => { logs += d.toString(); });
child.on('exit', (code, signal) => { exit = { code, signal }; });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const suffix = crypto.randomBytes(8).toString('hex');
let pool;

async function http(method, route, token, body) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(base + route, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: response.status, body: await response.json().catch(() => null) };
}
async function makeAccount(label, { isActive = true, status = 'ACTIVE', sessionActive = true, expired = false } = {}) {
  const user = (await pool.query(
    `INSERT INTO users(full_name,email,password_hash,is_active,account_status)
     VALUES($1,$2,'fixture',$3,$4) RETURNING id`,
    [label, `${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${suffix}@example.test`, isActive, status]
  )).rows[0];
  const token = `ss-state-${suffix}-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  const session = (await pool.query(
    `INSERT INTO user_sessions(user_id,session_token,is_active,expires_at)
     VALUES($1,$2,$3,CASE WHEN $4 THEN NOW()-INTERVAL '1 minute' ELSE NOW()+INTERVAL '2 hours' END)
     RETURNING id`, [user.id, token, sessionActive, expired]
  )).rows[0];
  const worker = (await pool.query(
    `INSERT INTO works_workers(worker_code,full_name,phone,user_id,email,kyc_status,skill_status,account_status,availability,availability_status,active)
     VALUES($1,$2,$3,$4,$5,'verified','verified','active','offline','offline',TRUE) RETURNING id`,
    [`SS-${suffix}-${label}`, label, `9${String(user.id).padStart(9, '0').slice(-9)}`, user.id, `${label.toLowerCase()}-${suffix}@worker.test`]
  )).rows[0];
  return { id: Number(user.id), token, sessionId: session.id, workerId: Number(worker.id) };
}

(async () => {
  let ready = false;
  for (let i = 0; i < 240 && !ready; i++) {
    if (exit) throw new Error(`SERVER_EXITED_BEFORE_READY ${JSON.stringify(exit)}\n${logs.slice(-10000)}`);
    try { ready = (await fetch(base + '/api/health')).status === 200; } catch {}
    if (!ready) await sleep(500);
  }
  if (!ready) throw new Error(`SERVER_START_TIMEOUT\n${logs.slice(-16000)}`);
  pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 4 });
  let schemaReady = false;
  for (let i = 0; i < 240 && !schemaReady; i++) {
    try {
      schemaReady = !!(await pool.query(`SELECT 1 FROM information_schema.tables WHERE table_schema=current_schema() AND table_name='works_workers'`)).rowCount;
    } catch {}
    if (!schemaReady) await sleep(500);
  }
  assert(schemaReady, 'AUTHORITATIVE_WORKER_SCHEMA_NOT_READY');

  const activeA = await makeAccount('State A');
  const activeB = await makeAccount('State B');
  const aBefore = await http('GET', '/api/worker/me', activeA.token);
  const bBefore = await http('GET', '/api/worker/me', activeB.token);
  assert.equal(aBefore.status, 200, `ACTIVE_A_DENIED ${JSON.stringify(aBefore.body)}`);
  assert.equal(bBefore.status, 200, `ACTIVE_B_DENIED ${JSON.stringify(bBefore.body)}`);
  assert.equal(aBefore.body.worker.workerCode, `SS-${suffix}-State A`);
  assert.equal(bBefore.body.worker.workerCode, `SS-${suffix}-State B`);

  const spoof = await http('POST', '/api/worker/status', activeA.token, {
    status: 'busy', user_id: activeB.id, actor_id: activeB.id,
    worker_id: activeB.workerId, worker_code: `SS-${suffix}-State B`
  });
  assert.equal(spoof.status, 200, `ACTIVE_STATUS_UPDATE_FAILED ${JSON.stringify(spoof.body)}`);
  const ownersAfterSpoof = (await pool.query(
    `SELECT user_id,availability_status FROM works_workers WHERE id=ANY($1::bigint[]) ORDER BY id`,
    [[activeA.workerId, activeB.workerId]]
  )).rows;
  assert.equal(String(ownersAfterSpoof[0].user_id), String(activeA.id));
  assert.equal(String(ownersAfterSpoof[0].availability_status), 'busy');
  assert.equal(String(ownersAfterSpoof[1].user_id), String(activeB.id));
  assert.equal(String(ownersAfterSpoof[1].availability_status || 'offline'), 'offline');

  await pool.query(`UPDATE users SET account_status='SUSPENDED' WHERE id=$1`, [activeA.id]);
  const suspendedWorker = await http('GET', '/api/worker/me', activeA.token);
  const suspendedStatus = await http('POST', '/api/worker/status', activeA.token, { status: 'online', user_id: activeB.id });
  const suspendedAuth = await http('GET', '/api/auth/session', activeA.token);
  const suspendedContext = await http('POST', '/api/auth/context/select', activeA.token, { organizationId: '1', user_id: activeB.id, actor_id: activeB.id });
  assert.equal(suspendedWorker.status, 401, `SUSPENDED_OLD_SESSION_WORKER_ACCESS ${JSON.stringify(suspendedWorker.body)}`);
  assert.equal(suspendedStatus.status, 401, `SUSPENDED_OLD_SESSION_WORKER_MUTATION ${JSON.stringify(suspendedStatus.body)}`);
  assert.equal(suspendedAuth.status, 401, `SUSPENDED_AUTH_CONTEXT_ACCESS ${JSON.stringify(suspendedAuth.body)}`);
  assert.equal(suspendedContext.status, 401, `SUSPENDED_CONTEXT_SELECTION_BYPASS ${JSON.stringify(suspendedContext.body)}`);
  assert.equal((await pool.query('SELECT availability_status FROM works_workers WHERE id=$1', [activeA.workerId])).rows[0].availability_status, 'busy');
  assert.equal((await http('GET', '/api/worker/me', activeB.token)).status, 200, 'OTHER_ACTIVE_USER_AFFECTED');

  const states = ['SUSPENDED', 'BLOCKED', 'INACTIVE', 'DELETED', 'PENDING'];
  const rejectedStates = [];
  for (const status of states) {
    const account = await makeAccount(`State ${status}`, { status });
    const result = await http('GET', '/api/worker/me', account.token);
    assert.equal(result.status, 401, `ACCOUNT_STATE_ALLOWED ${status} ${JSON.stringify(result.body)}`);
    rejectedStates.push(status);
  }
  const inactivePerson = await makeAccount('State inactive flag', { isActive: false, status: 'ACTIVE' });
  assert.equal((await http('GET', '/api/worker/me', inactivePerson.token)).status, 401, 'INACTIVE_PERSON_ALLOWED');
  const inactiveSession = await makeAccount('State inactive session', { sessionActive: false });
  assert.equal((await http('GET', '/api/worker/me', inactiveSession.token)).status, 401, 'INACTIVE_SESSION_ALLOWED');
  const expiredSession = await makeAccount('State expired session', { expired: true });
  assert.equal((await http('GET', '/api/worker/me', expiredSession.token)).status, 401, 'EXPIRED_SESSION_ALLOWED');

  const race = await makeAccount('State race');
  assert.equal((await http('GET', '/api/worker/me', race.token)).status, 200);
  const raceOutcomes = await Promise.all([
    ...Array.from({ length: 12 }, () => http('GET', '/api/worker/me', race.token)),
    pool.query(`UPDATE users SET account_status='SUSPENDED' WHERE id=$1`, [race.id])
  ]);
  const overlappingStatuses = raceOutcomes.slice(0, 12).map(result => result.status);
  assert(overlappingStatuses.every(status => status === 200 || status === 401), `UNEXPECTED_RACE_RESPONSES ${JSON.stringify(overlappingStatuses)}`);
  const afterCommit = await http('GET', '/api/worker/me', race.token);
  assert.equal(afterCommit.status, 401, `POST_COMMIT_STALE_SESSION_ALLOWED ${JSON.stringify(afterCommit.body)}`);
  const persisted = (await pool.query(`SELECT u.account_status,u.is_active,s.is_active session_active,s.expires_at FROM users u JOIN user_sessions s ON s.user_id=u.id WHERE s.id=$1`, [race.sessionId])).rows[0];
  assert.equal(persisted.account_status, 'SUSPENDED');
  assert.equal(persisted.is_active, true);
  assert.equal(persisted.session_active, true);

  console.log(JSON.stringify({
    ok: true,
    scenario: 'shared-session-account-state-real-http-postgresql',
    cases: 40,
    activePersonalSession: 'PASS',
    activeOtherUserUnaffected: 'PASS',
    clientActorWorkerUserSpoof: 'PASS',
    suspendedOldSessionDeniedOnLegacyWorkerReadAndWrite: 'PASS',
    suspendedContextEndpointsDenied: 'PASS',
    accountStatesDenied: rejectedStates,
    inactivePersonDenied: true,
    inactiveSessionDenied: true,
    expiredSessionDenied: true,
    suspensionRequestRace: { simultaneousRequests: 12, outcomes: overlappingStatuses, subsequentAfterCommit: afterCommit.status, sessionRemainsActive: persisted.session_active },
    dbEvidence: { suspendedAccountStillHasActiveSession: true, workerMutationDidNotRunAfterSuspension: true }
  }));
})().catch(error => {
  console.error('SHARED_SESSION_ACCOUNT_STATE_FAILED', error.stack || error.message);
  if (exit) console.error('SERVER_EXIT', JSON.stringify(exit));
  if (logs) console.error('SERVER_LOG_TAIL', logs.slice(-20000));
  process.exitCode = 1;
}).finally(async () => {
  if (pool) await pool.end().catch(() => {});
  if (child.exitCode === null) {
    child.kill('SIGTERM');
    await Promise.race([
      new Promise(resolve => child.once('exit', resolve)),
      sleep(3000).then(() => { child.kill('SIGKILL'); })
    ]);
  }
});
