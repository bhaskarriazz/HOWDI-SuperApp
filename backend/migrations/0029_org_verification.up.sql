-- 0029_org_verification (up): what HOWDI needs before approving an organisation representative (founder direction, 24 Oct 2026):
-- organisation details (legal name, category = tenant kind, registration information, address), representative identity
-- (the HOWDI account) with a verified contact (fresh phone code at submission), evidence of authority (immutable files),
-- admin decisions (decision, controlled reason code, checklist, reviewer, time; immutable) and resubmission after a correction.
-- Applicants never change a tenant row except one guarded move: correction_requested -> applied (resubmission).

-- ---------- organisation details ----------
CREATE TABLE howdi_org.howdi_org_application_details (
  tenant_id          BIGINT PRIMARY KEY REFERENCES howdi_org.howdi_org_tenants(id),
  revision           INT NOT NULL DEFAULT 1 CHECK (revision >= 1),
  legal_name         VARCHAR(160) NOT NULL CHECK (char_length(btrim(legal_name)) BETWEEN 2 AND 160),
  registration_type  VARCHAR(30) NOT NULL CHECK (registration_type IN ('gstin','cin','llpin','udyam','shop_establishment','society','trust','school_udise','other','not_registered')),
  registration_number VARCHAR(40) CHECK (registration_number IS NULL OR registration_number ~ '^[A-Za-z0-9/-]{3,40}$'),
  address_line       VARCHAR(200) NOT NULL CHECK (char_length(btrim(address_line)) BETWEEN 3 AND 200),
  city               VARCHAR(80) NOT NULL CHECK (char_length(btrim(city)) BETWEEN 2 AND 80),
  state              VARCHAR(80) NOT NULL CHECK (char_length(btrim(state)) BETWEEN 2 AND 80),
  pincode            CHAR(6) NOT NULL CHECK (pincode ~ '^[1-9][0-9]{5}$'),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((registration_type = 'not_registered') = (registration_number IS NULL))
);
ALTER TABLE howdi_org.howdi_org_application_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_org.howdi_org_application_details FORCE ROW LEVEL SECURITY;
CREATE POLICY details_select ON howdi_org.howdi_org_application_details FOR SELECT USING (
  howdi_org.ctx_is_admin()
  OR (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())
  OR (howdi_org.ctx_scope() = 'user' AND EXISTS (SELECT 1 FROM howdi_org.howdi_org_tenants t WHERE t.id = tenant_id AND t.created_by_user_id = howdi_org.ctx_user()))
);
-- The applicant writes details only while the application is open to them (applied, or a correction was requested).
CREATE POLICY details_insert ON howdi_org.howdi_org_application_details FOR INSERT WITH CHECK (
  howdi_org.ctx_scope() = 'user' AND EXISTS (SELECT 1 FROM howdi_org.howdi_org_tenants t
    WHERE t.id = tenant_id AND t.created_by_user_id = howdi_org.ctx_user() AND t.status = 'applied')
);
CREATE POLICY details_update ON howdi_org.howdi_org_application_details FOR UPDATE
  USING (howdi_org.ctx_scope() = 'user' AND EXISTS (SELECT 1 FROM howdi_org.howdi_org_tenants t
    WHERE t.id = tenant_id AND t.created_by_user_id = howdi_org.ctx_user() AND t.status = 'correction_requested'))
  WITH CHECK (howdi_org.ctx_scope() = 'user' AND EXISTS (SELECT 1 FROM howdi_org.howdi_org_tenants t
    WHERE t.id = tenant_id AND t.created_by_user_id = howdi_org.ctx_user() AND t.status = 'correction_requested'));
GRANT SELECT, INSERT ON howdi_org.howdi_org_application_details TO howdi_app;
GRANT UPDATE (revision, legal_name, registration_type, registration_number, address_line, city, state, pincode, updated_at) ON howdi_org.howdi_org_application_details TO howdi_app;

-- ---------- representative: verified contact ----------
ALTER TABLE howdi_org.howdi_org_tenant_representatives ADD COLUMN contact_verified_at TIMESTAMPTZ;
ALTER TABLE howdi_org.howdi_org_tenant_representatives ADD COLUMN contact_channel VARCHAR(10) CHECK (contact_channel IS NULL OR contact_channel = 'phone');
-- The applicant may refresh their own pending declaration (position, contact re-verified) while a correction is open; never decide it.
CREATE POLICY reps_update_self ON howdi_org.howdi_org_tenant_representatives FOR UPDATE
  USING (howdi_org.ctx_scope() = 'user' AND user_id = howdi_org.ctx_user() AND verification_status = 'pending'
         AND EXISTS (SELECT 1 FROM howdi_org.howdi_org_tenants t WHERE t.id = tenant_id AND t.status = 'correction_requested'))
  WITH CHECK (howdi_org.ctx_scope() = 'user' AND user_id = howdi_org.ctx_user() AND verification_status = 'pending'
         AND decided_at IS NULL AND decided_reason_code IS NULL);
GRANT UPDATE (position_title, contact_verified_at, contact_channel) ON howdi_org.howdi_org_tenant_representatives TO howdi_app;

-- ---------- evidence of authority (immutable) ----------
CREATE TABLE howdi_org.howdi_org_authority_evidence (
  id                  BIGSERIAL PRIMARY KEY,
  public_ref          VARCHAR(12) NOT NULL UNIQUE CHECK (public_ref ~ '^EVD-[A-Z2-7]{6}$'),
  tenant_id           BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants(id),
  revision            INT NOT NULL CHECK (revision >= 1),
  evidence_type       VARCHAR(30) NOT NULL CHECK (evidence_type IN ('registration_certificate','authorisation_letter','board_resolution','partnership_deed','trust_deed','gst_certificate','other')),
  description         VARCHAR(200) NOT NULL CHECK (char_length(btrim(description)) BETWEEN 3 AND 200),
  file_name           VARCHAR(120) NOT NULL,
  file_mime           VARCHAR(40) NOT NULL CHECK (file_mime IN ('application/pdf','image/jpeg','image/png','image/webp')),
  file_size           INT NOT NULL CHECK (file_size BETWEEN 1 AND 4194304),
  file_sha256         CHAR(64) NOT NULL CHECK (file_sha256 ~ '^[0-9a-f]{64}$'),
  storage_key         VARCHAR(120) NOT NULL UNIQUE,
  uploaded_by_user_id BIGINT NOT NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX howdi_org_authority_evidence_tenant ON howdi_org.howdi_org_authority_evidence (tenant_id, created_at);
ALTER TABLE howdi_org.howdi_org_authority_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_org.howdi_org_authority_evidence FORCE ROW LEVEL SECURITY;
CREATE POLICY evidence_select ON howdi_org.howdi_org_authority_evidence FOR SELECT USING (
  howdi_org.ctx_is_admin()
  OR (howdi_org.ctx_scope() = 'user' AND uploaded_by_user_id = howdi_org.ctx_user()
      AND EXISTS (SELECT 1 FROM howdi_org.howdi_org_tenants t WHERE t.id = tenant_id AND t.created_by_user_id = howdi_org.ctx_user()))
);
CREATE POLICY evidence_insert ON howdi_org.howdi_org_authority_evidence FOR INSERT WITH CHECK (
  howdi_org.ctx_scope() = 'user' AND uploaded_by_user_id = howdi_org.ctx_user()
  AND EXISTS (SELECT 1 FROM howdi_org.howdi_org_tenants t
    WHERE t.id = tenant_id AND t.created_by_user_id = howdi_org.ctx_user() AND t.status IN ('applied','correction_requested'))
);
-- No UPDATE or DELETE policy or grant: evidence is never changed or removed by the app.
GRANT SELECT, INSERT ON howdi_org.howdi_org_authority_evidence TO howdi_app;
GRANT USAGE ON SEQUENCE howdi_org.howdi_org_authority_evidence_id_seq TO howdi_app;

-- ---------- admin review decisions (immutable) ----------
CREATE TABLE howdi_org.howdi_org_reviews (
  id             BIGSERIAL PRIMARY KEY,
  tenant_id      BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants(id),
  revision       INT NOT NULL CHECK (revision >= 1),
  decision       VARCHAR(30) NOT NULL CHECK (decision IN ('under_verification','correction_requested','approved','rejected')),
  reason_code    VARCHAR(40) NOT NULL CHECK (reason_code ~ '^[a-z_]{3,40}$'),
  checks         JSONB NOT NULL DEFAULT '{}'::jsonb,
  reviewer_admin VARCHAR(80) NOT NULL,
  decided_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX howdi_org_reviews_tenant ON howdi_org.howdi_org_reviews (tenant_id, decided_at);
ALTER TABLE howdi_org.howdi_org_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_org.howdi_org_reviews FORCE ROW LEVEL SECURITY;
CREATE POLICY reviews_select ON howdi_org.howdi_org_reviews FOR SELECT USING (
  howdi_org.ctx_is_admin()
  OR (howdi_org.ctx_scope() = 'user' AND EXISTS (SELECT 1 FROM howdi_org.howdi_org_tenants t WHERE t.id = tenant_id AND t.created_by_user_id = howdi_org.ctx_user()))
);
CREATE POLICY reviews_insert ON howdi_org.howdi_org_reviews FOR INSERT WITH CHECK (howdi_org.ctx_is_admin() AND reviewer_admin = current_setting('howdi_org.admin', true));
GRANT SELECT, INSERT ON howdi_org.howdi_org_reviews TO howdi_app;
GRANT USAGE ON SEQUENCE howdi_org.howdi_org_reviews_id_seq TO howdi_app;

-- ---------- resubmission: the only tenant change an applicant can make ----------
CREATE POLICY tenants_update_resubmit ON howdi_org.howdi_org_tenants FOR UPDATE
  USING (howdi_org.ctx_scope() = 'user' AND created_by_user_id = howdi_org.ctx_user() AND status = 'correction_requested')
  WITH CHECK (howdi_org.ctx_scope() = 'user' AND created_by_user_id = howdi_org.ctx_user() AND status = 'applied');
CREATE FUNCTION howdi_org.guard_tenant_applicant_update() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  -- App scopes only: an account acting for itself or inside an organisation. Admin decisions use transitionTenant.
  IF howdi_org.ctx_scope() IN ('user', 'tenant') THEN
    IF OLD.status <> 'correction_requested' OR NEW.status <> 'applied'
       OR NEW.id <> OLD.id OR NEW.public_code <> OLD.public_code OR NEW.kind <> OLD.kind
       OR NEW.created_by_user_id <> OLD.created_by_user_id OR NEW.created_at <> OLD.created_at THEN
      RAISE EXCEPTION 'applicants may only resubmit an application after a correction request' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION howdi_org.guard_tenant_applicant_update() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION howdi_org.guard_tenant_applicant_update() TO howdi_app;
CREATE TRIGGER tenants_guard_applicant_update BEFORE UPDATE ON howdi_org.howdi_org_tenants
  FOR EACH ROW EXECUTE FUNCTION howdi_org.guard_tenant_applicant_update();
