"use strict";

const count = (value) => {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : 0;
};

/** Aggregate-only Learn oversight. No learner, teacher, course, or payment row is returned. */
async function getLearningOverview(pool) {
  const [courses, enrollments, teachers, incidents] = await Promise.all([
    pool.query(`SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE is_active)::int AS active,
      COUNT(*) FILTER (WHERE UPPER(COALESCE(publish_status,''))='PUBLISHED')::int AS published,
      COUNT(*) FILTER (WHERE UPPER(COALESCE(publish_status,''))<>'PUBLISHED')::int AS unpublished
      FROM learning_courses`),
    pool.query(`SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE status='ENROLLED')::int AS enrolled,
      COUNT(*) FILTER (WHERE status='IN_PROGRESS')::int AS in_progress,
      COUNT(*) FILTER (WHERE status='COMPLETED')::int AS completed
      FROM user_course_enrollments`),
    pool.query(`SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE application_status='SUBMITTED')::int AS submitted,
      COUNT(*) FILTER (WHERE application_status='UNDER_REVIEW')::int AS under_review,
      COUNT(*) FILTER (WHERE application_status='APPROVED')::int AS approved,
      COUNT(*) FILTER (WHERE application_status='CHANGES_REQUIRED')::int AS changes_required,
      COUNT(*) FILTER (WHERE application_status='REJECTED')::int AS rejected,
      COUNT(*) FILTER (WHERE application_status='SUSPENDED')::int AS suspended
      FROM learning_teacher_profiles`),
    pool.query(`SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE UPPER(status) NOT IN ('RESOLVED','CLOSED'))::int AS open,
      COUNT(*) FILTER (WHERE UPPER(severity) IN ('HIGH','CRITICAL') AND UPPER(status) NOT IN ('RESOLVED','CLOSED'))::int AS high_or_critical_open
      FROM learning_incidents`),
  ]);

  const row = (result) => result?.rows?.[0] || {};
  const c = row(courses), e = row(enrollments), t = row(teachers), i = row(incidents);
  return {
    courses: { total: count(c.total), active: count(c.active), published: count(c.published), unpublished: count(c.unpublished) },
    enrollments: { total: count(e.total), enrolled: count(e.enrolled), in_progress: count(e.in_progress), completed: count(e.completed) },
    teachers: {
      total: count(t.total), submitted: count(t.submitted), under_review: count(t.under_review), approved: count(t.approved),
      changes_required: count(t.changes_required), rejected: count(t.rejected), suspended: count(t.suspended),
    },
    incidents: { total: count(i.total), open: count(i.open), high_or_critical_open: count(i.high_or_critical_open) },
  };
}

module.exports = { getLearningOverview };
