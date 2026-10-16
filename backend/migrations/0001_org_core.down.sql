-- 0001_org_core (down): removes the six Organisation OS tables and their trigger function.
-- DESTRUCTIVE. For disposable development/staging databases only. Never run against real organisation data
-- (backend/scripts/migrate.cjs refuses unless the database name ends in _preview).

DROP TRIGGER IF EXISTS howdi_org_memberships_bundle_kind ON howdi_org.howdi_org_memberships;
DROP FUNCTION IF EXISTS howdi_org.check_membership_bundle_kind();
DROP TABLE IF EXISTS howdi_org.howdi_org_audit_events;
DROP TABLE IF EXISTS howdi_org.howdi_org_memberships;
DROP TABLE IF EXISTS howdi_org.howdi_org_bundle_capabilities;
DROP TABLE IF EXISTS howdi_org.howdi_org_role_bundles;
DROP TABLE IF EXISTS howdi_org.howdi_org_capabilities;
DROP TABLE IF EXISTS howdi_org.howdi_org_tenants;
