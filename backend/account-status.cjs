'use strict';
// The one account-status vocabulary (founder security direction, 25 Oct 2026, item 3).
//
//   users.account_status (+ users.is_active) is the authority every authorisation path reads. The identity_master / identity_accounts
//   copies are mirrors kept in step (they were never read by authorisation). Organisation MEMBERSHIP status is a separate thing
//   (invited / active / suspended / ended) and is never folded into this one: suspending a person in one organisation does not
//   suspend their HOWDI account, and suspending the account does not rewrite any membership.
//
//   Fail closed: an account may act only when is_active === true AND the status is ACTIVE after normalisation. A blank, NULL,
//   unknown or legacy-alias status never acts. There are no deny-lists in authorisation: nothing is allowed because it was not listed.
const CANONICAL = Object.freeze(['ACTIVE', 'PENDING', 'INACTIVE', 'SUSPENDED', 'BLOCKED', 'DEACTIVATED', 'DELETION_PENDING', 'DELETED']);

// What each canonical state means, and who may put an account into it.
const MEANING = Object.freeze({
  ACTIVE: { acts: true, set_by: ['staff', 'self (reactivation / cancel deletion)'] },
  PENDING: { acts: false, set_by: ['staff'] },
  INACTIVE: { acts: false, set_by: ['staff'] },
  SUSPENDED: { acts: false, set_by: ['staff'] },
  BLOCKED: { acts: false, set_by: ['staff'] },
  DEACTIVATED: { acts: false, set_by: ['self', 'staff'] },
  DELETION_PENDING: { acts: false, set_by: ['self (cancellable inside the window)'] },
  DELETED: { acts: false, set_by: ['staff / retention job only'] },
});

// Compatibility mapping for values found in existing stores and older code. A mapped value is TRANSLATED for comparison only; nothing
// is rewritten in the database by this module. Unknown values map to null, which never acts.
const LEGACY_ALIASES = Object.freeze({ RESTRICTED: 'SUSPENDED', DISABLED: 'INACTIVE', BANNED: 'BLOCKED', CLOSED: 'DELETED', DELETE_PENDING: 'DELETION_PENDING', PENDING_DELETION: 'DELETION_PENDING' });

// What staff may set through PUT /api/admin/users/:id/status (the existing six, plus DEACTIVATED which the self-service route writes).
// DELETION_PENDING is only ever entered by the person's own deletion request and left by cancel / the retention job.
const ADMIN_SETTABLE = Object.freeze(['PENDING', 'ACTIVE', 'SUSPENDED', 'BLOCKED', 'INACTIVE', 'DEACTIVATED', 'DELETED']);

function canonicalStatus(value) {
  if (typeof value !== 'string') return null;
  const v = value.trim().toUpperCase();
  if (!v) return null;
  if (CANONICAL.includes(v)) return v;
  return LEGACY_ALIASES[v] || null;
}

// The single authorisation question. `user` is a users row (or anything with is_active / account_status).
function mayAct(user) {
  if (!user || typeof user !== 'object') return false;
  return user.is_active === true && canonicalStatus(user.account_status) === 'ACTIVE';
}
const statusMayAct = (status) => canonicalStatus(status) === 'ACTIVE';

// SQL fragment for "this account may act", for modules that filter in the query. Strict: a NULL or blank status is NOT active.
const sqlMayAct = (alias) => `(${alias}.is_active IS TRUE AND UPPER(TRIM(COALESCE(${alias}.account_status, ''))) = 'ACTIVE')`;

// Keeps the identity_master / identity_accounts mirrors in step with users.account_status (inside the caller's transaction).
// Tolerates a database where the mirror tables do not exist. Never changes users.
async function mirrorStatus(client, userId, status) {
  const s = canonicalStatus(status);
  if (!s) return false;
  const has = (await client.query(`SELECT to_regclass('public.identity_master') IS NOT NULL AS m, to_regclass('public.identity_accounts') IS NOT NULL AS a`)).rows[0];
  if (has.m) await client.query(`UPDATE identity_master SET account_status = $2, updated_at = NOW() WHERE master_id = (SELECT master_id FROM users WHERE id = $1)`, [userId, s]);
  if (has.a) await client.query(`UPDATE identity_accounts SET account_status = $2, updated_at = NOW() WHERE user_id = $1`, [userId, s]);
  return true;
}

// Widens the mirror CHECKs to the canonical set (additive: every previously valid value stays valid). Safe to run on every start.
async function ensureMirrorChecks(pool) {
  for (const [table, name] of [['identity_master', 'identity_master_account_status_check'], ['identity_accounts', 'identity_accounts_account_status_check']]) {
    const has = (await pool.query(`SELECT to_regclass($1) IS NOT NULL AS ok`, [`public.${table}`])).rows[0].ok;
    if (!has) continue;
    const cur = (await pool.query(`SELECT pg_get_constraintdef(c.oid) AS def FROM pg_constraint c WHERE c.conrelid = $1::regclass AND c.conname = $2`, [`public.${table}`, name])).rows[0];
    if (cur && cur.def.includes('DELETION_PENDING') && cur.def.includes('DEACTIVATED')) continue;
    await pool.query(`ALTER TABLE ${table} DROP CONSTRAINT IF EXISTS ${name}`);
    await pool.query(`ALTER TABLE ${table} ADD CONSTRAINT ${name} CHECK (account_status IN (${CANONICAL.map((c) => `'${c}'`).join(',')}))`);
  }
}

module.exports = { CANONICAL, MEANING, LEGACY_ALIASES, ADMIN_SETTABLE, canonicalStatus, mayAct, statusMayAct, sqlMayAct, mirrorStatus, ensureMirrorChecks };
