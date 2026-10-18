'use strict';

const crypto = require('node:crypto');
const { normalizeEmail } = require('./email-normalization.cjs');

const GENERIC = Object.freeze({ ok: true, message: 'If the address can be used for this action, a verification code has been sent.' });
const OTP_TTL_SECONDS = 300;
const MAX_REQUESTS = 5;
const REQUEST_WINDOW_MINUTES = 10;
const RESEND_COOLDOWN_SECONDS = 30;
const MAX_ATTEMPTS = 5;

function createEmailAuthService({ pool, transport, hashKey, createIdentity, createSession }) {
  if (!pool || !transport || typeof createIdentity !== 'function' || typeof createSession !== 'function') throw new TypeError('EMAIL_AUTH_DEPENDENCIES_REQUIRED');
  if (!hashKey && process.env.NODE_ENV === 'production') throw new Error('HOWDI_EMAIL_OTP_HASH_KEY_REQUIRED');
  const key = Buffer.from(hashKey || crypto.randomBytes(32));
  if (process.env.NODE_ENV === 'production' && key.length < 32) throw new Error('HOWDI_EMAIL_OTP_HASH_KEY_TOO_SHORT');
  const digest = value => crypto.createHmac('sha256', key).update(String(value)).digest('hex');
  const invalid = () => ({ status: 400, payload: { status: 'error', code: 'EMAIL_OTP_INVALID' } });

  async function request({ email: rawEmail, purpose = 'LOGIN', ctx = null, requestIp = '' }) {
    const email = normalizeEmail(rawEmail);
    if (!email) return { status: 400, payload: { status: 'error', code: 'EMAIL_INVALID' } };
    const isLink = purpose === 'LINK_EMAIL';
    if (!isLink && purpose !== 'LOGIN') return { status: 400, payload: { status: 'error', code: 'EMAIL_PURPOSE_INVALID' } };
    if (isLink && (!ctx?.userId || !ctx?.sessionId)) return { status: 401, payload: { status: 'error', code: 'AUTH_REQUIRED' } };
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    const client = await pool.connect();
    let challengeId;
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`email:${purpose}:${email}`]);
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`email:IDENTIFIER:${email}`]);
      if (isLink) {
        const actor = (await client.query(`SELECT s.id FROM user_sessions s JOIN users u ON u.id=s.user_id
          WHERE s.id=$1 AND s.user_id=$2 AND s.is_active=TRUE AND s.expires_at>NOW() AND u.is_active=TRUE AND u.account_status='ACTIVE' FOR SHARE OF s,u`, [ctx.sessionId, ctx.userId])).rows[0];
        if (!actor) { await client.query('ROLLBACK'); return { status: 401, payload: { status: 'error', code: 'AUTH_REQUIRED' } }; }
      }
      const owner = (await client.query('SELECT user_id,status,identifier_kind FROM auth_email_identifiers WHERE email_normalized=$1', [email])).rows[0];
      // Once an identifier has an authoritative owner record, the legacy
      // users.email column is historical profile data, not a competing owner.
      const legacyOwner = owner ? [] : (await client.query('SELECT id FROM users WHERE normalize(lower(btrim(email)),NFC)=$1 LIMIT 2', [email])).rows;
      if (owner?.status === 'RETIRED') {
        await client.query('ROLLBACK');
        return isLink ? { status: 409, payload: { status: 'error', code: 'EMAIL_IDENTIFIER_RETIRED' } } : { status: 200, payload: GENERIC };
      }
      if (legacyOwner.length > 1 || (owner && legacyOwner[0] && String(owner.user_id) !== String(legacyOwner[0].id))) {
        await client.query('ROLLBACK');
        return isLink ? { status: 409, payload: { status: 'error', code: 'EMAIL_IDENTIFIER_CONFLICT' } } : { status: 200, payload: GENERIC };
      }
      if (isLink && owner && String(owner.user_id) !== String(ctx.userId)) {
        await client.query('ROLLBACK');
        return { status: 409, payload: { status: 'error', code: 'EMAIL_IDENTIFIER_OWNED' } };
      }
      if (isLink && legacyOwner[0] && String(legacyOwner[0].id) !== String(ctx.userId)) {
        await client.query('ROLLBACK');
        return { status: 409, payload: { status: 'error', code: 'EMAIL_IDENTIFIER_OWNED' } };
      }
      const scopeUserId = isLink ? ctx.userId : null;
      const scopeSessionId = isLink ? ctx.sessionId : null;
      const recent = await client.query(`SELECT count(*)::int n, max(created_at) last_at
        FROM auth_email_challenges WHERE email_normalized=$1 AND purpose=$2
        AND created_at>NOW()-($3::text||' minutes')::interval
        AND (($4::bigint IS NULL AND user_id IS NULL) OR user_id=$4)
        AND (($5::uuid IS NULL AND session_id IS NULL) OR session_id=$5)`, [email, purpose, REQUEST_WINDOW_MINUTES, scopeUserId, scopeSessionId]);
      const requestFingerprint = digest(`ip:${requestIp}`).slice(0, 32);
      const ipRecent = await client.query(`SELECT count(*)::int n FROM auth_email_challenges
        WHERE request_fingerprint=$1 AND created_at>NOW()-($2::text||' minutes')::interval`, [requestFingerprint, REQUEST_WINDOW_MINUTES]);
      if (recent.rows[0].n >= MAX_REQUESTS || ipRecent.rows[0].n >= 30 || (recent.rows[0].last_at && Date.now() - new Date(recent.rows[0].last_at).getTime() < RESEND_COOLDOWN_SECONDS * 1000)) {
        await client.query('COMMIT');
        return { status: 200, payload: GENERIC };
      }
      await client.query(`UPDATE auth_email_challenges SET consumed_at=NOW()
        WHERE email_normalized=$1 AND purpose=$2 AND consumed_at IS NULL
        AND (($3::bigint IS NULL AND user_id IS NULL) OR user_id=$3)
        AND (($4::uuid IS NULL AND session_id IS NULL) OR session_id=$4)`, [email, purpose, scopeUserId, scopeSessionId]);
      challengeId = (await client.query(`INSERT INTO auth_email_challenges
        (email_normalized,purpose,user_id,session_id,code_hash,expires_at,request_fingerprint)
        VALUES($1,$2,$3,$4,$5,NOW()+($6||' seconds')::interval,$7) RETURNING id`,
      [email, purpose, scopeUserId, scopeSessionId, digest(`${purpose}:${email}:${code}`), OTP_TTL_SECONDS, requestFingerprint])).rows[0].id;
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      if (error.code === '23505') return { status: 200, payload: GENERIC };
      throw error;
    } finally { client.release(); }
    try {
      await transport.sendOtp({ to: email, code, purpose, expiresInSeconds: OTP_TTL_SECONDS });
      return { status: 200, payload: GENERIC };
    } catch {
      await pool.query('UPDATE auth_email_challenges SET consumed_at=NOW() WHERE id=$1 AND consumed_at IS NULL', [challengeId]).catch(() => {});
      return { status: 503, payload: { status: 'error', code: 'EMAIL_DELIVERY_UNAVAILABLE' } };
    }
  }

  async function verify({ email: rawEmail, code: rawCode, purpose = 'LOGIN', ctx = null, fullName = '', req }) {
    const email = normalizeEmail(rawEmail);
    const code = typeof rawCode === 'string' ? rawCode.trim() : '';
    const isLink = purpose === 'LINK_EMAIL';
    if (!email || !/^\d{6}$/.test(code) || !['LOGIN', 'LINK_EMAIL'].includes(purpose)) return invalid();
    if (isLink && (!ctx?.userId || !ctx?.sessionId)) return { status: 401, payload: { status: 'error', code: 'AUTH_REQUIRED' } };
    const client = await pool.connect();
    let result;
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`email:${purpose}:${email}`]);
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`email:IDENTIFIER:${email}`]);
      const challenge = (await client.query(`SELECT id,email_normalized,purpose,user_id,session_id,code_hash,attempts,max_attempts
        FROM auth_email_challenges WHERE email_normalized=$1 AND purpose=$2 AND consumed_at IS NULL AND expires_at>NOW()
        AND (($3::bigint IS NULL AND user_id IS NULL) OR user_id=$3)
        AND (($4::uuid IS NULL AND session_id IS NULL) OR session_id=$4)
        ORDER BY created_at DESC LIMIT 1 FOR UPDATE`, [email, purpose, isLink ? ctx.userId : null, isLink ? ctx.sessionId : null])).rows[0];
      if (!challenge || challenge.attempts >= challenge.max_attempts) { await client.query('ROLLBACK'); return invalid(); }
      if (!crypto.timingSafeEqual(Buffer.from(challenge.code_hash), Buffer.from(digest(`${purpose}:${email}:${code}`)))) {
        await client.query('UPDATE auth_email_challenges SET attempts=attempts+1 WHERE id=$1', [challenge.id]);
        await client.query('COMMIT');
        return invalid();
      }
      if (isLink) {
        const actor = (await client.query(`SELECT s.id FROM user_sessions s JOIN users u ON u.id=s.user_id
          WHERE s.id=$1 AND s.user_id=$2 AND s.is_active=TRUE AND s.expires_at>NOW() AND u.is_active=TRUE AND u.account_status='ACTIVE' FOR SHARE OF s,u`, [ctx.sessionId, ctx.userId])).rows[0];
        if (!actor) { await client.query('ROLLBACK'); return { status: 401, payload: { status: 'error', code: 'AUTH_REQUIRED' } }; }
      }
      await client.query('UPDATE auth_email_challenges SET consumed_at=NOW() WHERE id=$1', [challenge.id]);
      let userId;
      const existing = (await client.query(`SELECT i.user_id,i.status,i.identifier_kind,u.is_active,u.account_status FROM auth_email_identifiers i
        JOIN users u ON u.id=i.user_id WHERE i.email_normalized=$1 FOR UPDATE OF i,u`, [email])).rows[0];
      if (existing?.status === 'RETIRED') {
        await client.query('COMMIT');
        return isLink ? { status: 409, payload: { status: 'error', code: 'EMAIL_IDENTIFIER_RETIRED' } } : invalid();
      }
      const legacy = existing ? [] : (await client.query('SELECT id,is_active,account_status FROM users WHERE normalize(lower(btrim(email)),NFC)=$1 LIMIT 2 FOR UPDATE', [email])).rows;
      // A verified current mailbox owner supersedes stale provider email
      // metadata. Provider subject ownership itself remains unchanged.
      const googleOwner = existing ? null : (await client.query("SELECT user_id FROM auth_federated_identities WHERE provider='google' AND email_normalized=$1 AND email_verified=TRUE LIMIT 1", [email])).rows[0];
      if (legacy.length > 1 || (existing && legacy[0] && String(existing.user_id) !== String(legacy[0].id)) || (googleOwner && existing && String(googleOwner.user_id) !== String(existing.user_id)) || (googleOwner && !existing && (legacy[0] && String(googleOwner.user_id) !== String(legacy[0].id) || !legacy[0]))) { await client.query('ROLLBACK'); return { status: 409, payload: { status: 'error', code: 'EMAIL_IDENTIFIER_CONFLICT' } }; }
      if (isLink) {
        userId = String(ctx.userId);
        if (existing && String(existing.user_id) !== userId || legacy[0] && String(legacy[0].id) !== userId) { await client.query('ROLLBACK'); return { status: 409, payload: { status: 'error', code: 'EMAIL_IDENTIFIER_OWNED' } }; }
        const wasVerified = existing?.status === 'VERIFIED';
        if (!existing) await client.query(`INSERT INTO auth_email_identifiers(email_normalized,user_id,status,verified_at,source)
          VALUES($1,$2,'VERIFIED',NOW(),'EMAIL_OTP_LINK')`, [email, userId]);
        else await client.query(`UPDATE auth_email_identifiers SET status='VERIFIED',source='EMAIL_OTP_LINK',verified_at=COALESCE(verified_at,NOW()) WHERE email_normalized=$1 AND user_id=$2`, [email, userId]);
        await client.query(`INSERT INTO auth_email_identifier_events(email_normalized,user_id,actor_user_id,session_id,event_type)
          VALUES($1,$2,$2,$3,$4)`, [email,userId,ctx.sessionId,wasVerified?'REVERIFIED':'LINKED']);
        result = { status: 200, payload: { ok: true, linked: true } };
      } else {
        if (existing) {
          userId = String(existing.user_id);
          if (existing.is_active !== true || existing.account_status !== 'ACTIVE') { await client.query('ROLLBACK'); return { status: 403, payload: { status: 'error', code: 'ACCOUNT_UNAVAILABLE' } }; }
          const wasVerified = existing.status === 'VERIFIED';
          await client.query(`UPDATE auth_email_identifiers SET status='VERIFIED',source='EMAIL_OTP_LOGIN',verified_at=COALESCE(verified_at,NOW()) WHERE email_normalized=$1`, [email]);
          await client.query(`INSERT INTO auth_email_identifier_events(email_normalized,user_id,event_type) VALUES($1,$2,$3)`, [email,userId,wasVerified?'REVERIFIED':'VERIFIED_LOGIN']);
        } else if (legacy[0]) {
          userId = String(legacy[0].id);
          if (legacy[0].is_active !== true || legacy[0].account_status !== 'ACTIVE') { await client.query('ROLLBACK'); return { status: 403, payload: { status: 'error', code: 'ACCOUNT_UNAVAILABLE' } }; }
          await client.query(`INSERT INTO auth_email_identifiers(email_normalized,user_id,status,verified_at,source)
            VALUES($1,$2,'VERIFIED',NOW(),'EMAIL_OTP_LEGACY_CONFIRM')`, [email, userId]);
          await client.query(`INSERT INTO auth_email_identifier_events(email_normalized,user_id,event_type) VALUES($1,$2,'VERIFIED_LOGIN')`, [email,userId]);
        } else {
          const name = String(fullName || '').trim();
          if (name.length < 1 || name.length > 150) { await client.query('ROLLBACK'); return { status: 400, payload: { status: 'error', code: 'FULL_NAME_REQUIRED' } }; }
          const user = await createIdentity(client, { email, fullName: name });
          userId = String(user.id);
          await client.query(`INSERT INTO auth_email_identifiers(email_normalized,user_id,status,verified_at,source)
            VALUES($1,$2,'VERIFIED',NOW(),'EMAIL_OTP_SIGNUP')`, [email, userId]);
          await client.query(`INSERT INTO auth_email_identifier_events(email_normalized,user_id,event_type) VALUES($1,$2,'VERIFIED_LOGIN')`, [email,userId]);
        }
        const session = await createSession(userId, req, client);
        result = { status: 200, payload: { status: 'success', token: session.token, user: { email } } };
      }
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      if (error.code === '23505') return { status: 409, payload: { status: 'error', code: 'EMAIL_IDENTIFIER_OWNED' } };
      throw error;
    } finally { client.release(); }
  }

  return Object.freeze({ request, verify, normalizeEmail });
}

module.exports = { createEmailAuthService };
