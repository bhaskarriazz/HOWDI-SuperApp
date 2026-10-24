'use strict';
// One rule for teaching access (founder decision round 3, item 1). Used by the V8 workspace (isTeacher) and by every legacy
// /api/teacher/* teaching route at the request dispatcher, so no teaching API depends on the workspace entry gate alone.
//  - a TEACHER role row is necessary but never sufficient;
//  - if a legacy teacher profile exists, it must be APPROVED. SUSPENDED, REJECTED, SUBMITTED, UNDER_REVIEW, CHANGES_REQUIRED and DRAFT
//    all refuse teaching. A rejected teacher who resubmits is back in SUBMITTED and gets nothing until a new staff approval;
//  - onboarding, profile and portal routes stay open to applicants (that is how they resubmit); the rejection and suspension history
//    stays in learning_teacher_verification_events and the application rows;
//  - connect (the public teacher presence) is NOT gated here; that is an open founder decision (see the evidence index).
const TEACHING_PREFIX = /^\/api\/teacher\/(?!onboarding(\/|$)|profile(\/|$)|portal(\/|$)|connect(\/|$))/;

async function teacherProfileRefuses(pool, userId) {
  const r = (await pool.query(`SELECT application_status FROM learning_teacher_profiles WHERE user_id = $1 LIMIT 1`, [userId])).rows[0];
  return Boolean(r && r.application_status !== 'APPROVED');
}

// Returns null when the request may continue, or {status, body} to refuse it. Unauthenticated requests pass through to the
// handler, which already answers 401; this gate only ever refuses, never grants.
async function teachingRefusal({ pool, pathname, getUser, req }) {
  if (!TEACHING_PREFIX.test(pathname)) return null;
  const user = await getUser(req);
  if (!user) return null;
  if (await teacherProfileRefuses(pool, user.id)) {
    return { status: 403, body: { status: 'error', code: 'TEACHER_NOT_APPROVED', message: 'Teaching is not available on this account. Your teacher profile must be approved by HOWDI staff.' } };
  }
  return null;
}
module.exports = { TEACHING_PREFIX, teacherProfileRefuses, teachingRefusal };
