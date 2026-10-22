-- 0015_org_hr_workflows (up): recruitment (requisitions, candidates, interviews, offers), onboarding checklists, shift rosters, employee tasks, policies with acknowledgements,
-- text documents with access scopes, performance reviews and exit requests. NO salary, pay, payslip, bank or settlement field exists anywhere in these tables: payroll stays off.
-- Candidate and employee data are the organisation's own records; documents are text only (no file storage). Person columns hold account ids by value.
CREATE TABLE howdi_org.howdi_org_hr_requisitions (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), code VARCHAR(16), title VARCHAR(80) NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 80),
  branch_id BIGINT REFERENCES howdi_org.howdi_org_branches (id), headcount INTEGER NOT NULL DEFAULT 1 CHECK (headcount BETWEEN 1 AND 500), details VARCHAR(1000) NOT NULL DEFAULT '',
  status VARCHAR(7) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','open','filled','closed')), created_by_user_id BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (tenant_id, code));
CREATE TABLE howdi_org.howdi_org_hr_candidates (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), code VARCHAR(16), requisition_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_hr_requisitions (id),
  name VARCHAR(100) NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 100), phone VARCHAR(20) CHECK (phone IS NULL OR phone ~ '^[0-9+ -]{6,20}$'), email VARCHAR(120) CHECK (email IS NULL OR email ~ '^[^@\s]+@[^@\s]+$'),
  stage VARCHAR(9) NOT NULL DEFAULT 'applied' CHECK (stage IN ('applied','screening','interview','offer','hired','rejected','withdrawn')), note VARCHAR(500) NOT NULL DEFAULT '',
  created_by_user_id BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (tenant_id, code));
CREATE TABLE howdi_org.howdi_org_hr_interviews (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), code VARCHAR(16), candidate_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_hr_candidates (id),
  scheduled_at TIMESTAMPTZ NOT NULL, mode VARCHAR(9) NOT NULL DEFAULT 'in_person' CHECK (mode IN ('in_person','phone','video')), interviewer_user_id BIGINT NOT NULL,
  status VARCHAR(9) NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','done','cancelled')), outcome VARCHAR(4) CHECK (outcome IN ('pass','fail','hold')), feedback VARCHAR(1000),
  created_by_user_id BIGINT NOT NULL, UNIQUE (tenant_id, code));
CREATE TABLE howdi_org.howdi_org_hr_offers (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), code VARCHAR(16), candidate_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_hr_candidates (id),
  job_title VARCHAR(80) NOT NULL, joining_on DATE NOT NULL, status VARCHAR(9) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','sent','accepted','declined','withdrawn')),
  created_by_user_id BIGINT NOT NULL, UNIQUE (tenant_id, code));
CREATE TABLE howdi_org.howdi_org_hr_onboarding (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), user_id BIGINT NOT NULL CHECK (user_id > 0), title VARCHAR(100) NOT NULL,
  due_on DATE, done BOOLEAN NOT NULL DEFAULT FALSE, done_at TIMESTAMPTZ, UNIQUE (tenant_id, user_id, title));
CREATE TABLE howdi_org.howdi_org_hr_shifts (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), code VARCHAR(16), branch_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_branches (id),
  user_id BIGINT NOT NULL CHECK (user_id > 0), day DATE NOT NULL, starts_at TIME NOT NULL, ends_at TIME NOT NULL CHECK (ends_at > starts_at), status VARCHAR(9) NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','cancelled')),
  created_by_user_id BIGINT NOT NULL, UNIQUE (tenant_id, code));
CREATE TABLE howdi_org.howdi_org_hr_tasks (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), code VARCHAR(16), title VARCHAR(100) NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 100),
  details VARCHAR(500) NOT NULL DEFAULT '', assignee_user_id BIGINT NOT NULL, due_on DATE, status VARCHAR(9) NOT NULL DEFAULT 'open' CHECK (status IN ('open','done','cancelled')),
  created_by_user_id BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (tenant_id, code));
CREATE TABLE howdi_org.howdi_org_hr_policies (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), code VARCHAR(16), title VARCHAR(100) NOT NULL, body VARCHAR(5000) NOT NULL,
  version INTEGER NOT NULL DEFAULT 1, status VARCHAR(7) NOT NULL DEFAULT 'active' CHECK (status IN ('active','retired')), created_by_user_id BIGINT NOT NULL, UNIQUE (tenant_id, code));
CREATE TABLE howdi_org.howdi_org_hr_policy_acks (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), policy_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_hr_policies (id), user_id BIGINT NOT NULL,
  version INTEGER NOT NULL, acked_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (policy_id, user_id, version));
CREATE TRIGGER howdi_org_hr_policy_acks_no_change BEFORE UPDATE OR DELETE ON howdi_org.howdi_org_hr_policy_acks FOR EACH ROW EXECUTE FUNCTION howdi_org.org_append_only();
CREATE TABLE howdi_org.howdi_org_hr_documents (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), code VARCHAR(16), title VARCHAR(100) NOT NULL, category VARCHAR(30) NOT NULL DEFAULT 'general',
  body VARCHAR(5000) NOT NULL, scope VARCHAR(8) NOT NULL CHECK (scope IN ('company','personal','hr_only')), about_user_id BIGINT, created_by_user_id BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, code), CHECK ((scope = 'personal') = (about_user_id IS NOT NULL)));
CREATE TABLE howdi_org.howdi_org_hr_reviews (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), code VARCHAR(16), subject_user_id BIGINT NOT NULL, reviewer_user_id BIGINT NOT NULL,
  period VARCHAR(30) NOT NULL, status VARCHAR(12) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','acknowledged')), rating INTEGER CHECK (rating BETWEEN 1 AND 5),
  summary VARCHAR(2000) NOT NULL DEFAULT '', employee_comment VARCHAR(1000), UNIQUE (tenant_id, code), CHECK (subject_user_id <> reviewer_user_id));
CREATE TABLE howdi_org.howdi_org_hr_exits (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), code VARCHAR(16), user_id BIGINT NOT NULL, last_day DATE NOT NULL,
  reason VARCHAR(12) NOT NULL CHECK (reason IN ('resignation','end_of_term','dismissal','other')), status VARCHAR(9) NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','approved','completed','cancelled')),
  note VARCHAR(500) NOT NULL DEFAULT '', created_by_user_id BIGINT NOT NULL, UNIQUE (tenant_id, code));
CREATE UNIQUE INDEX howdi_org_hr_exit_one_open ON howdi_org.howdi_org_hr_exits (tenant_id, user_id) WHERE status IN ('requested','approved');
CREATE INDEX howdi_org_hr_shift_user_day ON howdi_org.howdi_org_hr_shifts (tenant_id, user_id, day);
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['howdi_org_hr_requisitions','howdi_org_hr_candidates','howdi_org_hr_interviews','howdi_org_hr_offers','howdi_org_hr_onboarding','howdi_org_hr_shifts','howdi_org_hr_tasks','howdi_org_hr_policies','howdi_org_hr_policy_acks','howdi_org_hr_documents','howdi_org_hr_reviews','howdi_org_hr_exits'] LOOP
    EXECUTE format('ALTER TABLE howdi_org.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE howdi_org.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR SELECT USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_select', t);
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR INSERT WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_insert', t);
    EXECUTE format('GRANT SELECT, INSERT ON howdi_org.%I TO howdi_app', t);
    EXECUTE format('GRANT USAGE ON SEQUENCE howdi_org.%I TO howdi_app', t || '_id_seq');
  END LOOP;
  FOREACH t IN ARRAY ARRAY['howdi_org_hr_requisitions','howdi_org_hr_candidates','howdi_org_hr_interviews','howdi_org_hr_offers','howdi_org_hr_onboarding','howdi_org_hr_shifts','howdi_org_hr_tasks','howdi_org_hr_policies','howdi_org_hr_reviews','howdi_org_hr_exits'] LOOP
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR UPDATE USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())
      WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_update', t);
    EXECUTE format('GRANT UPDATE ON howdi_org.%I TO howdi_app', t);
  END LOOP;
END $$;

INSERT INTO howdi_org.howdi_org_capabilities (code, description) VALUES
  ('hr.recruit', 'Manage job requisitions, candidates, interviews and offers'),
  ('hr.roster',  'Plan shift rosters, assign employee tasks and run onboarding checklists'),
  ('hr.docs',    'Publish policies and manage HR documents'),
  ('hr.review',  'Write performance reviews and run exit requests');
INSERT INTO howdi_org.howdi_org_bundle_capabilities (bundle_id, capability)
SELECT b.id, m.cap FROM howdi_org.howdi_org_role_bundles b
JOIN (VALUES ('owner','hr.recruit'),('owner','hr.roster'),('owner','hr.docs'),('owner','hr.review'),('manager','hr.recruit'),('manager','hr.roster'),('manager','hr.review')) AS m(bundle, cap) ON m.bundle = b.code
WHERE b.tenant_kind IN ('store','startup','college','other') ON CONFLICT DO NOTHING;
