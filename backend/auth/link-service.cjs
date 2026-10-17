'use strict';
function createLinkService({ pool, verifier }) {
  return { async link({ ctx, token }) {
    if (!ctx || !ctx.userId) return { status: 401, payload: { status: 'error', code: 'AUTH_REQUIRED' } };
    let identity;
    try { identity = await verifier.verify(token); } catch { return { status: 401, payload: { status: 'error', code: 'PROVIDER_TOKEN_INVALID' } }; }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const existing = await client.query('SELECT user_id FROM auth_federated_identities WHERE provider=$1 AND subject=$2 FOR UPDATE', [identity.provider, identity.subject]);
      if (existing.rows.length && String(existing.rows[0].user_id) !== String(ctx.userId)) {
        await client.query('ROLLBACK');
        return { status: 409, payload: { status: 'error', code: 'PROVIDER_IDENTITY_OWNED' } };
      }
      if (!existing.rows.length) await client.query('INSERT INTO auth_federated_identities(provider,subject,user_id) VALUES($1,$2,$3)', [identity.provider, identity.subject, ctx.userId]);
      await client.query('COMMIT');
      return { status: 200, payload: { ok: true, provider: identity.provider, subject: identity.subject, linked: true } };
    } catch (error) { await client.query('ROLLBACK').catch(() => {}); if (error && error.code === '23505') return { status: 409, payload: { status: 'error', code: 'PROVIDER_IDENTITY_OWNED' } }; throw error; }
    finally { client.release(); }
  } };
}
module.exports = { createLinkService };
