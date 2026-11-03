'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { validateOtpDatabaseRunner, validateStage2bRunner } = require('./otp-runner-safety.cjs');
const G = require('./target-guard.cjs');

const dbUrl = (role, db, host = G.TARGET.host, port = G.TARGET.port) =>
  `postgresql://${encodeURIComponent(role)}:synthetic%40password@${host}:${port}/${db}`;

function checkoutFixture(t, { otp = false, dotenv = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'howdi-c4-otp-guard-'));
  const sourceRoot = path.join(root, 'source');
  const checkoutRoot = path.join(root, 'checkout');
  const backendRoot = path.join(checkoutRoot, 'backend');
  fs.mkdirSync(path.join(sourceRoot, '.git'), { recursive: true });
  fs.mkdirSync(path.join(checkoutRoot, '.git'), { recursive: true });
  fs.mkdirSync(backendRoot, { recursive: true });
  const otpPath = path.join(backendRoot, '.dev-otp-log.jsonl');
  if (otp) fs.writeFileSync(otpPath, '{"synthetic":true}\n', { flag: 'wx' });
  if (dotenv) fs.writeFileSync(path.join(backendRoot, '.env'), 'DATABASE_URL=must-not-load\n', { flag: 'wx' });
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return { sourceRoot, checkoutRoot, backendRoot, otpPath };
}

function checkoutEnv(fixture) {
  return { C4_SOURCE_CHECKOUT_ROOT: fixture.sourceRoot, C4_DISPOSABLE_CHECKOUT_ROOT: fixture.checkoutRoot,
    OTP_LOG: fixture.otpPath };
}

function ephemeralEnv(suite) {
  const db = `howdi_${suite.toLowerCase()}_${process.pid}_deadbeef_preview`;
  return {
    [`${suite}_SETUP_PG_URL`]: dbUrl('howdi_c4_cluster_admin', 'postgres'),
    [`${suite}_TESTER_PG_URL`]: dbUrl('howdi_c4_test_runner', G.TARGET.identityDb),
    [`${suite}_APP_PG_URL`]: dbUrl('howdi_c4_app', G.TARGET.identityDb),
  };
}

test('OTP4 and SR04 require exact disposable target, separate roles, and a fresh checkout', (t) => {
  for (const suite of ['OTP4', 'SR04']) {
    const fixture = checkoutFixture(t);
    const env = { ...ephemeralEnv(suite), ...checkoutEnv(fixture) };
    const targets = validateOtpDatabaseRunner(env, fixture.backendRoot, {
      suite, database: `howdi_${suite.toLowerCase()}_${process.pid}_deadbeef_preview`, pid: process.pid,
    });
    assert.equal(new URL(targets.setupUrl).pathname, '/postgres');
    assert.equal(new URL(targets.testerUrl).username, 'howdi_c4_test_runner');
    assert.equal(new URL(targets.appUrl).username, 'howdi_c4_app');
    assert.equal(targets.checkout.otpPath, fixture.otpPath);
  }
});

test('OTP database target rejects remote host, wrong port, role, database prefix, and ambient libpq', (t) => {
  const fixture = checkoutFixture(t);
  const good = ephemeralEnv('OTP4');
  const database = `howdi_otp4_${process.pid}_deadbeef_preview`;
  const check = (env, db = database) => validateOtpDatabaseRunner({ ...env, ...checkoutEnv(fixture) }, fixture.backendRoot,
    { suite: 'OTP4', database: db, pid: process.pid });
  assert.throws(() => check({ ...good, OTP4_SETUP_PG_URL: dbUrl('howdi_c4_cluster_admin', 'postgres', 'db.invalid') }), /HOST_/);
  assert.throws(() => check({ ...good, OTP4_SETUP_PG_URL: dbUrl('howdi_c4_cluster_admin', 'postgres', G.TARGET.host, 5432) }), /PORT_/);
  assert.throws(() => check({ ...good, OTP4_APP_PG_URL: dbUrl('howdi_c4_cluster_admin', G.TARGET.identityDb) }), /ROLE_/);
  assert.throws(() => check(good, 'howdi_otp4_production'));
  assert.throws(() => check({ ...good, PGHOST: 'db.invalid' }), /AMBIENT_PGHOST/);
});

test('existing OTP evidence and repository dotenv block preflight without modifying either', (t) => {
  for (const mode of [{ otp: true }, { dotenv: true }]) {
    const fixture = checkoutFixture(t, mode);
    const env = { ...ephemeralEnv('SR04'), ...checkoutEnv(fixture) };
    const beforeOtp = fs.existsSync(fixture.otpPath) ? fs.readFileSync(fixture.otpPath, 'utf8') : null;
    const dotenvPath = path.join(fixture.backendRoot, '.env');
    const beforeDotenv = fs.existsSync(dotenvPath) ? fs.readFileSync(dotenvPath, 'utf8') : null;
    assert.throws(() => validateOtpDatabaseRunner(env, fixture.backendRoot, {
      suite: 'SR04', database: `howdi_sr04_${process.pid}_deadbeef_preview`, pid: process.pid,
    }));
    assert.equal(fs.existsSync(fixture.otpPath) ? fs.readFileSync(fixture.otpPath, 'utf8') : null, beforeOtp);
    assert.equal(fs.existsSync(dotenvPath) ? fs.readFileSync(dotenvPath, 'utf8') : null, beforeDotenv);
  }
});

test('SR04 baseline backend override is blocked until its checkout has a separate isolation review', (t) => {
  const fixture = checkoutFixture(t);
  const env = { ...ephemeralEnv('SR04'), ...checkoutEnv(fixture), SR04_BASELINE_BACKEND: 'C:/unreviewed/backend' };
  assert.throws(() => validateOtpDatabaseRunner(env, fixture.backendRoot, {
    suite: 'SR04', database: `howdi_sr04_${process.pid}_deadbeef_preview`, pid: process.pid,
  }), /C4_BASELINE_BACKEND_NOT_ISOLATED/);
});

test('Stage2B requires explicit app/test roles and a fresh disposable checkout', (t) => {
  const fixture = checkoutFixture(t);
  const env = { STAGE2B_PG_URL: dbUrl('howdi_c4_test_runner', G.TARGET.identityDb),
    STAGE2B_APP_PG_URL: dbUrl('howdi_c4_app', G.TARGET.identityDb), ...checkoutEnv(fixture) };
  const targets = validateStage2bRunner(env, fixture.backendRoot);
  assert.equal(new URL(targets.runnerUrl).username, 'howdi_c4_test_runner');
  assert.equal(new URL(targets.appUrl).username, 'howdi_c4_app');
  assert.throws(() => validateStage2bRunner({ ...env, STAGE2B_PG_URL: dbUrl('postgres', G.TARGET.identityDb) }, fixture.backendRoot), /ROLE_/);
});

test('Stage2B direct suite helper rejects missing targets before pg loads and has no HTTP fallback', () => {
  const Module = require('node:module');
  const file = path.join(__dirname, '..', 'stage2b-pg', 'lib.cjs');
  const source = fs.readFileSync(file, 'utf8');
  assert.ok(source.indexOf('validateIdentityTargets') < source.indexOf("require('pg')"));
  assert.ok(source.indexOf('validateLocalHttpTarget') < source.indexOf("require('pg')"));
  assert.doesNotMatch(source, /127\.0\.0\.1:5099/);
  const keys = ['STAGE2B_PG_URL', 'STAGE2B_APP_PG_URL', 'STAGE2B_BASE_URL', ...G.AMBIENT_LIBPQ];
  const previous = new Map(keys.map((key) => [key, process.env[key]]));
  for (const key of keys) delete process.env[key];
  const original = Module._load; const loaded = [];
  Module._load = function (request, parent, isMain) {
    if (request === 'pg') { loaded.push(request); throw new Error('PG_MODULE_REACHED'); }
    return original.call(this, request, parent, isMain);
  };
  try {
    const resolved = require.resolve(file); delete require.cache[resolved];
    assert.throws(() => require(resolved), /MISSING_STAGE2B_PG_URL/);
    delete require.cache[resolved];
    assert.deepEqual(loaded, []);
  } finally {
    Module._load = original;
    for (const [key, value] of previous) if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});

test('OTP runners validate targets before pg clients, file deletion, and child execution', () => {
  const files = ['otp4-pg/run.cjs', 'sr04-pg/run.cjs', 'stage2b-pg/run.cjs'];
  for (const name of files) {
    const source = fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
    const validation = source.indexOf(name === 'stage2b-pg/run.cjs' ? 'validateStage2bRunner' : 'validateOtpDatabaseRunner');
    assert.ok(validation >= 0, `${name} has no C4 preflight`);
    for (const action of ["require('pg')", 'new Pool', 'spawn(', 'spawnSync(']) {
      const at = source.indexOf(action);
      if (at >= 0) assert.ok(validation < at, `${name}: guard must precede ${action}`);
    }
    assert.doesNotMatch(source, /unlinkSync\s*\(\s*(?:OTP_FILE|otpFile\(\)|devOtpLogPath)/);
    assert.doesNotMatch(source, /env\s*:\s*\{\s*\.\.\.process\.env/);
  }
});
