-- 0011_org_grocery (down): _preview databases only.
DELETE FROM howdi_org.howdi_org_bundle_capabilities WHERE capability LIKE 'gro.%';
DELETE FROM howdi_org.howdi_org_capabilities WHERE code LIKE 'gro.%';
DROP TABLE IF EXISTS howdi_org.howdi_org_gro_order_lines, howdi_org.howdi_org_gro_orders, howdi_org.howdi_org_gro_basket_lines, howdi_org.howdi_org_gro_baskets,
  howdi_org.howdi_org_gro_slots, howdi_org.howdi_org_gro_branch_settings, howdi_org.howdi_org_gro_item_details, howdi_org.howdi_org_gro_categories;
