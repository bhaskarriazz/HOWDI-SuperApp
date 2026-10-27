DROP TRIGGER IF EXISTS howdi_org_gro_orders_erase_address ON howdi_org.howdi_org_gro_orders;
DROP FUNCTION IF EXISTS howdi_org.howdi_org_gro_orders_erase_address();
ALTER TABLE howdi_org.howdi_org_gro_orders DROP COLUMN IF EXISTS delivery_address, DROP COLUMN IF EXISTS address_consent_at;
