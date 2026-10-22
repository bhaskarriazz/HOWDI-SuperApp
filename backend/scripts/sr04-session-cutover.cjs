#!/usr/bin/env node
'use strict';
// SR-04 Phase C — PREPARED, NOT EXECUTED. One-time forced customer re-login and retirement of plaintext session tokens.
// The founder approved the forced re-login for the final verified cutover; running it is a separate, explicit operator step.
//
//   DATABASE_URL=... node backend/scripts/sr04-session-cutover.cjs                 # dry run (default): read-only counts
//   DATABASE_URL=... node backend/scripts/sr04-session-cutover.cjs --execute --confirm FORCED-RELOGIN
//
// Execute does, in ONE transaction:
//   1. revokes every active customer session (revoked_reason 'SR04_CUTOVER_FORCED_RELOGIN');
//   2. clears the plaintext column for every row (active, revoked and expired);
//   3. adds CHECK (session_token IS NULL) so no plaintext can be written again;
//   4. verifies zero plaintext remains, otherwise rolls back.
// Afterwards set HOWDI_SESSION_TOKEN_MODE=hash_only on every instance BEFORE they serve traffic again (a "compat" build would
// fail the CHECK on sign-in — fail closed). Staff/admin sessions (howdi_admin_sessions) are not touched.
// Rollback after execute: sessions cannot be restored (that is the point); an older build refuses everyone (401) until
// people sign in again on the current build. Restoring a pre-cutover snapshot would re-expose plaintext tokens — destroy it.
const { Pool } = require('pg');

async function counts(db) {
  return (await db.query(`SELECT
      count(*) FILTER (WHERE is_active AND expires_at > NOW())::int AS active_sessions,
      count(*) FILTER (WHERE session_token IS NOT NULL)::int AS rows_with_plaintext,
      count(*) FILTER (WHERE session_token_hash IS NULL AND session_token IS NOT NULL)::int AS rows_missing_hash
    FROM user_sessions`)).rows[0];
}

async function cutover(pool, { execute = false, confirm = '' } = {}) {
  const before = await counts(pool);
  if (!execute) return { mode: 'dry-run', before };
  if (confirm !== 'FORCED-RELOGIN') return { mode: 'refused', reason: 'pass --confirm FORCED-RELOGIN', before };
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query('LOCK TABLE user_sessions IN SHARE ROW EXCLUSIVE MODE');
    const revoked = (await c.query(`UPDATE user_sessions SET is_active=FALSE, revoked_at=COALESCE(revoked_at,NOW()), revoked_reason='SR04_CUTOVER_FORCED_RELOGIN'
      WHERE is_active=TRUE`)).rowCount;
    const cleared = (await c.query(`UPDATE user_sessions SET session_token=NULL WHERE session_token IS NOT NULL`)).rowCount;
    await c.query(`ALTER TABLE user_sessions DROP CONSTRAINT IF EXISTS user_sessions_no_plaintext_chk`);
    await c.query(`ALTER TABLE user_sessions ADD CONSTRAINT user_sessions_no_plaintext_chk CHECK (session_token IS NULL)`);
    const after = await counts(c);
    if (after.rows_with_plaintext !== 0 || after.active_sessions !== 0) throw new Error('verification failed: ' + JSON.stringify(after));
    await c.query('COMMIT');
    return { mode: 'executed', before, revoked, cleared, after };
  } catch (e) { try { await c.query('ROLLBACK'); } catch { } throw e; } finally { c.release(); }
}

if (require.main === module) {
  const a = process.argv.slice(2); const i = a.indexOf('--confirm');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  cutover(pool, { execute: a.includes('--execute'), confirm: i >= 0 ? String(a[i + 1] || '') : '' })
    .then((r) => { console.log(JSON.stringify(r, null, 1)); }).catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(() => pool.end());
}
module.exports = { cutover, counts };
