-- 0010_org_crm (down): _preview databases only.
DELETE FROM howdi_org.howdi_org_bundle_capabilities WHERE capability IN ('crm.view','crm.sell','crm.manage');
DELETE FROM howdi_org.howdi_org_capabilities WHERE code IN ('crm.view','crm.sell','crm.manage');
DELETE FROM howdi_org.howdi_org_role_bundles WHERE tenant_kind = 'store' AND code = 'sales';
DROP TABLE IF EXISTS howdi_org.howdi_org_crm_orders, howdi_org.howdi_org_crm_quote_lines, howdi_org.howdi_org_crm_quotes, howdi_org.howdi_org_crm_followups,
  howdi_org.howdi_org_crm_activities, howdi_org.howdi_org_crm_leads, howdi_org.howdi_org_crm_customers;
