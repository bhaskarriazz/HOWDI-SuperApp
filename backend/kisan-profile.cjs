// Kisan persona profile (domain data only). Kept SEPARATE from authentication and authorisation:
//   - writes touch kisan_profiles only; never users, user_roles, user_personas or any password column;
//   - the profile is always the requesting session's own row (no user id is read from the request);
//   - location is manual text only; coordinates and other location fields are ignored (no tracking, no GPS storage);
//   - language affects the Kisan experience only; changing it never creates or alters an identity.
'use strict';

// Same language codes the app already offers (apps/customer/src/howdiNewPrefs.js).
const LANGUAGES = ['en', 'hi', 'bn', 'ta', 'te', 'mr', 'gu', 'kn', 'ml', 'pa'];
const STEPS = ['LANGUAGE', 'LOCATION', 'DONE'];
const LOCATION_MAX = 120;

async function ensureSchema(pool) {
  await pool.query(`ALTER TABLE kisan_profiles ADD COLUMN IF NOT EXISTS onboarding_step VARCHAR(20) NOT NULL DEFAULT 'LANGUAGE'`);
  await pool.query(`ALTER TABLE kisan_profiles DROP CONSTRAINT IF EXISTS kisan_profiles_step_check`);
  await pool.query(`ALTER TABLE kisan_profiles ADD CONSTRAINT kisan_profiles_step_check CHECK (onboarding_step IN ('LANGUAGE','LOCATION','DONE'))`);
}

async function hasKisanPersona(pool, userId) {
  const r = await pool.query(`SELECT 1 FROM user_personas WHERE user_id = $1 AND persona = 'KISAN' LIMIT 1`, [userId]);
  return r.rowCount > 0;
}

function view(row) {
  return {
    language_code: row?.language_code || null,
    location_text: row?.location_text || null,
    onboarding_step: row?.onboarding_step || 'LANGUAGE',
  };
}

// Returns true when the request was handled.
async function handle(req, res, pathname, deps) {
  const { pool, sendJSON, getBody, requireSelf } = deps;
  const send = (code, body) => { sendJSON(res, code, body); return true; };
  if (!(pathname === '/api/kisan/profile' && (req.method === 'GET' || req.method === 'PUT'))) return false;

  const userId = await requireSelf(req, res);
  if (userId === null) return true;
  if (!(await hasKisanPersona(pool, userId))) {
    return send(403, { status: 'error', code: 'NOT_KISAN_PERSONA', message: 'Choose the Kisan option first.' });
  }

  if (req.method === 'GET') {
    const row = (await pool.query(`SELECT language_code, location_text, onboarding_step FROM kisan_profiles WHERE user_id = $1`, [userId])).rows[0];
    return send(200, { status: 'success', profile: view(row) });
  }

  // PUT: only language_code and location_text are read. Everything else in the body is ignored.
  const body = (await getBody(req)) || {};
  const sets = [];
  const params = [userId];
  let step = null;
  if (body.language_code !== undefined) {
    const code = String(body.language_code || '').trim().toLowerCase();
    if (!LANGUAGES.includes(code)) return send(400, { status: 'error', code: 'UNKNOWN_LANGUAGE', message: 'Choose one of the listed languages.' });
    params.push(code); sets.push(`language_code = $${params.length}`);
    step = 'LOCATION';
  }
  if (body.location_text !== undefined) {
    const raw = body.location_text === null ? '' : String(body.location_text);
    // Strip control characters; a manual area or pincode only.
    const clean = raw.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, LOCATION_MAX);
    params.push(clean || null); sets.push(`location_text = $${params.length}`);
    step = 'DONE';
  }
  if (!sets.length) return send(400, { status: 'error', code: 'NOTHING_TO_SAVE', message: 'Nothing to save.' });

  await pool.query(`INSERT INTO kisan_profiles (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING`, [userId]);
  // Step only moves forward: LANGUAGE -> LOCATION -> DONE. A language change after onboarding keeps the step.
  await pool.query(
    `UPDATE kisan_profiles SET ${sets.join(', ')},
       onboarding_step = CASE
         WHEN $${params.length + 1}::text = 'DONE' THEN 'DONE'
         WHEN $${params.length + 1}::text = 'LOCATION' AND onboarding_step = 'LANGUAGE' THEN 'LOCATION'
         ELSE onboarding_step END,
       updated_at = NOW()
     WHERE user_id = $1`,
    [...params, step || '']);
  const row = (await pool.query(`SELECT language_code, location_text, onboarding_step FROM kisan_profiles WHERE user_id = $1`, [userId])).rows[0];
  return send(200, { status: 'success', profile: view(row) });
}

module.exports = { ensureSchema, handle, LANGUAGES, STEPS, LOCATION_MAX };
