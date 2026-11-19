'use strict';
const fs = require('node:fs');
const https = require('node:https');
const path = require('node:path');
const { OTP, isWellFormedCode } = require('./security-sr04.cjs');

const TEST_ENVS = new Set(['test', 'development']);
const CUSTOMER_PURPOSES = new Set([OTP.PURPOSE_LOGIN, 'signup', 'password_reset', 'password_add', 'account_reactivate', 'account_close']);
const FILE = path.join(__dirname, '.dev-otp-log.jsonl');
const nodeEnv = (env) => String(env.NODE_ENV || '').trim().toLowerCase();
const requested = (env) => {
  const m = String(env.HOWDI_OTP_DELIVERY || '').trim().toLowerCase();
  if (m) return m;
  return String(env.HOWDI_DEV_OTP_LOG || '').trim() === '1' ? 'test-file' : 'none';
};

function gatewayConfig(env) {
  const token = env.HOWDI_PHONE_OTP_GATEWAY_TOKEN;
  if (typeof token !== 'string' || !/^[!-~]{24,2048}$/.test(token)) return null;
  try {
    const url = new URL(env.HOWDI_PHONE_OTP_GATEWAY_URL);
    if (url.protocol !== 'https:' || url.port || url.username || url.password || url.search || url.hash || url.pathname === '/') return null;
    return { url, token };
  } catch { return null; }
}

function deliveryMode(env = process.env) {
  const m = requested(env);
  if (m === 'test-file' && TEST_ENVS.has(nodeEnv(env))) return 'test-file';
  if (m === 'customer-https' && gatewayConfig(env)) return 'customer-https';
  return 'none';
}

function startupCheck(env = process.env) {
  const m = requested(env);
  if (nodeEnv(env) === 'production' && (m === 'test-file' || env.HOWDI_DEV_OTP_LOG !== undefined)) {
    return { ok: false, message: 'Test OTP delivery settings (HOWDI_OTP_DELIVERY / HOWDI_DEV_OTP_LOG) are present in production. The server will not start until they are removed.' };
  }
  if (!['none', 'test-file', 'customer-https'].includes(m)) return { ok: false, message: 'Unknown OTP delivery mode.' };
  if (m === 'customer-https' && !gatewayConfig(env)) {
    return { ok: false, message: 'Customer phone delivery requires an approved HTTPS gateway and a protected gateway token.' };
  }
  return { ok: true, mode: deliveryMode(env) };
}

function customerChannel(env = process.env) {
  return deliveryMode(env) === 'customer-https' ? 'sms' : 'not_connected';
}

function sendToGateway(config, phone, code, purpose) {
  const payload = JSON.stringify({ to: '+91' + phone, code, purpose, expires_in: OTP.TTL_MINUTES * 60 });
  return new Promise(resolve => {
    const finish = outcome => resolve({ accepted: outcome === 'accepted', channel: 'sms', outcome });
    try {
      const req = https.request(config.url, {
        method: 'POST', minVersion: 'TLSv1.2', rejectUnauthorized: true, signal: AbortSignal.timeout(5000),
        headers: { Authorization: 'Bearer ' + config.token, 'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload) },
      }, res => {
        const status = res.statusCode;
        // Only the approved gateway's 202 confirms acceptance. Discard all provider response data.
        finish(status === 202 ? 'accepted' : status >= 400 && status < 500 ? 'rejected' : 'uncertain');
        res.destroy();
      });
      req.on('error', () => finish('uncertain'));
      req.end(payload);
    } catch { finish('unavailable'); }
  });
}

function deliver({ phone, code, customerPurpose }, env = process.env) {
  const mode = deliveryMode(env);
  if (mode === 'test-file') {
    try {
      fs.appendFileSync(FILE, JSON.stringify({ phone, code, at: new Date().toISOString() }) + '\n', { mode: 0o600 });
    } catch { /* never log the code or its failure details */ }
  }
  if (mode === 'customer-https' && CUSTOMER_PURPOSES.has(customerPurpose) &&
      typeof phone === 'string' && /^[0-9]{10}$/.test(phone) &&
      typeof code === 'string' && isWellFormedCode(code)) {
    return sendToGateway(gatewayConfig(env), phone, code, customerPurpose);
  }
  return { delivered: false, channel: 'not_connected' };
}

module.exports = { deliveryMode, startupCheck, customerChannel, deliver, FILE };
