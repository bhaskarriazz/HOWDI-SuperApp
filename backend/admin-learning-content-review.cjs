"use strict";

const clean = (value, limit) => String(value == null ? "" : value)
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
  .trim()
  .slice(0, limit);

async function listPendingLearningContentReviews(pool) {
  const rows = (await pool.query(`
    SELECT a.id AS asset_ref,a.asset_type,a.title,a.language,a.status,a.current_version,a.created_at,a.updated_at,
           c.title AS course_title,tp.display_name AS teacher_display_name,
           v.content_text,v.generation_mode,v.created_at AS version_created_at
    FROM learning_ai_assets a
    JOIN learning_teacher_profiles tp ON tp.id=a.teacher_profile_id
    LEFT JOIN learning_courses c ON c.id=a.course_id
    JOIN learning_ai_asset_versions v ON v.asset_id=a.id AND v.version_number=a.current_version
    WHERE a.status='IN_REVIEW'
    ORDER BY a.updated_at ASC,a.id ASC
    LIMIT 100
  `)).rows;
  return rows.map((row) => ({
    asset_ref: clean(row.asset_ref, 40),
    asset_type: clean(row.asset_type, 40).toUpperCase(),
    title: clean(row.title, 255),
    language: clean(row.language, 60),
    status: "IN_REVIEW",
    current_version: Number.isSafeInteger(Number(row.current_version)) ? Number(row.current_version) : 0,
    created_at: row.created_at || null,
    updated_at: row.updated_at || null,
    course_title: clean(row.course_title, 255) || null,
    teacher_display_name: clean(row.teacher_display_name, 120) || "HOWDI Teacher",
    content_text: clean(row.content_text, 40000),
    generation_mode: clean(row.generation_mode, 40).toUpperCase(),
    version_created_at: row.version_created_at || null,
  }));
}

module.exports = { listPendingLearningContentReviews };
