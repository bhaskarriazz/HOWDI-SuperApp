'use strict';

const { createHmac } = require('node:crypto');

const ROUTE = '/api/me/identity/storage-scope';
const SCOPE_DOMAIN = 'howdi:customer:local-account-storage:v1';
const DECIMAL_ID = /^[1-9]\d{0,18}$/;

function storageKey(secret) {
  if (typeof secret !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(secret)) return null;
  const key = Buffer.from(secret, 'base64url');
  return key.length === 32 && key.toString('base64url') === secret ? key : null;
}

function createCustomerAccountStorageScope({ getSessionUserFromRequest, sendJSON, secret }) {
  const key = storageKey(secret);
  const failure = (res, status, code) => sendJSON(res, status, { status: 'error', code });
  const unavailable = (res) => failure(res, 503, 'ACCOUNT_STORAGE_SCOPE_UNAVAILABLE');

  async function handle(req, res, url) {
    if (url.pathname !== ROUTE) return false;
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Authorization');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      failure(res, 405, 'METHOD_NOT_ALLOWED');
      return true;
    }
    if (url.search) {
      failure(res, 400, 'INVALID_ACCOUNT_STORAGE_SCOPE_PARAMETER');
      return true;
    }
    try {
      const owner = (await getSessionUserFromRequest(req))?.id;
      // Preserve canonical PostgreSQL bigint text without JS Number round-tripping.
      const id = typeof owner === 'string' || Number.isSafeInteger(owner) ? String(owner) : '';
      if (!DECIMAL_ID.test(id)) failure(res, 401, 'SIGN_IN_REQUIRED');
      else if (!key) unavailable(res);
      else {
        const scope = createHmac('sha256', key).update(SCOPE_DOMAIN).update('\0').update(id).digest('base64url');
        sendJSON(res, 200, { status: 'success', storage_scope: 'hs1.' + scope });
      }
    } catch {
      unavailable(res);
    }
    return true;
  }
  return { handle };
}

module.exports = { createCustomerAccountStorageScope };
