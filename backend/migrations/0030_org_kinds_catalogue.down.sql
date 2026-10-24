-- 0030_org_kinds_catalogue (down). Refuses while any tenant uses a kind outside the original five.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM howdi_org.howdi_org_tenants WHERE kind NOT IN ('store', 'school', 'college', 'startup', 'other')) THEN
    RAISE EXCEPTION 'tenants exist with catalogue kinds; cannot roll back 0030';
  END IF;
END $$;
ALTER TABLE howdi_org.howdi_org_branches DROP COLUMN verification_status, DROP COLUMN pincode, DROP COLUMN city, DROP COLUMN address_line, DROP COLUMN unit_kind;
DELETE FROM howdi_org.howdi_org_bundle_capabilities bc USING howdi_org.howdi_org_role_bundles b
  WHERE bc.bundle_id = b.id AND (b.tenant_kind NOT IN ('store', 'school', 'college', 'startup', 'other') OR b.code IN ('employee','finance','support','reviewer','auditor','pharmacist','driver','medical_staff'));
DELETE FROM howdi_org.howdi_org_role_bundles WHERE tenant_kind NOT IN ('store', 'school', 'college', 'startup', 'other') OR code IN ('employee','finance','support','reviewer','auditor','pharmacist','driver','medical_staff');
ALTER TABLE howdi_org.howdi_org_role_bundles DROP CONSTRAINT howdi_org_role_bundles_tenant_kind_fkey;
ALTER TABLE howdi_org.howdi_org_role_bundles ALTER COLUMN tenant_kind TYPE VARCHAR(16);
ALTER TABLE howdi_org.howdi_org_role_bundles ADD CONSTRAINT howdi_org_role_bundles_tenant_kind_check CHECK (tenant_kind IN ('store', 'school', 'college', 'startup', 'other'));
ALTER TABLE howdi_org.howdi_org_tenants DROP CONSTRAINT howdi_org_tenants_kind_fkey;
ALTER TABLE howdi_org.howdi_org_tenants ALTER COLUMN kind TYPE VARCHAR(16);
ALTER TABLE howdi_org.howdi_org_tenants ADD CONSTRAINT howdi_org_tenants_kind_check CHECK (kind IN ('store', 'school', 'college', 'startup', 'other'));
DROP TABLE howdi_org.howdi_org_kinds;
