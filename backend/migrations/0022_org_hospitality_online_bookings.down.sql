ALTER TABLE howdi_org.howdi_org_hot_table_bookings DROP COLUMN IF EXISTS guest_consent_at;
ALTER TABLE howdi_org.howdi_org_hot_reservations DROP COLUMN IF EXISTS guest_consent_at;
ALTER TABLE howdi_org.howdi_org_hot_settings DROP COLUMN IF EXISTS online_bookings;
