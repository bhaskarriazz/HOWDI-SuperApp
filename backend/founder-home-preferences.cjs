'use strict';

const PILLARS = Object.freeze(['Connect', 'Shop', 'Spark', 'Move', 'Work', 'Learn']);
const AURAS = new Set(['blue', 'mint', 'violet', 'amber']);
const DEFAULTS = Object.freeze({ selected_pillars: [], aura: 'blue', nickname: 'Ask HOWDI' });

function normalizePreferences(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const pillars = body.selectedPillars;
  if (!Array.isArray(pillars) || pillars.length < 1 || pillars.length > PILLARS.length ||
      pillars.some(pillar => !PILLARS.includes(pillar)) || new Set(pillars).size !== pillars.length) return null;
  const aura = String(body.aura || '');
  if (!AURAS.has(aura)) return null;
  const nickname = typeof body.nickname === 'string' ? body.nickname.trim() : '';
  if (!nickname || [...nickname].length > 32 || /[\u0000-\u001f\u007f]/u.test(nickname)) return null;
  return { selected_pillars: PILLARS.filter(pillar => pillars.includes(pillar)), aura, nickname };
}

function createFounderHomePreferences({ pool, getSessionUserFromRequest, sendJSON, getBody }) {
  const send = (res, status, body) => { sendJSON(res, status, body); return true; };

  return async function handle(req, res) {
    if (!['GET', 'PUT'].includes(req.method)) return send(res, 405, { status: 'error', code: 'METHOD_NOT_ALLOWED', message: 'Use GET or PUT.' });
    res.setHeader?.('Cache-Control', 'no-store');
    let client;
    let inTransaction = false;
    let releaseError;
    try {
      const sessionUser = await getSessionUserFromRequest(req);
      if (!sessionUser?.id) return send(res, 401, { status: 'error', code: 'SESSION_REQUIRED', message: 'Sign in to manage Home preferences.' });

      client = await pool.connect();
      await client.query('BEGIN');
      inTransaction = true;
      const account = (await client.query(
        `SELECT u.id
           FROM users u LEFT JOIN account_types at ON at.id=u.account_type_id
          WHERE u.id=$1 AND u.is_active IS TRUE AND UPPER(TRIM(COALESCE(u.account_status,'')))='ACTIVE'
            AND (UPPER(COALESCE(at.code,''))='CUSTOMER' OR LOWER(COALESCE(u.role,''))='customer')
          LIMIT 1`, [sessionUser.id]
      )).rows[0];
      if (!account) {
        await client.query('ROLLBACK'); inTransaction = false;
        return send(res, 403, { status: 'error', code: 'CUSTOMER_ACCOUNT_REQUIRED', message: 'Customer account access is required.' });
      }

      const table = (await client.query("SELECT to_regclass('public.howdi_customer_home_preferences') AS tbl")).rows?.[0]?.tbl;
      if (!table) {
        await client.query('ROLLBACK'); inTransaction = false;
        return send(res, 503, { status: 'error', code: 'HOME_PREFERENCES_UNAVAILABLE', message: 'Account preference storage is not installed. Your choices were not saved.' });
      }

      // RLS policy in the reviewed schema proposal binds every row to the user
      // ID taken from the verified server session, scoped to this transaction.
      await client.query("SELECT set_config('howdi.customer_user_id',$1,true)", [String(account.id)]);

      if (req.method === 'GET') {
        const row = (await client.query(
          `SELECT selected_pillars,aura,nickname FROM howdi_customer_home_preferences WHERE user_id=$1 LIMIT 1`, [account.id]
        )).rows[0];
        await client.query('COMMIT'); inTransaction = false;
        return send(res, 200, { status: 'success', preferences: row ? {
          selected_pillars: PILLARS.filter(pillar => row.selected_pillars.includes(pillar)), aura: row.aura, nickname: row.nickname,
        } : DEFAULTS, configured: Boolean(row) });
      }

      const body = await getBody(req);
      const normalized = normalizePreferences(body);
      if (!normalized) {
        await client.query('ROLLBACK');
        inTransaction = false;
        return send(res, 400, { status: 'error', code: 'INVALID_HOME_PREFERENCES', message: 'Choose one to six valid pillars, a supported companion aura and a nickname up to 32 characters.' });
      }
      const row = (await client.query(
        `INSERT INTO howdi_customer_home_preferences(user_id,selected_pillars,aura,nickname,updated_at)
         VALUES($1,$2::text[],$3,$4,NOW())
         ON CONFLICT(user_id) DO UPDATE SET selected_pillars=EXCLUDED.selected_pillars,aura=EXCLUDED.aura,
           nickname=EXCLUDED.nickname,updated_at=NOW()
         RETURNING selected_pillars,aura,nickname`,
        [account.id, normalized.selected_pillars, normalized.aura, normalized.nickname]
      )).rows[0];
      await client.query('COMMIT'); inTransaction = false;
      return send(res, 200, { status: 'success', preferences: {
        selected_pillars: PILLARS.filter(pillar => row.selected_pillars.includes(pillar)), aura: row.aura, nickname: row.nickname,
      }, configured: true });
    } catch (error) {
      if (inTransaction) {
        try { await client.query('ROLLBACK'); } catch (rollbackError) { releaseError = rollbackError; }
      } else if (client) {
        // The driver could have lost the response to BEGIN. Do not reuse that connection.
        releaseError = error;
      }
      if (error?.code === '42P01' || error?.code === '42501') {
        return send(res, 503, { status: 'error', code: 'HOME_PREFERENCES_UNAVAILABLE', message: 'Account preference storage is unavailable. Your choices were not saved.' });
      }
      return send(res, 500, { status: 'error', code: 'HOME_PREFERENCES_FAILED', message: 'Unable to load or save account preferences.' });
    } finally {
      client?.release?.(releaseError);
    }
  };
}

module.exports = { createFounderHomePreferences, normalizePreferences, PILLARS, AURAS, DEFAULTS };
