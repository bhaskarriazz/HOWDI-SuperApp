-- 0006_school_admissions (up): admission applications, recorded by the school office and taken through a decision to enrolment.
-- Same rules as every School OS table: tenant-scoped, row-level security forced, the app role restricted to named columns.
--
-- Scope of this step: applications the school records itself (walk-in, phone, paper form). A public self-service application
-- page needs a way for a non-member to see that a school exists and is open for admissions; that is a separate, reviewed policy
-- change and is deliberately not part of this migration.

CREATE TABLE howdi_org.howdi_school_admissions (
  id                  BIGSERIAL PRIMARY KEY,
  tenant_id           BIGINT       NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  public_code         VARCHAR(12)  NOT NULL CHECK (public_code ~ '^ADM-[A-Z2-7]{6}$'),
  year_id             BIGINT       NOT NULL REFERENCES howdi_org.howdi_school_years (id) ON DELETE CASCADE,
  applicant_name      VARCHAR(80)  NOT NULL CHECK (char_length(btrim(applicant_name)) BETWEEN 2 AND 80),
  class_label         VARCHAR(40)  NOT NULL CHECK (char_length(btrim(class_label)) BETWEEN 1 AND 40),
  guardian_name       VARCHAR(80)  NOT NULL CHECK (char_length(btrim(guardian_name)) BETWEEN 2 AND 80),
  guardian_relation   VARCHAR(16)  NOT NULL DEFAULT 'guardian' CHECK (guardian_relation IN ('mother', 'father', 'guardian')),
  contact_hash        BYTEA        NOT NULL CHECK (octet_length(contact_hash) = 32),   -- SHA-256 of the contact number; never the number
  contact_hint        VARCHAR(8)   NOT NULL DEFAULT '',                                 -- last two digits, so the office recognises a record
  note                VARCHAR(600) NOT NULL DEFAULT '',
  state               VARCHAR(14)  NOT NULL DEFAULT 'submitted' CHECK (state IN (
                        'submitted', 'under_review', 'interview', 'offered', 'accepted', 'enrolled', 'waitlisted', 'rejected', 'withdrawn')),
  decided_by_user_id  BIGINT       CHECK (decided_by_user_id IS NULL OR decided_by_user_id > 0),
  enrolled_student_id BIGINT       REFERENCES howdi_org.howdi_school_students (id),
  created_by_user_id  BIGINT       NOT NULL CHECK (created_by_user_id > 0),
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, public_code),
  CHECK (state <> 'enrolled' OR enrolled_student_id IS NOT NULL)
);
CREATE INDEX howdi_school_admissions_state_idx ON howdi_org.howdi_school_admissions (tenant_id, state, created_at DESC);

ALTER TABLE howdi_org.howdi_school_admissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_org.howdi_school_admissions FORCE ROW LEVEL SECURITY;
CREATE POLICY howdi_school_admissions_select ON howdi_org.howdi_school_admissions FOR SELECT
  USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant());
CREATE POLICY howdi_school_admissions_insert ON howdi_org.howdi_school_admissions FOR INSERT
  WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant());
CREATE POLICY howdi_school_admissions_update ON howdi_org.howdi_school_admissions FOR UPDATE
  USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())
  WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant());
GRANT SELECT, INSERT ON howdi_org.howdi_school_admissions TO howdi_app;
GRANT UPDATE (state, decided_by_user_id, enrolled_student_id, note, class_label, updated_at) ON howdi_org.howdi_school_admissions TO howdi_app;
GRANT USAGE ON SEQUENCE howdi_org.howdi_school_admissions_id_seq TO howdi_app;
