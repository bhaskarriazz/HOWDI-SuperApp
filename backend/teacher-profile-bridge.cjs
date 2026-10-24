'use strict';
// V8 Teacher approval <-> the teaching runtime (founder direction 25 Oct 2026, item 6).
// The V8 role application (howdi_v8_role_apps, role 'teacher') grants the TEACHER role, but the existing teaching runtime
// (learn-teach-v8 practice verification, identity-core) requires an APPROVED learning_teacher_profiles row keyed by the same user.
// Approval therefore ensures that row exists, additively, in the same transaction:
//  - one identity: keyed by the existing user id (UNIQUE user_id); no new account or table;
//  - never reactivates: a SUSPENDED or REJECTED legacy profile is left exactly as it is and reported, so a V8 approval cannot undo a
//    staff suspension; DRAFT / SUBMITTED / UNDER_REVIEW / CHANGES_REQUIRED are moved to APPROVED (the same staff decision);
//  - fail closed on the account: a non-ACTIVE account gets nothing;
//  - least access: KYC not submitted, payout not connected (unchanged legacy defaults); nothing is paid or priced here;
//  - institute scope is NOT widened: this is the platform-level profile only. Teaching inside an institute stays an institute-scoped
//    capability held through org membership and its verification record.
const { mayAct } = require('./account-status.cjs');

// REJECTED may be promoted by a NEW staff approval of a fresh application (founder round 3). SUSPENDED never is.
const MOVABLE = ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'CHANGES_REQUIRED', 'REJECTED'];
const langs = (v) => String(v || '').split(/[,;/]/).map((x) => x.trim()).filter(Boolean).slice(0, 12);

async function ensureLegacyTeacherProfile(client, { userId, fields, adminName }) {
  const u = (await client.query(`SELECT id, full_name, is_active, account_status FROM users WHERE id = $1`, [userId])).rows[0];
  if (!mayAct(u)) return { ok: false, reason: 'account_not_active' };
  const f = fields || {};
  const cur = (await client.query(`SELECT id, application_status FROM learning_teacher_profiles WHERE user_id = $1 FOR UPDATE`, [userId])).rows[0];
  if (!cur) {
    const r = await client.query(
      `INSERT INTO learning_teacher_profiles (user_id, display_name, headline, bio, languages, skills, experience_years, application_status, verification_status, approved_at, approved_by, submitted_at)
       VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7,'APPROVED','VERIFIED',NOW(),$8,NOW())
       ON CONFLICT (user_id) DO NOTHING RETURNING id`,
      [userId, u.full_name || null, String(f.skill || '').slice(0, 255) || null, String(f.bio || '').slice(0, 2000) || null, JSON.stringify(langs(f.languages)), JSON.stringify(f.skill ? [String(f.skill).slice(0, 80)] : []), Math.max(0, Math.min(80, Number(f.experience_years) || 0)), adminName || 'v8-role-approval']);
    if (!r.rows[0]) return { ok: false, reason: 'race_exists' };
    await client.query(`UPDATE learning_teacher_profiles SET teacher_code = COALESCE(teacher_code, 'HOWDI-TCH-' || UPPER(SUBSTRING(REPLACE(id::text,'-',''),1,8))) WHERE id = $1`, [r.rows[0].id]);
    return { ok: true, created: true };
  }
  if (cur.application_status === 'APPROVED') return { ok: true, created: false, unchanged: true };
  if (!MOVABLE.includes(cur.application_status)) return { ok: false, reason: 'legacy_profile_' + cur.application_status.toLowerCase() };
  await client.query(
    `UPDATE learning_teacher_profiles SET application_status = 'APPROVED', verification_status = 'VERIFIED', approved_at = NOW(), approved_by = $2, rejection_reason = NULL,
       teacher_code = COALESCE(teacher_code, 'HOWDI-TCH-' || UPPER(SUBSTRING(REPLACE(id::text,'-',''),1,8))), updated_at = NOW() WHERE id = $1`, [cur.id, adminName || 'v8-role-approval']);
  return { ok: true, created: false, promoted: true };
}
module.exports = { ensureLegacyTeacherProfile };
