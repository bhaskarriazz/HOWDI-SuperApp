-- 0013_org_pharmacy (up): NON-DISPENSING pharmacy foundation. Per-branch switch and a non-sensitive product catalogue layered on Store Operations items; stock and expiry
-- come from the existing ledger. There is deliberately NO table for prescriptions, patients, medical records, dispensing, regulated sales, carts or payments.
CREATE TABLE howdi_org.howdi_org_pharm_settings (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), branch_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_branches (id),
  enabled BOOLEAN NOT NULL DEFAULT FALSE, UNIQUE (tenant_id, branch_id));
CREATE TABLE howdi_org.howdi_org_pharm_products (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), item_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_items (id),
  form VARCHAR(20) NOT NULL DEFAULT 'tablet' CHECK (form IN ('tablet','capsule','syrup','injection','ointment','drops','device','other')), strength VARCHAR(40), manufacturer VARCHAR(80),
  requires_prescription BOOLEAN NOT NULL DEFAULT FALSE, storage VARCHAR(8) NOT NULL DEFAULT 'room' CHECK (storage IN ('room','cold')), UNIQUE (tenant_id, item_id));
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['howdi_org_pharm_settings','howdi_org_pharm_products'] LOOP
    EXECUTE format('ALTER TABLE howdi_org.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE howdi_org.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR SELECT USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_select', t);
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR INSERT WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_insert', t);
    EXECUTE format('GRANT SELECT, INSERT ON howdi_org.%I TO howdi_app', t);
    EXECUTE format('GRANT USAGE ON SEQUENCE howdi_org.%I TO howdi_app', t || '_id_seq');
  END LOOP;
  FOREACH t IN ARRAY ARRAY['howdi_org_pharm_settings','howdi_org_pharm_products'] LOOP
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR UPDATE USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())
      WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_update', t);
    EXECUTE format('GRANT UPDATE ON howdi_org.%I TO howdi_app', t);
  END LOOP;

END $$;
INSERT INTO howdi_org.howdi_org_capabilities (code, description) VALUES
  ('pharm.view',   'See the pharmacy catalogue, stock and expiry'),
  ('pharm.manage', 'Switch pharmacy on per branch and maintain the product catalogue');
INSERT INTO howdi_org.howdi_org_bundle_capabilities (bundle_id, capability)
SELECT b.id, m.cap FROM howdi_org.howdi_org_role_bundles b
JOIN (VALUES ('owner','pharm.view'),('owner','pharm.manage'),('manager','pharm.view'),('manager','pharm.manage'),('catalog','pharm.view'),('packing','pharm.view')) AS m(bundle, cap) ON m.bundle = b.code
WHERE b.tenant_kind IN ('store','startup','college','other') ON CONFLICT DO NOTHING;
