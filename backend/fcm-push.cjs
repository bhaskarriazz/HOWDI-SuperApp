'use strict';
/**
 * fcm-push.cjs — HOWDI FCM HTTP v1 Push Utility
 * ------------------------------------------------
 * Zero extra npm dependencies. Uses only Node.js built-ins:
 *   • crypto   — RS256 JWT signing for Google OAuth2 service-account access tokens
 *   • https    — HTTP calls to Google's token endpoint and FCM API
 *
 * Free Tier compliance:
 *   • FCM HTTP v1 API is free; no Blaze/paid plan required.
 *   • No Firebase Admin SDK installed — we implement the JWT + REST flow directly.
 *   • Tokens are cached in memory (1-hour window) to minimise token-endpoint calls.
 *
 * Required environment variables (never committed to source):
 *   HOWDI_FCM_PROJECT_ID         — Firebase project ID  (e.g. "howdi-superapp-beta")
 *   HOWDI_FCM_CLIENT_EMAIL       — service-account email from JSON key file
 *   HOWDI_FCM_PRIVATE_KEY        — PEM private key from JSON key file (newlines as \n)
 *
 * Usage:
 *   const fcm = require('./fcm-push.cjs');
 *   await fcm.sendToToken(token, { title, body, data });
 *   await fcm.sendToUser(pool, userId, { title, body, data });   // all active tokens
 */

const crypto  = require('crypto');
const https   = require('https');

// ─── Config ──────────────────────────────────────────────────────────────────

const PROJECT_ID    = (process.env.HOWDI_FCM_PROJECT_ID    || '').trim();
const CLIENT_EMAIL  = (process.env.HOWDI_FCM_CLIENT_EMAIL  || '').trim();
const RAW_PEM       = (process.env.HOWDI_FCM_PRIVATE_KEY   || '').replace(/\\n/g, '\n');

const FCM_SCOPE     = 'https://www.googleapis.com/auth/firebase.messaging';
const TOKEN_URL     = 'https://oauth2.googleapis.com/token';
const FCM_SEND_URL  = (projectId) =>
  `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`;

// ─── Token cache ─────────────────────────────────────────────────────────────

let _cachedToken    = null;
let _tokenExpiresAt = 0;

function isConfigured() {
  return PROJECT_ID && CLIENT_EMAIL && RAW_PEM;
}

// ─── JWT helpers ─────────────────────────────────────────────────────────────

function base64url(buf) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

function makeJwt() {
  const now = Math.floor(Date.now() / 1000);
  const header  = { alg: 'RS256', typ: 'JWT' };
  const payload = {
    iss  : CLIENT_EMAIL,
    scope: FCM_SCOPE,
    aud  : TOKEN_URL,
    iat  : now,
    exp  : now + 3600,
  };
  const h = base64url(Buffer.from(JSON.stringify(header)));
  const p = base64url(Buffer.from(JSON.stringify(payload)));
  const unsigned = `${h}.${p}`;
  const sign = crypto.createSign('RSA-SHA256');
  sign.update(unsigned);
  const sig = base64url(sign.sign(RAW_PEM));
  return `${unsigned}.${sig}`;
}

// ─── HTTPS helper ─────────────────────────────────────────────────────────────

function httpsPost(url, body, headers) {
  return new Promise((resolve, reject) => {
    const payload = typeof body === 'string' ? body : JSON.stringify(body);
    const urlObj  = new URL(url);
    const opts = {
      hostname: urlObj.hostname,
      port    : 443,
      path    : urlObj.pathname + (urlObj.search || ''),
      method  : 'POST',
      headers : {
        'Content-Type'  : headers?.['Content-Type'] || 'application/json',
        'Content-Length': Buffer.byteLength(payload),
        ...(headers || {}),
      },
    };
    const req = https.request(opts, (res) => {
      let raw = '';
      res.on('data', (d) => { raw += d; });
      res.on('end', () => {
        let data = {};
        try { data = raw ? JSON.parse(raw) : {}; } catch {}
        resolve({ status: res.statusCode, data });
      });
    });
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

// ─── Access token acquisition ────────────────────────────────────────────────

async function getAccessToken() {
  if (_cachedToken && Date.now() < _tokenExpiresAt - 60_000) return _cachedToken;

  const jwt = makeJwt();
  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion  : jwt,
  }).toString();

  const { status, data } = await httpsPost(TOKEN_URL, body, {
    'Content-Type': 'application/x-www-form-urlencoded',
  });

  if (status !== 200 || !data.access_token) {
    throw new Error(`[FCM] Token fetch failed (${status}): ${JSON.stringify(data)}`);
  }

  _cachedToken    = data.access_token;
  _tokenExpiresAt = Date.now() + (data.expires_in || 3600) * 1000;
  return _cachedToken;
}

// ─── Core send primitives ─────────────────────────────────────────────────────

/**
 * Send a push notification to a single FCM registration token.
 *
 * @param {string} fcmToken - FCM device registration token
 * @param {{ title: string, body: string, data?: Record<string,string>, imageUrl?: string }} payload
 * @returns {{ success: boolean, messageId?: string, error?: string, staleToken?: boolean }}
 */
async function sendToToken(fcmToken, payload) {
  if (!isConfigured()) {
    console.warn('[FCM] Not configured — HOWDI_FCM_PROJECT_ID/CLIENT_EMAIL/PRIVATE_KEY missing. Skipping push.');
    return { success: false, error: 'FCM_NOT_CONFIGURED' };
  }

  const { title, body, data, imageUrl } = payload;
  const message = {
    token       : fcmToken,
    notification: { title: String(title || '').slice(0, 100), body: String(body || '').slice(0, 500) },
    // Extra k/v data passed to the app (all values must be strings)
    ...(data && Object.keys(data).length ? { data: sanitiseData(data) } : {}),
    // Platform-level options for web push
    webpush: {
      headers    : { Urgency: 'high' },
      notification: {
        ...(imageUrl ? { image: imageUrl } : {}),
        icon: '/icons/howdi-icon-192.png',
      },
      fcm_options: { link: data?.route || 'https://beta.howdi.in/' },
    },
  };

  try {
    const token = await getAccessToken();
    const { status, data: resp } = await httpsPost(
      FCM_SEND_URL(PROJECT_ID),
      { message, validate_only: false },
      { Authorization: `Bearer ${token}` },
    );

    if (status === 200) {
      return { success: true, messageId: resp.name };
    }

    // 410 / UNREGISTERED — caller should revoke this token from the DB
    const fcmCode = resp?.error?.details?.[0]?.errorCode || resp?.error?.status || '';
    const staleToken = status === 404 || fcmCode === 'UNREGISTERED';
    console.warn(`[FCM] Send failed (${status}) ${fcmCode}: token=${fcmToken.slice(0, 20)}…`);
    return { success: false, error: fcmCode || `HTTP_${status}`, staleToken };
  } catch (err) {
    console.error('[FCM] sendToToken error:', err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Send a push notification to ALL active device tokens for a given internal user ID.
 * Automatically revokes stale (UNREGISTERED) tokens from the DB.
 *
 * @param {import('pg').Pool} pool
 * @param {number|bigint} userId  — internal HOWDI user ID (never exposed publicly)
 * @param {{ title: string, body: string, data?: Record<string,string> }} payload
 * @returns {{ sent: number, failed: number, staleRevoked: number }}
 */
async function sendToUser(pool, userId, payload) {
  if (!isConfigured()) {
    return { sent: 0, failed: 0, staleRevoked: 0 };
  }

  let tokens;
  try {
    const r = await pool.query(
      `SELECT device.id, device.fcm_token FROM howdi_device_tokens device
       WHERE device.user_id = $1 AND device.revoked_at IS NULL
         AND device.last_seen_at > NOW() - INTERVAL '90 days'
         AND NOT EXISTS (
           SELECT 1 FROM howdi_device_tokens other
            WHERE other.fcm_token=device.fcm_token AND other.user_id<>device.user_id AND other.revoked_at IS NULL
         )
       ORDER BY device.last_seen_at DESC LIMIT 10`,
      [userId],
    );
    tokens = r.rows;
  } catch (err) {
    console.error('[FCM] DB token fetch error:', err.message);
    return { sent: 0, failed: 0, staleRevoked: 0 };
  }

  if (!tokens.length) return { sent: 0, failed: 0, staleRevoked: 0 };

  let sent = 0, failed = 0, staleRevoked = 0;
  for (const row of tokens) {
    const result = await sendToToken(row.fcm_token, payload);
    if (result.success) {
      sent++;
      // Bump last_seen (best-effort)
      pool.query(
        `UPDATE howdi_device_tokens SET last_seen_at = NOW() WHERE id = $1`,
        [row.id],
      ).catch(() => {});
    } else {
      failed++;
      if (result.staleToken) {
        staleRevoked++;
        pool.query(
          `UPDATE howdi_device_tokens SET revoked_at = NOW()
           WHERE id = $1 AND revoked_at IS NULL`,
          [row.id],
        ).catch(() => {});
      }
    }
  }
  return { sent, failed, staleRevoked };
}

/**
 * Quick broadcast helper — send to a list of internal userIds.
 * Returns aggregate counts.
 */
async function broadcast(pool, userIds, payload) {
  let sent = 0, failed = 0, staleRevoked = 0;
  for (const uid of userIds) {
    const r = await sendToUser(pool, uid, payload);
    sent         += r.sent;
    failed       += r.failed;
    staleRevoked += r.staleRevoked;
  }
  return { sent, failed, staleRevoked, userCount: userIds.length };
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function sanitiseData(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (k && typeof k === 'string') out[k] = String(v ?? '');
  }
  return out;
}

// ─── Exports ──────────────────────────────────────────────────────────────────

module.exports = {
  isConfigured,
  sendToToken,
  sendToUser,
  broadcast,
};
