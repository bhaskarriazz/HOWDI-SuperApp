'use strict';

// Offline-only boundary for legacy K5A/K5B regression entrypoints. It checks
// the three distinct identities required by the approved C4 role model, but
// intentionally does not connect or authorize execution of legacy startup-DDL
// suites. A reviewed migration/bootstrap path is still missing.
const base = require('./target-guard.cjs');

function fail(code) {
  const error = new Error(`C4_LEGACY_RUNNER_REJECTED:${code}`);
  error.code = code;
  throw error;
}

function validateRunnerTargets(prefix, env = process.env) {
  if (!['K5A', 'K5B'].includes(prefix)) fail('RUNNER');
  base.assertNoAmbientLibpq(env);
  const setupUrl = env[`${prefix}_SETUP_PG_URL`];
  const migratorUrl = env[`${prefix}_MIGRATOR_PG_URL`];
  const appUrl = env[`${prefix}_APP_PG_URL`];
  if (typeof setupUrl !== 'string' || !setupUrl.trim()) fail(`MISSING_${prefix}_SETUP_PG_URL`);
  if (typeof migratorUrl !== 'string' || !migratorUrl.trim()) fail(`MISSING_${prefix}_MIGRATOR_PG_URL`);
  if (typeof appUrl !== 'string' || !appUrl.trim()) fail(`MISSING_${prefix}_APP_PG_URL`);

  base.validateDatabaseUrl(`${prefix}_SETUP_PG_URL`, setupUrl,
    { database: 'postgres', role: 'howdi_c4_cluster_admin' });
  base.validateDatabaseUrl(`${prefix}_MIGRATOR_PG_URL`, migratorUrl,
    { database: base.TARGET.identityDb, role: 'howdi_migrator' });
  base.validateDatabaseUrl(`${prefix}_APP_PG_URL`, appUrl,
    { database: base.TARGET.identityDb, role: 'howdi_c4_app' });
  return Object.freeze({ setupUrl, migratorUrl, appUrl });
}

module.exports = { validateRunnerTargets };
