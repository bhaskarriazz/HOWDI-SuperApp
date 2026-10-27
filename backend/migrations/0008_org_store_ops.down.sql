-- 0008_org_store_ops (down): removes items, suppliers, the stock ledger and reorder levels. _preview databases only.
DELETE FROM howdi_org.howdi_org_bundle_capabilities WHERE capability IN ('stock.view', 'stock.manage');
DELETE FROM howdi_org.howdi_org_capabilities WHERE code IN ('stock.view', 'stock.manage');
DROP TABLE IF EXISTS howdi_org.howdi_org_reorder_levels;
DROP TABLE IF EXISTS howdi_org.howdi_org_stock_movements;
DROP TABLE IF EXISTS howdi_org.howdi_org_suppliers;
DROP TABLE IF EXISTS howdi_org.howdi_org_items;
DROP FUNCTION IF EXISTS howdi_org.org_append_only();
