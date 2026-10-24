-- 0031_org_contexts_invitations (down)
DROP POLICY tenants_select_invitee ON howdi_org.howdi_org_tenants;
DROP TABLE howdi_org.howdi_org_import_rows;
DROP TABLE howdi_org.howdi_org_import_jobs;
DROP INDEX howdi_org.howdi_org_employees_code;
ALTER TABLE howdi_org.howdi_org_employees DROP COLUMN ended_on, DROP COLUMN work_type, DROP COLUMN manager_user_id, DROP COLUMN designation, DROP COLUMN employee_code;
DROP TABLE howdi_org.howdi_org_invitations;
DROP TABLE howdi_org.howdi_org_active_contexts;
