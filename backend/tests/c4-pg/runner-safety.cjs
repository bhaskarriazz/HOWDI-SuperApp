'use strict';

// Read-only preflight shared by offline-prepared PostgreSQL/HTTP acceptance runners.
// It validates explicit targets and OTP paths; it never connects or mutates files.
const fs = require('node:fs');
const path = require('node:path');
const guard = require('./target-guard.cjs');
const { validateOtpCheckout } = require('./otp-checkout-guard.cjs');

function validateCheckout(env, backendRoot, { allowOtpEvidence = false } = {}) {
  const sourceRaw = env.C4_SOURCE_CHECKOUT_ROOT;
  const checkoutRaw = env.C4_DISPOSABLE_CHECKOUT_ROOT;
  if (typeof sourceRaw !== 'string' || !sourceRaw.trim() || typeof checkoutRaw !== 'string' || !checkoutRaw.trim()) {
    throw new Error('C4_CHECKOUT_ROOTS_REQUIRED');
  }
  const sourceRoot = fs.realpathSync(sourceRaw);
  const checkoutRoot = fs.realpathSync(checkoutRaw);
  const backend = fs.realpathSync(backendRoot);
  if (!fs.existsSync(path.join(sourceRoot, '.git')) || !fs.existsSync(path.join(checkoutRoot, '.git'))) {
    throw new Error('C4_GIT_CHECKOUT_REQUIRED');
  }
  // server.js calls dotenv.config() from its working directory. A disposable
  // checkout containing a repository .env could therefore override the
  // explicitly supplied synthetic environment before the app pool is created.
  if (fs.existsSync(path.join(backend, '.env'))) throw new Error('C4_REPOSITORY_DOTENV_FORBIDDEN');
  const expectedOtp = path.join(backend, '.dev-otp-log.jsonl');
  if (env.OTP_LOG !== expectedOtp) throw new Error('C4_OTP_LOG_PATH_REQUIRED');
  let otpExists = false; let otpIsSymlink = false; let otpIsRegularFile = false; let otpSize = 0; let otpAliasesSource = false;
  let otpStat = null;
  try { otpStat = fs.lstatSync(expectedOtp); otpExists = true; otpIsSymlink = otpStat.isSymbolicLink(); otpIsRegularFile = otpStat.isFile(); otpSize = otpStat.size; }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (otpExists && !otpIsSymlink) {
    try {
      const sourceStat = fs.lstatSync(path.join(sourceRoot, 'backend', '.dev-otp-log.jsonl'));
      otpAliasesSource = sourceStat.isFile() && otpStat.dev === sourceStat.dev && otpStat.ino === sourceStat.ino;
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  return validateOtpCheckout({ sourceRoot, checkoutRoot, backendRoot: backend, otpPath: expectedOtp,
    otpExists, otpIsSymlink, otpIsRegularFile, otpSize, otpAliasesSource,
    allowExistingEvidence: allowOtpEvidence });
}

function validateIdentityHttpRunner(env = process.env, backendRoot, { includeOrg = false, requireOtp = true } = {}) {
  const identity = guard.validateIdentityTargets(env, { runnerKey: 'DATABASE_URL', appKey: 'APP_DATABASE_URL' });
  const base = guard.validateLocalHttpTarget('BASE', env.BASE);
  const orgUrl = includeOrg ? guard.validateDatabaseUrl('ORG_DATABASE_URL', env.ORG_DATABASE_URL,
    { database: guard.TARGET.orgDb, role: 'howdi_c4_test_runner' }) : null;
  const otp = requireOtp ? validateCheckout(env, backendRoot, { allowOtpEvidence: true }) : null;
  return Object.freeze({ ...identity, base, orgUrl, otp });
}

function validateHttpOtpRunner(env = process.env, backendRoot) {
  const base = guard.validateLocalHttpTarget('BASE', env.BASE);
  const otp = validateCheckout(env, backendRoot, { allowOtpEvidence: true });
  return Object.freeze({ base, otp });
}

module.exports = { validateIdentityHttpRunner, validateHttpOtpRunner, validateCheckout };
