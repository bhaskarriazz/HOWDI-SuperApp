-- 0003_org_seed (down): removes only the rows seeded by 0003. Refuses if any membership still uses a seeded bundle.

-- Row-level security is FORCEd even for the owner, so this maintenance check reads under an explicit, transaction-local
-- admin scope; otherwise the check would see zero rows and pass falsely. (The foreign keys refuse the delete anyway.)
SELECT set_config('howdi_org.scope', 'admin', true), set_config('howdi_org.admin', 'migration:0003_down', true);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM howdi_org.howdi_org_memberships m
             JOIN howdi_org.howdi_org_role_bundles b ON b.id = m.bundle_id
             WHERE b.tenant_kind = 'store' AND b.code IN ('owner', 'manager', 'catalog', 'packing', 'delivery')) THEN
    RAISE EXCEPTION 'Seeded role bundles are in use by memberships; refusing to remove them';
  END IF;
END $$;

DELETE FROM howdi_org.howdi_org_bundle_capabilities bc
USING howdi_org.howdi_org_role_bundles b
WHERE bc.bundle_id = b.id AND b.tenant_kind = 'store' AND b.code IN ('owner', 'manager', 'catalog', 'packing', 'delivery');
DELETE FROM howdi_org.howdi_org_role_bundles
WHERE tenant_kind = 'store' AND code IN ('owner', 'manager', 'catalog', 'packing', 'delivery');
DELETE FROM howdi_org.howdi_org_capabilities WHERE code IN ('members.view', 'members.manage', 'audit.view');
