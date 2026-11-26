-- 0007_org_structure_hr (up): branches, departments, employee records, leave requests and attendance punches, inside `howdi_org`.
-- Tenant-scoped only (same context model as 0002/0005): a row is reachable only inside the verified organisation context, and there is no
-- admin policy. Account ids are referenced by value (no foreign key into the legacy `users` table). Nothing here stores pay, bank,
-- government-id or health data: payroll and payslips are NOT part of this migration and no money moves.
CREATE TABLE howdi_org.howdi_org_branches (
  id          BIGSERIAL PRIMARY KEY,
  tenant_id   BIGINT      NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  code        VARCHAR(16) NOT NULL CHECK (code ~ '^[A-Z0-9_-]{1,16}$'),
  name        VARCHAR(80) NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  status      VARCHAR(8)  NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, code)
);
CREATE TABLE howdi_org.howdi_org_departments (
  id          BIGSERIAL PRIMARY KEY,
  tenant_id   BIGINT      NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  branch_id   BIGINT      REFERENCES howdi_org.howdi_org_branches (id),
  name        VARCHAR(80) NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  status      VARCHAR(8)  NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, name)
);
CREATE TABLE howdi_org.howdi_org_employees (
  id            BIGSERIAL PRIMARY KEY,
  tenant_id     BIGINT      NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  user_id       BIGINT      NOT NULL CHECK (user_id > 0),
  job_title     VARCHAR(80) NOT NULL CHECK (char_length(btrim(job_title)) BETWEEN 1 AND 80),
  branch_id     BIGINT      REFERENCES howdi_org.howdi_org_branches (id),
  department_id BIGINT      REFERENCES howdi_org.howdi_org_departments (id),
  joined_on     DATE        NOT NULL DEFAULT CURRENT_DATE,
  status        VARCHAR(8)  NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ended')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, user_id)
);
CREATE TABLE howdi_org.howdi_org_leave_requests (
  id                 BIGSERIAL PRIMARY KEY,
  code               VARCHAR(8)   NOT NULL UNIQUE DEFAULT upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8)),
  tenant_id          BIGINT       NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  user_id            BIGINT       NOT NULL CHECK (user_id > 0),
  kind               VARCHAR(10)  NOT NULL CHECK (kind IN ('casual', 'sick', 'unpaid', 'other')),
  starts_on          DATE         NOT NULL,
  ends_on            DATE         NOT NULL,
  reason             VARCHAR(300) NOT NULL DEFAULT '',
  status             VARCHAR(10)  NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined', 'cancelled')),
  decided_by_user_id BIGINT       CHECK (decided_by_user_id IS NULL OR decided_by_user_id > 0),
  decided_at         TIMESTAMPTZ,
  created_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CHECK (ends_on >= starts_on),
  CHECK ((status IN ('approved', 'declined')) = (decided_at IS NOT NULL))
);
CREATE TABLE howdi_org.howdi_org_attendance_punches (
  id         BIGSERIAL PRIMARY KEY,
  tenant_id  BIGINT      NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  user_id    BIGINT      NOT NULL CHECK (user_id > 0),
  day        DATE        NOT NULL,
  in_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  out_at     TIMESTAMPTZ,
  UNIQUE (tenant_id, user_id, day),
  CHECK (out_at IS NULL OR out_at >= in_at)
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['howdi_org_branches', 'howdi_org_departments', 'howdi_org_employees', 'howdi_org_leave_requests', 'howdi_org_attendance_punches'] LOOP
    EXECUTE format('ALTER TABLE howdi_org.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE howdi_org.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR SELECT
      USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_select', t);
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR INSERT
      WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_insert', t);
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR UPDATE
      USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())
      WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_update', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON howdi_org.%I TO howdi_app', t);
    EXECUTE format('GRANT USAGE ON SEQUENCE howdi_org.%I TO howdi_app', t || '_id_seq');
  END LOOP;
END $$;

INSERT INTO howdi_org.howdi_org_capabilities (code, description) VALUES
  ('structure.view',   'See this organisation''s branches and departments'),
  ('structure.manage', 'Add and close branches and departments'),
  ('hr.view',          'See employee records, leave requests and attendance for this organisation'),
  ('hr.manage',        'Add employee records and decide leave requests'),
  ('self.work',        'Use your own employee workspace: your attendance and your leave');

INSERT INTO howdi_org.howdi_org_bundle_capabilities (bundle_id, capability)
SELECT b.id, m.cap FROM howdi_org.howdi_org_role_bundles b
JOIN (VALUES
  ('owner', 'structure.view'), ('owner', 'structure.manage'), ('owner', 'hr.view'), ('owner', 'hr.manage'), ('owner', 'self.work'),
  ('manager', 'structure.view'), ('manager', 'hr.view'), ('manager', 'self.work'),
  ('catalog', 'self.work'), ('packing', 'self.work'), ('delivery', 'self.work')
) AS m(bundle, cap) ON m.bundle = b.code
WHERE b.tenant_kind IN ('store', 'startup', 'college', 'other')
ON CONFLICT DO NOTHING;
