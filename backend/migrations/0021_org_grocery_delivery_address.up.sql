-- 0021_org_grocery_delivery_address (up): a delivery order carries a SNAPSHOT of the address the shopper chose to share for that one order, with the time they consented.
-- Nothing is copied from the shopper's address book without that consent, other orders never see it, and the snapshot is erased by the database when the order ends
-- (delivered, collected or cancelled). No courier, dispatch or tracking is involved: "out for delivery" stays a staff-recorded handover state.
ALTER TABLE howdi_org.howdi_org_gro_orders ADD COLUMN IF NOT EXISTS delivery_address JSONB, ADD COLUMN IF NOT EXISTS address_consent_at TIMESTAMPTZ;
CREATE OR REPLACE FUNCTION howdi_org.howdi_org_gro_orders_erase_address() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN IF NEW.status IN ('delivered','collected','cancelled') AND NEW.delivery_address IS NOT NULL THEN NEW.delivery_address := NULL; END IF; RETURN NEW; END $$;
DROP TRIGGER IF EXISTS howdi_org_gro_orders_erase_address ON howdi_org.howdi_org_gro_orders;
CREATE TRIGGER howdi_org_gro_orders_erase_address BEFORE UPDATE ON howdi_org.howdi_org_gro_orders FOR EACH ROW EXECUTE FUNCTION howdi_org.howdi_org_gro_orders_erase_address();
