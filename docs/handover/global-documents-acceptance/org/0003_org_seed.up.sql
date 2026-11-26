-- 0003_org_seed (up): Slice 0 capabilities and the default store role bundles.
-- Reference data only — no organisation, person or customer data.

INSERT INTO howdi_org.howdi_org_capabilities (code, description) VALUES
  ('members.view',   'See the members of this organisation and their roles'),
  ('members.manage', 'Invite, change the role of, suspend or end memberships in this organisation'),
  ('audit.view',     'Read this organisation''s audit trail');

INSERT INTO howdi_org.howdi_org_role_bundles (tenant_kind, code, label) VALUES
  ('store', 'owner',    'Owner'),
  ('store', 'manager',  'Manager'),
  ('store', 'catalog',  'Catalog'),
  ('store', 'packing',  'Packing'),
  ('store', 'delivery', 'Delivery');

INSERT INTO howdi_org.howdi_org_bundle_capabilities (bundle_id, capability)
SELECT b.id, c.code
FROM howdi_org.howdi_org_role_bundles b
JOIN (VALUES
  ('owner', 'members.view'), ('owner', 'members.manage'), ('owner', 'audit.view'),
  ('manager', 'members.view')
) AS m (bundle, code) ON m.bundle = b.code
JOIN howdi_org.howdi_org_capabilities c ON c.code = m.code
WHERE b.tenant_kind = 'store';
