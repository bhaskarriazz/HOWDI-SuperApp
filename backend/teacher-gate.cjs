'use strict';
// One rule for teaching access (founder decision round 3, item 1). Used by the V8 workspace (isTeacher) and by every legacy
// /api/teacher/* teaching route at the request dispatcher, so no teaching API depends on the workspace entry gate alone.
//  - a TEACHER role row is necessary but never sufficient, and a missing profile refuses (fail closed, founder round 4);
//  - if a legacy teacher profile exists, it must be APPROVED. SUSPENDED, REJECTED, SUBMITTED, UNDER_REVIEW, CHANGES_REQUIRED and DRAFT
//    all refuse teaching. A rejected teacher who resubmits is back in SUBMITTED and gets nothing until a new staff approval;
//  - onboarding, profile and portal routes stay open to applicants (that is how they resubmit); the rejection and suspension history
//    stays in learning_teacher_verification_events and the application rows;
//  - personal Connect reads remain available to applicants; Teacher Connect publishing and group creation require this full gate.
const TEACHING_PREFIX = /^\/api\/teacher\/(?!onboarding(\/|$)|profile(\/|$)|portal(\/|$)|connect(\/|$))/;

// Founder round 4: a SUSPENDED teacher may read historical earnings statements only, through these two GET routes. Every other
// teaching or earnings route stays refused, and nothing here permits a payout, a modification or new earnings.
const HISTORICAL_STATEMENT_READ = /^\/api\/teacher\/earnings\/statement(-cases)?\/?$/;

async function profileStatus(pool, userId) {
  const r = (await pool.query(`SELECT application_status FROM learning_teacher_profiles WHERE user_id = $1 LIMIT 1`, [userId])).rows[0];
  return r ? r.application_status : null;
}

async function teacherProfileRefuses(pool, userId) {
  // Every teaching action needs both staff-approved profile state and an active TEACHER role.
  const r = (await pool.query(`SELECT 1 FROM learning_teacher_profiles p
    JOIN user_roles ur ON ur.user_id=p.user_id
    JOIN roles r ON r.id=ur.role_id
    WHERE p.user_id=$1 AND p.application_status='APPROVED'
      AND r.code='TEACHER' AND ur.role_status='ACTIVE'
    LIMIT 1`, [userId])).rows[0];
  return !r;
}

// Returns null when the request may continue, or {status, body} to refuse it. Unauthenticated requests pass through to the
// handler, which already answers 401; this gate only ever refuses, never grants.
async function teachingRefusal({ pool, pathname, getUser, req }) {
  // Personal Connect remains available to applicants and suspended/rejected teachers, but
  // Teacher publishing/group creation are teaching actions and require the same full gate.
  const connectWrite = req && req.method === 'POST' && /^\/api\/teacher\/connect\/(?:posts|groups)\/?$/.test(pathname);
  if (!TEACHING_PREFIX.test(pathname) && !connectWrite) return null;
  const user = await getUser(req);
  if (!user) return null;
  if (req && req.method === 'GET' && HISTORICAL_STATEMENT_READ.test(pathname) && (await profileStatus(pool, user.id)) === 'SUSPENDED') return null;
  if (await teacherProfileRefuses(pool, user.id)) {
    return { status: 403, body: { status: 'error', code: 'TEACHER_NOT_APPROVED', message: 'Teaching is not available on this account. Your teacher profile must be approved by HOWDI staff.' } };
  }
  return null;
}
module.exports = { TEACHING_PREFIX, HISTORICAL_STATEMENT_READ, teacherProfileRefuses, teachingRefusal };
