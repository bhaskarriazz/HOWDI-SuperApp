'use strict';
// HOWDI customer safety API — session identity only.
//   GET    /api/v8/safety/blocks               people I have blocked (handle + display name; never a numeric id)
//   POST   /api/v8/safety/blocks               { username }  block (idempotent; also removes follow links both ways)
//   DELETE /api/v8/safety/blocks/:username     unblock (idempotent)
//   POST   /api/v8/safety/reports              { username, reason, details?, also_block? }  report a profile to the moderation queue
// Rules: the caller is always the signed-in session; no user id is accepted from the body/query; another person is addressed only by
// public @username; unknown and self targets are answered without revealing anything else; reports are de-duplicated and capped per day.
// Mutes are NOT here: nothing in HOWDI enforces a mute yet, so the app keeps them on the device and says so.
const REASONS = { SCAM: 'Scam or fake', HARASSMENT: 'Harassment or hate', UNSAFE: 'Unsafe or illegal', MISLEADING: 'Wrong or misleading', OTHER: 'Something else' };
const HANDLE = /^[A-Za-z0-9_.]{2,30}$/;

function createCustomerSafety({ pool, sendJSON, getBody, getSessionUserFromRequest }) {
  const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
  const err = (res, status, code, message) => sendJSON(res, status, { status: 'error', code, message });
  const ok = (res, body, status = 200) => { res.setHeader('Cache-Control', 'no-store'); sendJSON(res, status, { status: 'success', ...body }); };
  const hits = new Map();
  const burst = (uid) => { const now = Date.now(); const a = (hits.get(uid) || []).filter((x) => now - x < 60000); a.push(now); hits.set(uid, a); if (hits.size > 5000) hits.clear(); return a.length > 30; };
  const handleOf = (raw) => { const h = clean(raw, 40).replace(/^@/, ''); return HANDLE.test(h) ? h : null; };
  const findUser = async (h) => { const r = (await pool.query(`SELECT p.user_id, p.public_username FROM howdi_connect_profiles p WHERE LOWER(p.public_username)=LOWER($1) LIMIT 1`, [h])).rows[0]; return r ? { id: Number(r.user_id), handle: r.public_username } : null; };

  async function block(uid, target) {
    await pool.query(`INSERT INTO howdi_connect_profile_blocks(blocker_user_id,blocked_user_id) VALUES($1,$2) ON CONFLICT DO NOTHING`, [uid, target]);
    await pool.query(`DELETE FROM howdi_connect_follows WHERE (follower_user_id=$1 AND following_user_id=$2) OR (follower_user_id=$2 AND following_user_id=$1)`, [uid, target]);
    await pool.query(`DELETE FROM howdi_connect_follow_requests WHERE (requester_user_id=$1 AND target_user_id=$2) OR (requester_user_id=$2 AND target_user_id=$1)`, [uid, target]);
    await pool.query(`DELETE FROM howdi_connect_close_friends WHERE (user_id=$1 AND friend_user_id=$2) OR (user_id=$2 AND friend_user_id=$1)`, [uid, target]);
  }

  async function handle(req, res, url) {
    const p = url.pathname; const m = req.method;
    if (!/^\/api\/v8\/safety(\/|$)/.test(p)) return false;
    const session = await getSessionUserFromRequest(req);
    if (!session) { err(res, 401, 'SIGN_IN_REQUIRED', 'Please sign in to continue.'); return true; }
    const uid = Number(session.id);
    try {
      if (p === '/api/v8/safety/blocks' && m === 'GET') {
        const rows = (await pool.query(`SELECT p.public_username AS handle, u.full_name AS name, b.created_at AS since FROM howdi_connect_profile_blocks b JOIN users u ON u.id=b.blocked_user_id JOIN howdi_connect_profiles p ON p.user_id=b.blocked_user_id WHERE b.blocker_user_id=$1 AND p.public_username IS NOT NULL ORDER BY b.created_at DESC LIMIT 200`, [uid])).rows;
        ok(res, { blocks: rows.map((r) => ({ handle: r.handle, name: r.name, since: r.since })) }); return true;
      }
      if (p === '/api/v8/safety/blocks' && m === 'POST') {
        if (burst(uid)) { err(res, 429, 'TOO_MANY_REQUESTS', 'Slow down a little and try again in a minute.'); return true; }
        const b = await getBody(req); const h = handleOf(b && b.username); if (!h) { err(res, 400, 'INVALID_USERNAME', 'Enter a username like @name.'); return true; }
        const t = await findUser(h); if (!t) { err(res, 404, 'NOT_FOUND', 'We could not find that username.'); return true; }
        if (t.id === uid) { err(res, 400, 'CANNOT_BLOCK_SELF', "You can't block yourself."); return true; }
        await block(uid, t.id); ok(res, { blocked: true, handle: t.handle }); return true;
      }
      const dm = p.match(/^\/api\/v8\/safety\/blocks\/([^/]+)$/);
      if (dm && m === 'DELETE') {
        if (burst(uid)) { err(res, 429, 'TOO_MANY_REQUESTS', 'Slow down a little and try again in a minute.'); return true; }
        const h = handleOf(decodeURIComponent(dm[1])); if (!h) { err(res, 400, 'INVALID_USERNAME', 'Enter a username like @name.'); return true; }
        const t = await findUser(h); if (t) await pool.query(`DELETE FROM howdi_connect_profile_blocks WHERE blocker_user_id=$1 AND blocked_user_id=$2`, [uid, t.id]);
        ok(res, { blocked: false, handle: h }); return true;
      }
      if (p === '/api/v8/safety/reports' && m === 'POST') {
        if (burst(uid)) { err(res, 429, 'TOO_MANY_REQUESTS', 'Slow down a little and try again in a minute.'); return true; }
        const b = (await getBody(req)) || {}; const h = handleOf(b.username); const reason = String(b.reason || '').toUpperCase();
        if (!h) { err(res, 400, 'INVALID_USERNAME', 'Tell us who you are reporting.'); return true; }
        if (!REASONS[reason]) { err(res, 400, 'INVALID_REASON', 'Choose what is wrong.'); return true; }
        const t = await findUser(h); if (!t) { err(res, 404, 'NOT_FOUND', 'We could not find that username.'); return true; }
        if (t.id === uid) { err(res, 400, 'CANNOT_REPORT_SELF', "You can't report yourself."); return true; }
        const eid = t.handle.toLowerCase();
        const dup = (await pool.query(`SELECT id FROM howdi_connect_trust_moderation_queue WHERE reporter_user_id=$1 AND entity_type='PROFILE' AND entity_id=$2 AND status='OPEN' LIMIT 1`, [uid, eid])).rows[0];
        let blocked = false;
        if (b.also_block === true) { await block(uid, t.id); blocked = true; }
        if (dup) { ok(res, { already_reported: true, blocked, message: "You already reported this profile. It's still being reviewed." }); return true; }
        const today = Number((await pool.query(`SELECT COUNT(*)::int c FROM howdi_connect_trust_moderation_queue WHERE reporter_user_id=$1 AND created_at>NOW()-INTERVAL '24 hours'`, [uid])).rows[0].c);
        if (today >= 20) { err(res, 429, 'DAILY_LIMIT', 'You have sent a lot of reports today. Please try again tomorrow.'); return true; }
        const trust = Number((await pool.query(`SELECT COALESCE(SUM(points),0)::int p FROM howdi_connect_trust_events WHERE user_id=$1`, [uid])).rows[0].p || 0);
        await pool.query(`INSERT INTO howdi_connect_trust_moderation_queue(reporter_user_id,target_user_id,entity_type,entity_id,reason,details,trust_weight) VALUES($1,$2,'PROFILE',$3,$4,$5,$6)`, [uid, t.id, eid, reason, clean(b.details, 500), trust]);
        ok(res, { reported: true, blocked, message: "Thanks. The HOWDI team will review this profile. You won't be told who else reported it." }, 201); return true;
      }
      err(res, 405, 'METHOD_NOT_ALLOWED', 'Not supported.'); return true;
    } catch (e) { err(res, 500, 'SAFETY_ERROR', 'Something went wrong. Please try again.'); return true; }
  }
  return { handle, REASONS };
}
module.exports = { createCustomerSafety, REASONS };
