-- 0028_org_representatives (up): the person who applies for an organisation declares that they represent it.
-- One representative per application. The declaration is the applicant's own statement (position + authority declared);
-- it becomes "verified" only when a named HOWDI admin approves the application, and "rejected" when it is rejected.
-- Nothing here grants any role: the first Owner membership is still created only at the admin handover, for this person.
-- No email-domain shortcut exists or is implied: a domain never verifies a representative.
CREATE TABLE howdi_org.howdi_org_tenant_representatives (
  tenant_id            BIGINT PRIMARY KEY REFERENCES howdi_org.howdi_org_tenants(id),
  user_id              BIGINT NOT NULL,
  position_title       VARCHAR(80) NOT NULL CHECK (char_length(btrim(position_title)) BETWEEN 2 AND 80),
  authority_declared   BOOLEAN NOT NULL CHECK (authority_declared),
  declared_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  verification_status  VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending', 'verified', 'rejected')),
  decided_at           TIMESTAMPTZ,
  decided_reason_code  VARCHAR(40)
);
CREATE INDEX howdi_org_tenant_representatives_user ON howdi_org.howdi_org_tenant_representatives (user_id);

ALTER TABLE howdi_org.howdi_org_tenant_representatives ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_org.howdi_org_tenant_representatives FORCE ROW LEVEL SECURITY;
-- The applicant sees their own declaration; the organisation (tenant scope) sees its own; admins see all.
CREATE POLICY reps_select ON howdi_org.howdi_org_tenant_representatives FOR SELECT USING (
  howdi_org.ctx_is_admin()
  OR (howdi_org.ctx_scope() = 'user' AND user_id = howdi_org.ctx_user())
  OR (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())
);
-- Only the applicant, for an application they created that is still 'applied', and only as 'pending'.
CREATE POLICY reps_insert ON howdi_org.howdi_org_tenant_representatives FOR INSERT WITH CHECK (
  howdi_org.ctx_scope() = 'user' AND user_id = howdi_org.ctx_user() AND verification_status = 'pending'
  AND decided_at IS NULL AND decided_reason_code IS NULL
  AND EXISTS (SELECT 1 FROM howdi_org.howdi_org_tenants t
              WHERE t.id = tenant_id AND t.created_by_user_id = howdi_org.ctx_user() AND t.status = 'applied')
);
-- Only a named admin decides verification.
CREATE POLICY reps_update ON howdi_org.howdi_org_tenant_representatives FOR UPDATE
  USING (howdi_org.ctx_is_admin()) WITH CHECK (howdi_org.ctx_is_admin());
-- No DELETE policy and no DELETE grant.
GRANT SELECT, INSERT ON howdi_org.howdi_org_tenant_representatives TO howdi_app;
GRANT UPDATE (verification_status, decided_at, decided_reason_code) ON howdi_org.howdi_org_tenant_representatives TO howdi_app;
