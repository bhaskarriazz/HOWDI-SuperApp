-- 0036_school_video_mvp (down): removes ONLY what 0036 created.
--
-- It drops this migration's five tables, their triggers and two functions, and the six school.video.* capability rows and
-- their grants. Those codes exist only because of this migration.
--
-- It deliberately does NOT: delete or change any role bundle, membership, tenant, School-core table or row; change row-level
-- security on any existing table (it never touches howdi_org_memberships or howdi_org_tenants); or change the School-core
-- consent scope list. Destructive data loss is limited to the school video tables, and only on a disposable _preview database
-- (the migration runner refuses down without explicit confirmation).

DROP TABLE IF EXISTS howdi_org.howdi_school_video_progress;
DROP TABLE IF EXISTS howdi_org.howdi_school_video_reviews;
DROP TABLE IF EXISTS howdi_org.howdi_school_video_assignments;
ALTER TABLE IF EXISTS howdi_org.howdi_school_video_lessons
  DROP CONSTRAINT IF EXISTS howdi_school_video_lessons_current_fk,
  DROP CONSTRAINT IF EXISTS howdi_school_video_lessons_published_fk;
DROP TABLE IF EXISTS howdi_org.howdi_school_video_versions;
DROP TABLE IF EXISTS howdi_org.howdi_school_video_lessons;
DROP FUNCTION IF EXISTS howdi_org.school_video_check_refs();
DROP FUNCTION IF EXISTS howdi_org.school_video_append_only();

-- Grants made by this migration: keyed by OUR capability codes only. Bundles and memberships are untouched.
DELETE FROM howdi_org.howdi_org_bundle_capabilities
  WHERE capability IN ('school.video.view', 'school.video.author', 'school.video.review',
                       'school.video.publish', 'school.video.assign', 'school.video.progress');
DELETE FROM howdi_org.howdi_org_capabilities
  WHERE code IN ('school.video.view', 'school.video.author', 'school.video.review',
                 'school.video.publish', 'school.video.assign', 'school.video.progress');
