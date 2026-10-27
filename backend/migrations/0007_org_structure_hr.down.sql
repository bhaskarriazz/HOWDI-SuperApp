-- 0007_org_structure_hr (down): removes the branch, department, employee, leave and attendance tables and their capabilities. _preview databases only.
DELETE FROM howdi_org.howdi_org_bundle_capabilities WHERE capability IN ('structure.view', 'structure.manage', 'hr.view', 'hr.manage', 'self.work');
DELETE FROM howdi_org.howdi_org_capabilities WHERE code IN ('structure.view', 'structure.manage', 'hr.view', 'hr.manage', 'self.work');
DROP TABLE IF EXISTS howdi_org.howdi_org_attendance_punches;
DROP TABLE IF EXISTS howdi_org.howdi_org_leave_requests;
DROP TABLE IF EXISTS howdi_org.howdi_org_employees;
DROP TABLE IF EXISTS howdi_org.howdi_org_departments;
DROP TABLE IF EXISTS howdi_org.howdi_org_branches;
