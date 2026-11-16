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

// ─── Validation helpers ───────────────────────────────────────────────────────

const VALID_PLATFORMS = new Set(['WEB', 'ANDROID', 'IOS']);
const FCM_TOKEN_RE    = /^[A-Za-z0-9\-_:]{20,4096}$/;

function validateToken(raw) {
  const t = String(raw || '').trim();
  if (!FCM_TOKEN_RE.test(t)) return null;
  return t;
}

function validatePlatform(raw) {
  const p = String(raw || 'WEB').toUpperCase();
  return VALID_PLATFORMS.has(p) ? p : 'WEB';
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
      const session = await getSessionUserFromRequest(req);
      const userId = session?.id || session?.userId;
      if (!userId) return res.status(401).json({ ok: false, error: 'AUTH_REQUIRED' });

      const { token: rawToken, platform: rawPlatform, appBundle } = req.body || {};
      const fcmToken = validateToken(rawToken);
      if (!fcmToken) return res.status(400).json({ ok: false, error: 'INVALID_TOKEN' });
      const platform  = validatePlatform(rawPlatform);
      const bundle    = appBundle ? String(appBundle).slice(0, 255) : null;

      // Rate-limit: max 20 unique registrations per user per hour
      const rateR = await pool.query(
        `SELECT COUNT(*)::int AS cnt FROM howdi_device_tokens
         WHERE user_id = $1 AND created_at > NOW() - INTERVAL '1 hour'`,
        [userId],
      );
      if ((rateR.rows[0]?.cnt || 0) >= 20) {
        return res.status(429).json({ ok: false, error: 'RATE_LIMIT_EXCEEDED' });
      }

      // Upsert: same user + same token → refresh last_seen_at and unrevoke
      await pool.query(
        `INSERT INTO howdi_device_tokens (user_id, fcm_token, platform, app_bundle, last_seen_at, updated_at)
         VALUES ($1, $2, $3, $4, NOW(), NOW())
         ON CONFLICT (user_id, fcm_token) DO UPDATE
           SET last_seen_at = NOW(),
               updated_at   = NOW(),
               platform     = EXCLUDED.platform,
               revoked_at   = NULL`,
        [userId, fcmToken, platform, bundle],
      );

      res.json({ ok: true, registered: true, platform });
    } catch (e) {
      console.error('[FCM] register error:', e.message);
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
