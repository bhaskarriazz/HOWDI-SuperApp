-- 0009_org_pos (down): removes POS records. _preview databases only.
DELETE FROM howdi_org.howdi_org_bundle_capabilities WHERE capability IN ('pos.view','pos.sell','pos.manage','pos.approve');
DELETE FROM howdi_org.howdi_org_capabilities WHERE code IN ('pos.view','pos.sell','pos.manage','pos.approve');
DROP TABLE IF EXISTS howdi_org.howdi_org_pos_returns, howdi_org.howdi_org_pos_bill_lines, howdi_org.howdi_org_pos_bills, howdi_org.howdi_org_pos_shifts,
  howdi_org.howdi_org_pos_assignments, howdi_org.howdi_org_pos_counters;
