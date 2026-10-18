'use strict';
const { normalizeEmail } = require('./email-normalization.cjs');
function createLinkService({ pool, verifier }) {
  return { async link({ ctx, token }) {
    if (!ctx || !ctx.userId) return { status: 401, payload: { status: 'error', code: 'AUTH_REQUIRED' } };
    let identity;
    try { identity = await verifier.verify(token); } catch { return { status: 401, payload: { status: 'error', code: 'PROVIDER_TOKEN_INVALID' } }; }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const normalizedEmail = normalizeEmail(identity.email);
      if (!identity.emailVerified || !normalizedEmail) {
        await client.query('ROLLBACK');
        return { status: 401, payload: { status: 'error', code: 'PROVIDER_TOKEN_INVALID' } };
      }
      // Serialize provider/email ownership operations with Email OTP verification.
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`email:IDENTIFIER:${normalizedEmail}`]);
      const emailOwner = await client.query('SELECT user_id,status FROM auth_email_identifiers WHERE email_normalized=$1', [normalizedEmail]);
      if (emailOwner.rows[0]?.status === 'RETIRED') {
        await client.query('ROLLBACK');
        return { status: 409, payload: { status: 'error', code: 'EMAIL_IDENTIFIER_RETIRED' } };
      }
      if (emailOwner.rows.length && String(emailOwner.rows[0].user_id) !== String(ctx.userId)) {
        await client.query('ROLLBACK');
        return { status: 409, payload: { status: 'error', code: 'EMAIL_IDENTIFIER_OWNED' } };
      }
      const verifiedGoogleEmailOwner = emailOwner.rows.length ? { rows: [] } : await client.query("SELECT user_id FROM auth_federated_identities WHERE provider='google' AND email_normalized=$1 AND email_verified=TRUE LIMIT 2", [normalizedEmail]);
      if (verifiedGoogleEmailOwner.rows.length > 1 || (verifiedGoogleEmailOwner.rows[0] && String(verifiedGoogleEmailOwner.rows[0].user_id) !== String(ctx.userId))) {
        await client.query('ROLLBACK');
        return { status: 409, payload: { status: 'error', code: 'EMAIL_IDENTIFIER_OWNED' } };
      }
      const legacyEmailOwner = emailOwner.rows.length ? { rows: [] } : await client.query('SELECT id FROM users WHERE normalize(lower(btrim(email)),NFC)=$1 LIMIT 2', [normalizedEmail]);
      if (legacyEmailOwner.rows.length > 1 || (legacyEmailOwner.rows[0] && String(legacyEmailOwner.rows[0].id) !== String(ctx.userId))) {
        await client.query('ROLLBACK');
        return { status: 409, payload: { status: 'error', code: 'EMAIL_IDENTIFIER_OWNED' } };
      }
      const existing = await client.query('SELECT user_id FROM auth_federated_identities WHERE provider=$1 AND subject=$2 FOR UPDATE', [identity.provider, identity.subject]);
      if (existing.rows.length && String(existing.rows[0].user_id) !== String(ctx.userId)) {
        await client.query('ROLLBACK');
        return { status: 409, payload: { status: 'error', code: 'PROVIDER_IDENTITY_OWNED' } };
      }
      if (!existing.rows.length) await client.query('INSERT INTO auth_federated_identities(provider,subject,user_id,email_normalized,email_verified) VALUES($1,$2,$3,$4,$5)', [identity.provider, identity.subject, ctx.userId, normalizedEmail, identity.emailVerified === true]);
      else await client.query('UPDATE auth_federated_identities SET email_normalized=$3,email_verified=$4 WHERE provider=$1 AND subject=$2 AND user_id=$5', [identity.provider, identity.subject, normalizedEmail, identity.emailVerified === true, ctx.userId]);
      await client.query('COMMIT');
      return { status: 200, payload: { ok: true, provider: identity.provider, subject: identity.subject, linked: true } };
    } catch (error) { await client.query('ROLLBACK').catch(() => {}); if (error && error.code === '23505') return { status: 409, payload: { status: 'error', code: 'PROVIDER_IDENTITY_OWNED' } }; throw error; }
    finally { client.release(); }
  } };
}
module.exports = { createLinkService };
