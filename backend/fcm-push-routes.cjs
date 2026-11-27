'use strict';
/**
 * fcm-push-routes.cjs — HOWDI FCM Device Token & Push Notification REST API
 * ---------------------------------------------------------------------------
 * Routes mounted at /api/push/v1 by server.js.
 *
 * Customer-facing (requires active session):
 *   POST   /api/push/v1/tokens               — register/refresh a device token
 *   DELETE /api/push/v1/tokens               — revoke current session's token
 *   POST   /api/push/v1/tokens/ping          — test push to current user (dev only)
 *
 * Admin-facing (requires ADMIN or SUPER_ADMIN role):
 *   POST   /api/push/v1/admin/send           — send push to a user by @public_username
 *   POST   /api/push/v1/admin/broadcast      — batch push to multiple usernames
 *   DELETE /api/push/v1/admin/tokens/prune   — prune stale tokens (90-day cutoff)
 *   GET    /api/push/v1/admin/status         — config status & token table summary
 *
 * Security model:
 *   • User IDs are never echoed in API responses; only public @username is shown.
 *   • Tokens are never returned to any caller after registration.
 *   • Rate-limited to 20 register calls per user per hour (DB counter).
 *   • MONEY_DISABLED respected — this module has no billing surface.
 */

const fcm = require('./fcm-push.cjs');
const { createHash } = require('node:crypto');
const { normalizeDeviceToken: validateToken } = require('./customer-session-revocation.cjs');

// ─── Validation helpers ───────────────────────────────────────────────────────

const VALID_PLATFORMS = new Set(['WEB', 'ANDROID', 'IOS']);

function validatePlatform(raw) {
  const p = String(raw || 'WEB').toUpperCase();
  return VALID_PLATFORMS.has(p) ? p : 'WEB';
}

function lockKey(namespace, value) {
  return createHash('sha256').update(namespace).update('\0').update(String(value)).digest().readBigInt64BE().toString();
}

async function registerDeviceToken(pool, actor, token, platform, bundle) {
  const client = await pool.connect();
  let clean = false;
  let discard;
  try {
    await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    await client.query("SET LOCAL lock_timeout = '3s'");
    // Hold the verified session row until registration finishes, so a concurrent logout either
    // revokes after the registration or makes the recheck fail before any device write.
    const active = await client.query(
      `SELECT 1 FROM user_sessions s JOIN users u ON u.id=s.user_id
        WHERE s.id=$1 AND s.user_id=$2 AND s.is_active=TRUE AND s.expires_at>NOW()
          AND u.is_active IS TRUE AND UPPER(TRIM(COALESCE(u.account_status,'')))='ACTIVE'
        FOR SHARE OF s`,
      [actor.__sr04SessionId, actor.id],
    );
    let outcome = 'AUTH_REQUIRED';
    if (active.rows.length) {
      // Locks are always acquired account first, then token. READ COMMITTED lets the lookup
      // after the lock see a registration that committed while this client waited.
      for (const key of [lockKey('howdi.fcm.account', actor.id), lockKey('howdi.fcm.token', token)]) {
        await client.query('SELECT pg_advisory_xact_lock($1::bigint)', [key]);
      }
      const conflict = await client.query(
        `SELECT 1 FROM howdi_device_tokens
          WHERE fcm_token=$1 AND user_id<>$2 AND revoked_at IS NULL LIMIT 1`,
        [token, actor.id],
      );
      outcome = 'DEVICE_TOKEN_IN_USE';
      if (!conflict.rows.length) {
        const rate = await client.query(
          `SELECT COUNT(*)::int AS cnt FROM howdi_device_tokens
            WHERE user_id=$1 AND created_at>NOW()-INTERVAL '1 hour'`,
          [actor.id],
        );
        outcome = 'RATE_LIMIT_EXCEEDED';
        if ((rate.rows[0]?.cnt || 0) < 20) {
          await client.query(
            `INSERT INTO howdi_device_tokens (user_id,fcm_token,platform,app_bundle,last_seen_at,updated_at)
             VALUES ($1,$2,$3,$4,NOW(),NOW())
             ON CONFLICT (user_id,fcm_token) DO UPDATE SET last_seen_at=NOW(),updated_at=NOW(),
               platform=EXCLUDED.platform,revoked_at=NULL`,
            [actor.id, token, platform, bundle],
          );
          outcome = null;
        }
      }
    }
    await client.query(outcome ? 'ROLLBACK' : 'COMMIT');
    clean = true;
    return outcome;
  } catch (error) {
    if (!clean) {
      try { await client.query('ROLLBACK'); } catch (rollbackError) { discard = rollbackError; }
    }
    throw error;
  } finally {
    client.release(discard);
  }
}

// ─── Runtime Table Check ───────────────────────────────────────────────────

/**
 * Verify howdi_device_tokens table exists without executing runtime DDL.
 * (Runtime connection howdi_b0_runtime lacks CREATE privilege; DDL applied via migration 0038).
 */
async function ensureSchema(pool) {
  try {
    await pool.query('SELECT 1 FROM howdi_device_tokens LIMIT 0');
    return true;
  } catch (e) {
    console.warn('[FCM] howdi_device_tokens table not yet present or unreadable:', e.message);
    return false;
  }
}

// ─── Route factory ───────────────────────────────────────────────────────────

/**
 * @param {{
 *   app: import('express').Express,
 *   pool: import('pg').Pool,
 *   getSessionUserFromRequest: Function,
 *   howdiRequireRoleV166C: Function,
 *   sendJSON: Function,
 * }} ctx
 */
function createFcmPushRoutes({ app, pool, getSessionUserFromRequest, howdiRequireRoleV166C, sendJSON }) {

  // ── Schema readiness check (non-blocking, zero runtime DDL) ─────────────
  ensureSchema(pool)
    .then((ready) => {
      if (ready) console.log('✅ HOWDI FCM — howdi_device_tokens table verified');
    })
    .catch((e) => console.error('[FCM] Schema check error:', e.message));

  // ── POST /api/push/v1/tokens ─────────────────────────────────────────────
  // Register or refresh a FCM device token for the authenticated user.
  app.post('/api/push/v1/tokens', async (req, res) => {
    try {
      const session = await getSessionUserFromRequest(req, { readOnly: true });
      if (!session?.id || !session.__sr04SessionId) return res.status(401).json({ ok: false, error: 'AUTH_REQUIRED' });

      const { token: rawToken, platform: rawPlatform, appBundle } = req.body || {};
      const fcmToken = validateToken(rawToken);
      if (!fcmToken) return res.status(400).json({ ok: false, error: 'INVALID_TOKEN' });
      const platform  = validatePlatform(rawPlatform);
      const bundle    = appBundle ? String(appBundle).slice(0, 255) : null;

      const outcome = await registerDeviceToken(pool, session, fcmToken, platform, bundle);
      if (outcome) {
        const status = { AUTH_REQUIRED: 401, DEVICE_TOKEN_IN_USE: 409, RATE_LIMIT_EXCEEDED: 429 }[outcome];
        return res.status(status).json({ ok: false, error: outcome });
      }

      res.json({ ok: true, registered: true, platform });
    } catch (e) {
      const code = String(e?.code || '');
      console.error('[FCM] register error:', /^[A-Z0-9]{5}$/.test(code) ? code : 'UNCLASSIFIED');
      if (['42P01', '42501', '55P03'].includes(code)) {
        return res.status(503).json({ ok: false, error: 'DEVICE_TOKEN_STORAGE_UNAVAILABLE' });
      }
      res.status(500).json({ ok: false, error: 'INTERNAL_ERROR' });
    }
  });

  // ── DELETE /api/push/v1/tokens ───────────────────────────────────────────
  // Revoke a specific token (logout / permission revoked on device).
  app.delete('/api/push/v1/tokens', async (req, res) => {
    try {
      const session = await getSessionUserFromRequest(req);
      const userId = session?.id || session?.userId;
      if (!userId) return res.status(401).json({ ok: false, error: 'AUTH_REQUIRED' });

      const { token: rawToken } = req.body || {};
      const fcmToken = validateToken(rawToken);
      if (!fcmToken) return res.status(400).json({ ok: false, error: 'INVALID_TOKEN' });

      await pool.query(
        `UPDATE howdi_device_tokens SET revoked_at = NOW()
         WHERE user_id = $1 AND fcm_token = $2 AND revoked_at IS NULL`,
        [userId, fcmToken],
      );
      res.json({ ok: true, revoked: true });
    } catch (e) {
      console.error('[FCM] revoke error:', e.message);
      res.status(500).json({ ok: false, error: 'INTERNAL_ERROR' });
    }
  });

  // ── POST /api/push/v1/tokens/ping ────────────────────────────────────────
  // Dev / test helper — sends a test push to ALL active tokens of the requesting user.
  app.post('/api/push/v1/tokens/ping', async (req, res) => {
    try {
      const session = await getSessionUserFromRequest(req);
      const userId = session?.id || session?.userId;
      if (!userId) return res.status(401).json({ ok: false, error: 'AUTH_REQUIRED' });

      if (!fcm.isConfigured()) {
        return res.json({
          ok: true,
          warning: 'FCM_NOT_CONFIGURED — set HOWDI_FCM_PROJECT_ID, HOWDI_FCM_CLIENT_EMAIL, HOWDI_FCM_PRIVATE_KEY',
          sent: 0,
        });
      }

      const result = await fcm.sendToUser(pool, userId, {
        title: '🔔 HOWDI Push Test',
        body : 'Your device is registered for HOWDI push notifications.',
        data : { type: 'PUSH_TEST', route: '/' },
      });

      res.json({ ok: true, ...result });
    } catch (e) {
      console.error('[FCM] ping error:', e.message);
      res.status(500).json({ ok: false, error: 'INTERNAL_ERROR' });
    }
  });

  // ── POST /api/push/v1/admin/send ─────────────────────────────────────────
  // Send a push notification to a user identified by @public_username.
  app.post('/api/push/v1/admin/send', async (req, res) => {
    try {
      const auth = await howdiRequireRoleV166C(req, res, ['ADMIN', 'SUPER_ADMIN']);
      if (!auth) return;

      const { username, title, body: bodyText, data: extraData, imageUrl } = req.body || {};
      if (!username || !title || !bodyText) {
        return res.status(400).json({ ok: false, error: 'MISSING_FIELDS', required: ['username', 'title', 'body'] });
      }

      // Resolve @public_username → internal user_id (join; never expose the ID)
      const userR = await pool.query(
        `SELECT u.id FROM users u
         JOIN howdi_connect_profiles p ON p.user_id = u.id
         WHERE LOWER(p.public_username) = LOWER($1)
         LIMIT 1`,
        [String(username).replace(/^@/, '').trim()],
      );
      if (!userR.rows[0]) {
        return res.status(404).json({ ok: false, error: 'USER_NOT_FOUND' });
      }

      const result = await fcm.sendToUser(pool, userR.rows[0].id, {
        title   : String(title).slice(0, 100),
        body    : String(bodyText).slice(0, 500),
        data    : extraData || {},
        imageUrl: imageUrl || undefined,
      });

      res.json({ ok: true, username, ...result });
    } catch (e) {
      console.error('[FCM] admin/send error:', e.message);
      res.status(500).json({ ok: false, error: 'INTERNAL_ERROR' });
    }
  });

  // ── POST /api/push/v1/admin/broadcast ────────────────────────────────────
  // Batch push to up to 100 users by @public_username array.
  app.post('/api/push/v1/admin/broadcast', async (req, res) => {
    try {
      const auth = await howdiRequireRoleV166C(req, res, ['ADMIN', 'SUPER_ADMIN']);
      if (!auth) return;

      const { usernames, title, body: bodyText, data: extraData } = req.body || {};
      if (!Array.isArray(usernames) || !usernames.length || !title || !bodyText) {
        return res.status(400).json({ ok: false, error: 'MISSING_FIELDS', required: ['usernames[]', 'title', 'body'] });
      }
      if (usernames.length > 100) {
        return res.status(400).json({ ok: false, error: 'TOO_MANY_TARGETS', max: 100 });
      }

      const sanitised = usernames.map((u) => String(u).replace(/^@/, '').trim().toLowerCase()).filter(Boolean);
      const userR = await pool.query(
        `SELECT u.id FROM users u
         JOIN howdi_connect_profiles p ON p.user_id = u.id
         WHERE LOWER(p.public_username) = ANY($1::text[])`,
        [sanitised],
      );
      const userIds = userR.rows.map((r) => r.id);

      const result = await fcm.broadcast(pool, userIds, {
        title: String(title).slice(0, 100),
        body : String(bodyText).slice(0, 500),
        data : extraData || {},
      });

      res.json({ ok: true, resolved: userIds.length, ...result });
    } catch (e) {
      console.error('[FCM] admin/broadcast error:', e.message);
      res.status(500).json({ ok: false, error: 'INTERNAL_ERROR' });
    }
  });

  // ── DELETE /api/push/v1/admin/tokens/prune ───────────────────────────────
  // Soft-revoke tokens idle for 90+ days.
  app.delete('/api/push/v1/admin/tokens/prune', async (req, res) => {
    try {
      const auth = await howdiRequireRoleV166C(req, res, ['ADMIN', 'SUPER_ADMIN']);
      if (!auth) return;

      const r = await pool.query(
        `UPDATE howdi_device_tokens SET revoked_at = NOW()
         WHERE revoked_at IS NULL
           AND last_seen_at < NOW() - INTERVAL '90 days'
         RETURNING id`,
      );
      res.json({ ok: true, pruned: r.rowCount });
    } catch (e) {
      console.error('[FCM] prune error:', e.message);
      res.status(500).json({ ok: false, error: 'INTERNAL_ERROR' });
    }
  });

  // ── GET /api/push/v1/admin/status ────────────────────────────────────────
  app.get('/api/push/v1/admin/status', async (req, res) => {
    try {
      const auth = await howdiRequireRoleV166C(req, res, ['ADMIN', 'SUPER_ADMIN']);
      if (!auth) return;

      const configured = fcm.isConfigured();
      let stats = { active: 0, stale: 0, revoked: 0 };
      try {
        const r = await pool.query(`
          SELECT
            COUNT(*) FILTER (WHERE revoked_at IS NULL AND last_seen_at > NOW() - INTERVAL '90 days')::int AS active,
            COUNT(*) FILTER (WHERE revoked_at IS NULL AND last_seen_at <= NOW() - INTERVAL '90 days')::int AS stale,
            COUNT(*) FILTER (WHERE revoked_at IS NOT NULL)::int AS revoked
          FROM howdi_device_tokens
        `);
        stats = r.rows[0] || stats;
      } catch {}

      res.json({
        ok        : true,
        configured,
        projectId : configured ? process.env.HOWDI_FCM_PROJECT_ID : null,
        tier      : 'free',
        apiVersion: 'v1',
        tokens    : stats,
      });
    } catch (e) {
      console.error('[FCM] status error:', e.message);
      res.status(500).json({ ok: false, error: 'INTERNAL_ERROR' });
    }
  });

  console.log('✅ HOWDI FCM Push Routes active: /api/push/v1/*');
}

module.exports = { createFcmPushRoutes };
