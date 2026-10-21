-- 0005_school_rls (down): removes the School OS policies, grants and append-only triggers. The tables themselves stay (0004 owns them).
DROP TRIGGER IF EXISTS howdi_school_marks_append_only ON howdi_org.howdi_school_marks;
DROP TRIGGER IF EXISTS howdi_school_consents_append_only ON howdi_org.howdi_school_consents;

DO $$
DECLARE
  t text;
  tenant_tables text[] := ARRAY[
    'howdi_school_years', 'howdi_school_classes', 'howdi_school_sections', 'howdi_school_subjects',
    'howdi_school_section_subjects', 'howdi_school_students', 'howdi_school_guardian_links', 'howdi_school_consents',
    'howdi_school_invites', 'howdi_school_import_jobs', 'howdi_school_import_rows', 'howdi_school_attendance',
    'howdi_school_homework', 'howdi_school_notices', 'howdi_school_assessments', 'howdi_school_marks', 'howdi_school_fees'];
BEGIN
  FOREACH t IN ARRAY tenant_tables LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON howdi_org.%I', t || '_select', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON howdi_org.%I', t || '_insert', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON howdi_org.%I', t || '_update', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON howdi_org.%I', t || '_delete', t);
    EXECUTE format('REVOKE ALL ON howdi_org.%I FROM howdi_app', t);
    EXECUTE format('REVOKE ALL ON SEQUENCE howdi_org.%I FROM howdi_app', t || '_id_seq');
    EXECUTE format('ALTER TABLE howdi_org.%I NO FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE howdi_org.%I DISABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;

DROP FUNCTION IF EXISTS howdi_org.school_append_only();

DROP POLICY IF EXISTS howdi_school_invites_claim_select ON howdi_org.howdi_school_invites;
DROP FUNCTION IF EXISTS howdi_org.ctx_invite();
DROP POLICY IF EXISTS howdi_org_tenants_invite_select ON howdi_org.howdi_org_tenants;
