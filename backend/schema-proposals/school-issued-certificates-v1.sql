-- REVIEW PROPOSAL ONLY — NOT A MIGRATION. Do not execute or assign a migration number without separate School-owner/DB-owner approval.
-- Migration 0036 remains HOLD; this SQL has not been added to the migration runner.
-- Target schema owner: howdi_org_owner (owner-controlled transaction). Runtime: howdi_app (non-owner, tenant RLS, no DELETE or DDL).
-- School-issued certificate records are independent from user_learning_certificates and report cards.
-- Private artifact storage is an application adapter; this table stores only its opaque reference and SHA-256, never a public URL.

CREATE TABLE howdi_org.howdi_school_issued_certificates (
  id BIGSERIAL PRIMARY KEY,
  tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants(id),
  public_code VARCHAR(16) NOT NULL CHECK (public_code ~ '^CER-[A-Z2-7]{6}$'),
  student_id BIGINT NOT NULL REFERENCES howdi_org.howdi_school_students(id),
  certificate_type VARCHAR(32) NOT NULL CHECK (certificate_type IN ('enrolment_confirmation','completion','transfer')),
  state VARCHAR(24) NOT NULL DEFAULT 'requested' CHECK (state IN
    ('requested','eligible','ineligible','approved','rejected','issuance_pending','issued','revoked')),
  requested_by_user_id BIGINT NOT NULL CHECK (requested_by_user_id > 0),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_by_user_id BIGINT CHECK (reviewed_by_user_id IS NULL OR reviewed_by_user_id > 0),
  reviewed_at TIMESTAMPTZ,
  review_reason_code VARCHAR(40) CHECK (review_reason_code IS NULL OR review_reason_code IN
    ('enrolment_verified','completion_record_verified','transfer_record_verified','criteria_not_met','source_record_missing','duplicate_record')),
  decided_by_user_id BIGINT CHECK (decided_by_user_id IS NULL OR decided_by_user_id > 0),
  decided_at TIMESTAMPTZ,
  decision_reason_code VARCHAR(40) CHECK (decision_reason_code IS NULL OR decision_reason_code IN
    ('school_policy_verified','records_complete','criteria_not_met','source_record_missing','duplicate_request')),
  issuance_started_by_user_id BIGINT CHECK (issuance_started_by_user_id IS NULL OR issuance_started_by_user_id > 0),
  issuance_started_at TIMESTAMPTZ,
  issuance_outcome VARCHAR(16) CHECK (issuance_outcome IS NULL OR issuance_outcome IN ('started','uncertain','accepted')),
  artifact_storage_ref TEXT,
  artifact_sha256 BYTEA CHECK (artifact_sha256 IS NULL OR octet_length(artifact_sha256) = 32),
  artifact_mime_type VARCHAR(80),
  artifact_size_bytes BIGINT CHECK (artifact_size_bytes IS NULL OR artifact_size_bytes BETWEEN 1 AND 10000000),
  issued_by_user_id BIGINT CHECK (issued_by_user_id IS NULL OR issued_by_user_id > 0),
  issued_at TIMESTAMPTZ,
  revoked_by_user_id BIGINT CHECK (revoked_by_user_id IS NULL OR revoked_by_user_id > 0),
  revoked_at TIMESTAMPTZ,
  revocation_reason_code VARCHAR(40) CHECK (revocation_reason_code IS NULL OR revocation_reason_code IN
    ('incorrect_record','artifact_compromised','school_authority_request')),
  replaces_certificate_id BIGINT REFERENCES howdi_org.howdi_school_issued_certificates(id),
  reissue_reason_code VARCHAR(40) CHECK (reissue_reason_code IS NULL OR reissue_reason_code IN ('corrected_record','replacement_copy')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, public_code),
  CHECK (reviewed_at IS NULL OR reviewed_by_user_id IS NOT NULL),
  CHECK (decided_at IS NULL OR decided_by_user_id IS NOT NULL),
  CHECK (issuance_started_at IS NULL OR (issuance_started_by_user_id IS NOT NULL AND issuance_outcome IS NOT NULL)),
  CHECK (issued_at IS NULL OR (issued_by_user_id IS NOT NULL AND artifact_storage_ref IS NOT NULL AND artifact_sha256 IS NOT NULL)),
  CHECK (revoked_at IS NULL OR (revoked_by_user_id IS NOT NULL AND revocation_reason_code IS NOT NULL))
);

CREATE UNIQUE INDEX howdi_school_cert_open_request_uq
  ON howdi_org.howdi_school_issued_certificates(tenant_id, student_id, certificate_type)
  WHERE state IN ('requested','eligible','approved','issuance_pending');
CREATE INDEX howdi_school_cert_tenant_state_idx
  ON howdi_org.howdi_school_issued_certificates(tenant_id, state, id DESC);
CREATE INDEX howdi_school_cert_student_idx
  ON howdi_org.howdi_school_issued_certificates(tenant_id, student_id, id DESC);

ALTER TABLE howdi_org.howdi_school_issued_certificates ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_org.howdi_school_issued_certificates FORCE ROW LEVEL SECURITY;
CREATE POLICY howdi_school_cert_select ON howdi_org.howdi_school_issued_certificates FOR SELECT
  USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant());
CREATE POLICY howdi_school_cert_insert ON howdi_org.howdi_school_issued_certificates FOR INSERT
  WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant()
    AND requested_by_user_id = howdi_org.ctx_user() AND state = 'requested');
CREATE POLICY howdi_school_cert_update ON howdi_org.howdi_school_issued_certificates FOR UPDATE
  USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())
  WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant());

-- Tenant and student relationship plus legal state changes are checked inside the database, not just by the API route.
CREATE FUNCTION howdi_org.school_certificate_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
DECLARE
  allowed_columns text[];
BEGIN
  IF howdi_org.ctx_scope() <> 'tenant' OR howdi_org.ctx_tenant() IS DISTINCT FROM NEW.tenant_id THEN
    RAISE EXCEPTION 'certificate tenant scope mismatch' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.state <> 'requested' OR NEW.requested_by_user_id IS DISTINCT FROM howdi_org.ctx_user()
       OR NEW.reviewed_by_user_id IS NOT NULL OR NEW.decided_by_user_id IS NOT NULL
       OR NEW.issuance_started_by_user_id IS NOT NULL OR NEW.artifact_storage_ref IS NOT NULL
       OR NEW.issued_by_user_id IS NOT NULL OR NEW.revoked_by_user_id IS NOT NULL THEN
      RAISE EXCEPTION 'invalid initial certificate state' USING ERRCODE = 'check_violation';
    END IF;
    PERFORM 1 FROM howdi_org.howdi_school_students s WHERE s.id = NEW.student_id AND s.tenant_id = NEW.tenant_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'certificate student is outside tenant' USING ERRCODE = 'foreign_key_violation'; END IF;
    IF NEW.replaces_certificate_id IS NOT NULL THEN
      PERFORM 1 FROM howdi_org.howdi_school_issued_certificates old
       WHERE old.id = NEW.replaces_certificate_id AND old.tenant_id = NEW.tenant_id
         AND old.student_id = NEW.student_id AND old.certificate_type = NEW.certificate_type AND old.state = 'revoked';
      IF NOT FOUND OR NEW.reissue_reason_code IS NULL THEN
        RAISE EXCEPTION 'replacement must refer to the same tenant student certificate in revoked state' USING ERRCODE = 'check_violation';
      END IF;
    ELSIF NEW.reissue_reason_code IS NOT NULL THEN
      RAISE EXCEPTION 'reissue reason requires a replaced certificate' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id OR NEW.public_code IS DISTINCT FROM OLD.public_code
     OR NEW.student_id IS DISTINCT FROM OLD.student_id OR NEW.certificate_type IS DISTINCT FROM OLD.certificate_type
     OR NEW.requested_by_user_id IS DISTINCT FROM OLD.requested_by_user_id OR NEW.requested_at IS DISTINCT FROM OLD.requested_at
     OR NEW.replaces_certificate_id IS DISTINCT FROM OLD.replaces_certificate_id
     OR NEW.reissue_reason_code IS DISTINCT FROM OLD.reissue_reason_code OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'certificate identity fields are immutable' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.state = OLD.state AND OLD.state = 'issuance_pending' AND OLD.issuance_outcome = 'started'
     AND NEW.issuance_outcome = 'uncertain' AND NEW.issuance_started_by_user_id = howdi_org.ctx_user()
     THEN
    allowed_columns := ARRAY['issuance_outcome','updated_at'];
    IF (to_jsonb(NEW) - allowed_columns) IS DISTINCT FROM (to_jsonb(OLD) - allowed_columns) THEN
      RAISE EXCEPTION 'invalid uncertain issuance mutation' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.state = 'requested' AND NEW.state IN ('eligible','ineligible') THEN
    allowed_columns := ARRAY['state','reviewed_by_user_id','reviewed_at','review_reason_code','updated_at'];
    IF NEW.reviewed_by_user_id IS DISTINCT FROM howdi_org.ctx_user() OR NEW.reviewed_by_user_id = OLD.requested_by_user_id
       OR NEW.reviewed_at IS NULL OR NEW.review_reason_code IS NULL
       OR (NEW.state = 'eligible' AND NEW.review_reason_code NOT IN ('enrolment_verified','completion_record_verified','transfer_record_verified'))
       OR (NEW.state = 'ineligible' AND NEW.review_reason_code NOT IN ('criteria_not_met','source_record_missing','duplicate_record')) THEN
      RAISE EXCEPTION 'invalid reviewer' USING ERRCODE = 'check_violation'; END IF;
  ELSIF OLD.state = 'eligible' AND NEW.state IN ('approved','rejected') THEN
    allowed_columns := ARRAY['state','decided_by_user_id','decided_at','decision_reason_code','updated_at'];
    IF NEW.decided_by_user_id IS DISTINCT FROM howdi_org.ctx_user() OR NEW.decided_by_user_id IN (OLD.requested_by_user_id, OLD.reviewed_by_user_id)
       OR NEW.decided_at IS NULL OR NEW.decision_reason_code IS NULL
       OR (NEW.state = 'approved' AND NEW.decision_reason_code NOT IN ('school_policy_verified','records_complete'))
       OR (NEW.state = 'rejected' AND NEW.decision_reason_code NOT IN ('criteria_not_met','source_record_missing','duplicate_request')) THEN
      RAISE EXCEPTION 'invalid decision maker' USING ERRCODE = 'check_violation'; END IF;
  ELSIF OLD.state = 'approved' AND NEW.state = 'issuance_pending' THEN
    allowed_columns := ARRAY['state','issuance_started_by_user_id','issuance_started_at','issuance_outcome','updated_at'];
    IF NEW.issuance_started_by_user_id IS DISTINCT FROM howdi_org.ctx_user()
       OR NEW.issuance_started_by_user_id IS DISTINCT FROM OLD.decided_by_user_id
       OR NEW.issuance_started_at IS NULL OR NEW.issuance_outcome <> 'started' THEN
      RAISE EXCEPTION 'invalid issuance claim' USING ERRCODE = 'check_violation'; END IF;
  ELSIF OLD.state = 'issuance_pending' AND NEW.state = 'issued' THEN
    allowed_columns := ARRAY['state','issuance_outcome','artifact_storage_ref','artifact_sha256','artifact_mime_type','artifact_size_bytes','issued_by_user_id','issued_at','updated_at'];
    IF NEW.issued_by_user_id IS DISTINCT FROM howdi_org.ctx_user()
       OR NEW.issued_by_user_id IS DISTINCT FROM OLD.issuance_started_by_user_id
       OR NEW.issuance_outcome <> 'accepted' OR NEW.issued_at IS NULL
       OR NEW.artifact_storage_ref IS NULL OR NEW.artifact_storage_ref !~ '^artifact:[A-Za-z0-9][A-Za-z0-9._:/-]{0,500}$'
       OR NEW.artifact_storage_ref LIKE '%..%' OR NEW.artifact_sha256 IS NULL
       OR NEW.artifact_mime_type IS DISTINCT FROM 'application/pdf'
       OR NEW.artifact_size_bytes IS NULL OR NEW.artifact_size_bytes NOT BETWEEN 1 AND 10000000 THEN
      RAISE EXCEPTION 'invalid issued record' USING ERRCODE = 'check_violation'; END IF;
  ELSIF OLD.state = 'issued' AND NEW.state = 'revoked' THEN
    allowed_columns := ARRAY['state','revoked_by_user_id','revoked_at','revocation_reason_code','updated_at'];
    IF NEW.revoked_by_user_id IS DISTINCT FROM howdi_org.ctx_user() OR NEW.revoked_at IS NULL OR NEW.revocation_reason_code IS NULL THEN
      RAISE EXCEPTION 'invalid revocation' USING ERRCODE = 'check_violation'; END IF;
  ELSE
    RAISE EXCEPTION 'illegal certificate transition' USING ERRCODE = 'check_violation';
  END IF;
  IF (to_jsonb(NEW) - allowed_columns) IS DISTINCT FROM (to_jsonb(OLD) - allowed_columns) THEN
    RAISE EXCEPTION 'unauthorized certificate column update' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION howdi_org.school_certificate_guard() FROM PUBLIC;
CREATE TRIGGER howdi_school_certificate_guard
  BEFORE INSERT OR UPDATE ON howdi_org.howdi_school_issued_certificates
  FOR EACH ROW EXECUTE FUNCTION howdi_org.school_certificate_guard();

-- Runtime has no DELETE, ownership, policy-management, CREATE/ALTER or direct artifact URL access.
GRANT SELECT ON howdi_org.howdi_school_issued_certificates TO howdi_app;
GRANT INSERT (tenant_id,public_code,student_id,certificate_type,requested_by_user_id,replaces_certificate_id,reissue_reason_code)
  ON howdi_org.howdi_school_issued_certificates TO howdi_app;
GRANT UPDATE (state, reviewed_by_user_id, reviewed_at, review_reason_code, decided_by_user_id, decided_at,
  decision_reason_code, issuance_started_by_user_id, issuance_started_at, issuance_outcome, artifact_storage_ref, artifact_sha256,
  artifact_mime_type, artifact_size_bytes, issued_by_user_id, issued_at, revoked_by_user_id, revoked_at,
  revocation_reason_code, updated_at) ON howdi_org.howdi_school_issued_certificates TO howdi_app;
GRANT USAGE ON SEQUENCE howdi_org.howdi_school_issued_certificates_id_seq TO howdi_app;

-- Capability rows/mappings are deliberately proposal-only. Every effective capability is re-derived by resolveSpace per request.
INSERT INTO howdi_org.howdi_org_capabilities(code,description) VALUES
  ('certificates.read','Read school certificate requests and issued status'),
  ('certificates.request','Request or reissue a school certificate'),
  ('certificates.review','Review certificate eligibility'),
  ('certificates.approve','Approve or reject an eligible certificate'),
  ('certificates.issue','Issue an approved school certificate through the private artifact adapter'),
  ('certificates.revoke','Revoke an issued school certificate'),
  ('certificates.verify','Verify certificate status within the selected school'),
  ('certificates.download','Download a school certificate within the selected school')
ON CONFLICT (code) DO NOTHING;

INSERT INTO howdi_org.howdi_org_bundle_capabilities(bundle_id,capability)
SELECT b.id, m.capability
FROM howdi_org.howdi_org_role_bundles b
JOIN (VALUES
  ('owner','certificates.read'),('owner','certificates.request'),('owner','certificates.approve'),('owner','certificates.issue'),('owner','certificates.revoke'),('owner','certificates.verify'),('owner','certificates.download'),
  ('principal','certificates.read'),('principal','certificates.request'),('principal','certificates.approve'),('principal','certificates.issue'),('principal','certificates.revoke'),('principal','certificates.verify'),('principal','certificates.download'),
  ('school_admin','certificates.read'),('school_admin','certificates.request'),('school_admin','certificates.verify'),
  ('hod','certificates.read'),('hod','certificates.review'),('hod','certificates.verify')
) AS m(bundle,capability) ON m.bundle=b.code
WHERE b.tenant_kind='school'
ON CONFLICT DO NOTHING;

-- Audit: application calls the existing append-only school audit writer for request, review, decision, issuance start,
-- issued, verify, download-link, revoke, and reissue events. No student name, admission number, artifact reference or download URL
-- is written into audit detail. Route-level dual-actor checks are required in addition to the RLS/least-privilege boundary.

-- Review prerequisites before any future owner execution:
-- 1) confirm the school certificate types, eligibility/decision codes, retention and student/guardian access policy;
-- 2) independently review the role mapping above and same-actor restrictions;
-- 3) confirm the private artifact provider, deletion/retention API, access-link lifetime and audit behavior;
-- 4) test RLS and runtime denies on a fresh disposable organisation database.

-- Guarded rollback is owner-only and must be reviewed against a before-state snapshot. Never run against a serving database:
-- REVOKE ALL ON howdi_org.howdi_school_issued_certificates FROM howdi_app;
-- REVOKE ALL ON SEQUENCE howdi_org.howdi_school_issued_certificates_id_seq FROM howdi_app;
-- DELETE FROM howdi_org.howdi_org_bundle_capabilities WHERE capability LIKE 'certificates.%';
-- DELETE FROM howdi_org.howdi_org_capabilities WHERE code LIKE 'certificates.%';
-- DROP TABLE howdi_org.howdi_school_issued_certificates;
