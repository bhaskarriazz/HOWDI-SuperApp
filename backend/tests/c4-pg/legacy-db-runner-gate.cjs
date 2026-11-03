'use strict';

// These legacy suites use one connection identity for both database creation
// and the HTTP application, and boot server.js with startup DDL still enabled.
// Validate the only approved setup target, then keep execution closed until a
// migration-backed restricted-runtime path has been reviewed.
const guard = require('./target-guard.cjs');

const SETUP_KEYS = Object.freeze({
  AUTHZ: 'AUTHZ_SETUP_PG_URL',
  WORKER: 'WORKER_SETUP_PG_URL',
  LEARN: 'LEARN_SETUP_PG_URL',
});

function rejectUntilMigrated(suite, env = process.env) {
  const key = SETUP_KEYS[suite];
  if (!key) throw new Error('C4_LEGACY_RUNNER_UNKNOWN');
  guard.validateLegacyRegressionTarget({ ...env, REGRESSION_PG_URL: env[key] });
  throw new Error('C4_SCHEMA_BOOTSTRAP_NOT_AVAILABLE');
}

module.exports = { rejectUntilMigrated };
