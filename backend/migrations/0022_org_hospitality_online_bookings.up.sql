-- 0022_org_hospitality_online_bookings (up): a branch may let signed-in customers book rooms and tables themselves. The switch is OFF by default and only the property's
-- managers (hot.manage) can turn it on. A customer booking records the time the customer agreed to share their name with the property for that booking.
-- Nothing is listed publicly (a customer needs the organisation's exact code), no payment is taken and no external booking channel is connected.
ALTER TABLE howdi_org.howdi_org_hot_settings ADD COLUMN IF NOT EXISTS online_bookings BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE howdi_org.howdi_org_hot_reservations ADD COLUMN IF NOT EXISTS guest_consent_at TIMESTAMPTZ;
ALTER TABLE howdi_org.howdi_org_hot_table_bookings ADD COLUMN IF NOT EXISTS guest_consent_at TIMESTAMPTZ;
