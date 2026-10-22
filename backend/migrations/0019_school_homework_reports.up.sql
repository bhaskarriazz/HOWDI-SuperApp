-- 0019_school_homework_reports (up): homework gets a public code and student submissions (text only, reviewed by the section's teacher). Report cards, attendance, marks and fee reports are
-- COMPUTED from existing records (published marks, attendance, fee records) and add no tables. Fee reports stay records-only: nothing here moves money.
ALTER TABLE howdi_org.howdi_school_homework ADD COLUMN public_code VARCHAR(12);
UPDATE howdi_org.howdi_school_homework SET public_code = 'HW-' || upper(substr(translate(md5(id::text || ':' || tenant_id::text), '0189', 'ABCD'), 1, 6));
ALTER TABLE howdi_org.howdi_school_homework ALTER COLUMN public_code SET NOT NULL;
ALTER TABLE howdi_org.howdi_school_homework ADD CONSTRAINT howdi_school_homework_code_chk CHECK (public_code ~ '^HW-[A-Z2-7]{6}$');
CREATE UNIQUE INDEX howdi_school_homework_code_uq ON howdi_org.howdi_school_homework (tenant_id, public_code);

CREATE TABLE howdi_org.howdi_school_homework_submissions (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  homework_id BIGINT NOT NULL REFERENCES howdi_org.howdi_school_homework (id) ON DELETE CASCADE,
  student_id BIGINT NOT NULL REFERENCES howdi_org.howdi_school_students (id) ON DELETE CASCADE,
  body VARCHAR(2000) NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000), late BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(9) NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','reviewed','returned')), feedback VARCHAR(500) NOT NULL DEFAULT '',
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(), reviewed_by_user_id BIGINT, reviewed_at TIMESTAMPTZ, UNIQUE (homework_id, student_id));
ALTER TABLE howdi_org.howdi_school_homework_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_org.howdi_school_homework_submissions FORCE ROW LEVEL SECURITY;
CREATE POLICY hw_sub_select ON howdi_org.howdi_school_homework_submissions FOR SELECT USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant());
CREATE POLICY hw_sub_insert ON howdi_org.howdi_school_homework_submissions FOR INSERT WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant());
CREATE POLICY hw_sub_update ON howdi_org.howdi_school_homework_submissions FOR UPDATE USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant()) WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant());
GRANT SELECT, INSERT ON howdi_org.howdi_school_homework_submissions TO howdi_app;
GRANT UPDATE (body, late, status, feedback, submitted_at, reviewed_by_user_id, reviewed_at) ON howdi_org.howdi_school_homework_submissions TO howdi_app;
GRANT USAGE ON SEQUENCE howdi_org.howdi_school_homework_submissions_id_seq TO howdi_app;
