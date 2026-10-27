ALTER TABLE howdi_org.howdi_org_hot_orders DROP COLUMN IF EXISTS billed_at;
DELETE FROM howdi_org.howdi_org_bundle_capabilities WHERE capability = 'hot.housekeep';
DELETE FROM howdi_org.howdi_org_capabilities WHERE code = 'hot.housekeep';
DELETE FROM howdi_org.howdi_org_role_bundles WHERE tenant_kind = 'store' AND code = 'housekeeper' AND NOT EXISTS (SELECT 1 FROM howdi_org.howdi_org_memberships m WHERE m.bundle_id = howdi_org.howdi_org_role_bundles.id);
