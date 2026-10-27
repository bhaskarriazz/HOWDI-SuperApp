-- 0016_org_membership_flows (up): invitee-owned accept/decline, join requests. Role changes reuse the existing memberships.bundle_id update grant.
-- An invited person may see (not change) the one organisation that invited them, and may only move their OWN invited membership to active or ended.
CREATE POLICY tenants_select_invitee ON howdi_org.howdi_org_tenants FOR SELECT USING (
  howdi_org.ctx_scope() = 'user' AND EXISTS (SELECT 1 FROM howdi_org.howdi_org_memberships m
    WHERE m.tenant_id = howdi_org_tenants.id AND m.user_id = howdi_org.ctx_user() AND m.status = 'invited'));
-- Join by exact code: the server sets howdi_org.lookup_code for one transaction after validating its shape; only that one active organisation is visible.
CREATE POLICY tenants_select_lookup ON howdi_org.howdi_org_tenants FOR SELECT USING (
  howdi_org.ctx_scope() = 'user' AND status = 'active' AND public_code = NULLIF(current_setting('howdi_org.lookup_code', true), ''));
CREATE POLICY memberships_update_invitee ON howdi_org.howdi_org_memberships FOR UPDATE
  USING (howdi_org.ctx_scope() = 'user' AND user_id = howdi_org.ctx_user() AND status = 'invited')
  WITH CHECK (howdi_org.ctx_scope() = 'user' AND user_id = howdi_org.ctx_user() AND status IN ('active', 'ended'));

CREATE TABLE howdi_org.howdi_org_join_requests (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), user_id BIGINT NOT NULL CHECK (user_id > 0),
  message VARCHAR(300) NOT NULL DEFAULT '', status VARCHAR(9) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','declined','withdrawn')),
  decided_by_user_id BIGINT, decided_at TIMESTAMPTZ, role_given VARCHAR(48), created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((status IN ('approved','declined')) = (decided_by_user_id IS NOT NULL)));
CREATE UNIQUE INDEX howdi_org_join_one_pending ON howdi_org.howdi_org_join_requests (tenant_id, user_id) WHERE status = 'pending';
ALTER TABLE howdi_org.howdi_org_join_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_org.howdi_org_join_requests FORCE ROW LEVEL SECURITY;
CREATE POLICY join_select ON howdi_org.howdi_org_join_requests FOR SELECT USING (
  (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant()) OR (howdi_org.ctx_scope() = 'user' AND user_id = howdi_org.ctx_user()));
CREATE POLICY join_insert ON howdi_org.howdi_org_join_requests FOR INSERT WITH CHECK (
  howdi_org.ctx_scope() = 'user' AND user_id = howdi_org.ctx_user() AND status = 'pending');
CREATE POLICY join_update_tenant ON howdi_org.howdi_org_join_requests FOR UPDATE
  USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant()) WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant());
CREATE POLICY join_update_self ON howdi_org.howdi_org_join_requests FOR UPDATE
  USING (howdi_org.ctx_scope() = 'user' AND user_id = howdi_org.ctx_user() AND status = 'pending') WITH CHECK (howdi_org.ctx_scope() = 'user' AND user_id = howdi_org.ctx_user() AND status = 'withdrawn');
GRANT SELECT, INSERT ON howdi_org.howdi_org_join_requests TO howdi_app;
GRANT UPDATE (status, decided_by_user_id, decided_at, role_given) ON howdi_org.howdi_org_join_requests TO howdi_app;
GRANT USAGE ON SEQUENCE howdi_org.howdi_org_join_requests_id_seq TO howdi_app;
