-- 0031_org_contexts_invitations (up): founder batch 24 Oct 2026, steps D–E.
-- (1) Active context per person (server-side; restores across devices): personal, or one organisation (optionally one branch).
-- (2) ONE shared invitation table for every scoped role (employee, teacher, student, guardian, member, partner), with
--     pending / accepted / expired / revoked states and identity linking by phone or e-mail hash (never a duplicate human).
-- (3) Employee records gain employee id, designation, manager, work type (bulk import and provisioning use them).

-- ---------- (1) active context ----------
CREATE TABLE howdi_org.howdi_org_active_contexts (
  user_id     BIGINT PRIMARY KEY CHECK (user_id > 0),
  tenant_id   BIGINT REFERENCES howdi_org.howdi_org_tenants (id),   -- NULL = personal context
  branch_id   BIGINT REFERENCES howdi_org.howdi_org_branches (id),
  set_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (branch_id IS NULL OR tenant_id IS NOT NULL)
);
ALTER TABLE howdi_org.howdi_org_active_contexts ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_org.howdi_org_active_contexts FORCE ROW LEVEL SECURITY;
CREATE POLICY ctx_own ON howdi_org.howdi_org_active_contexts FOR ALL
  USING (howdi_org.ctx_is_admin() OR (howdi_org.ctx_scope() = 'user' AND user_id = howdi_org.ctx_user()))
  WITH CHECK (howdi_org.ctx_scope() = 'user' AND user_id = howdi_org.ctx_user());
GRANT SELECT, INSERT, UPDATE, DELETE ON howdi_org.howdi_org_active_contexts TO howdi_app;

-- ---------- (2) shared invitations ----------
CREATE TABLE howdi_org.howdi_org_invitations (
  id               BIGSERIAL PRIMARY KEY,
  public_code      VARCHAR(16) NOT NULL UNIQUE CHECK (public_code ~ '^INV-[A-Z2-7]{8}$'),
  tenant_id        BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  kind             VARCHAR(10) NOT NULL CHECK (kind IN ('employee', 'teacher', 'student', 'guardian', 'member', 'partner')),
  bundle_id        BIGINT NOT NULL REFERENCES howdi_org.howdi_org_role_bundles (id),
  branch_id        BIGINT REFERENCES howdi_org.howdi_org_branches (id),
  -- who it is for: an existing HOWDI identity (linked at creation when found) and / or a contact hash to match at claim time
  user_id          BIGINT CHECK (user_id IS NULL OR user_id > 0),
  contact_kind     VARCHAR(5) CHECK (contact_kind IN ('phone', 'email')),
  contact_hash     CHAR(64),                        -- SHA-256 of the normalised phone / e-mail; the value itself is never stored here
  display_name     VARCHAR(120),
  token_hash       CHAR(64) NOT NULL UNIQUE,        -- one-time claim code (hash only)
  status           VARCHAR(8) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'expired', 'revoked')),
  payload          JSONB NOT NULL DEFAULT '{}'::jsonb,  -- role-specific, non-sensitive (employee id, designation, class/section ref ...)
  import_ref       VARCHAR(16),                      -- bulk import job that created it, when any
  invited_by_user_id BIGINT NOT NULL CHECK (invited_by_user_id > 0),
  expires_at       TIMESTAMPTZ NOT NULL,
  accepted_at      TIMESTAMPTZ, revoked_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (user_id IS NOT NULL OR contact_hash IS NOT NULL)
);
CREATE INDEX howdi_org_invitations_tenant ON howdi_org.howdi_org_invitations (tenant_id, status, created_at);
CREATE INDEX howdi_org_invitations_user ON howdi_org.howdi_org_invitations (user_id) WHERE user_id IS NOT NULL;
CREATE INDEX howdi_org_invitations_contact ON howdi_org.howdi_org_invitations (contact_hash) WHERE contact_hash IS NOT NULL;
-- one open invitation per person (or contact) per role per organisation
CREATE UNIQUE INDEX howdi_org_invitations_open_user ON howdi_org.howdi_org_invitations (tenant_id, bundle_id, user_id) WHERE status = 'pending' AND user_id IS NOT NULL;
CREATE UNIQUE INDEX howdi_org_invitations_open_contact ON howdi_org.howdi_org_invitations (tenant_id, bundle_id, contact_hash) WHERE status = 'pending' AND user_id IS NULL;
ALTER TABLE howdi_org.howdi_org_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_org.howdi_org_invitations FORCE ROW LEVEL SECURITY;
-- organisation scope: its own invitations; user scope: invitations addressed to me (by id) — contact-matched ones are resolved
-- by the claim code only, through the invite_hash GUC (same device as 0005 school invites)
CREATE POLICY inv_select ON howdi_org.howdi_org_invitations FOR SELECT USING (
  howdi_org.ctx_is_admin()
  OR (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())
  OR (howdi_org.ctx_scope() = 'user' AND (user_id = howdi_org.ctx_user() OR token_hash = current_setting('howdi_org.invite_hash', true)))
);
CREATE POLICY inv_insert ON howdi_org.howdi_org_invitations FOR INSERT WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant());
CREATE POLICY inv_update ON howdi_org.howdi_org_invitations FOR UPDATE USING (
  howdi_org.ctx_is_admin()
  OR (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())
  OR (howdi_org.ctx_scope() = 'user' AND status = 'pending' AND (user_id = howdi_org.ctx_user() OR token_hash = current_setting('howdi_org.invite_hash', true)))
) WITH CHECK (
  howdi_org.ctx_is_admin()
  OR (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())
  -- the invitee may only resolve it to themself: accepted / revoked (declined) / expired, and user_id becomes their own id
  OR (howdi_org.ctx_scope() = 'user' AND user_id = howdi_org.ctx_user() AND status IN ('accepted', 'revoked', 'expired'))
);
GRANT SELECT, INSERT ON howdi_org.howdi_org_invitations TO howdi_app;
GRANT UPDATE (status, user_id, accepted_at, revoked_at) ON howdi_org.howdi_org_invitations TO howdi_app;
GRANT USAGE ON SEQUENCE howdi_org.howdi_org_invitations_id_seq TO howdi_app;

-- ---------- (3) employee record fields ----------
ALTER TABLE howdi_org.howdi_org_employees ADD COLUMN employee_code VARCHAR(24) CHECK (employee_code IS NULL OR employee_code ~ '^[A-Za-z0-9/_-]{1,24}$');
ALTER TABLE howdi_org.howdi_org_employees ADD COLUMN designation VARCHAR(80);
ALTER TABLE howdi_org.howdi_org_employees ADD COLUMN manager_user_id BIGINT CHECK (manager_user_id IS NULL OR manager_user_id > 0);
ALTER TABLE howdi_org.howdi_org_employees ADD COLUMN work_type VARCHAR(12) CHECK (work_type IS NULL OR work_type IN ('full_time', 'part_time', 'contract', 'intern', 'volunteer'));
ALTER TABLE howdi_org.howdi_org_employees ADD COLUMN ended_on DATE;
CREATE UNIQUE INDEX howdi_org_employees_code ON howdi_org.howdi_org_employees (tenant_id, employee_code) WHERE employee_code IS NOT NULL;
GRANT UPDATE (employee_code, designation, manager_user_id, work_type, ended_on, status, branch_id, department_id, job_title) ON howdi_org.howdi_org_employees TO howdi_app;

-- ---------- (4) bulk import jobs, generalised (employee and student rows share one job table) ----------
CREATE TABLE howdi_org.howdi_org_import_jobs (
  id            BIGSERIAL PRIMARY KEY,
  public_code   VARCHAR(16) NOT NULL UNIQUE CHECK (public_code ~ '^IMP-[A-Z2-7]{8}$'),
  tenant_id     BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  kind          VARCHAR(10) NOT NULL CHECK (kind IN ('employee', 'student')),
  status        VARCHAR(10) NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'validated', 'applied', 'purged')),
  idempotency_key VARCHAR(80),
  row_count     INT NOT NULL DEFAULT 0, ok_count INT NOT NULL DEFAULT 0, failed_count INT NOT NULL DEFAULT 0,
  created_by_user_id BIGINT NOT NULL CHECK (created_by_user_id > 0),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(), applied_at TIMESTAMPTZ,
  UNIQUE (tenant_id, idempotency_key)
);
CREATE TABLE howdi_org.howdi_org_import_rows (
  job_id        BIGINT NOT NULL REFERENCES howdi_org.howdi_org_import_jobs (id) ON DELETE CASCADE,
  row_no        INT NOT NULL CHECK (row_no > 0),
  input         JSONB NOT NULL,
  outcome       VARCHAR(16) NOT NULL DEFAULT 'pending' CHECK (outcome IN ('pending', 'valid', 'invalid', 'duplicate', 'existing_user', 'conflict', 'success', 'failed')),
  message       VARCHAR(160),
  result_ref    VARCHAR(16),            -- INV-... created for the row, when any
  PRIMARY KEY (job_id, row_no)
);
ALTER TABLE howdi_org.howdi_org_import_jobs ENABLE ROW LEVEL SECURITY; ALTER TABLE howdi_org.howdi_org_import_jobs FORCE ROW LEVEL SECURITY;
ALTER TABLE howdi_org.howdi_org_import_rows ENABLE ROW LEVEL SECURITY; ALTER TABLE howdi_org.howdi_org_import_rows FORCE ROW LEVEL SECURITY;
CREATE POLICY imp_jobs_tenant ON howdi_org.howdi_org_import_jobs FOR ALL USING (howdi_org.ctx_is_admin() OR (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant()))
  WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant());
CREATE POLICY imp_rows_tenant ON howdi_org.howdi_org_import_rows FOR ALL USING (EXISTS (SELECT 1 FROM howdi_org.howdi_org_import_jobs j WHERE j.id = job_id AND (howdi_org.ctx_is_admin() OR (howdi_org.ctx_scope() = 'tenant' AND j.tenant_id = howdi_org.ctx_tenant()))))
  WITH CHECK (EXISTS (SELECT 1 FROM howdi_org.howdi_org_import_jobs j WHERE j.id = job_id AND howdi_org.ctx_scope() = 'tenant' AND j.tenant_id = howdi_org.ctx_tenant()));
GRANT SELECT, INSERT, UPDATE, DELETE ON howdi_org.howdi_org_import_jobs, howdi_org.howdi_org_import_rows TO howdi_app;
GRANT USAGE ON SEQUENCE howdi_org.howdi_org_import_jobs_id_seq TO howdi_app;

-- ---------- (5) an invitee may see the inviting organisation (name, kind, code) before being a member ----------
-- Only an ACTIVE organisation that holds a PENDING invitation addressed to this user (by id), or matched by the one-time claim code
-- set in howdi_org.invite_hash for this transaction. Nothing else about other organisations becomes visible.
DROP POLICY IF EXISTS tenants_select_invitee ON howdi_org.howdi_org_tenants;
CREATE POLICY tenants_select_invitee ON howdi_org.howdi_org_tenants FOR SELECT USING (
  howdi_org.ctx_scope() = 'user' AND status = 'active' AND EXISTS (
    SELECT 1 FROM howdi_org.howdi_org_invitations i WHERE i.tenant_id = howdi_org_tenants.id AND i.status = 'pending'
      AND (i.user_id = howdi_org.ctx_user() OR i.token_hash = current_setting('howdi_org.invite_hash', true))));
