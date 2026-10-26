-- 0029_org_verification (down)
DROP TRIGGER IF EXISTS tenants_guard_applicant_update ON howdi_org.howdi_org_tenants;
DROP FUNCTION IF EXISTS howdi_org.guard_tenant_applicant_update();
DROP POLICY IF EXISTS tenants_update_resubmit ON howdi_org.howdi_org_tenants;
DROP TABLE IF EXISTS howdi_org.howdi_org_reviews;
DROP TABLE IF EXISTS howdi_org.howdi_org_authority_evidence;
DROP POLICY IF EXISTS reps_update_self ON howdi_org.howdi_org_tenant_representatives;
ALTER TABLE howdi_org.howdi_org_tenant_representatives DROP COLUMN IF EXISTS contact_channel;
ALTER TABLE howdi_org.howdi_org_tenant_representatives DROP COLUMN IF EXISTS contact_verified_at;
DROP TABLE IF EXISTS howdi_org.howdi_org_application_details;
