'use strict';

// Offline preflight for the legacy Admin UI PostgreSQL/browser runner.
// The current runner has not been migrated to a verified schema-bootstrap and
// restricted-runtime model, so even valid-looking configuration stays closed.
const fs = require('node:fs');
const path = require('node:path');
const targets = require('./target-guard.cjs');
const checkoutSafety = require('./runner-safety.cjs');

function reject(code) {
  const error = new Error(`C4_ADMIN_UI_RUNNER_REJECTED:${code}`);
  error.code = code;
  throw error;
}

function required(env, key) {
  if (typeof env[key] !== 'string' || !env[key].trim()) reject(`MISSING_${key}`);
  return env[key];
}

function within(child, parent) {
  const relative = path.relative(parent, child);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function validateAdminUiRunner(env = process.env, { runnerFile, backendRoot } = {}) {
  targets.assertNoAmbientLibpq(env);
  const database = required(env, 'ADMIN_UI_DATABASE');
  if (!/^howdi_adminui_[a-f0-9]{12}_preview$/.test(database)) reject('DATABASE_NAME');
  const testUrl = required(env, 'ADMIN_UI_TEST_PG_URL');
  const appUrl = required(env, 'ADMIN_UI_APP_PG_URL');
  targets.validateDatabaseUrl('ADMIN_UI_TEST_PG_URL', testUrl,
    { database, role: 'howdi_c4_test_runner' });
  targets.validateDatabaseUrl('ADMIN_UI_APP_PG_URL', appUrl,
    { database, role: 'howdi_c4_app' });
  const base = targets.validateLocalHttpTarget('BASE', env.BASE);

  if (typeof runnerFile !== 'string' || !path.isAbsolute(runnerFile)) reject('RUNNER_PATH');
  const checkout = fs.realpathSync(required(env, 'C4_DISPOSABLE_CHECKOUT_ROOT'));
  const source = fs.realpathSync(required(env, 'C4_SOURCE_CHECKOUT_ROOT'));
  const backend = fs.realpathSync(required(env, 'C4_DISPOSABLE_BACKEND_ROOT'));
  if (backend !== path.join(checkout, 'backend')) reject('BACKEND_ROOT');
  const realRunner = fs.realpathSync(runnerFile);
  if (!within(realRunner, backend)) reject('RUNNER_OUTSIDE_DISPOSABLE_CHECKOUT');
  if (backendRoot && fs.realpathSync(backendRoot) !== backend) reject('RUNNER_BACKEND_MISMATCH');
  checkoutSafety.validateCheckout({ ...env, OTP_LOG: required(env, 'OTP_LOG') }, backend, { allowOtpEvidence: false });

  const dist = fs.realpathSync(required(env, 'DIST'));
  if (!within(dist, checkout) || !fs.statSync(dist).isDirectory()) reject('DIST_OUTSIDE_DISPOSABLE_CHECKOUT');

  const expectedOut = path.join(checkout, '.c4-output', 'admin-ui-org-review');
  const out = path.resolve(required(env, 'OUT'));
  if (out !== expectedOut) reject('OUTPUT_PATH');
  if (fs.existsSync(out)) reject('OUTPUT_ALREADY_EXISTS');
  const outputParent = path.dirname(out);
  if (fs.existsSync(outputParent)) {
    const realParent = fs.realpathSync(outputParent);
    if (!within(realParent, checkout) || !fs.statSync(realParent).isDirectory()) reject('OUTPUT_PARENT');
  }

  // Validation is deliberately not an execution authorization. The legacy
  // runner uses startup DDL and has not proven that its external server uses
  // ADMIN_UI_APP_PG_URL. Keep it disabled until that path is independently
  // reviewed and the database bootstrap is migrated.
  reject('SCHEMA_BOOTSTRAP_AND_SERVER_IDENTITY_UNVERIFIED');
}

module.exports = { validateAdminUiRunner };
