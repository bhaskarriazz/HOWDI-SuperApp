-- 0014_org_website (down): _preview databases only.
DELETE FROM howdi_org.howdi_org_bundle_capabilities WHERE capability LIKE 'web.%';
DELETE FROM howdi_org.howdi_org_capabilities WHERE code LIKE 'web.%';
DROP TABLE IF EXISTS howdi_org.howdi_org_web_versions, howdi_org.howdi_org_web_sections, howdi_org.howdi_org_web_pages, howdi_org.howdi_org_web_sites;
