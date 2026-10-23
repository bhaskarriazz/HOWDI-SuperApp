'use strict';
// OTP-4 delivery adapter (LOCAL SECURITY CANDIDATE). No SMS or WhatsApp provider is connected, so the only modes are:
//   none       (default, and the ONLY mode allowed when NODE_ENV=production): the code is issued and never written anywhere.
//   test-file  automated tests only: requires NODE_ENV exactly "test" or "development" AND HOWDI_OTP_DELIVERY=test-file
//              (HOWDI_DEV_OTP_LOG=1 is accepted as the older spelling). Writes {phone, code, at} to backend/.dev-otp-log.jsonl
//              (git-ignored) with file mode 0600. It is never used for staging, preview or unset NODE_ENV.
// Production start-up refuses to run if any test delivery setting is present (fail closed), so a configuration mistake cannot
// turn code logging on. Codes are never written to console logs, API responses, analytics or audit records.
const fs = require('node:fs');
const path = require('node:path');

const TEST_ENVS = new Set(['test', 'development']);
const FILE = path.join(__dirname, '.dev-otp-log.jsonl');
const nodeEnv = (env) => String(env.NODE_ENV || '').trim().toLowerCase();
const requested = (env) => {
  const m = String(env.HOWDI_OTP_DELIVERY || '').trim().toLowerCase();
  if (m) return m;
  return String(env.HOWDI_DEV_OTP_LOG || '').trim() === '1' ? 'test-file' : 'none';
};

function deliveryMode(env = process.env) {
  const m = requested(env);
  if (m === 'test-file' && TEST_ENVS.has(nodeEnv(env))) return 'test-file';
  return 'none';
}

// Start-up check: { ok, message }. In production any non-"none" delivery setting (or the old flag) stops the server.
function startupCheck(env = process.env) {
  const m = requested(env);
  if (nodeEnv(env) === 'production' && (m !== 'none' || env.HOWDI_DEV_OTP_LOG !== undefined)) {
    return { ok: false, message: 'Test OTP delivery settings (HOWDI_OTP_DELIVERY / HOWDI_DEV_OTP_LOG) are present in production. The server will not start until they are removed.' };
  }
  if (!['none', 'test-file'].includes(m)) return { ok: false, message: `Unknown HOWDI_OTP_DELIVERY "${m}". Allowed: none, test-file (tests only). No SMS or WhatsApp provider is connected.` };
  return { ok: true, mode: deliveryMode(env) };
}

// Returns { delivered: false, channel: 'not_connected' } — no real delivery exists. In test-file mode the code is recorded for
// the test runner only.
function deliver({ phone, code }, env = process.env) {
  if (deliveryMode(env) === 'test-file') {
    try {
      fs.appendFileSync(FILE, JSON.stringify({ phone, code, at: new Date().toISOString() }) + '\n', { mode: 0o600 });
    } catch { /* never log the code or its failure details */ }
  }
  return { delivered: false, channel: 'not_connected' };
}

module.exports = { deliveryMode, startupCheck, deliver, FILE };
