'use strict';

// Read-only preflight for OTP suites that create a disposable database and
// write the fixed backend OTP log. This module never connects or mutates files.
const targets = require('./target-guard.cjs');
const { validateCheckout } = require('./runner-safety.cjs');

function validateOtpDatabaseRunner(env, backendRoot, options) {
  if (options && options.suite === 'SR04' && env.SR04_BASELINE_BACKEND) {
    throw new Error('C4_BASELINE_BACKEND_NOT_ISOLATED');
  }
  const databaseTargets = targets.validateEphemeralIdentityTargets(env, options);
  const checkout = validateCheckout(env, backendRoot, { allowOtpEvidence: false });
  return Object.freeze({ ...databaseTargets, checkout });
}

function validateStage2bRunner(env, backendRoot) {
  const nodeEnv = env.STAGE2B_NODE_ENV || 'development';
  if (!['development', 'test'].includes(nodeEnv)) throw new Error('C4_STAGE2B_NODE_ENV');
  const dummyProvider = env.STAGE2B_DUMMY_PROVIDER_SETTINGS || '0';
  if (!['0', '1'].includes(dummyProvider)) throw new Error('C4_STAGE2B_PROVIDER_MODE');
  const databaseTargets = targets.validateIdentityTargets(env, {
    runnerKey: 'STAGE2B_PG_URL', appKey: 'STAGE2B_APP_PG_URL',
  });
  let orgAppUrl = null;
  if (env.ORG_TEST_APP_URL) {
    targets.validateDatabaseUrl('ORG_TEST_APP_URL', env.ORG_TEST_APP_URL,
      { database: targets.TARGET.orgDb, role: 'howdi_app' });
    orgAppUrl = env.ORG_TEST_APP_URL;
  }
  const checkout = validateCheckout(env, backendRoot, { allowOtpEvidence: false });
  return Object.freeze({ ...databaseTargets, checkout, orgAppUrl, nodeEnv, dummyProvider });
}

module.exports = { validateOtpDatabaseRunner, validateStage2bRunner };
