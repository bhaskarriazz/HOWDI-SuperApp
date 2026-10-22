'use strict';
// One door for customer notices from Learn and the organisation modules. It
//  1. honours the person's saved preferences (user_notification_preferences) first — GROCERY_* -> orders_enabled, everything else -> account_enabled; no row means "on";
//  2. writes the notice to the customer notification centre (user_notifications, read by GET /api/notifications/me and shown on Home). That table exists in every mode, so notices
//     are available OUTSIDE the V8 preview too; an unread notice with the same title is not repeated;
//  3. also hands the notice to the V8 notify() (howdi_v8_notifications) as before, best effort — that table only exists in V8 preview mode.
// Only in-app notices are produced here; no email, push or SMS.
function createNotifyGate({ pool, notify }) {
  const category = (kind) => (/^GROCERY_/.test(kind) ? 'orders_enabled' : 'account_enabled');
  const legacyType = (kind) => (/^GROCERY_/.test(kind) ? 'orders' : 'account');
  const ICON = { GROCERY: '🛒', EVENT: '📅', VOLUNTEER: '🤝', LEARN: '🎓', ORG: '🏢' };
  return async function gated(userId, kind, title, body, route, actor) {
    if (!userId) return false; kind = String(kind || '');
    try {
      const p = (await pool.query(`SELECT ${category(kind)} AS on_ FROM user_notification_preferences WHERE user_id=$1`, [userId])).rows[0];
      if (p && p.on_ === false) return false;
    } catch { /* preferences table unavailable: default is on */ }
    let wrote = false;
    try {
      const t = String(title || '').slice(0, 200), m = String(body || title || '').slice(0, 1000), ty = legacyType(kind);
      const dup = await pool.query(`SELECT 1 FROM user_notifications WHERE user_id=$1 AND notification_type=$2 AND title=$3 AND is_read=FALSE LIMIT 1`, [userId, ty, t]);
      if (!dup.rows[0]) await pool.query(`INSERT INTO user_notifications(user_id,notification_type,icon,title,message) VALUES($1,$2,$3,$4,$5)`, [userId, ty, ICON[kind.split('_')[0]] || '🔔', t, m]);
      wrote = true;
    } catch { /* centre unavailable */ }
    try { await notify(userId, kind, title, body, route, actor); wrote = true; } catch { /* V8 table only exists in preview mode */ }
    return wrote;
  };
}
module.exports = { createNotifyGate };
