'use strict';
// HOWDI X21 "Today for you" — account-level Today-card settings (Founder-approved contract, 2026-10-22).
//   GET /api/v8/me/today-prefs   session only, no-store.  { status, saved, prefs:{ paused, personalised, hidden_topics:[...] } }
//                                 No saved row → safe defaults (paused:false, personalised:true, hidden_topics:[]) and saved:false.
//   Life moments (X24) ride on the same row: GET also returns moments:[…]; PUT takes enable_moment / disable_moment (atomic add/remove).
//   "baby" is the one moment that implies a family event: enabling it (or seeding it) is refused unless the body carries
//   consent_moments:["baby"] — the person's explicit yes in the app. Disabling never needs consent. No dates, names or free text are stored.
//   PUT /api/v8/me/today-prefs   session only. Body = ONE OR MORE explicit operations (unknown fields are rejected):
//                                   paused: bool · personalised: bool · hide_topic: "earn" · restore_topic: "earn"
//                                   seed:  { paused, personalised, hidden_topics } — used ONLY when the account has no row yet (first explicit
//                                   change from a device); ignored if a row exists, so one device can never overwrite the account.
//                                 Applied in ONE atomic UPDATE: each field is changed independently and hide/restore are add/remove on the
//                                 stored list, so two devices changing different things (or different topics) never discard each other.
// Stores only (user_id, paused, personalised, hidden_topics, updated_at). Never touches user_preferences, Shop personalisation or any
// notification setting. Rows go with the account (FK cascade). Enabled with HOWDI_TODAY_PREFS=1 or the customer preview; else 404.
const TOPICS = Object.freeze(['connect', 'discover', 'earn', 'grow', 'move', 'exam', 'festival', 'baby', 'shop', 'travel']);
const MOMENTS = Object.freeze(['exam', 'festival', 'baby', 'shop', 'travel']);
const OPS = new Set(['paused', 'personalised', 'hide_topic', 'restore_topic', 'seed', 'enable_moment', 'disable_moment', 'consent_moments']);

function parseSeed(s) {
  if (s === undefined) return { ok: true, v: null };
  if (!s || typeof s !== 'object' || Array.isArray(s)) return { ok: false };
  const out = { paused: false, personalised: true, hidden_topics: [], moments: [] };
  if (s.paused !== undefined) { if (typeof s.paused !== 'boolean') return { ok: false }; out.paused = s.paused; }
  if (s.personalised !== undefined) { if (typeof s.personalised !== 'boolean') return { ok: false }; out.personalised = s.personalised; }
  if (s.hidden_topics !== undefined) {
    if (!Array.isArray(s.hidden_topics) || s.hidden_topics.length > 40 || !s.hidden_topics.every((t) => typeof t === 'string' && TOPICS.includes(t))) return { ok: false };
    out.hidden_topics = [...new Set(s.hidden_topics)].sort();
  }
  if (s.moments !== undefined) {
    if (!Array.isArray(s.moments) || s.moments.length > 20 || !s.moments.every((t) => typeof t === 'string' && MOMENTS.includes(t))) return { ok: false };
    out.moments = [...new Set(s.moments)].sort();
  }
  return { ok: true, v: out };
}
// Validate a PUT body → { ok, op } | { ok:false }
function parseBody(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return { ok: false };
  const keys = Object.keys(b); if (!keys.length || keys.some((k) => !OPS.has(k))) return { ok: false };
  const op = { paused: null, personalised: null, hide: null, restore: null, seed: null };
  if (b.paused !== undefined) { if (typeof b.paused !== 'boolean') return { ok: false }; op.paused = b.paused; }
  if (b.personalised !== undefined) { if (typeof b.personalised !== 'boolean') return { ok: false }; op.personalised = b.personalised; }
  if (b.hide_topic !== undefined) { if (typeof b.hide_topic !== 'string' || !TOPICS.includes(b.hide_topic)) return { ok: false }; op.hide = b.hide_topic; }
  if (b.restore_topic !== undefined) { if (typeof b.restore_topic !== 'string' || !TOPICS.includes(b.restore_topic)) return { ok: false }; op.restore = b.restore_topic; }
  if (op.hide && op.hide === op.restore) return { ok: false };
  op.enable = null; op.disable = null; op.consent = [];
  if (b.enable_moment !== undefined) { if (typeof b.enable_moment !== 'string' || !MOMENTS.includes(b.enable_moment)) return { ok: false }; op.enable = b.enable_moment; }
  if (b.disable_moment !== undefined) { if (typeof b.disable_moment !== 'string' || !MOMENTS.includes(b.disable_moment)) return { ok: false }; op.disable = b.disable_moment; }
  if (op.enable && op.enable === op.disable) return { ok: false };
  if (b.consent_moments !== undefined) { if (!Array.isArray(b.consent_moments) || b.consent_moments.length > 5 || !b.consent_moments.every((t) => t === 'baby')) return { ok: false }; op.consent = [...new Set(b.consent_moments)]; }
  const s = parseSeed(b.seed); if (!s.ok) return { ok: false }; op.seed = s.v;
  if (op.paused === null && op.personalised === null && !op.hide && !op.restore && !op.enable && !op.disable) return { ok: false }; // a seed alone is not a change
  // Sensitive moment: only ever stored with the person's explicit consent for it (enabling it, or seeding it from a device).
  if ((op.enable === 'baby' || (op.seed && op.seed.moments.includes('baby'))) && !op.consent.includes('baby')) return { ok: false, consent: true };
  return { ok: true, op };
}

function createTodayPrefs({ pool, sendJSON, getBody, getSessionUserFromRequest, enabled = () => process.env.HOWDI_TODAY_PREFS === '1' || process.env.HOWDI_V8_CUSTOMER_PREVIEW === '1' }) {
  let ready = null;
  const ensure = () => ready || (ready = pool.query(`CREATE TABLE IF NOT EXISTS howdi_today_prefs(user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, paused BOOLEAN NOT NULL DEFAULT FALSE, personalised BOOLEAN NOT NULL DEFAULT TRUE, hidden_topics TEXT[] NOT NULL DEFAULT '{}', updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`).then(() => pool.query(`ALTER TABLE howdi_today_prefs ADD COLUMN IF NOT EXISTS moments TEXT[] NOT NULL DEFAULT '{}'`)).catch((e) => { ready = null; throw e; }));
  const send = (res, status, body) => { res.setHeader('Cache-Control', 'no-store'); sendJSON(res, status, body); };
  const err = (res, status, code, message) => send(res, status, { status: 'error', code, message });
  const dto = (r, saved) => ({ status: 'success', saved, prefs: r ? { paused: r.paused, personalised: r.personalised, hidden_topics: [...r.hidden_topics].sort(), moments: [...r.moments].sort() } : { paused: false, personalised: true, hidden_topics: [], moments: [] } });

  async function handle(req, res, url) {
    if (url.pathname !== '/api/v8/me/today-prefs') return false;
    if (req.method !== 'GET' && req.method !== 'PUT') { err(res, 405, 'METHOD_NOT_ALLOWED', 'Not supported.'); return true; }
    const session = await getSessionUserFromRequest(req);
    if (!session) { err(res, 401, 'SIGN_IN_REQUIRED', 'Please sign in to continue.'); return true; }
    if (!enabled()) { err(res, 404, 'TODAY_PREFS_DISABLED', 'Not available yet.'); return true; }
    const uid = Number(session.id);
    try {
      await ensure();
      if (req.method === 'GET') {
        const r = (await pool.query(`SELECT paused, personalised, hidden_topics, moments FROM howdi_today_prefs WHERE user_id=$1`, [uid])).rows[0];
        send(res, 200, dto(r, Boolean(r))); return true;
      }
      let raw; try { raw = await getBody(req); } catch { raw = null; }
      const pb = parseBody(raw);
      if (!pb.ok) { if (pb.consent) err(res, 400, 'CONSENT_REQUIRED', 'This needs your explicit yes first.'); else err(res, 400, 'INVALID_PREFERENCE', 'That change isn’t supported.'); return true; }
      const { op } = pb;
      // First use: create the row from the device state (seed) or the safe defaults — never overwrites an existing row.
      const s = op.seed || { paused: false, personalised: true, hidden_topics: [], moments: [] };
      await pool.query(`INSERT INTO howdi_today_prefs(user_id, paused, personalised, hidden_topics, moments) VALUES($1,$2,$3,$4::text[],$5::text[]) ON CONFLICT (user_id) DO NOTHING`, [uid, s.paused, s.personalised, s.hidden_topics, s.moments]);
      // One atomic statement: per-field change; hide = add to the stored list, restore = remove from it.
      const r = (await pool.query(
        `UPDATE howdi_today_prefs SET
           paused = COALESCE($2::boolean, paused),
           personalised = COALESCE($3::boolean, personalised),
           hidden_topics = COALESCE((SELECT array_agg(DISTINCT t ORDER BY t) FROM unnest(hidden_topics || COALESCE(ARRAY[$4::text])) t WHERE t IS NOT NULL AND t IS DISTINCT FROM $5::text), '{}'::text[]),
           moments = COALESCE((SELECT array_agg(DISTINCT t ORDER BY t) FROM unnest(moments || ARRAY[$6::text]) t WHERE t IS NOT NULL AND t IS DISTINCT FROM $7::text), '{}'::text[]),
           updated_at = NOW()
         WHERE user_id=$1 RETURNING paused, personalised, hidden_topics, moments`, [uid, op.paused, op.personalised, op.hide, op.restore, op.enable, op.disable])).rows[0];
      send(res, 200, dto(r, true)); return true;
    } catch (e) { err(res, 503, 'TODAY_PREFS_UNAVAILABLE', 'Your Today settings are unavailable right now.'); return true; }
  }
  return { handle, ensure };
}
module.exports = { createTodayPrefs, parseBody, TOPICS, MOMENTS };
