-- 0015_org_hr_workflows (down): _preview databases only.
DELETE FROM howdi_org.howdi_org_bundle_capabilities WHERE capability IN ('hr.recruit','hr.roster','hr.docs','hr.review');
DELETE FROM howdi_org.howdi_org_capabilities WHERE code IN ('hr.recruit','hr.roster','hr.docs','hr.review');
DROP TABLE IF EXISTS howdi_org.howdi_org_hr_exits, howdi_org.howdi_org_hr_reviews, howdi_org.howdi_org_hr_documents, howdi_org.howdi_org_hr_policy_acks, howdi_org.howdi_org_hr_policies, howdi_org.howdi_org_hr_tasks, howdi_org.howdi_org_hr_shifts, howdi_org.howdi_org_hr_onboarding, howdi_org.howdi_org_hr_offers, howdi_org.howdi_org_hr_interviews, howdi_org.howdi_org_hr_candidates, howdi_org.howdi_org_hr_requisitions;
