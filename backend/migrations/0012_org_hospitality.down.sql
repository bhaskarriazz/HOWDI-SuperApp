-- 0012_org_hospitality (down): _preview databases only.
DELETE FROM howdi_org.howdi_org_bundle_capabilities WHERE capability LIKE 'hot.%';
DELETE FROM howdi_org.howdi_org_capabilities WHERE code LIKE 'hot.%';
DELETE FROM howdi_org.howdi_org_role_bundles WHERE tenant_kind = 'store' AND code IN ('front_desk','kitchen');
DROP TABLE IF EXISTS howdi_org.howdi_org_hot_bill_lines, howdi_org.howdi_org_hot_bills, howdi_org.howdi_org_hot_order_lines, howdi_org.howdi_org_hot_orders,
  howdi_org.howdi_org_hot_table_bookings, howdi_org.howdi_org_hot_tables, howdi_org.howdi_org_hot_menu_items, howdi_org.howdi_org_hot_reservations,
  howdi_org.howdi_org_hot_rooms, howdi_org.howdi_org_hot_room_types, howdi_org.howdi_org_hot_settings;
