-- 0005_school_rls (up): row-level security, least-privilege grants and the append-only locks for the School OS tables.
--
-- Context model is the one migration 0002 established: the server sets howdi_org.scope / tenant_id / user_id per transaction with
-- set_config(..., is_local => true), only after it has verified the session and the membership itself. Nothing from a request body,
-- query string or header reaches these settings.
--
-- School data is TENANT-SCOPED ONLY. Unlike the organisation tables, there is deliberately no admin policy: a HOWDI administrator
-- cannot read a school's students, guardians, attendance, marks or fees through any API. HOWDI administration sees the organisation's
-- lifecycle and its audit trail, never the children's records. Widening that would need its own migration and its own review.
--
-- Within a school, the database grants access to the whole tenant and the service layer narrows it further (a teacher only sees the
-- classes they teach, a guardian only their linked child and only the consented scopes, a student only themselves). That second
-- narrowing is application logic, covered by the suite in backend/tests/school-pg; see docs/school/SCHOOL-OS-PRD.md §2.

CREATE FUNCTION howdi_org.school_append_only() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'howdi_org: % rows are append-only', TG_TABLE_NAME USING ERRCODE = 'insufficient_privilege';
END $$;
REVOKE ALL ON FUNCTION howdi_org.school_append_only() FROM PUBLIC;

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
    EXECUTE format('ALTER TABLE howdi_org.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE howdi_org.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR SELECT
      USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_select', t);
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR INSERT
      WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_insert', t);
    EXECUTE format('GRANT SELECT, INSERT ON howdi_org.%I TO howdi_app', t);
    EXECUTE format('GRANT USAGE ON SEQUENCE howdi_org.%I TO howdi_app', t || '_id_seq');
  END LOOP;

  -- UPDATE where a record legitimately changes; every other table stays insert-only (no policy, no grant).
  FOREACH t IN ARRAY ARRAY[
    'howdi_school_years', 'howdi_school_classes', 'howdi_school_sections', 'howdi_school_subjects',
    'howdi_school_section_subjects', 'howdi_school_students', 'howdi_school_guardian_links', 'howdi_school_invites',
    'howdi_school_import_jobs', 'howdi_school_import_rows', 'howdi_school_attendance', 'howdi_school_homework',
    'howdi_school_notices', 'howdi_school_assessments', 'howdi_school_fees'] LOOP
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR UPDATE
      USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())
      WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_update', t);
  END LOOP;

  -- DELETE only where it removes a mistake or purges personal data on purpose. Students, guardians, consent, attendance,
  -- marks, fees and invitations are never deleted by the application: they end, are withdrawn, or are superseded.
  FOREACH t IN ARRAY ARRAY['howdi_school_section_subjects', 'howdi_school_import_jobs', 'howdi_school_import_rows',
                           'howdi_school_homework', 'howdi_school_notices'] LOOP
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR DELETE
      USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_delete', t);
    EXECUTE format('GRANT DELETE ON howdi_org.%I TO howdi_app', t);
  END LOOP;
END $$;

-- Column-level UPDATE grants: the app may change only these columns, whatever a future query says.
GRANT UPDATE (status) ON howdi_org.howdi_school_years TO howdi_app;
GRANT UPDATE (label, sort_order) ON howdi_org.howdi_school_classes TO howdi_app;
GRANT UPDATE (name, class_teacher_user_id) ON howdi_org.howdi_school_sections TO howdi_app;
GRANT UPDATE (name) ON howdi_org.howdi_school_subjects TO howdi_app;
GRANT UPDATE (teacher_user_id) ON howdi_org.howdi_school_section_subjects TO howdi_app;
GRANT UPDATE (full_name, section_id, status, user_id, activated_at, left_at) ON howdi_org.howdi_school_students TO howdi_app;
GRANT UPDATE (guardian_user_id, status, verified_method, activated_at, withdrawn_at) ON howdi_org.howdi_school_guardian_links TO howdi_app;
GRANT UPDATE (status, claimed_by_user_id, claimed_at) ON howdi_org.howdi_school_invites TO howdi_app;
GRANT UPDATE (status, counts, applied_at, purge_after) ON howdi_org.howdi_school_import_jobs TO howdi_app;
GRANT UPDATE (data, errors, action) ON howdi_org.howdi_school_import_rows TO howdi_app;
GRANT UPDATE (status, marked_by_user_id, marked_at) ON howdi_org.howdi_school_attendance TO howdi_app;
GRANT UPDATE (title, details, due_on) ON howdi_org.howdi_school_homework TO howdi_app;
GRANT UPDATE (title, body, status, published_by_user_id, published_at) ON howdi_org.howdi_school_notices TO howdi_app;
GRANT UPDATE (name, max_marks, state, entered_by_user_id, reviewed_by_user_id, approved_by_user_id, published_at, updated_at)
  ON howdi_org.howdi_school_assessments TO howdi_app;
GRANT UPDATE (amount_paise, status, due_on, recorded_by_user_id, recorded_at) ON howdi_org.howdi_school_fees TO howdi_app;

-- Append-only locks (defence in depth: the grants above already withhold UPDATE and DELETE here).
CREATE TRIGGER howdi_school_consents_append_only
  BEFORE UPDATE OR DELETE ON howdi_org.howdi_school_consents
  FOR EACH ROW EXECUTE FUNCTION howdi_org.school_append_only();
CREATE TRIGGER howdi_school_marks_append_only
  BEFORE UPDATE OR DELETE ON howdi_org.howdi_school_marks
  FOR EACH ROW EXECUTE FUNCTION howdi_org.school_append_only();

-- ---------------------------------------------------------------- claiming an invitation (the one read a non-member may make)
-- An invitation is claimed by someone who is not yet a member, so the server cannot know which school it belongs to before it reads
-- the invitation. Rather than a privileged escape hatch, the claim sets ONE extra per-transaction value: the SHA-256 of the one-time
-- code the person typed. The policy below then exposes exactly the row whose token hash equals it — nothing else, and nothing at all
-- without the code, so invitations cannot be listed or guessed. The value is set with set_config(..., is_local => true) like every
-- other context value, so it dies with the transaction.
CREATE FUNCTION howdi_org.ctx_invite() RETURNS bytea
  LANGUAGE sql STABLE SET search_path = pg_catalog
  AS $$ SELECT decode(NULLIF(current_setting('howdi_org.invite_hash', true), ''), 'hex') $$;
REVOKE ALL ON FUNCTION howdi_org.ctx_invite() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION howdi_org.ctx_invite() TO howdi_app;

CREATE POLICY howdi_school_invites_claim_select ON howdi_org.howdi_school_invites FOR SELECT USING (
  howdi_org.ctx_scope() = 'user'
  AND howdi_org.ctx_user() IS NOT NULL
  AND howdi_org.ctx_invite() IS NOT NULL
  AND token_hash = howdi_org.ctx_invite()
);

-- The person holding an invitation also needs to see WHICH school invited them, before they decide to join. The organisation core
-- shows a tenant only to its own members, so this adds one more way in — the same one-time code, and nothing else: the row is
-- visible only while howdi_org.invite_hash matches a live invitation belonging to that school. (Policies are OR'ed, so this widens
-- nothing for anyone without the code.)
CREATE POLICY howdi_org_tenants_invite_select ON howdi_org.howdi_org_tenants FOR SELECT USING (
  howdi_org.ctx_scope() = 'user'
  AND howdi_org.ctx_invite() IS NOT NULL
  AND EXISTS (SELECT 1 FROM howdi_org.howdi_school_invites i
               WHERE i.tenant_id = howdi_org_tenants.id AND i.token_hash = howdi_org.ctx_invite())
);
