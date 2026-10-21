-- 0002_org_rls (down): removes grants, the audit lock, row-level security policies and context functions.
-- For disposable development/staging databases only.

REVOKE ALL ON howdi_org.howdi_org_tenants, howdi_org.howdi_org_memberships, howdi_org.howdi_org_audit_events,
  howdi_org.howdi_org_capabilities, howdi_org.howdi_org_role_bundles, howdi_org.howdi_org_bundle_capabilities FROM howdi_app;
REVOKE ALL ON SEQUENCE howdi_org.howdi_org_tenants_id_seq, howdi_org.howdi_org_memberships_id_seq,
  howdi_org.howdi_org_audit_events_id_seq FROM howdi_app;

DROP TRIGGER IF EXISTS howdi_org_audit_no_truncate ON howdi_org.howdi_org_audit_events;
DROP TRIGGER IF EXISTS howdi_org_audit_no_update_delete ON howdi_org.howdi_org_audit_events;
DROP FUNCTION IF EXISTS howdi_org.audit_events_immutable();

DROP POLICY IF EXISTS audit_insert ON howdi_org.howdi_org_audit_events;
DROP POLICY IF EXISTS audit_select ON howdi_org.howdi_org_audit_events;
DROP POLICY IF EXISTS memberships_update ON howdi_org.howdi_org_memberships;
DROP POLICY IF EXISTS memberships_insert ON howdi_org.howdi_org_memberships;
DROP POLICY IF EXISTS memberships_select ON howdi_org.howdi_org_memberships;
DROP POLICY IF EXISTS tenants_update ON howdi_org.howdi_org_tenants;
DROP POLICY IF EXISTS tenants_insert ON howdi_org.howdi_org_tenants;
DROP POLICY IF EXISTS tenants_select ON howdi_org.howdi_org_tenants;

ALTER TABLE howdi_org.howdi_org_audit_events NO FORCE ROW LEVEL SECURITY;
ALTER TABLE howdi_org.howdi_org_audit_events DISABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_org.howdi_org_memberships NO FORCE ROW LEVEL SECURITY;
ALTER TABLE howdi_org.howdi_org_memberships DISABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_org.howdi_org_tenants NO FORCE ROW LEVEL SECURITY;
ALTER TABLE howdi_org.howdi_org_tenants DISABLE ROW LEVEL SECURITY;

REVOKE ALL ON FUNCTION howdi_org.check_membership_bundle_kind() FROM howdi_app;
GRANT EXECUTE ON FUNCTION howdi_org.check_membership_bundle_kind() TO PUBLIC;
DROP FUNCTION IF EXISTS howdi_org.ctx_is_admin();
DROP FUNCTION IF EXISTS howdi_org.ctx_user();
DROP FUNCTION IF EXISTS howdi_org.ctx_tenant();
DROP FUNCTION IF EXISTS howdi_org.ctx_scope();
