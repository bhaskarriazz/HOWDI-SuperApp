-- 0013_org_pharmacy (down): _preview databases only.
DELETE FROM howdi_org.howdi_org_bundle_capabilities WHERE capability LIKE 'pharm.%';
DELETE FROM howdi_org.howdi_org_capabilities WHERE code LIKE 'pharm.%';
DROP TABLE IF EXISTS howdi_org.howdi_org_pharm_products, howdi_org.howdi_org_pharm_settings;
