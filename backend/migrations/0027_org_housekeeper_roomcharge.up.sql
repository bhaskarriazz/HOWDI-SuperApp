-- 0027 (up): a separate housekeeping role (hot.housekeep — sees and works housekeeping tasks only, no reservations, guests, bills or orders) and a marker for room-service orders already posted to a room bill record.
INSERT INTO howdi_org.howdi_org_capabilities (code, description) VALUES ('hot.housekeep', 'See and work housekeeping tasks (start and finish the ones assigned to you or unassigned); no access to guests, reservations or bills');
INSERT INTO howdi_org.howdi_org_role_bundles (tenant_kind, code, label) VALUES ('store', 'housekeeper', 'Housekeeper') ON CONFLICT DO NOTHING;
INSERT INTO howdi_org.howdi_org_bundle_capabilities (bundle_id, capability)
SELECT b.id, m.cap FROM howdi_org.howdi_org_role_bundles b
JOIN (VALUES ('owner','hot.housekeep'),('manager','hot.housekeep'),('front_desk','hot.housekeep'),('housekeeper','hot.housekeep'),('housekeeper','self.work')) AS m(bundle, cap) ON m.bundle = b.code
WHERE b.tenant_kind IN ('store','startup','college','other') ON CONFLICT DO NOTHING;
ALTER TABLE howdi_org.howdi_org_hot_orders ADD COLUMN billed_at TIMESTAMPTZ;
GRANT UPDATE (billed_at) ON howdi_org.howdi_org_hot_orders TO howdi_app;
