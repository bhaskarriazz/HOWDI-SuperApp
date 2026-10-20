-- 0004_school_core (down): removes every School OS table and its reference data. Destructive; _preview databases only.
-- Leaves the Organisation OS core (migrations 0001-0003) exactly as it was.

DELETE FROM howdi_org.howdi_org_bundle_capabilities
  WHERE bundle_id IN (SELECT id FROM howdi_org.howdi_org_role_bundles WHERE tenant_kind = 'school');
DELETE FROM howdi_org.howdi_org_role_bundles WHERE tenant_kind = 'school';
DELETE FROM howdi_org.howdi_org_capabilities WHERE code IN (
  'school.structure', 'roster.import', 'guardian.link', 'attendance.mark', 'attendance.view',
  'homework.manage', 'homework.view', 'notice.draft', 'notice.publish',
  'marks.enter', 'marks.review', 'marks.approve', 'marks.publish',
  'fees.view', 'fees.record', 'admission.view', 'admission.decide', 'child.view', 'self.view');

DROP TABLE IF EXISTS howdi_org.howdi_school_fees;
DROP TABLE IF EXISTS howdi_org.howdi_school_marks;
DROP TABLE IF EXISTS howdi_org.howdi_school_assessments;
DROP TABLE IF EXISTS howdi_org.howdi_school_notices;
DROP TABLE IF EXISTS howdi_org.howdi_school_homework;
DROP TABLE IF EXISTS howdi_org.howdi_school_attendance;
DROP TABLE IF EXISTS howdi_org.howdi_school_import_rows;
DROP TABLE IF EXISTS howdi_org.howdi_school_import_jobs;
DROP TABLE IF EXISTS howdi_org.howdi_school_invites;
DROP TABLE IF EXISTS howdi_org.howdi_school_consents;
DROP TABLE IF EXISTS howdi_org.howdi_school_guardian_links;
DROP TABLE IF EXISTS howdi_org.howdi_school_students;
DROP TABLE IF EXISTS howdi_org.howdi_school_section_subjects;
DROP TABLE IF EXISTS howdi_org.howdi_school_subjects;
DROP TABLE IF EXISTS howdi_org.howdi_school_sections;
DROP TABLE IF EXISTS howdi_org.howdi_school_classes;
DROP TABLE IF EXISTS howdi_org.howdi_school_years;
