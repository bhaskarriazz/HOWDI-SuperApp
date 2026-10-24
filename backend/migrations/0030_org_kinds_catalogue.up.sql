-- 0030_org_kinds_catalogue (up): ONE organisation kernel for every organisation type (founder batch 24 Oct 2026, step C).
-- A reference catalogue of organisation kinds grouped into families, so a new type is a catalogue row, never a new tenant system.
-- Every kind in a family gets the family's default role bundles (copied from the family's template kind), so memberships,
-- role bundles, capabilities, branches and the review flow work unchanged for all of them.
-- Activation stays gated at runtime by HOWDI_ORG_ACTIVE_KINDS (store only by default): adding a kind here switches nothing on.

CREATE TABLE howdi_org.howdi_org_kinds (
  kind          VARCHAR(24) PRIMARY KEY CHECK (kind ~ '^[a-z][a-z_]{2,23}$'),
  family        VARCHAR(16) NOT NULL CHECK (family IN ('business', 'education', 'institute', 'nonprofit', 'health', 'mobility', 'other')),
  template_kind VARCHAR(24) NOT NULL,                -- the kind whose role bundles this kind copies (store | school | other)
  label         VARCHAR(60) NOT NULL,
  unit_label    VARCHAR(30) NOT NULL,                -- what a branch is called for this kind (Campus, Store, Showroom, Centre, ...)
  regulated     BOOLEAN NOT NULL DEFAULT FALSE,      -- needs licence / registration evidence and explicit verification before operating
  sort_order    INT NOT NULL DEFAULT 100
);
INSERT INTO howdi_org.howdi_org_kinds (kind, family, template_kind, label, unit_label, regulated, sort_order) VALUES
  ('store',              'business',  'store',  'Retail store',                 'Store',         FALSE, 10),
  ('online_seller',      'business',  'store',  'Online store',                 'Store',         FALSE, 11),
  ('startup',            'business',  'store',  'Startup',                      'Branch',        FALSE, 20),
  ('company',            'business',  'store',  'Company',                      'Branch',        FALSE, 21),
  ('enterprise',         'business',  'store',  'Brand / Enterprise',           'Branch',        FALSE, 22),
  ('brand',              'business',  'store',  'Brand',                        'Branch',        FALSE, 23),
  ('service_company',    'business',  'store',  'Service company',              'Branch',        FALSE, 24),
  ('vehicle_showroom',   'business',  'store',  'Vehicle showroom',             'Showroom',      FALSE, 30),
  ('event_org',          'business',  'store',  'Event organisation',           'Branch',        FALSE, 31),
  ('school',             'education', 'school', 'School',                       'Campus',        FALSE, 40),
  ('college',            'education', 'store',  'College',                      'Campus',        FALSE, 41),
  ('university',         'education', 'store',  'University',                   'Campus',        FALSE, 42),
  ('coaching_institute', 'institute', 'store',  'Coaching institute',           'Centre',        FALSE, 50),
  ('training_institute', 'institute', 'store',  'Training institute',           'Centre',        FALSE, 51),
  ('ngo',                'nonprofit', 'store',  'NGO',                          'Branch',        FALSE, 60),
  ('fpo',                'nonprofit', 'store',  'FPO / Farmer organisation',    'Branch',        FALSE, 61),
  ('pharmacy',           'health',    'store',  'Medical / Pharmacy',           'Pharmacy branch', TRUE, 70),
  ('ambulance_provider', 'mobility',  'store',  'Ambulance / emergency provider', 'Service area', TRUE, 80),
  ('other',              'other',     'store',  'Other organisation',           'Branch',        FALSE, 90);
GRANT SELECT ON howdi_org.howdi_org_kinds TO howdi_app;

-- Tenants and role bundles accept every catalogued kind. The CHECKs become foreign keys to the catalogue.
ALTER TABLE howdi_org.howdi_org_tenants DROP CONSTRAINT howdi_org_tenants_kind_check;
ALTER TABLE howdi_org.howdi_org_tenants ALTER COLUMN kind TYPE VARCHAR(24);
ALTER TABLE howdi_org.howdi_org_tenants ADD CONSTRAINT howdi_org_tenants_kind_fkey FOREIGN KEY (kind) REFERENCES howdi_org.howdi_org_kinds (kind);
ALTER TABLE howdi_org.howdi_org_role_bundles DROP CONSTRAINT howdi_org_role_bundles_tenant_kind_check;
ALTER TABLE howdi_org.howdi_org_role_bundles ALTER COLUMN tenant_kind TYPE VARCHAR(24);
ALTER TABLE howdi_org.howdi_org_role_bundles ADD CONSTRAINT howdi_org_role_bundles_tenant_kind_fkey FOREIGN KEY (tenant_kind) REFERENCES howdi_org.howdi_org_kinds (kind);

-- Default role bundles for every kind that has none: copied from the kind's template (store bundles, or the school set).
-- startup / college / other already had capabilities granted to bundles that did not exist (0007–0027); they get them now.
INSERT INTO howdi_org.howdi_org_role_bundles (tenant_kind, code, label)
SELECT k.kind, b.code, b.label
FROM howdi_org.howdi_org_kinds k
JOIN howdi_org.howdi_org_role_bundles b ON b.tenant_kind = k.template_kind
WHERE k.kind <> k.template_kind
ON CONFLICT (tenant_kind, code) DO NOTHING;
INSERT INTO howdi_org.howdi_org_bundle_capabilities (bundle_id, capability)
SELECT nb.id, bc.capability
FROM howdi_org.howdi_org_kinds k
JOIN howdi_org.howdi_org_role_bundles tb ON tb.tenant_kind = k.template_kind
JOIN howdi_org.howdi_org_bundle_capabilities bc ON bc.bundle_id = tb.id
JOIN howdi_org.howdi_org_role_bundles nb ON nb.tenant_kind = k.kind AND nb.code = tb.code
WHERE k.kind <> k.template_kind
ON CONFLICT DO NOTHING;
-- Shared bundles every kind needs for the people flows of this batch (employee / teacher / student / guardian / reviewer / auditor).
INSERT INTO howdi_org.howdi_org_role_bundles (tenant_kind, code, label)
SELECT k.kind, v.code, v.label FROM howdi_org.howdi_org_kinds k
CROSS JOIN (VALUES ('employee', 'Employee'), ('finance', 'Finance'), ('support', 'Support'), ('reviewer', 'Reviewer'), ('auditor', 'Auditor')) AS v (code, label)
ON CONFLICT (tenant_kind, code) DO NOTHING;
INSERT INTO howdi_org.howdi_org_role_bundles (tenant_kind, code, label)
SELECT k.kind, v.code, v.label FROM howdi_org.howdi_org_kinds k
CROSS JOIN (VALUES ('teacher', 'Teacher'), ('student', 'Student'), ('guardian', 'Guardian')) AS v (code, label)
WHERE k.family IN ('education', 'institute')
ON CONFLICT (tenant_kind, code) DO NOTHING;
INSERT INTO howdi_org.howdi_org_role_bundles (tenant_kind, code, label) VALUES
  ('pharmacy', 'pharmacist', 'Pharmacist'), ('ambulance_provider', 'driver', 'Verified driver'), ('ambulance_provider', 'medical_staff', 'Emergency medical staff'),
  ('vehicle_showroom', 'sales', 'Sales')
ON CONFLICT (tenant_kind, code) DO NOTHING;
INSERT INTO howdi_org.howdi_org_bundle_capabilities (bundle_id, capability)
SELECT b.id, m.cap FROM howdi_org.howdi_org_role_bundles b
JOIN (VALUES ('employee', 'self.work'), ('finance', 'members.view'), ('support', 'members.view'), ('reviewer', 'members.view'), ('reviewer', 'audit.view'),
             ('auditor', 'members.view'), ('auditor', 'audit.view'), ('teacher', 'self.work'), ('student', 'self.view'), ('guardian', 'child.view'),
             ('pharmacist', 'self.work'), ('driver', 'self.work'), ('medical_staff', 'self.work'), ('sales', 'self.work')) AS m (bundle, cap) ON m.bundle = b.code
JOIN howdi_org.howdi_org_capabilities c ON c.code = m.cap
ON CONFLICT DO NOTHING;

-- Branch / campus / store / showroom / centre / service area: one hierarchy, labelled per kind, with an optional parent for
-- sub-units (a department-style nesting of branches is NOT allowed: departments stay in howdi_org_departments).
ALTER TABLE howdi_org.howdi_org_branches ADD COLUMN unit_kind VARCHAR(16) NOT NULL DEFAULT 'branch'
  CHECK (unit_kind IN ('branch', 'campus', 'store', 'showroom', 'centre', 'service_area', 'pharmacy_branch', 'office'));
ALTER TABLE howdi_org.howdi_org_branches ADD COLUMN address_line VARCHAR(200);
ALTER TABLE howdi_org.howdi_org_branches ADD COLUMN city VARCHAR(80);
ALTER TABLE howdi_org.howdi_org_branches ADD COLUMN pincode CHAR(6) CHECK (pincode IS NULL OR pincode ~ '^[1-9][0-9]{5}$');
ALTER TABLE howdi_org.howdi_org_branches ADD COLUMN verification_status VARCHAR(16) NOT NULL DEFAULT 'not_required'
  CHECK (verification_status IN ('not_required', 'pending', 'verified', 'expired', 'suspended', 'revoked'));
GRANT UPDATE (unit_kind, address_line, city, pincode) ON howdi_org.howdi_org_branches TO howdi_app;
