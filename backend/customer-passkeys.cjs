'use strict';

const { createHash, randomBytes } = require('node:crypto');
const { mayAct } = require('./account-status.cjs');

const BASE = '/api/auth/passkeys';
const TTL_SECONDS = 180;
const MAX_KEYS = 10;
const INVALID = 'PASSKEY_VERIFICATION_FAILED';
const error = (status, code) => Object.assign(new Error(code), { status, code });
const digest = value => createHash('sha256').update(value).digest('hex');
const identifier = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,1024}$/.test(value);
const ceremonyId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
const one = async (db, sql, args) => (await db.query(sql, args)).rows[0];
const view = row => ({ key: row.reference, name: row.label, created_at: row.created_at,
  last_used_at: row.last_used_at, device_type: row.device_type, backed_up: row.backed_up });

function configuration(env) {
  if (env.HOWDI_CUSTOMER_PASSKEYS !== '1') return null;
  const rpID = env.HOWDI_WEBAUTHN_RP_ID;
  const origin = env.HOWDI_WEBAUTHN_ORIGIN;
  if (rpID === 'beta.howdi.in' && origin === 'https://beta.howdi.in') return { rpID, origin };
  if (['test', 'development'].includes(env.NODE_ENV) && rpID === 'localhost' &&
      /^http:\/\/localhost(?::[1-9][0-9]{0,4})?$/.test(origin || '')) return { rpID, origin };
  return null;
}

function createCustomerPasskeys(deps) {
  const { pool, getBody, sendJSON, getSessionUserFromRequest, createUserSession, throttle, otpDelivery, env = process.env } = deps;
  const config = configuration(env);

  async function transaction(work) {
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      const result = await work(db);
      await db.query('COMMIT');
      return result;
    } catch (failure) {
      await db.query('ROLLBACK').catch(() => {});
      throw failure;
    } finally {
      db.release();
    }
  }

  async function lockSession(db, actor) {
    const row = await one(db, `SELECT s.id FROM public.user_sessions s JOIN public.users u ON u.id=s.user_id
      WHERE s.id=$1 AND s.user_id=$2 AND s.is_active IS TRUE AND s.expires_at>NOW()
        AND s.created_at>NOW()-INTERVAL '10 minutes' AND u.is_active IS TRUE
        AND UPPER(TRIM(u.account_status))='ACTIVE' FOR SHARE OF s`, [actor.__sr04SessionId, actor.id]);
    if (!row) throw error(403, 'RECENT_SIGN_IN_REQUIRED');
  }

  async function saveChallenge(db, kind, challenge, actor) {
    const id = randomBytes(32).toString('base64url');
    await db.query('DELETE FROM public.howdi_customer_passkey_challenges WHERE expires_at <= NOW()');
    await db.query(`INSERT INTO public.howdi_customer_passkey_challenges
      (reference_hash, kind, challenge, user_id, session_ref, expires_at)
      VALUES ($1,$2,$3,$4,$5,NOW()+($6::int * INTERVAL '1 second'))`,
    [digest(id), kind, challenge, actor?.id ?? null, actor ? String(actor.__sr04SessionId) : null, TTL_SECONDS]);
    return id;
  }

  async function consumeChallenge(id, kind, actor) {
    if (!ceremonyId(id)) throw error(401, INVALID);
    const row = await one(pool, `DELETE FROM public.howdi_customer_passkey_challenges
      WHERE reference_hash=$1 AND kind=$2 AND user_id IS NOT DISTINCT FROM $3
        AND session_ref IS NOT DISTINCT FROM $4 AND expires_at>NOW() RETURNING challenge`,
    [digest(id), kind, actor?.id ?? null, actor ? String(actor.__sr04SessionId) : null]);
    if (!row) throw error(401, INVALID);
    return row.challenge;
  }

  async function registerOptions(actor, webauthn) {
    return transaction(async db => {
      await lockSession(db, actor);
      const profile = await one(db, 'SELECT public_username FROM public.howdi_connect_profiles WHERE user_id=$1', [actor.id]);
      if (!profile?.public_username) throw error(409, 'PUBLIC_HANDLE_REQUIRED');
      await db.query(`INSERT INTO public.howdi_customer_passkey_users(user_id,user_handle)
        VALUES($1,$2) ON CONFLICT(user_id) DO NOTHING`, [actor.id, randomBytes(32).toString('base64url')]);
      const identity = await one(db, 'SELECT user_handle FROM public.howdi_customer_passkey_users WHERE user_id=$1', [actor.id]);
      const keys = (await db.query(`SELECT credential_id,transports FROM public.howdi_customer_passkeys
        WHERE user_id=$1 AND revoked_at IS NULL`, [actor.id])).rows;
      if (keys.length >= MAX_KEYS) throw error(409, 'PASSKEY_LIMIT');
      const options = await webauthn.generateRegistrationOptions({
        rpID: config.rpID, rpName: 'HOWDI', userName: '@' + profile.public_username,
        userID: Buffer.from(identity.user_handle, 'base64url'), timeout: TTL_SECONDS * 1000,
        attestationType: 'none', authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
        excludeCredentials: keys.map(row => ({ id: row.credential_id, transports: row.transports })),
      });
      return { options, ceremony: await saveChallenge(db, 'register', options.challenge, actor) };
    });
  }

  async function verify(fn) {
    let result;
    try { result = await fn(); } catch { throw error(401, INVALID); }
    if (!result.verified) throw error(401, INVALID);
    return result;
  }

  function label(value, fallback) {
    if (value == null && fallback) return fallback;
    if (typeof value !== 'string' || !value.trim() || value.trim().length > 80 || /[\u0000-\u001f\u007f]/.test(value)) {
      throw error(400, 'INVALID_PASSKEY_NAME');
    }
    return value.trim();
  }

  async function registerFinish(body, actor, webauthn) {
    const name = label(body.name, 'Passkey');
    const expectedChallenge = await consumeChallenge(body.ceremony, 'register', actor);
    const { registrationInfo } = await verify(() => webauthn.verifyRegistrationResponse({
      response: body.credential, expectedChallenge, expectedOrigin: config.origin, expectedRPID: config.rpID,
      requireUserVerification: true,
    }));
    const { credential, credentialDeviceType, credentialBackedUp } = registrationInfo;
    return transaction(async db => {
      await lockSession(db, actor);
      await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', ['howdi:customer-passkeys:' + actor.id]);
      const count = await one(db, `SELECT count(*)::int AS count FROM public.howdi_customer_passkeys
        WHERE user_id=$1 AND revoked_at IS NULL`, [actor.id]);
      if (count.count >= MAX_KEYS) throw error(409, 'PASSKEY_LIMIT');
      const inserted = await one(db, `INSERT INTO public.howdi_customer_passkeys
        (reference,user_id,credential_id,public_key,sign_count,transports,label,device_type,backed_up)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(credential_id) DO NOTHING RETURNING *`,
      [randomBytes(32).toString('base64url'), actor.id, credential.id, Buffer.from(credential.publicKey),
        credential.counter, credential.transports || [], name, credentialDeviceType, credentialBackedUp]);
      if (!inserted) throw error(409, 'PASSKEY_ALREADY_REGISTERED');
      return { passkey: view(inserted) };
    });
  }

  async function authenticateFinish(body, req, webauthn) {
    const expectedChallenge = await consumeChallenge(body.ceremony, 'authenticate');
    const assertion = body.credential;
    if (!identifier(assertion?.id) || !ceremonyId(assertion?.response?.userHandle)) throw error(401, INVALID);
    return transaction(async db => {
      const key = await one(db, `SELECT k.*,i.user_handle FROM public.howdi_customer_passkeys k
        JOIN public.howdi_customer_passkey_users i ON i.user_id=k.user_id
        WHERE k.credential_id=$1 AND k.revoked_at IS NULL FOR UPDATE OF k`, [assertion.id]);
      if (!key || key.user_handle !== assertion.response.userHandle) throw error(401, INVALID);
      const { authenticationInfo } = await verify(() => webauthn.verifyAuthenticationResponse({
        response: assertion, expectedChallenge, expectedOrigin: config.origin, expectedRPID: config.rpID,
        requireUserVerification: true,
        credential: { id: key.credential_id, publicKey: new Uint8Array(key.public_key),
          counter: Number(key.sign_count), transports: key.transports },
      }));
      const user = await one(db, `SELECT u.id,u.full_name,u.email,u.phone,u.account_status,u.is_active,
        p.public_username FROM public.users u LEFT JOIN public.howdi_connect_profiles p ON p.user_id=u.id
        WHERE u.id=$1`, [key.user_id]);
      if (!mayAct(user) || !user.public_username) throw error(401, INVALID);
      await db.query(`UPDATE public.howdi_customer_passkeys SET sign_count=$2, last_used_at=NOW(), backed_up=$3
        WHERE reference=$1`, [key.reference, authenticationInfo.newCounter, authenticationInfo.credentialBackedUp]);
      const session = await createUserSession(user.id, req, db);
      return { token: session.token, user: { name: user.full_name, full_name: user.full_name,
        email: user.email, phone: user.phone, public_username: user.public_username } };
    });
  }

  return async function handle(req, res, pathname) {
    if (pathname !== BASE && !pathname.startsWith(BASE + '/')) return false;
    res.setHeader('Cache-Control', 'no-store');
    const respond = (status, body) => { sendJSON(res, status, body); return true; };
    try {
      if (pathname === BASE + '/capabilities' && req.method === 'GET') {
        let available = false;
        if (config) {
          const state = await one(pool, `SELECT has_table_privilege(to_regclass('public.howdi_customer_passkey_users'), 'SELECT') AND
            has_table_privilege(to_regclass('public.howdi_customer_passkeys'), 'SELECT') AND
            has_table_privilege(to_regclass('public.howdi_customer_passkey_challenges'), 'INSERT') AND
            has_table_privilege(to_regclass('public.howdi_customer_passkey_challenges'), 'DELETE') AS ready`);
          available = Boolean(state?.ready);
        }
        return respond(200, { status: 'success', available });
      }
      if (!config) throw error(503, 'PASSKEY_NOT_CONFIGURED');
      const action = pathname.slice(BASE.length);
      const verb = req.method;
      if (verb !== 'GET' && req.headers.origin !== config.origin) throw error(403, 'PASSKEY_ORIGIN_REQUIRED');
      if (!(await throttle(req, res))) return true;
      const login = action === '/authenticate/options' || action === '/authenticate/verify';
      if (login && verb !== 'POST') throw error(405, 'METHOD_NOT_ALLOWED');
      const actor = login ? null : await getSessionUserFromRequest(req);
      if (!login && (!actor || !actor.__sr04SessionId)) throw error(401, 'SIGN_IN_REQUIRED');
      const body = ['POST', 'PATCH'].includes(verb) ? await getBody(req) || {} : {};
      const webauthn = () => require('@simplewebauthn/server');
      let result;
      if (action === '/register/options' && verb === 'POST') result = await registerOptions(actor, webauthn());
      else if (action === '/register/verify' && verb === 'POST') result = await registerFinish(body, actor, webauthn());
      else if (action === '/authenticate/options' && verb === 'POST') {
        const options = await webauthn().generateAuthenticationOptions({
          rpID: config.rpID, userVerification: 'required', timeout: TTL_SECONDS * 1000,
        });
        result = { options, ceremony: await saveChallenge(pool, 'authenticate', options.challenge) };
      } else if (action === '/authenticate/verify' && verb === 'POST') result = await authenticateFinish(body, req, webauthn());
      else if (!action && verb === 'GET') {
        const keys = (await pool.query(`SELECT * FROM public.howdi_customer_passkeys
          WHERE user_id=$1 AND revoked_at IS NULL ORDER BY created_at DESC`, [actor.id])).rows;
        const account = await one(pool, `SELECT password_hash,password_enabled,phone FROM public.users
          WHERE id=$1 AND is_active IS TRUE`, [actor.id]);
        const passwordAvailable = Boolean(account?.password_hash && account.password_enabled !== false);
        const phoneOtpAvailable = Boolean(account?.phone && otpDelivery?.customerChannel?.() === 'sms');
        result = { passkeys: keys.map(view), recovery: {
          passkey_count: keys.length,
          password_available: passwordAvailable,
          phone_otp_configured: phoneOtpAvailable,
          can_revoke_last_passkey: passwordAvailable || phoneOtpAvailable,
          recovery_required_before_last_revoke: !(passwordAvailable || phoneOtpAvailable),
        } };
      } else {
        const key = action.slice(1);
        if (!ceremonyId(key) || !['PATCH', 'DELETE'].includes(verb)) throw error(404, 'PASSKEY_ROUTE_NOT_FOUND');
        result = await transaction(async db => {
          await lockSession(db, actor);
          let updated;
          if (verb === 'PATCH') {
            updated = await one(db, `UPDATE public.howdi_customer_passkeys SET label=$3
              WHERE user_id=$1 AND reference=$2 AND revoked_at IS NULL RETURNING *`, [actor.id, key, label(body.name)]);
          } else {
            await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', ['howdi:customer-passkeys:' + actor.id]);
            const account = await one(db, `SELECT password_hash,password_enabled,phone FROM public.users
              WHERE id=$1 AND is_active IS TRUE FOR UPDATE`, [actor.id]);
            if (!account) throw error(401, 'SIGN_IN_REQUIRED');
            const target = await one(db, `SELECT reference FROM public.howdi_customer_passkeys
              WHERE user_id=$1 AND reference=$2 AND revoked_at IS NULL FOR UPDATE`, [actor.id, key]);
            if (!target) throw error(404, 'PASSKEY_NOT_FOUND');
            const count = await one(db, `SELECT count(*)::int AS count FROM public.howdi_customer_passkeys
              WHERE user_id=$1 AND revoked_at IS NULL`, [actor.id]);
            const passwordAvailable = Boolean(account.password_hash && account.password_enabled !== false);
            const phoneOtpAvailable = Boolean(account.phone && otpDelivery?.customerChannel?.() === 'sms');
            if (count.count <= 1 && !(passwordAvailable || phoneOtpAvailable)) {
              throw error(409, 'LAST_SIGN_IN_METHOD');
            }
            updated = await one(db, `UPDATE public.howdi_customer_passkeys SET revoked_at=NOW()
              WHERE user_id=$1 AND reference=$2 AND revoked_at IS NULL RETURNING reference`, [actor.id, key]);
          }
          if (!updated) throw error(404, 'PASSKEY_NOT_FOUND');
          return verb === 'PATCH' ? { passkey: view(updated) } : { revoked: true };
        });
      }
      return respond(200, { status: 'success', ...result });
    } catch (failure) {
      return respond(failure.status || 503, { status: 'error', code: failure.status ? failure.code : 'PASSKEY_UNAVAILABLE' });
    }
  };
}

module.exports = { createCustomerPasskeys };
