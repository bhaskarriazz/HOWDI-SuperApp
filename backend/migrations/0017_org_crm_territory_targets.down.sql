-- 0017 (down): _preview databases only.
ALTER TABLE howdi_org.howdi_org_crm_leads DROP COLUMN IF EXISTS territory_id;
DROP TABLE IF EXISTS howdi_org.howdi_org_crm_targets, howdi_org.howdi_org_crm_territory_sellers, howdi_org.howdi_org_crm_territories;
