-- 0032_org_relationships_verification (up): founder batch 24 Oct 2026, steps J–P.
-- (1) Guardian as a RELATIONSHIP between two HOWDI identities (one guardian -> many learners; one learner -> many approved guardians),
--     independent of any one school: a school's guardian link (0004) can point at it, purchases (payer / beneficiary) rely on it.
-- (2) Organisation operational verification: a regulated kind (pharmacy, ambulance provider) never operates because it was approved
--     as an organisation; each branch carries its own licence / registration evidence and verification status, with expiry and
--     re-verification. Public profile and private compliance documents are separate tables.
-- (3) Member capability verification (emergency service, pharmacist, driver): a membership role never implies the capability; it is
--     a verified, expiring record per member.

-- ---------- (1) guardian relationships ----------
CREATE TABLE howdi_org.howdi_guardian_relationships (
  id                BIGSERIAL PRIMARY KEY,
  public_code       VARCHAR(16) NOT NULL UNIQUE CHECK (public_code ~ '^GRL-[A-Z2-7]{8}$'),
  guardian_user_id  BIGINT NOT NULL CHECK (guardian_user_id > 0),
  learner_user_id   BIGINT NOT NULL CHECK (learner_user_id > 0),
  relation          VARCHAR(16) NOT NULL CHECK (relation IN ('mother', 'father', 'guardian', 'grandparent', 'sibling', 'other')),
  status            VARCHAR(10) NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'active', 'withdrawn', 'rejected')),
  proposed_by       VARCHAR(10) NOT NULL CHECK (proposed_by IN ('guardian', 'learner', 'organisation')),
  tenant_id         BIGINT REFERENCES howdi_org.howdi_org_tenants (id),   -- the organisation that proposed / verified it, when any
  verified_method   VARCHAR(16) CHECK (verified_method IS NULL OR verified_method IN ('learner_accept', 'invite_otp', 'in_person')),
  scopes            JSONB NOT NULL DEFAULT '["view"]'::jsonb,               -- what the guardian may do for the learner (view, pay, consent)
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(), activated_at TIMESTAMPTZ, ended_at TIMESTAMPTZ,
  CHECK (guardian_user_id <> learner_user_id)
);
CREATE UNIQUE INDEX howdi_guardian_relationships_pair ON howdi_org.howdi_guardian_relationships (guardian_user_id, learner_user_id) WHERE status IN ('proposed', 'active');
CREATE INDEX howdi_guardian_relationships_learner ON howdi_org.howdi_guardian_relationships (learner_user_id, status);
ALTER TABLE howdi_org.howdi_guardian_relationships ENABLE ROW LEVEL SECURITY; ALTER TABLE howdi_org.howdi_guardian_relationships FORCE ROW LEVEL SECURITY;
CREATE POLICY grl_select ON howdi_org.howdi_guardian_relationships FOR SELECT USING (
  howdi_org.ctx_is_admin() OR (howdi_org.ctx_scope() = 'user' AND (guardian_user_id = howdi_org.ctx_user() OR learner_user_id = howdi_org.ctx_user()))
  OR (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant()));
CREATE POLICY grl_insert ON howdi_org.howdi_guardian_relationships FOR INSERT WITH CHECK (
  (howdi_org.ctx_scope() = 'user' AND ((proposed_by = 'guardian' AND guardian_user_id = howdi_org.ctx_user()) OR (proposed_by = 'learner' AND learner_user_id = howdi_org.ctx_user())))
  OR (howdi_org.ctx_scope() = 'tenant' AND proposed_by = 'organisation' AND tenant_id = howdi_org.ctx_tenant()));
CREATE POLICY grl_update ON howdi_org.howdi_guardian_relationships FOR UPDATE USING (
  howdi_org.ctx_is_admin() OR (howdi_org.ctx_scope() = 'user' AND (guardian_user_id = howdi_org.ctx_user() OR learner_user_id = howdi_org.ctx_user()))
  OR (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant()));
GRANT SELECT, INSERT ON howdi_org.howdi_guardian_relationships TO howdi_app;
GRANT UPDATE (status, verified_method, scopes, activated_at, ended_at, tenant_id) ON howdi_org.howdi_guardian_relationships TO howdi_app;
GRANT USAGE ON SEQUENCE howdi_org.howdi_guardian_relationships_id_seq TO howdi_app;

-- ---------- (2) branch licences / registrations and operational verification ----------
CREATE TABLE howdi_org.howdi_org_branch_licences (
  id              BIGSERIAL PRIMARY KEY,
  public_code     VARCHAR(16) NOT NULL UNIQUE CHECK (public_code ~ '^LIC-[A-Z2-7]{8}$'),
  tenant_id       BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  branch_id       BIGINT NOT NULL REFERENCES howdi_org.howdi_org_branches (id),
  licence_type    VARCHAR(40) NOT NULL CHECK (licence_type ~ '^[a-z][a-z0-9_]{2,39}$'),   -- drug_licence_20b, drug_licence_21b, ambulance_permit, trade_licence, dealer_authorisation, ...
  licence_number_hash CHAR(64) NOT NULL,                      -- the number itself stays in the evidence document, never in this row
  issued_by       VARCHAR(120) NOT NULL,
  valid_from      DATE NOT NULL, valid_to DATE NOT NULL, CHECK (valid_to > valid_from),
  evidence_ref    VARCHAR(20),                                 -- howdi_org_authority_evidence.public_ref (private compliance document)
  status          VARCHAR(12) NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'verified', 'expired', 'rejected', 'revoked')),
  verified_by     VARCHAR(80), verified_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX howdi_org_branch_licences_branch ON howdi_org.howdi_org_branch_licences (branch_id, status);
ALTER TABLE howdi_org.howdi_org_branch_licences ENABLE ROW LEVEL SECURITY; ALTER TABLE howdi_org.howdi_org_branch_licences FORCE ROW LEVEL SECURITY;
CREATE POLICY lic_tenant ON howdi_org.howdi_org_branch_licences FOR ALL USING (howdi_org.ctx_is_admin() OR (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant()))
  WITH CHECK (howdi_org.ctx_is_admin() OR (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant() AND status = 'submitted'));
GRANT SELECT, INSERT ON howdi_org.howdi_org_branch_licences TO howdi_app;
GRANT UPDATE (status, verified_by, verified_at) ON howdi_org.howdi_org_branch_licences TO howdi_app;
GRANT USAGE ON SEQUENCE howdi_org.howdi_org_branch_licences_id_seq TO howdi_app;
-- The branch's operational state is decided by HOWDI (admin scope) only; the organisation can never set it. 0007 gave branches
-- tenant-scope policies only, so HOWDI admin gets its own read / state-update policies here (admin scope; nothing else widens).
GRANT UPDATE (verification_status) ON howdi_org.howdi_org_branches TO howdi_app;
DROP POLICY IF EXISTS howdi_org_branches_admin_select ON howdi_org.howdi_org_branches;
CREATE POLICY howdi_org_branches_admin_select ON howdi_org.howdi_org_branches FOR SELECT USING (howdi_org.ctx_is_admin());
DROP POLICY IF EXISTS howdi_org_branches_admin_update ON howdi_org.howdi_org_branches;
CREATE POLICY howdi_org_branches_admin_update ON howdi_org.howdi_org_branches FOR UPDATE USING (howdi_org.ctx_is_admin()) WITH CHECK (howdi_org.ctx_is_admin());

-- Public business profile (what customers may see) kept apart from compliance documents (never public).
CREATE TABLE howdi_org.howdi_org_public_profiles (
  tenant_id      BIGINT PRIMARY KEY REFERENCES howdi_org.howdi_org_tenants (id),
  headline       VARCHAR(120), about VARCHAR(600), category_label VARCHAR(60), city VARCHAR(80),
  show_branches  BOOLEAN NOT NULL DEFAULT FALSE, published BOOLEAN NOT NULL DEFAULT FALSE, updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE howdi_org.howdi_org_public_profiles ENABLE ROW LEVEL SECURITY; ALTER TABLE howdi_org.howdi_org_public_profiles FORCE ROW LEVEL SECURITY;
CREATE POLICY pub_select ON howdi_org.howdi_org_public_profiles FOR SELECT USING (howdi_org.ctx_is_admin() OR published OR (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant()));
CREATE POLICY pub_write ON howdi_org.howdi_org_public_profiles FOR ALL USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant()) WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant());
GRANT SELECT, INSERT, UPDATE ON howdi_org.howdi_org_public_profiles TO howdi_app;

-- ---------- (3) member capability verification ----------
CREATE TABLE howdi_org.howdi_org_member_verifications (
  id             BIGSERIAL PRIMARY KEY,
  tenant_id      BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  user_id        BIGINT NOT NULL CHECK (user_id > 0),
  capability     VARCHAR(32) NOT NULL CHECK (capability IN ('pharmacist', 'emergency_driver', 'emergency_medical', 'vehicle_sales', 'teacher')),
  evidence_ref   VARCHAR(20),
  status         VARCHAR(12) NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'verified', 'expired', 'rejected', 'revoked', 'suspended')),
  valid_to       DATE,
  decided_by     VARCHAR(80), decided_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX howdi_org_member_verifications_open ON howdi_org.howdi_org_member_verifications (tenant_id, user_id, capability) WHERE status IN ('submitted', 'verified', 'suspended');
ALTER TABLE howdi_org.howdi_org_member_verifications ENABLE ROW LEVEL SECURITY; ALTER TABLE howdi_org.howdi_org_member_verifications FORCE ROW LEVEL SECURITY;
CREATE POLICY mv_tenant ON howdi_org.howdi_org_member_verifications FOR ALL USING (howdi_org.ctx_is_admin() OR (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant()) OR (howdi_org.ctx_scope() = 'user' AND user_id = howdi_org.ctx_user()))
  WITH CHECK (howdi_org.ctx_is_admin() OR (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant() AND status = 'submitted'));
GRANT SELECT, INSERT ON howdi_org.howdi_org_member_verifications TO howdi_app;
GRANT UPDATE (status, decided_by, decided_at, valid_to) ON howdi_org.howdi_org_member_verifications TO howdi_app;
GRANT USAGE ON SEQUENCE howdi_org.howdi_org_member_verifications_id_seq TO howdi_app;
