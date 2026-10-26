'use strict';
// HOWDI "Your week" (X26) — the days a signed-in person opened HOWDI. Minimal, approved contract (Founder 2026-10-22):
//   POST /api/v8/me/active-day    session only; records TODAY (server clock, IST) for the caller; idempotent; body/query ignored;
//                                 answers with the same summary as the GET below.
//   GET  /api/v8/me/active-week   session only; { week: { days:[7 booleans Mon..Sun], count, today_index, week_start, since } }
// Data: howdi_active_days(user_id, day DATE) — one row per person per IST calendar day. Nothing else is stored: no events, screens,
// IP, device or timing. Rows older than 60 days are deleted when the person next records a day; rows go with the account (FK cascade).
// Timezone policy: days are Asia/Kolkata (IST, UTC+05:30, no DST) calendar days, decided ONLY by the server clock; weeks are Mon–Sun.
// The client cannot name a day, so history can't be backfilled or invented; days before the first recorded one are simply "not counted"
// (`since` says when counting began). Enabled with HOWDI_ACTIVE_DAYS=1 or in the customer preview (HOWDI_V8_CUSTOMER_PREVIEW=1);
// otherwise 404 ACTIVE_DAYS_DISABLED and the screen keeps its on-device count.
const TZ_OFFSET_MIN = 330, RETENTION_DAYS = 60;
const pad = (n) => String(n).padStart(2, '0');
// IST calendar date (YYYY-MM-DD) of an instant.
function istDay(d) { const t = new Date(d.getTime() + TZ_OFFSET_MIN * 60000); return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`; }
const addDays = (ymd, n) => { const [y, m, d] = ymd.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1, d + n)); return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`; };
const mondayOf = (ymd) => { const [y, m, d] = ymd.split('-').map(Number); const dow = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7; return { start: addDays(ymd, -dow), index: dow }; };

function createActiveDays({ pool, sendJSON, getSessionUserFromRequest, now = () => new Date(), enabled = () => process.env.HOWDI_ACTIVE_DAYS === '1' || process.env.HOWDI_V8_CUSTOMER_PREVIEW === '1' }) {
  let ready = null;
  const ensure = () => ready || (ready = pool.query(`CREATE TABLE IF NOT EXISTS howdi_active_days(user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, day DATE NOT NULL, PRIMARY KEY(user_id, day))`).catch((e) => { ready = null; throw e; }));
  const send = (res, status, body) => { res.setHeader('Cache-Control', 'no-store'); sendJSON(res, status, body); };
  const err = (res, status, code, message) => send(res, status, { status: 'error', code, message });
  async function summary(uid) {
    const today = istDay(now()); const { start, index } = mondayOf(today);
    const rows = (await pool.query(`SELECT to_char(day,'YYYY-MM-DD') d FROM howdi_active_days WHERE user_id=$1 AND day>=$2::date AND day<=$3::date`, [uid, start, addDays(start, 6)])).rows.map((r) => r.d);
    const since = (await pool.query(`SELECT to_char(MIN(day),'YYYY-MM-DD') d FROM howdi_active_days WHERE user_id=$1`, [uid])).rows[0].d || null;
    const days = Array.from({ length: 7 }, (_, i) => rows.includes(addDays(start, i)) && i <= index);
    return { week: { days, count: days.filter(Boolean).length, today_index: index, week_start: start, since } };
  }
  async function handle(req, res, url) {
    const p = url.pathname; if (p !== '/api/v8/me/active-day' && p !== '/api/v8/me/active-week') return false;
    const post = p === '/api/v8/me/active-day';
    if (req.method !== (post ? 'POST' : 'GET')) { err(res, 405, 'METHOD_NOT_ALLOWED', 'Not supported.'); return true; }
    const session = await getSessionUserFromRequest(req);
    if (!session) { err(res, 401, 'SIGN_IN_REQUIRED', 'Please sign in to continue.'); return true; }
    if (!enabled()) { err(res, 404, 'ACTIVE_DAYS_DISABLED', 'Not available yet.'); return true; }
    const uid = Number(session.id);
    try {
      await ensure();
      if (post) {
        const today = istDay(now());
        await pool.query(`INSERT INTO howdi_active_days(user_id, day) VALUES($1, $2::date) ON CONFLICT DO NOTHING`, [uid, today]);
        await pool.query(`DELETE FROM howdi_active_days WHERE user_id=$1 AND day < $2::date`, [uid, addDays(today, -RETENTION_DAYS)]);
      }
      send(res, 200, { status: 'success', ...(await summary(uid)) }); return true;
    } catch (e) { err(res, 503, 'ACTIVE_DAYS_UNAVAILABLE', 'Your week is unavailable right now.'); return true; }
  }
  return { handle, summary, ensure };
}
module.exports = { createActiveDays, istDay, addDays, mondayOf, RETENTION_DAYS };
