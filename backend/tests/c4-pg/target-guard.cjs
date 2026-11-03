'use strict';

// Standalone C4 target validation. This module is deliberately pure: no pg, net,
// child-process, dotenv, filesystem, or application imports.
const TARGET = Object.freeze({
  host: '127.0.0.1',
  port: 55433,
  identityDb: 'howdi_q012c_c4_identity_20261103_preview',
  orgDb: 'howdi_q012c_c4_org_20261103_preview',
});

const AMBIENT_LIBPQ = Object.freeze([
  'PGHOST', 'PGHOSTADDR', 'PGPORT', 'PGDATABASE', 'PGUSER', 'PGPASSWORD',
  'PGPASSFILE', 'PGSERVICE', 'PGSERVICEFILE', 'PGOPTIONS', 'PGAPPNAME',
  'PGSSLMODE', 'PGCHANNELBINDING', 'PGCONNECT_TIMEOUT', 'PGTARGETSESSIONATTRS',
]);
const CHILD_OS_ENV = Object.freeze(['PATH', 'Path', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'HOME', 'USERPROFILE']);
const EPHEMERAL_IDENTITY_RUNNERS = Object.freeze({
  OTP4: 'howdi_otp4',
  SR04: 'howdi_sr04',
});

function reject(code) {
  const error = new Error(`C4_TARGET_REJECTED:${code}`);
  error.code = code;
  throw error;
}

function assertNoAmbientLibpq(env = process.env) {
  for (const key of AMBIENT_LIBPQ) {
    if (Object.prototype.hasOwnProperty.call(env, key) && String(env[key] ?? '') !== '') reject(`AMBIENT_${key}`);
  }
  return true;
}

function required(env, key) {
  if (typeof env[key] !== 'string' || env[key].trim() === '') reject(`MISSING_${key}`);
  return env[key];
}

function validateDatabaseUrl(key, raw, { database, role }) {
  if (typeof raw !== 'string' || raw.trim() === '') reject(`MISSING_${key}`);
  let url;
  try { url = new URL(raw); } catch { reject(`INVALID_${key}`); }
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) reject(`SCHEME_${key}`);
  if (url.hostname !== TARGET.host) reject(`HOST_${key}`);
  if (url.port !== String(TARGET.port)) reject(`PORT_${key}`);
  let dbName; let user;
  try {
    dbName = decodeURIComponent(url.pathname.slice(1));
    user = decodeURIComponent(url.username);
  } catch { reject(`ENCODING_${key}`); }
  if (dbName !== database) reject(`DATABASE_${key}`);
  if (user !== role) reject(`ROLE_${key}`);
  if (!url.password) reject(`PASSWORD_REQUIRED_${key}`);
  if (url.search || url.hash) reject(`URL_OPTIONS_${key}`);
  return Object.freeze({ host: url.hostname, port: Number(url.port), database: dbName, role: user });
}

function validateIdentityTargets(env = process.env, { runnerKey = 'SIGNUP_PG_URL', appKey = 'SIGNUP_APP_PG_URL' } = {}) {
  assertNoAmbientLibpq(env);
  const runnerUrl = required(env, runnerKey);
  const appUrl = required(env, appKey);
  validateDatabaseUrl(runnerKey, runnerUrl, { database: TARGET.identityDb, role: 'howdi_c4_test_runner' });
  validateDatabaseUrl(appKey, appUrl, { database: TARGET.identityDb, role: 'howdi_c4_app' });
  return Object.freeze({ runnerUrl, appUrl });
}

function validateOrganisationUrl(key, raw) {
  return validateDatabaseUrl(key, raw, { database: TARGET.orgDb, role: 'howdi_app' });
}

function validateOrganisationTargets(env = process.env) {
  assertNoAmbientLibpq(env);
  const appUrl = required(env, 'ORG_TEST_APP_URL');
  const migratorUrl = required(env, 'ORG_TEST_MIGRATOR_URL');
  validateDatabaseUrl('ORG_TEST_APP_URL', appUrl, { database: TARGET.orgDb, role: 'howdi_app' });
  validateDatabaseUrl('ORG_TEST_MIGRATOR_URL', migratorUrl, { database: TARGET.orgDb, role: 'howdi_migrator' });
  if (env.ORG_TEST_SUPERUSER_URL) {
    validateDatabaseUrl('ORG_TEST_SUPERUSER_URL', env.ORG_TEST_SUPERUSER_URL,
      { database: TARGET.orgDb, role: 'howdi_c4_cluster_admin' });
  }
  return Object.freeze({ appUrl, migratorUrl, setupUrl: env.ORG_TEST_SUPERUSER_URL || null });
}

function validateMfaTargets(env = process.env, prefix = 'ADM_MFA', suitePrefix = 'howdi_mfa', pid = process.pid) {
  assertNoAmbientLibpq(env);
  if (!['ADM_MFA', 'ADM_MFA_CTL'].includes(prefix)) reject('MFA_PREFIX');
  if (!['howdi_mfa', 'howdi_mfactl'].includes(suitePrefix)) reject('MFA_DATABASE_PREFIX');
  if (!Number.isSafeInteger(pid) || pid < 1) reject('MFA_PROCESS_ID');
  const setupUrl = required(env, `${prefix}_PG_URL`);
  const testerBaseUrl = required(env, `${prefix}_TESTER_PG_URL`);
  const appBaseUrl = required(env, `${prefix}_APP_PG_URL`);
  validateDatabaseUrl(`${prefix}_PG_URL`, setupUrl, { database: 'postgres', role: 'howdi_c4_cluster_admin' });
  validateDatabaseUrl(`${prefix}_TESTER_PG_URL`, testerBaseUrl, { database: TARGET.identityDb, role: 'howdi_c4_test_runner' });
  validateDatabaseUrl(`${prefix}_APP_PG_URL`, appBaseUrl, { database: TARGET.identityDb, role: 'howdi_c4_app' });
  const database = `${suitePrefix}_${pid}_preview`;
  const testerUrl = new URL(testerBaseUrl); testerUrl.pathname = `/${database}`;
  const appUrl = new URL(appBaseUrl); appUrl.pathname = `/${database}`;
  validateDatabaseUrl(`${prefix}_TESTER_PG_URL(derived)`, testerUrl.toString(), { database, role: 'howdi_c4_test_runner' });
  validateDatabaseUrl(`${prefix}_APP_PG_URL(derived)`, appUrl.toString(), { database, role: 'howdi_c4_app' });
  return Object.freeze({ setupUrl, testerUrl: testerUrl.toString(), appUrl: appUrl.toString(), database });
}

// Validate a runner that creates and later drops one uniquely named database.
// Setup, test assertions, and the HTTP server use separate database roles.
function validateEphemeralIdentityTargets(env = process.env, { suite, database, pid = process.pid } = {}) {
  assertNoAmbientLibpq(env);
  const databasePrefix = EPHEMERAL_IDENTITY_RUNNERS[suite];
  if (!databasePrefix) reject('EPHEMERAL_RUNNER');
  if (!Number.isSafeInteger(pid) || pid < 1) reject('EPHEMERAL_PROCESS_ID');
  if (typeof database !== 'string' || !new RegExp(`^${databasePrefix}_${pid}_[a-f0-9]{8}_preview$`).test(database)) {
    reject('EPHEMERAL_DATABASE_NAME');
  }

  const setupUrl = required(env, `${suite}_SETUP_PG_URL`);
  const testerBaseUrl = required(env, `${suite}_TESTER_PG_URL`);
  const appBaseUrl = required(env, `${suite}_APP_PG_URL`);
  validateDatabaseUrl(`${suite}_SETUP_PG_URL`, setupUrl, { database: 'postgres', role: 'howdi_c4_cluster_admin' });
  validateDatabaseUrl(`${suite}_TESTER_PG_URL`, testerBaseUrl,
    { database: TARGET.identityDb, role: 'howdi_c4_test_runner' });
  validateDatabaseUrl(`${suite}_APP_PG_URL`, appBaseUrl,
    { database: TARGET.identityDb, role: 'howdi_c4_app' });

  const testerUrl = new URL(testerBaseUrl); testerUrl.pathname = `/${database}`;
  const appUrl = new URL(appBaseUrl); appUrl.pathname = `/${database}`;
  validateDatabaseUrl(`${suite}_TESTER_PG_URL(derived)`, testerUrl.toString(),
    { database, role: 'howdi_c4_test_runner' });
  validateDatabaseUrl(`${suite}_APP_PG_URL(derived)`, appUrl.toString(),
    { database, role: 'howdi_c4_app' });
  return Object.freeze({ setupUrl, testerUrl: testerUrl.toString(), appUrl: appUrl.toString(), database });
}

function validateActualServerTargets(env = process.env) {
  assertNoAmbientLibpq(env);
  const testerUrl = required(env, 'ORG_SERVER_TESTER_DB_URL');
  const identityAppUrl = required(env, 'ORG_SERVER_LEGACY_DB_URL');
  const orgAppUrl = required(env, 'ORG_SERVER_ORG_DB_URL');
  validateDatabaseUrl('ORG_SERVER_TESTER_DB_URL', testerUrl, { database: TARGET.identityDb, role: 'howdi_c4_test_runner' });
  validateDatabaseUrl('ORG_SERVER_LEGACY_DB_URL', identityAppUrl, { database: TARGET.identityDb, role: 'howdi_c4_app' });
  validateOrganisationUrl('ORG_SERVER_ORG_DB_URL', orgAppUrl);
  return Object.freeze({ testerUrl, identityAppUrl, orgAppUrl });
}

// The legacy base/head regression driver is destructive by design. Pin its
// database-creation connection to the approved C4 disposable cluster's
// maintenance database and synthetic setup identity before it can load `pg`.
function validateLegacyRegressionTarget(env = process.env) {
  assertNoAmbientLibpq(env);
  const url = required(env, 'REGRESSION_PG_URL');
  validateDatabaseUrl('REGRESSION_PG_URL', url, { database: 'postgres', role: 'howdi_c4_cluster_admin' });
  return Object.freeze({ url, host: TARGET.host, port: TARGET.port, database: 'postgres', role: 'howdi_c4_cluster_admin' });
}

function validateLocalHttpTarget(key, raw) {
  if (typeof raw !== 'string' || raw.trim() === '') reject(`MISSING_${key}`);
  let url;
  try { url = new URL(raw); } catch { reject(`INVALID_${key}`); }
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !url.port || url.username || url.password || url.search || url.hash || !['', '/'].includes(url.pathname)) reject(`HTTP_TARGET_${key}`);
  const port = Number(url.port);
  if (!Number.isSafeInteger(port) || port < 49152 || port > 65535 || [5432, 5433, 55432, TARGET.port].includes(port)) reject(`HTTP_PORT_${key}`);
  return Object.freeze({ host: url.hostname, port });
}

// Build a server-child environment from OS necessities plus explicit synthetic
// overrides. Host credentials, service URLs, NODE_OPTIONS and payment/provider
// configuration are deliberately not inherited.
function isolatedServerEnv(overrides = {}, source = process.env) {
  const env = {};
  for (const key of CHILD_OS_ENV) if (typeof source[key] === 'string' && source[key] !== '') env[key] = source[key];
  for (const [key, value] of Object.entries(overrides)) if (value !== undefined) env[key] = String(value);
  for (const key of AMBIENT_LIBPQ) delete env[key];
  return env;
}

module.exports = { TARGET, AMBIENT_LIBPQ, assertNoAmbientLibpq, validateDatabaseUrl,
  validateIdentityTargets, validateOrganisationTargets, validateOrganisationUrl, validateMfaTargets,
  validateEphemeralIdentityTargets, validateActualServerTargets, validateLegacyRegressionTarget,
  validateLocalHttpTarget, isolatedServerEnv };
