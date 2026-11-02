'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('./target-guard.cjs');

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
  const env = { ADM_MFA_PG_URL: dbUrl('howdi_c4_test_runner', 'postgres'),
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

test('local HTTP target is explicit loopback-only and excludes database/default ports', () => {
  assert.deepEqual(G.validateLocalHttpTarget('BASE', 'http://127.0.0.1:55434'), { host: '127.0.0.1', port: 55434 });
  for (const raw of ['https://127.0.0.1:55434', 'http://localhost:55434', 'http://192.0.2.4:55434',
    'http://[::1]:55434', 'http://127.0.0.1:5432', 'http://127.0.0.1:55433',
    'http://127.0.0.1:55434/api', 'http://user@127.0.0.1:55434']) {
    assert.throws(() => G.validateLocalHttpTarget('BASE', raw));
  }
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
