'use strict';
// Wraps the V8 notify() so a person's saved notification preferences (user_notification_preferences) are respected before anything is written.
// Category by kind: GROCERY_* -> orders_enabled; everything else (Learn, events, volunteering, organisation) -> account_enabled. A missing preference row means "on".
// Only the in-app notice is handled here; no email, push or SMS is sent.
function createNotifyGate({ pool, notify }) {
  const category = (kind) => (/^GROCERY_/.test(kind) ? 'orders_enabled' : 'account_enabled');
  return async function gated(userId, kind, title, body, route, actor) {
    if (!userId) return false;
    try {
      const col = category(String(kind || ''));
      const p = (await pool.query(`SELECT ${col} AS on_ FROM user_notification_preferences WHERE user_id=$1`, [userId])).rows[0];
      if (p && p.on_ === false) return false;
    } catch { /* preferences table unavailable: fall through to the default (on) */ }
    await notify(userId, kind, title, body, route, actor); return true;
  };
}
module.exports = { createNotifyGate };
