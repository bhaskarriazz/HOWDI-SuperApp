'use strict';

const { hashSessionToken } = require('./security-sr04.cjs');

function normalizeDeviceToken(value) {
  if (typeof value !== 'string') return null;
  const token = value.trim();
  return /^[A-Za-z0-9_:-]{20,4096}$/.test(token) ? token : null;
}

async function revokeCustomerSession(pool, token, deviceToken) {
  const result = await pool.query(
    `UPDATE user_sessions
        SET is_active = FALSE, revoked_at = NOW(), revoked_reason = 'LOGOUT'
      WHERE (session_token_hash = $2 OR (session_token_hash IS NULL AND session_token = $1))
        AND is_active = TRUE
      RETURNING user_id`,
    [token, hashSessionToken(token)],
  );

  // An unknown or replayed bearer must not drive any device change.
  const userId = result.rows.length === 1 ? result.rows[0].user_id : null;
  if (userId == null) return { userId, deviceCleanupFailed: false };
  const normalizedToken = normalizeDeviceToken(deviceToken);
  if (!normalizedToken) return { userId, deviceCleanupFailed: false };

  try {
    await pool.query(
      `UPDATE howdi_device_tokens
          SET revoked_at = NOW(), updated_at = NOW()
        WHERE user_id = $1 AND fcm_token = $2 AND revoked_at IS NULL`,
      [userId, normalizedToken],
    );
    return { userId, deviceCleanupFailed: false };
  } catch {
    // The session is already revoked. A device storage failure cannot undo it.
    return { userId, deviceCleanupFailed: true };
  }
}

module.exports = { revokeCustomerSession, normalizeDeviceToken };
