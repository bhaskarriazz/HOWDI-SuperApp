'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const G = require('./target-guard.cjs');
const O = require('./otp-checkout-guard.cjs');
const LR = require('./legacy-runner-guard.cjs');

const dbUrl = (role, db, host = G.TARGET.host, port = G.TARGET.port) =>
  `postgresql://${encodeURIComponent(role)}:synthetic%40password@${host}:${port}/${db}`;

test('accepts only the explicitly named Identity and Organisation targets and roles', () => {
  const i = G.validateIdentityTargets({
    SIGNUP_PG_URL: dbUrl('howdi_c4_test_runner', G.TARGET.identityDb),
    SIGNUP_APP_PG_URL: dbUrl('howdi_c4_app', G.TARGET.identityDb),
  });
  assert.equal(new URL(i.runnerUrl).hostname, '127.0.0.1');
  const o = G.validateOrganisationTargets({
    ORG_TEST_APP_URL: dbUrl('howdi_app', G.TARGET.orgDb),
    ORG_TEST_MIGRATOR_URL: dbUrl('howdi_migrator', G.TARGET.orgDb),
  });
  assert.equal(new URL(o.appUrl).pathname.slice(1), G.TARGET.orgDb);
});

test('legacy regression target is pinned to the C4 loopback maintenance database and setup role', () => {
  const accepted = G.validateLegacyRegressionTarget({ REGRESSION_PG_URL: dbUrl('howdi_c4_cluster_admin', 'postgres') });
  assert.deepEqual({ host: accepted.host, port: accepted.port, database: accepted.database, role: accepted.role },
    { host: '127.0.0.1', port: 55433, database: 'postgres', role: 'howdi_c4_cluster_admin' });
  for (const raw of [null, dbUrl('howdi_c4_cluster_admin', 'postgres', 'db.example'),
    dbUrl('howdi_c4_cluster_admin', 'postgres', '127.0.0.1', 5432),
    dbUrl('howdi_c4_app', 'postgres'), dbUrl('howdi_c4_cluster_admin', 'production')]) {
    assert.throws(() => G.validateLegacyRegressionTarget(raw ? { REGRESSION_PG_URL: raw } : {}));
  }
  assert.throws(() => G.validateLegacyRegressionTarget({ REGRESSION_PG_URL: dbUrl('howdi_c4_cluster_admin', 'postgres'), PGHOST: 'db.example' }), /AMBIENT_PGHOST/);
});

test('K5A and K5B require separate pinned setup, migrator, and restricted app identities', () => {
  for (const prefix of ['K5A', 'K5B']) {
    const env = {
      [`${prefix}_SETUP_PG_URL`]: dbUrl('howdi_c4_cluster_admin', 'postgres'),
      [`${prefix}_MIGRATOR_PG_URL`]: dbUrl('howdi_migrator', G.TARGET.identityDb),
      [`${prefix}_APP_PG_URL`]: dbUrl('howdi_c4_app', G.TARGET.identityDb),
    };
    assert.deepEqual(Object.keys(LR.validateRunnerTargets(prefix, env)).sort(), ['appUrl', 'migratorUrl', 'setupUrl']);
    for (const key of Object.keys(env)) {
      const invalid = { ...env, [key]: dbUrl('wrong_role', key.includes('SETUP') ? 'postgres' : G.TARGET.identityDb) };
      assert.throws(() => LR.validateRunnerTargets(prefix, invalid));
    }
    assert.throws(() => LR.validateRunnerTargets(prefix, { ...env, PGHOST: 'remote.invalid' }), /AMBIENT_PGHOST/);
  }
  assert.throws(() => LR.validateRunnerTargets('K5C', {}), /RUNNER/);
});

test('K5A and K5B entrypoints reject before loading database or child-process modules', () => {
  const Module = require('node:module');
  const entries = [['../k5a-pg/run.cjs', /MISSING_K5A_SETUP_PG_URL/],
    ['../k5a-pg/lib.cjs', /MISSING_K5A_SETUP_PG_URL/],
    ['../k5b-pg/run-all.cjs', /MISSING_K5B_SETUP_PG_URL/],
    ['../k5b-pg/lib.cjs', /MISSING_K5B_SETUP_PG_URL/]];
  const keys = ['K5A_SETUP_PG_URL', 'K5A_MIGRATOR_PG_URL', 'K5A_APP_PG_URL',
    'K5B_SETUP_PG_URL', 'K5B_MIGRATOR_PG_URL', 'K5B_APP_PG_URL', ...G.AMBIENT_LIBPQ];
  const previous = new Map(keys.map((key) => [key, process.env[key]]));
  for (const key of keys) delete process.env[key];
  const original = Module._load; const unexpected = [];
  Module._load = function (request, parent, isMain) {
    if (['pg', 'dotenv', 'node:child_process', 'child_process'].includes(request)) {
      unexpected.push(request); throw new Error(`UNEXPECTED_MODULE:${request}`);
    }
    return original.call(this, request, parent, isMain);
  };
  try {
    for (const [entry, expected] of entries) {
      const resolved = require.resolve(entry); delete require.cache[resolved];
      assert.throws(() => require(resolved), expected);
      delete require.cache[resolved];
    }
    assert.deepEqual(unexpected, []);
  } finally {
    Module._load = original;
    for (const [key, value] of previous) if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});

test('rejects missing, malformed, and non-PostgreSQL URLs without echoing input', () => {
  assert.throws(() => G.validateIdentityTargets({}), /MISSING_SIGNUP_PG_URL/);
  assert.throws(() => G.validateDatabaseUrl('URL', 'not-a-url', { database: G.TARGET.identityDb, role: 'howdi_c4_app' }), /INVALID_URL/);
  assert.throws(() => G.validateDatabaseUrl('URL', 'https://127.0.0.1:55433/db', { database: 'db', role: 'x' }), /SCHEME_URL/);
  assert.throws(() => G.validateDatabaseUrl('URL', 'secret-should-not-appear', { database: 'db', role: 'x' }), (e) => !e.message.includes('secret-should-not-appear'));
});

for (const key of G.AMBIENT_LIBPQ) test(`rejects ambient ${key}`, () => {
  assert.throws(() => G.assertNoAmbientLibpq({ [key]: 'do-not-print' }), new RegExp(`AMBIENT_${key}`));
});

test('rejects remote and IPv6 hosts, unexpected ports/databases, and prohibited roles', () => {
  const expected = { database: G.TARGET.identityDb, role: 'howdi_c4_app' };
  assert.throws(() => G.validateDatabaseUrl('URL', dbUrl('howdi_c4_app', expected.database, 'db.example.test'), expected), /HOST_URL/);
  assert.throws(() => G.validateDatabaseUrl('URL', dbUrl('howdi_c4_app', expected.database, '[::1]'), expected), /HOST_URL/);
  assert.throws(() => G.validateDatabaseUrl('URL', dbUrl('howdi_c4_app', expected.database, '127.0.0.1', 5432), expected), /PORT_URL/);
  assert.throws(() => G.validateDatabaseUrl('URL', dbUrl('howdi_c4_app', 'production'), expected), /DATABASE_URL/);
  for (const role of ['postgres', 'howdi_admin_owner', 'howdi_migrator', 'howdi_org_owner']) {
    assert.throws(() => G.validateDatabaseUrl('URL', dbUrl(role, expected.database), expected), /ROLE_URL/);
  }
});

test('rejects missing passwords, query overrides, fragments, encoded path tricks, and double slashes', () => {
  assert.throws(() => G.validateDatabaseUrl('URL', `postgres://howdi_c4_app@127.0.0.1:55433/${G.TARGET.identityDb}`,
    { database: G.TARGET.identityDb, role: 'howdi_c4_app' }), /PASSWORD_REQUIRED_URL/);
  assert.throws(() => G.validateDatabaseUrl('URL', dbUrl('howdi_c4_app', G.TARGET.identityDb) + '?host=remote',
    { database: G.TARGET.identityDb, role: 'howdi_c4_app' }), /URL_OPTIONS_URL/);
  assert.throws(() => G.validateDatabaseUrl('URL', dbUrl('howdi_c4_app', G.TARGET.identityDb) + '#fragment',
    { database: G.TARGET.identityDb, role: 'howdi_c4_app' }), /URL_OPTIONS_URL/);
  assert.throws(() => G.validateDatabaseUrl('URL', dbUrl('howdi_c4_app', 'wrong%2F..%2Fdb'),
    { database: G.TARGET.identityDb, role: 'howdi_c4_app' }), /DATABASE_URL/);
  assert.throws(() => G.validateDatabaseUrl('URL', `postgresql://howdi_c4_app:synthetic%40password@127.0.0.1:55433//${G.TARGET.identityDb}`,
    { database: G.TARGET.identityDb, role: 'howdi_c4_app' }), /DATABASE_URL/);
});

test('MFA targets derive only the suite and current PID disposable database', () => {
  const pid = 24680;
  const env = { ADM_MFA_PG_URL: dbUrl('howdi_c4_cluster_admin', 'postgres'),
    ADM_MFA_TESTER_PG_URL: dbUrl('howdi_c4_test_runner', G.TARGET.identityDb),
    ADM_MFA_APP_PG_URL: dbUrl('howdi_c4_app', G.TARGET.identityDb) };
  const result = G.validateMfaTargets(env, 'ADM_MFA', 'howdi_mfa', pid);
  assert.equal(result.database, 'howdi_mfa_24680_preview');
  assert.equal(new URL(result.testerUrl).pathname, '/howdi_mfa_24680_preview');
  assert.equal(new URL(result.appUrl).pathname, '/howdi_mfa_24680_preview');
  assert.throws(() => G.validateMfaTargets(env, 'OTHER', 'howdi_mfa', pid), /MFA_PREFIX/);
  assert.throws(() => G.validateMfaTargets(env, 'ADM_MFA', 'anything', pid), /MFA_DATABASE_PREFIX/);
  assert.throws(() => G.validateMfaTargets(env, 'ADM_MFA', 'howdi_mfa', 0), /MFA_PROCESS_ID/);
});

test('an invalid target rejects before the mocked pool constructor or destructive callback', () => {
  let poolCalls = 0; let destructiveCalls = 0;
  const runnerBoundary = (env) => {
    const targets = G.validateIdentityTargets(env);
    poolCalls += 1; // represents Pool construction after validation
    destructiveCalls += targets.runnerUrl ? 1 : 0; // represents the runner's first mutation
  };
  const unsafe = { SIGNUP_PG_URL: dbUrl('howdi_c4_test_runner', G.TARGET.identityDb, 'db.example.test'),
    SIGNUP_APP_PG_URL: dbUrl('howdi_c4_app', G.TARGET.identityDb) };
  assert.throws(() => runnerBoundary(unsafe), /HOST_SIGNUP_PG_URL/);
  assert.equal(poolCalls, 0);
  assert.equal(destructiveCalls, 0);
});

test('real runner entrypoints reject missing targets before pg loads or spawn executes', () => {
  const Module = require('node:module');
  const keys = [...G.AMBIENT_LIBPQ, 'DATABASE_URL','APP_DATABASE_URL','ORG_DATABASE_URL','BASE','OTP_LOG',
    'SIGNUP_PG_URL','SIGNUP_APP_PG_URL','ORG_TEST_APP_URL','ORG_TEST_MIGRATOR_URL','ORG_TEST_SUPERUSER_URL',
    'ADM_MFA_PG_URL','ADM_MFA_TESTER_PG_URL','ADM_MFA_APP_PG_URL','ADM_MFA_CTL_PG_URL',
    'ADM_MFA_CTL_TESTER_PG_URL','ADM_MFA_CTL_APP_PG_URL','ORG_SERVER_TESTER_DB_URL',
    'ORG_SERVER_LEGACY_DB_URL','ORG_SERVER_ORG_DB_URL','C4_SOURCE_CHECKOUT_ROOT','C4_DISPOSABLE_CHECKOUT_ROOT'];
  const previous = new Map(keys.map((key) => [key, process.env[key]]));
  for (const key of keys) delete process.env[key];
  const original = Module._load; let pgLoads = 0; let processStarts = 0;
  Module._load = function (request, parent, isMain) {
    if (request === 'pg') { pgLoads += 1; throw new Error('unexpected pg load'); }
    if (request === 'node:child_process' || request === 'child_process') {
      const fake = { spawn() { processStarts += 1; throw new Error('unexpected spawn'); }, spawnSync() { processStarts += 1; throw new Error('unexpected spawnSync'); } };
      return fake;
    }
    return original.call(this, request, parent, isMain);
  };
  try {
    for (const [entry, expected] of [
      ['../signup-pg/run.cjs', /MISSING_SIGNUP_PG_URL/],
      ['../org-pg/run.cjs', /MISSING_ORG_TEST_APP_URL/],
      ['../org-pg/server/actual-server.test.cjs', /MISSING_ORG_SERVER_TESTER_DB_URL/],
      ['../admin-mfa-enforcement.test.cjs', /MISSING_ADM_MFA_PG_URL/],
      ['../admin-mfa-controls.test.cjs', /MISSING_ADM_MFA_CTL_PG_URL/],
      ['../onboarding-persona-pg/run.cjs', /MISSING_DATABASE_URL/],
    ]) {
      const resolved = require.resolve(entry); delete require.cache[resolved];
      assert.throws(() => require(entry), expected, entry);
      delete require.cache[resolved];
    }
    assert.equal(pgLoads, 0);
    assert.equal(processStarts, 0);
  } finally {
    Module._load = original;
    for (const [key, value] of previous) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  }
});

test('OTP checkout must be separate and fixed-path evidence must be absent; no file operations occur', () => {
  const env = { sourceRoot: 'C:/repo/source', checkoutRoot: 'C:/Users/Test/AppData/Local/HOWDI/c4/checkout',
    backendRoot: 'C:/Users/Test/AppData/Local/HOWDI/c4/checkout/backend',
    otpPath: 'C:/Users/Test/AppData/Local/HOWDI/c4/checkout/backend/.dev-otp-log.jsonl',
    otpExists: false, otpIsSymlink: false };
  assert.equal(O.validateOtpCheckout(env).otpPath, path.resolve(env.otpPath));
  assert.throws(() => O.validateOtpCheckout({ ...env, checkoutRoot: env.sourceRoot }), /CHECKOUT_NOT_SEPARATE/);
  assert.throws(() => O.validateOtpCheckout({ ...env, backendRoot: 'C:/repo/source/backend' }), /BACKEND_ROOT_MISMATCH/);
  assert.throws(() => O.validateOtpCheckout({ ...env, otpPath: 'C:/tmp/.dev-otp-log.jsonl' }), /OTP_PATH_MISMATCH/);
  assert.throws(() => O.validateOtpCheckout({ ...env, otpExists: true }), /OTP_EVIDENCE_EXISTS/);
  assert.equal(O.validateOtpCheckout({ ...env, otpExists: true, otpIsRegularFile: true, otpSize: 8, allowExistingEvidence: true }).otpPath, path.resolve(env.otpPath));
  assert.throws(() => O.validateOtpCheckout({ ...env, otpExists: false, allowExistingEvidence: true }), /OTP_EVIDENCE_REQUIRED/);
  assert.throws(() => O.validateOtpCheckout({ ...env, otpExists: true, allowExistingEvidence: true }), /OTP_NOT_REGULAR_FILE/);
  assert.throws(() => O.validateOtpCheckout({ ...env, otpExists: true, otpIsRegularFile: true, otpSize: 8, otpAliasesSource: true, allowExistingEvidence: true }), /OTP_SOURCE_HARDLINK/);
  assert.throws(() => O.validateOtpCheckout({ ...env, otpIsSymlink: true }), /OTP_SYMLINK/);
});

test('local HTTP target is explicit loopback-only and excludes database/default ports', () => {
  assert.deepEqual(G.validateLocalHttpTarget('BASE', 'http://127.0.0.1:56000'), { host: '127.0.0.1', port: 56000 });
  for (const raw of ['https://127.0.0.1:55434', 'http://localhost:55434', 'http://192.0.2.4:55434',
    'http://[::1]:55434', 'http://127.0.0.1:5432', 'http://127.0.0.1:55433', 'http://127.0.0.1:5000', 'http://127.0.0.1:5900',
    'http://127.0.0.1:49151',
    'http://127.0.0.1:55434/api', 'http://user@127.0.0.1:55434']) {
    assert.throws(() => G.validateLocalHttpTarget('BASE', raw));
  }
});

test('server child env contains only OS essentials and explicit synthetic overrides', () => {
  const env = G.isolatedServerEnv({ DATABASE_URL: 'synthetic-target', NODE_ENV: 'test' }, {
    PATH: 'safe-path', HOME: 'safe-home', DATABASE_URL: 'postgres://production.invalid/prod',
    HOWDI_ORG_DATABASE_URL: 'postgres://production.invalid/org', RAZORPAY_KEY_SECRET: 'must-not-pass',
    AWS_SECRET_ACCESS_KEY: 'must-not-pass', NODE_OPTIONS: '--require hostile.js', PGHOST: 'production.invalid',
  });
  assert.deepEqual(env, { PATH: 'safe-path', HOME: 'safe-home', DATABASE_URL: 'synthetic-target', NODE_ENV: 'test' });
});

test('rejection path works with database and network modules stubbed to throw', () => {
  const Module = require('node:module');
  const original = Module._load;
  const blocked = new Set(['pg', 'net', 'node:net', 'tls', 'node:tls', 'child_process', 'node:child_process']);
  Module._load = function (request, parent, isMain) {
    if (blocked.has(request)) throw new Error(`forbidden dependency loaded: ${request}`);
    return original.call(this, request, parent, isMain);
  };
  try {
    const modulePath = require.resolve('./target-guard.cjs');
    delete require.cache[modulePath];
    const FreshGuard = require('./target-guard.cjs');
    assert.throws(() => FreshGuard.validateIdentityTargets({}), /MISSING_SIGNUP_PG_URL/);
    assert.throws(() => FreshGuard.validateOrganisationTargets({ ORG_TEST_APP_URL: 'bad' }), /MISSING_ORG_TEST_MIGRATOR_URL/);
  } finally { Module._load = original; }
});

test('C4 runners validate targets before clients, server spawns, or destructive SQL', () => {
  const file = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
  const signup = file('signup-pg/run.cjs');
  assert.ok(signup.indexOf('validateIdentityTargets') < signup.indexOf("require('pg')"));
  assert.ok(signup.indexOf('validateOtpCheckout') < signup.indexOf("require('pg')"));
  assert.ok(signup.indexOf('validateIdentityTargets') < signup.indexOf('spawn('));
  assert.match(signup, /env:\s*guard\.isolatedServerEnv\(/);
  const orgRun = file('org-pg/run.cjs');
  assert.ok(orgRun.indexOf('validateOrganisationTargets') < orgRun.indexOf('spawnSync('));
  assert.match(orgRun, /const testEnv = c4Guard\.isolatedServerEnv\(/);
  const orgLib = file('org-pg/lib.cjs');
  assert.ok(orgLib.indexOf('validateOrganisationTargets') < orgLib.indexOf("require('pg')"));
  for (const runner of ['admin-mfa-enforcement.test.cjs', 'admin-mfa-controls.test.cjs']) {
    const source = file(runner);
    assert.ok(source.indexOf('validateMfaTargets') < source.indexOf("require('pg')"));
    assert.ok(source.indexOf('validateMfaTargets') < source.indexOf('new Pool'));
    assert.ok(source.indexOf('validateMfaTargets') < source.indexOf('spawn('));
    assert.ok(source.indexOf('validateMfaTargets') < source.indexOf('DROP DATABASE'));
  }
  const server = file('org-pg/server/actual-server.test.cjs');
  assert.ok(server.indexOf('validateActualServerTargets') < server.indexOf("require('pg')"));
  assert.ok(server.indexOf('validateActualServerTargets') < server.indexOf('spawn('));
  assert.match(server, /const BASE_ENV = c4Guard\.isolatedServerEnv\(\)/);
  for (const runner of ['admin-mfa-enforcement.test.cjs','admin-mfa-controls.test.cjs']) {
    assert.match(file(runner), /env:\s*c4Guard\.isolatedServerEnv\(/, runner);
  }
  for (const runner of ['run.cjs','account-lifecycle.cjs','kisan-grant.cjs','kisan-security.cjs','password-add.cjs','password-reset.cjs','reviewer-link.cjs','identity-restore.cjs']) {
    const source = file(`onboarding-persona-pg/${runner}`);
    assert.ok(source.indexOf('validateIdentityHttpRunner') < source.indexOf("require('pg')"), runner);
    assert.ok(!source.includes('postgres@127.0.0.1:54330'), `unsafe fallback in ${runner}`);
  }
  const sessions = file('onboarding-persona-pg/sessions.cjs');
  assert.ok(sessions.indexOf('validateHttpOtpRunner') < sessions.indexOf('fetch('));
  assert.ok(!sessions.includes("process.env.BASE || 'http://127.0.0.1:5000'"));
});

test('legacy regression entrypoint has no reachable database or child-process operation', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'org-pg', 'regression', 'legacy-regression.cjs'), 'utf8');
  assert.ok(source.indexOf('validateLegacyRegressionTarget') < source.indexOf('validateOutputTargets'));
  assert.doesNotMatch(source, /require\(['"](?:pg|node:child_process|child_process)['"]\)/);
  assert.doesNotMatch(source, /DROP\s+DATABASE|CREATE\s+DATABASE|spawnSync|\bspawn\(/i);
  assert.doesNotMatch(source, /rmSync|cpSync|writeFileSync|openSync|mkdirSync/);
  assert.match(source, /LEGACY_REGRESSION_CHILD_RUNNERS_NOT_ISOLATED/);
  assert.match(source, /LEGACY_G1_OUTPUTS_NOT_ISOLATED/);
});

test('K5A and K5B cannot load dotenv, pg, or child processes pending role-safe bootstrap', () => {
  for (const [file, stopCode] of [['../k5a-pg/run.cjs', 'C4_SCHEMA_BOOTSTRAP_NOT_AVAILABLE'],
    ['../k5a-pg/lib.cjs', 'C4_SCHEMA_BOOTSTRAP_NOT_AVAILABLE'],
    ['../k5b-pg/run-all.cjs', 'C4_SCHEMA_BOOTSTRAP_NOT_AVAILABLE'],
    ['../k5b-pg/lib.cjs', 'C4_SCHEMA_BOOTSTRAP_NOT_AVAILABLE']]) {
    const source = fs.readFileSync(path.join(__dirname, file), 'utf8');
    assert.match(source, /validateRunnerTargets/);
    assert.match(source, new RegExp(stopCode));
    assert.doesNotMatch(source, /require\(['"](?:pg|dotenv|node:child_process|child_process)['"]\)/);
    assert.doesNotMatch(source, /DROP\s+DATABASE|CREATE\s+DATABASE|spawnSync|\bspawn\(/i);
  }
});

test('valid-looking K5A/K5B role configuration still stops before connection or spawn', () => {
  const Module = require('node:module');
  const keys = ['K5A_SETUP_PG_URL', 'K5A_MIGRATOR_PG_URL', 'K5A_APP_PG_URL',
    'K5B_SETUP_PG_URL', 'K5B_MIGRATOR_PG_URL', 'K5B_APP_PG_URL', ...G.AMBIENT_LIBPQ];
  const previous = new Map(keys.map((key) => [key, process.env[key]]));
  const url = (role, db) => dbUrl(role, db);
  for (const prefix of ['K5A', 'K5B']) {
    process.env[`${prefix}_SETUP_PG_URL`] = url('howdi_c4_cluster_admin', 'postgres');
    process.env[`${prefix}_MIGRATOR_PG_URL`] = url('howdi_migrator', G.TARGET.identityDb);
    process.env[`${prefix}_APP_PG_URL`] = url('howdi_c4_app', G.TARGET.identityDb);
  }
  for (const key of G.AMBIENT_LIBPQ) delete process.env[key];
  const original = Module._load; const unexpected = [];
  Module._load = function (request, parent, isMain) {
    if (['pg', 'dotenv', 'node:child_process', 'child_process'].includes(request)) {
      unexpected.push(request); throw new Error(`UNEXPECTED_MODULE:${request}`);
    }
    return original.call(this, request, parent, isMain);
  };
  try {
    for (const entry of ['../k5a-pg/run.cjs', '../k5a-pg/lib.cjs', '../k5b-pg/run-all.cjs', '../k5b-pg/lib.cjs']) {
      const resolved = require.resolve(entry); delete require.cache[resolved];
      assert.throws(() => require(resolved), /C4_SCHEMA_BOOTSTRAP_NOT_AVAILABLE/);
      delete require.cache[resolved];
    }
    assert.deepEqual(unexpected, []);
  } finally {
    Module._load = original;
    for (const [key, value] of previous) if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});
