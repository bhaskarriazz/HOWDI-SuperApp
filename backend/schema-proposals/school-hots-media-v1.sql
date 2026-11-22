-- REVIEW PROPOSAL ONLY. NOT A MIGRATION. Never run this file against a serving database.
-- Migration 0036 remains HOLD. No migration number is reserved by this proposal.
-- Owner context: howdi_org_owner. Application runtime: non-owner howdi_app, FORCE RLS, no DDL or DELETE.
-- Depends on existing howdi_org ctx_scope/ctx_tenant/ctx_user helpers and school structure tables.
-- Private media retention/deletion remains an owner-operated storage-adapter responsibility.
-- Existing consent storage is intentionally untouched. No guardian playback route is active;
-- a guardian-operated path needs its own reviewed consent and access contract.

CREATE TABLE howdi_org.howdi_school_hots_media_jobs (
  id BIGSERIAL PRIMARY KEY,
  tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants(id),
  public_code VARCHAR(16) NOT NULL CHECK (public_code ~ '^HVT-[A-Z2-7]{6}$'),
  idempotency_key VARCHAR(128) NOT NULL CHECK (idempotency_key ~ '^[A-Za-z0-9._:-]{16,128}$'),
  request_fingerprint CHAR(64) NOT NULL CHECK (request_fingerprint ~ '^[a-f0-9]{64}$'),
  requested_by_user_id BIGINT NOT NULL CHECK (requested_by_user_id > 0),
  year_id BIGINT NOT NULL REFERENCES howdi_org.howdi_school_years(id),
  class_id BIGINT NOT NULL REFERENCES howdi_org.howdi_school_classes(id),
  section_id BIGINT NOT NULL REFERENCES howdi_org.howdi_school_sections(id),
  subject_id BIGINT NOT NULL REFERENCES howdi_org.howdi_school_subjects(id),
  topic VARCHAR(160) NOT NULL CHECK (length(btrim(topic)) BETWEEN 3 AND 160),
  objective VARCHAR(500) NOT NULL CHECK (length(btrim(objective)) BETWEEN 3 AND 500),
  age_band VARCHAR(8) NOT NULL CHECK (age_band IN ('2-5','6-9','10-14')),
  original_asset_ref TEXT NOT NULL CHECK (original_asset_ref ~ '^artifact:[A-Za-z0-9][A-Za-z0-9._:/-]{0,500}$' AND original_asset_ref !~ '\.\.'),
  original_asset_sha256 BYTEA NOT NULL CHECK (octet_length(original_asset_sha256)=32),
  original_asset_mime_type VARCHAR(40) NOT NULL CHECK (original_asset_mime_type IN ('video/mp4','video/webm','video/quicktime')),
  original_asset_size_bytes BIGINT NOT NULL CHECK (original_asset_size_bytes BETWEEN 1 AND 500000000),
  generation_state VARCHAR(12) NOT NULL DEFAULT 'queued' CHECK (generation_state IN ('queued','running','failed','ready')),
  provider_outcome VARCHAR(12) NOT NULL DEFAULT 'none' CHECK (provider_outcome IN ('none','started','accepted','uncertain','rejected','failed','cancelled')),
  provider_job_ref TEXT CHECK (provider_job_ref IS NULL OR (provider_job_ref ~ '^provider:[A-Za-z0-9][A-Za-z0-9._:/-]{0,500}$' AND provider_job_ref !~ '\.\.')),
  provider_request_key CHAR(64) CHECK (provider_request_key IS NULL OR provider_request_key ~ '^[a-f0-9]{64}$'),
  provider_attempts INTEGER NOT NULL DEFAULT 0 CHECK (provider_attempts BETWEEN 0 AND 10),
  provider_failure_code VARCHAR(40) CHECK (provider_failure_code IS NULL OR provider_failure_code ~ '^[a-z][a-z0-9_]{1,39}$'),
  cancel_requested_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  generated_asset_ref TEXT CHECK (generated_asset_ref IS NULL OR (generated_asset_ref ~ '^artifact:[A-Za-z0-9][A-Za-z0-9._:/-]{0,500}$' AND generated_asset_ref !~ '\.\.')),
  generated_asset_sha256 BYTEA CHECK (generated_asset_sha256 IS NULL OR octet_length(generated_asset_sha256)=32),
  captions JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(captions)='array' AND captions::text !~* 'https?://'),
  checkpoints JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(checkpoints)='array' AND checkpoints::text !~* 'https?://'),
  review_state VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (review_state IN ('pending','reviewed','changes_requested','rejected')),
  reviewed_by_user_id BIGINT CHECK (reviewed_by_user_id IS NULL OR reviewed_by_user_id > 0),
  review_corrections VARCHAR(2000),
  approval_state VARCHAR(12) NOT NULL DEFAULT 'pending' CHECK (approval_state IN ('pending','approved','rejected')),
  approved_by_user_id BIGINT CHECK (approved_by_user_id IS NULL OR approved_by_user_id > 0),
  approval_reason_code VARCHAR(40) CHECK (approval_reason_code IS NULL OR approval_reason_code IN ('school_policy_verified','age_band_verified','content_safety_reviewed','child_safety_concern','policy_not_met','rights_not_verified')),
  retention_policy_code VARCHAR(40) NOT NULL DEFAULT 'school_hots_default_v1',
  retention_until TIMESTAMPTZ NOT NULL DEFAULT now() + INTERVAL '365 days',
  purged_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(tenant_id, public_code),
  UNIQUE(tenant_id, requested_by_user_id, idempotency_key),
  UNIQUE(tenant_id, provider_request_key),
  CHECK ((generation_state='ready') = (generated_asset_ref IS NOT NULL AND generated_asset_sha256 IS NOT NULL)),
  CHECK ((review_state IN ('reviewed','changes_requested','rejected')) = (reviewed_by_user_id IS NOT NULL)),
  CHECK ((approval_state IN ('approved','rejected')) = (approved_by_user_id IS NOT NULL)),
  CHECK (approval_state <> 'approved' OR review_state='reviewed'),
  CHECK (cancelled_at IS NULL OR (generation_state='failed' AND provider_outcome='cancelled'))
);
CREATE INDEX howdi_school_hots_jobs_tenant_state_idx ON howdi_org.howdi_school_hots_media_jobs(tenant_id,generation_state,id DESC);
CREATE INDEX howdi_school_hots_jobs_section_idx ON howdi_org.howdi_school_hots_media_jobs(tenant_id,section_id,id DESC);
ALTER TABLE howdi_org.howdi_school_hots_media_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_org.howdi_school_hots_media_jobs FORCE ROW LEVEL SECURITY;
CREATE POLICY howdi_school_hots_jobs_tenant ON howdi_org.howdi_school_hots_media_jobs
  USING (howdi_org.ctx_scope()='tenant' AND tenant_id=howdi_org.ctx_tenant())
  WITH CHECK (howdi_org.ctx_scope()='tenant' AND tenant_id=howdi_org.ctx_tenant());

CREATE TABLE howdi_org.howdi_school_hots_assignments (
  id BIGSERIAL PRIMARY KEY,
  tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants(id),
  public_code VARCHAR(16) NOT NULL CHECK (public_code ~ '^HVA-[A-Z2-7]{6}$'),
  job_id BIGINT NOT NULL REFERENCES howdi_org.howdi_school_hots_media_jobs(id),
  section_id BIGINT NOT NULL REFERENCES howdi_org.howdi_school_sections(id),
  student_id BIGINT REFERENCES howdi_org.howdi_school_students(id),
  assigned_by_user_id BIGINT NOT NULL CHECK (assigned_by_user_id > 0),
  policy_decision_ref VARCHAR(190) NOT NULL CHECK (policy_decision_ref ~ '^policy:[A-Za-z0-9._:-]{16,180}$'),
  status VARCHAR(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ,
  UNIQUE(tenant_id, public_code),
  CHECK ((status='revoked') = (revoked_at IS NOT NULL))
);
CREATE UNIQUE INDEX howdi_school_hots_assignment_section_uq
  ON howdi_org.howdi_school_hots_assignments(tenant_id,job_id,section_id) WHERE student_id IS NULL;
CREATE UNIQUE INDEX howdi_school_hots_assignment_student_uq
  ON howdi_org.howdi_school_hots_assignments(tenant_id,job_id,section_id,student_id) WHERE student_id IS NOT NULL;
CREATE INDEX howdi_school_hots_assignments_student_idx ON howdi_org.howdi_school_hots_assignments(tenant_id,student_id,status);
ALTER TABLE howdi_org.howdi_school_hots_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_org.howdi_school_hots_assignments FORCE ROW LEVEL SECURITY;
CREATE POLICY howdi_school_hots_assignments_tenant ON howdi_org.howdi_school_hots_assignments
  USING (howdi_org.ctx_scope()='tenant' AND tenant_id=howdi_org.ctx_tenant())
  WITH CHECK (howdi_org.ctx_scope()='tenant' AND tenant_id=howdi_org.ctx_tenant());

CREATE TABLE howdi_org.howdi_school_hots_progress (
  id BIGSERIAL PRIMARY KEY,
  tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants(id),
  assignment_id BIGINT NOT NULL REFERENCES howdi_org.howdi_school_hots_assignments(id),
  student_id BIGINT NOT NULL REFERENCES howdi_org.howdi_school_students(id),
  state VARCHAR(10) NOT NULL CHECK (state IN ('started','paused','completed')),
  checkpoint_code VARCHAR(40),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(tenant_id, assignment_id, student_id)
);
ALTER TABLE howdi_org.howdi_school_hots_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_org.howdi_school_hots_progress FORCE ROW LEVEL SECURITY;
CREATE POLICY howdi_school_hots_progress_tenant ON howdi_org.howdi_school_hots_progress
  USING (howdi_org.ctx_scope()='tenant' AND tenant_id=howdi_org.ctx_tenant())
  WITH CHECK (howdi_org.ctx_scope()='tenant' AND tenant_id=howdi_org.ctx_tenant());

-- Guards add a DB boundary; server-derived capability checks are still required on every request.
CREATE FUNCTION howdi_org.school_hots_job_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
  IF howdi_org.ctx_scope()<>'tenant' OR howdi_org.ctx_tenant() IS DISTINCT FROM NEW.tenant_id THEN RAISE EXCEPTION 'HOTS tenant mismatch' USING ERRCODE='insufficient_privilege'; END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.requested_by_user_id IS DISTINCT FROM howdi_org.ctx_user() OR NEW.generation_state<>'queued' OR NEW.provider_outcome<>'none'
       OR NEW.provider_attempts<>0 OR NEW.review_state<>'pending' OR NEW.approval_state<>'pending' THEN RAISE EXCEPTION 'invalid HOTS initial state' USING ERRCODE='check_violation'; END IF;
    IF NOT EXISTS (SELECT 1 FROM howdi_org.howdi_org_memberships m JOIN howdi_org.howdi_org_bundle_capabilities bc ON bc.bundle_id=m.bundle_id
      WHERE m.tenant_id=NEW.tenant_id AND m.user_id=howdi_org.ctx_user() AND m.status='active' AND bc.capability='hots.media.request') THEN
      RAISE EXCEPTION 'HOTS request capability required' USING ERRCODE='insufficient_privilege'; END IF;
    IF NOT EXISTS (SELECT 1 FROM howdi_org.howdi_school_years y JOIN howdi_org.howdi_school_classes c ON c.tenant_id=y.tenant_id AND c.year_id=y.id
      JOIN howdi_org.howdi_school_sections s ON s.tenant_id=c.tenant_id AND s.class_id=c.id JOIN howdi_org.howdi_school_subjects sub ON sub.tenant_id=y.tenant_id AND sub.year_id=y.id
      WHERE y.tenant_id=NEW.tenant_id AND y.id=NEW.year_id AND c.id=NEW.class_id AND s.id=NEW.section_id AND sub.id=NEW.subject_id) THEN
      RAISE EXCEPTION 'HOTS structure outside tenant' USING ERRCODE='foreign_key_violation'; END IF;
    RETURN NEW;
  END IF;
  IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id OR NEW.public_code IS DISTINCT FROM OLD.public_code OR NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key
     OR NEW.request_fingerprint IS DISTINCT FROM OLD.request_fingerprint
     OR NEW.requested_by_user_id IS DISTINCT FROM OLD.requested_by_user_id OR NEW.section_id IS DISTINCT FROM OLD.section_id
     OR NEW.original_asset_ref IS DISTINCT FROM OLD.original_asset_ref OR NEW.original_asset_sha256 IS DISTINCT FROM OLD.original_asset_sha256
     OR NEW.age_band IS DISTINCT FROM OLD.age_band OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'immutable HOTS request fields' USING ERRCODE='check_violation';
  END IF;
  IF NEW.generation_state IS DISTINCT FROM OLD.generation_state AND NOT (
    (OLD.generation_state='queued' AND NEW.generation_state='running') OR
    (OLD.generation_state='running' AND NEW.generation_state IN ('queued','failed','ready')) OR
    (OLD.generation_state='failed' AND NEW.generation_state='running')) THEN RAISE EXCEPTION 'illegal HOTS generation transition' USING ERRCODE='check_violation'; END IF;
  IF NEW.provider_attempts < OLD.provider_attempts OR NEW.provider_attempts > OLD.provider_attempts+1 THEN RAISE EXCEPTION 'invalid HOTS provider attempt count' USING ERRCODE='check_violation'; END IF;
  IF (NEW.generation_state IS DISTINCT FROM OLD.generation_state OR NEW.provider_outcome IS DISTINCT FROM OLD.provider_outcome
      OR NEW.provider_job_ref IS DISTINCT FROM OLD.provider_job_ref OR NEW.provider_request_key IS DISTINCT FROM OLD.provider_request_key
      OR NEW.provider_attempts IS DISTINCT FROM OLD.provider_attempts OR NEW.provider_failure_code IS DISTINCT FROM OLD.provider_failure_code
      OR NEW.generated_asset_ref IS DISTINCT FROM OLD.generated_asset_ref OR NEW.generated_asset_sha256 IS DISTINCT FROM OLD.generated_asset_sha256
      OR NEW.cancel_requested_at IS DISTINCT FROM OLD.cancel_requested_at OR NEW.cancelled_at IS DISTINCT FROM OLD.cancelled_at)
     AND NOT EXISTS (SELECT 1 FROM howdi_org.howdi_org_memberships m JOIN howdi_org.howdi_org_bundle_capabilities bc ON bc.bundle_id=m.bundle_id
       WHERE m.tenant_id=NEW.tenant_id AND m.user_id=howdi_org.ctx_user() AND m.status='active'
         AND bc.capability IN ('hots.media.generate','hots.media.retry','hots.media.cancel')) THEN
    RAISE EXCEPTION 'HOTS generation capability required' USING ERRCODE='insufficient_privilege'; END IF;
  IF (NEW.review_state IS DISTINCT FROM OLD.review_state OR NEW.reviewed_by_user_id IS DISTINCT FROM OLD.reviewed_by_user_id
      OR NEW.review_corrections IS DISTINCT FROM OLD.review_corrections OR NEW.captions IS DISTINCT FROM OLD.captions OR NEW.checkpoints IS DISTINCT FROM OLD.checkpoints)
     AND NOT EXISTS (SELECT 1 FROM howdi_org.howdi_org_memberships m JOIN howdi_org.howdi_org_bundle_capabilities bc ON bc.bundle_id=m.bundle_id
       WHERE m.tenant_id=NEW.tenant_id AND m.user_id=howdi_org.ctx_user() AND m.status='active' AND bc.capability='hots.media.review') THEN
    RAISE EXCEPTION 'HOTS review capability required' USING ERRCODE='insufficient_privilege'; END IF;
  IF (NEW.approval_state IS DISTINCT FROM OLD.approval_state OR NEW.approved_by_user_id IS DISTINCT FROM OLD.approved_by_user_id
      OR NEW.approval_reason_code IS DISTINCT FROM OLD.approval_reason_code)
     AND NOT EXISTS (SELECT 1 FROM howdi_org.howdi_org_memberships m JOIN howdi_org.howdi_org_bundle_capabilities bc ON bc.bundle_id=m.bundle_id
       WHERE m.tenant_id=NEW.tenant_id AND m.user_id=howdi_org.ctx_user() AND m.status='active' AND bc.capability='hots.media.approve') THEN
    RAISE EXCEPTION 'HOTS approval capability required' USING ERRCODE='insufficient_privilege'; END IF;
  IF NEW.approval_state='approved' AND (NEW.review_state<>'reviewed' OR NEW.approved_by_user_id=NEW.requested_by_user_id OR NEW.approved_by_user_id=NEW.reviewed_by_user_id) THEN
    RAISE EXCEPTION 'HOTS approval requires a distinct authority' USING ERRCODE='check_violation'; END IF;
  IF NEW.reviewed_by_user_id IS DISTINCT FROM OLD.reviewed_by_user_id AND NEW.reviewed_by_user_id=NEW.requested_by_user_id THEN RAISE EXCEPTION 'HOTS reviewer must be independent' USING ERRCODE='check_violation'; END IF;
  IF NEW.cancelled_at IS NOT NULL AND OLD.cancelled_at IS NULL AND NEW.provider_outcome<>'cancelled' THEN RAISE EXCEPTION 'HOTS cancellation outcome mismatch' USING ERRCODE='check_violation'; END IF;
  NEW.updated_at:=now(); RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION howdi_org.school_hots_job_guard() FROM PUBLIC;
CREATE TRIGGER howdi_school_hots_job_guard BEFORE INSERT OR UPDATE ON howdi_org.howdi_school_hots_media_jobs
  FOR EACH ROW EXECUTE FUNCTION howdi_org.school_hots_job_guard();

CREATE FUNCTION howdi_org.school_hots_assignment_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
  IF howdi_org.ctx_scope()<>'tenant' OR howdi_org.ctx_tenant() IS DISTINCT FROM NEW.tenant_id OR NEW.assigned_by_user_id IS DISTINCT FROM howdi_org.ctx_user() THEN
    RAISE EXCEPTION 'HOTS assignment actor/tenant mismatch' USING ERRCODE='insufficient_privilege'; END IF;
  IF NOT EXISTS (SELECT 1 FROM howdi_org.howdi_org_memberships m JOIN howdi_org.howdi_org_bundle_capabilities bc ON bc.bundle_id=m.bundle_id
    WHERE m.tenant_id=NEW.tenant_id AND m.user_id=howdi_org.ctx_user() AND m.status='active' AND bc.capability='hots.media.assign') THEN
    RAISE EXCEPTION 'HOTS assignment capability required' USING ERRCODE='insufficient_privilege'; END IF;
  IF TG_OP='INSERT' AND NOT EXISTS (SELECT 1 FROM howdi_org.howdi_school_hots_media_jobs j
    JOIN howdi_org.howdi_school_sections s ON s.id=NEW.section_id AND s.tenant_id=NEW.tenant_id
    WHERE j.id=NEW.job_id AND j.tenant_id=NEW.tenant_id AND j.generation_state='ready' AND j.review_state='reviewed' AND j.approval_state='approved') THEN
    RAISE EXCEPTION 'HOTS media must be approved before assignment' USING ERRCODE='check_violation'; END IF;
  IF NEW.student_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM howdi_org.howdi_school_students st WHERE st.id=NEW.student_id AND st.tenant_id=NEW.tenant_id AND st.section_id=NEW.section_id AND st.status='active') THEN
    RAISE EXCEPTION 'HOTS student outside section' USING ERRCODE='foreign_key_violation'; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION howdi_org.school_hots_assignment_guard() FROM PUBLIC;
CREATE TRIGGER howdi_school_hots_assignment_guard BEFORE INSERT OR UPDATE ON howdi_org.howdi_school_hots_assignments
  FOR EACH ROW EXECUTE FUNCTION howdi_org.school_hots_assignment_guard();

CREATE FUNCTION howdi_org.school_hots_progress_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
  IF howdi_org.ctx_scope()<>'tenant' OR howdi_org.ctx_tenant() IS DISTINCT FROM NEW.tenant_id OR NOT EXISTS (
    SELECT 1 FROM howdi_org.howdi_school_hots_assignments a JOIN howdi_org.howdi_school_students st ON st.id=NEW.student_id AND st.tenant_id=NEW.tenant_id
    WHERE a.id=NEW.assignment_id AND a.tenant_id=NEW.tenant_id AND a.status='active' AND st.status='active' AND st.user_id=howdi_org.ctx_user()
      AND st.section_id=a.section_id AND (a.student_id IS NULL OR a.student_id=st.id)) THEN
    RAISE EXCEPTION 'HOTS progress learner/assignment mismatch' USING ERRCODE='insufficient_privilege'; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION howdi_org.school_hots_progress_guard() FROM PUBLIC;
CREATE TRIGGER howdi_school_hots_progress_guard BEFORE INSERT OR UPDATE ON howdi_org.howdi_school_hots_progress
  FOR EACH ROW EXECUTE FUNCTION howdi_org.school_hots_progress_guard();

-- Runtime grants apply only after owner review and isolated tests. No direct DELETE, DDL, policy or trigger-function rights.
REVOKE ALL ON howdi_org.howdi_school_hots_media_jobs, howdi_org.howdi_school_hots_assignments, howdi_org.howdi_school_hots_progress FROM PUBLIC, howdi_app;
REVOKE ALL ON SEQUENCE howdi_org.howdi_school_hots_media_jobs_id_seq, howdi_org.howdi_school_hots_assignments_id_seq, howdi_org.howdi_school_hots_progress_id_seq FROM PUBLIC, howdi_app;
GRANT SELECT (id,tenant_id,public_code,idempotency_key,request_fingerprint,requested_by_user_id,year_id,class_id,section_id,subject_id,topic,objective,age_band,
  original_asset_ref,original_asset_sha256,original_asset_mime_type,original_asset_size_bytes,generation_state,provider_outcome,
  provider_job_ref,provider_request_key,provider_attempts,provider_failure_code,cancel_requested_at,cancelled_at,generated_asset_ref,
  generated_asset_sha256,captions,checkpoints,review_state,reviewed_by_user_id,review_corrections,approval_state,approved_by_user_id,
  approval_reason_code,created_at,updated_at) ON howdi_org.howdi_school_hots_media_jobs TO howdi_app;
GRANT INSERT (tenant_id,public_code,idempotency_key,request_fingerprint,requested_by_user_id,year_id,class_id,section_id,subject_id,topic,objective,age_band,
  original_asset_ref,original_asset_sha256,original_asset_mime_type,original_asset_size_bytes) ON howdi_org.howdi_school_hots_media_jobs TO howdi_app;
GRANT UPDATE (generation_state,provider_outcome,provider_job_ref,provider_request_key,provider_attempts,provider_failure_code,cancel_requested_at,
  cancelled_at,generated_asset_ref,generated_asset_sha256,captions,checkpoints,review_state,reviewed_by_user_id,review_corrections,
  approval_state,approved_by_user_id,approval_reason_code,updated_at) ON howdi_org.howdi_school_hots_media_jobs TO howdi_app;
GRANT USAGE ON SEQUENCE howdi_org.howdi_school_hots_media_jobs_id_seq TO howdi_app;
GRANT SELECT(id,tenant_id,public_code,job_id,section_id,student_id,assigned_by_user_id,policy_decision_ref,status,created_at,revoked_at)
  ON howdi_org.howdi_school_hots_assignments TO howdi_app;
GRANT INSERT(tenant_id,public_code,job_id,section_id,student_id,assigned_by_user_id,policy_decision_ref)
  ON howdi_org.howdi_school_hots_assignments TO howdi_app;
GRANT UPDATE(status,revoked_at) ON howdi_org.howdi_school_hots_assignments TO howdi_app;
GRANT USAGE ON SEQUENCE howdi_org.howdi_school_hots_assignments_id_seq TO howdi_app;
GRANT SELECT(id,tenant_id,assignment_id,student_id,state,checkpoint_code,updated_at) ON howdi_org.howdi_school_hots_progress TO howdi_app;
GRANT INSERT(tenant_id,assignment_id,student_id,state,checkpoint_code) ON howdi_org.howdi_school_hots_progress TO howdi_app;
GRANT UPDATE(state,checkpoint_code,updated_at) ON howdi_org.howdi_school_hots_progress TO howdi_app;
GRANT USAGE ON SEQUENCE howdi_org.howdi_school_hots_progress_id_seq TO howdi_app;
INSERT INTO howdi_org.howdi_org_capabilities(code,description) VALUES
 ('hots.media.request','Request school HOTS media generation'),('hots.media.read','Read HOTS media requests in assigned school sections'),
 ('hots.media.generate','Start and reconcile approved-provider media jobs'),('hots.media.retry','Retry confirmed failed HOTS jobs'),
 ('hots.media.cancel','Cancel HOTS media generation'),('hots.media.review','Review generated HOTS learning media'),
 ('hots.media.approve','Approve HOTS media for school use'),('hots.media.assign','Assign approved HOTS media to a class or learner'),
 ('hots.media.manage_all','Manage HOTS media across the school') ON CONFLICT(code) DO NOTHING;
-- Suggested bundle/role mappings intentionally excluded until School owner reviews the actual role matrix.
-- Audit events use the existing append-only howdi_org audit chain. Never audit child names/admission numbers, raw media URLs,
-- storage references or signed playback tokens. Adapter-level deletion/retention receipts must be retained for compliance.

-- Preflight: verify object absence, owner role, runtime non-owner attributes, RLS helpers, base school schema and private adapter.
-- Exercise tenant isolation, different-actor approval, runtime denials and retention cleanup in a fresh disposable org DB.
-- Rollback is owner-only, before-state-aware, and prohibited on serving DBs:
-- REVOKE ALL ON howdi_org.howdi_school_hots_progress FROM howdi_app; REVOKE ALL ON SEQUENCE howdi_org.howdi_school_hots_progress_id_seq FROM howdi_app;
-- REVOKE ALL ON howdi_org.howdi_school_hots_assignments FROM howdi_app; REVOKE ALL ON SEQUENCE howdi_org.howdi_school_hots_assignments_id_seq FROM howdi_app;
-- REVOKE ALL ON howdi_org.howdi_school_hots_media_jobs FROM howdi_app; REVOKE ALL ON SEQUENCE howdi_org.howdi_school_hots_media_jobs_id_seq FROM howdi_app;
-- Restore only HOTS capability rows recorded as newly inserted in the pre-apply before-state journal.
-- Never DELETE capability codes that existed before application.
-- DROP TABLE howdi_org.howdi_school_hots_progress; DROP TABLE howdi_org.howdi_school_hots_assignments; DROP TABLE howdi_org.howdi_school_hots_media_jobs;
