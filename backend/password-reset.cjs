// Forgot password: reset a password the account ALREADY has, using a one-time code sent to the account's phone.
//   POST /api/auth/password/reset/request  { phone }                        -> the same generic reply for every number
//   POST /api/auth/password/reset          { phone, code, new_password }    -> sets the new password, revokes every session
// Rules:
// - No account-existence oracle: the request always answers with the same status, message and shape. A code is issued only
//   for an active account that has a password; nothing about that decision reaches the response.
// - Passwordless accounts (Skip for now) are NOT given a password here: they sign in with a code, and add a password only
//   from Account > Security while signed in (founder decision, Option B).
// - The code has its own purpose ('password_reset'); a login code never resets a password, and a reset code never signs in.
// - The shared SR-05 policy is checked before the code is used, so a weak password never uses up a code.
// - Success revokes every active session (the person signs in again with the new password); it never signs anyone in.
'use strict';

const PURPOSE = 'password_reset';

async function handle(req, res, pathname, deps) {
  const { pool, sendJSON, getBody, sr02, sr04, sr05, otpDelivery, accountStatusAllowsLogin } = deps;
  if (req.method !== 'POST' || (pathname !== '/api/auth/password/reset/request' && pathname !== '/api/auth/password/reset')) return false;
  const send = (code, body) => { sendJSON(res, code, body); return true; };
  const body = (await getBody(req)) || {};
  const phone = String(body.phone || '').replace(/\D/g, '').slice(-10);
  if (!/^[0-9]{10}$/.test(phone)) return send(400, { status: 'error', message: 'A valid 10-digit mobile number is required' });

  const eligible = async () => {
    const u = (await pool.query(
      `SELECT id, phone, email, full_name, password_hash, password_enabled, is_active, account_status FROM users WHERE phone = $1 AND is_active = TRUE LIMIT 1`,
      [phone])).rows[0];
    if (!u || !accountStatusAllowsLogin(u.account_status)) return null;
    if (u.password_enabled === false || u.password_hash == null) return null;
    return u;
  };

  if (pathname === '/api/auth/password/reset/request') {
    const GENERIC = { status: 'success', message: `If this mobile number has a HOWDI account with a password, a ${sr04.OTP.CODE_LENGTH}-digit code can be requested for it.`, code_length: sr04.OTP.CODE_LENGTH, expires_in: sr04.OTP.TTL_MINUTES,
      delivery: otpDelivery.customerChannel?.() || 'not_connected' };
    const u = await eligible();
    if (!u) return send(200, GENERIC);
    const recent = (await pool.query(`SELECT COUNT(*)::int n FROM auth_otp_codes WHERE phone = $1 AND created_at > NOW() - INTERVAL '10 minutes'`, [phone])).rows[0].n;
    if (recent >= 5) return send(200, GENERIC);
    const code = await sr04.issueOtp(pool, phone, PURPOSE);
    if (code) void otpDelivery.deliver({ phone, code, customerPurpose: PURPOSE });
    return send(200, GENERIC);
  }

  // Reset
  const code = String(body.code || '').replace(/\D/g, '');
  const newPassword = String(body.new_password ?? body.newPassword ?? '');
  if (!sr04.isWellFormedCode(code)) return send(400, { status: 'error', message: `Enter the ${sr04.OTP.CODE_LENGTH}-digit code.` });
  const INVALID = { status: 'error', code: 'OTP_INVALID', message: "That code didn't work. Check it, or request a new one." };
  const u = await eligible();
  // Policy check needs the account's own details (name, phone) when it exists; an unknown number gets the same invalid-code answer.
  if (u && !sr05.checkNewPassword(newPassword, { email: u.email, phone: u.phone, name: u.full_name }).ok) return send(400, sr05.WEAK_PASSWORD);
  if (!u) {
    if (!sr05.checkNewPassword(newPassword, { phone }).ok) return send(400, sr05.WEAK_PASSWORD);
    return send(401, INVALID);
  }
  const result = await sr04.verifyOtp(pool, phone, code, { purpose: PURPOSE });
  if (!result.ok) {
    if (result.reason === 'cooldown') { res.setHeader('Retry-After', String(result.retryAfterSec || 60)); return send(429, { status: 'error', code: 'OTP_COOLDOWN', message: 'Too many attempts. Wait a moment and try again.' }); }
    if (result.reason === 'reauth') { res.setHeader('Retry-After', '900'); return send(429, { status: 'error', code: 'OTP_RETRY_LATER', message: 'Too many attempts. Try again later.' }); }
    return send(401, INVALID);
  }
  const hash = await sr02.hashPassword(newPassword);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const locked = (await client.query(`SELECT password_enabled, password_hash FROM users WHERE id = $1 FOR UPDATE`, [u.id])).rows[0];
    if (!locked || locked.password_enabled === false || locked.password_hash == null) { await client.query('ROLLBACK'); return send(401, INVALID); }
    await client.query(`UPDATE users SET password_hash = $1, password_enabled = TRUE, password_changed_at = NOW(), updated_at = NOW() WHERE id = $2`, [hash, u.id]);
    await client.query(`UPDATE user_sessions SET is_active = FALSE, revoked_at = NOW(), revoked_reason = 'PASSWORD_RESET' WHERE user_id = $1 AND is_active = TRUE`, [u.id]);
    await client.query('COMMIT');
  } catch (e) {
    try { await client.query('ROLLBACK'); } catch { }
    throw e;
  } finally { client.release(); }
  return send(200, { status: 'success', message: 'Password reset. Sign in with your new password.' });
}

module.exports = { handle, PURPOSE };
