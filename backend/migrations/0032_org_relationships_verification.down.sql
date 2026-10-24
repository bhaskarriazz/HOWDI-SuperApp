-- 0032_org_relationships_verification (down)
DROP POLICY IF EXISTS howdi_org_branches_admin_update ON howdi_org.howdi_org_branches;
DROP POLICY IF EXISTS howdi_org_branches_admin_select ON howdi_org.howdi_org_branches;
DROP TABLE howdi_org.howdi_org_member_verifications;
DROP TABLE howdi_org.howdi_org_public_profiles;
DROP TABLE howdi_org.howdi_org_branch_licences;
DROP TABLE howdi_org.howdi_guardian_relationships;
