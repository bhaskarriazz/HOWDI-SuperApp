-- 0009_org_pos (up): POS foundation records inside `howdi_org` — counters, cashier assignments, shifts, bills (draft/held/finalised/voided), bill lines,
-- discount approvals, returns and cash counts. Records only: no payment is collected, no refund is issued, nothing settles. Tender is a label.
CREATE TABLE howdi_org.howdi_org_pos_counters (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  branch_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_branches (id),
  code VARCHAR(16) NOT NULL CHECK (code ~ '^[A-Z0-9_-]{1,16}$'), name VARCHAR(60) NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  status VARCHAR(8) NOT NULL DEFAULT 'active' CHECK (status IN ('active','closed')), UNIQUE (tenant_id, code));
CREATE TABLE howdi_org.howdi_org_pos_assignments (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  counter_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_pos_counters (id), user_id BIGINT NOT NULL CHECK (user_id > 0),
  active BOOLEAN NOT NULL DEFAULT TRUE, UNIQUE (tenant_id, counter_id, user_id));
CREATE TABLE howdi_org.howdi_org_pos_shifts (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  counter_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_pos_counters (id), user_id BIGINT NOT NULL CHECK (user_id > 0),
  opening_float_paise INTEGER NOT NULL CHECK (opening_float_paise BETWEEN 0 AND 100000000),
  opened_at TIMESTAMPTZ NOT NULL DEFAULT now(), closed_at TIMESTAMPTZ,
  status VARCHAR(6) NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  counted_cash_paise INTEGER CHECK (counted_cash_paise BETWEEN 0 AND 1000000000), expected_cash_paise INTEGER, count_note VARCHAR(200));
CREATE UNIQUE INDEX howdi_org_pos_shift_one_per_counter ON howdi_org.howdi_org_pos_shifts (tenant_id, counter_id) WHERE status = 'open';
CREATE UNIQUE INDEX howdi_org_pos_shift_one_per_user ON howdi_org.howdi_org_pos_shifts (tenant_id, user_id) WHERE status = 'open';
CREATE TABLE howdi_org.howdi_org_pos_bills (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  shift_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_pos_shifts (id), branch_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_branches (id),
  number VARCHAR(24), status VARCHAR(10) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','held','finalised','voided')),
  discount_paise INTEGER NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
  discount_status VARCHAR(8) NOT NULL DEFAULT 'none' CHECK (discount_status IN ('none','pending','approved','rejected')),
  discount_reason VARCHAR(120), discount_decided_by BIGINT,
  total_paise INTEGER, tender VARCHAR(8) CHECK (tender IN ('cash','upi','card')), receipt_no VARCHAR(24),
  voided_by BIGINT, void_reason VARCHAR(200), created_at TIMESTAMPTZ NOT NULL DEFAULT now(), finalised_at TIMESTAMPTZ);
CREATE TABLE howdi_org.howdi_org_pos_bill_lines (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  bill_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_pos_bills (id), item_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_items (id),
  qty INTEGER NOT NULL CHECK (qty BETWEEN 1 AND 100000), price_paise INTEGER NOT NULL CHECK (price_paise >= 0));
CREATE TABLE howdi_org.howdi_org_pos_returns (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  bill_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_pos_bills (id), item_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_items (id),
  qty INTEGER NOT NULL CHECK (qty BETWEEN 1 AND 100000), reason VARCHAR(200) NOT NULL, approved_by BIGINT NOT NULL,
  refund_status VARCHAR(10) NOT NULL DEFAULT 'not_issued' CHECK (refund_status = 'not_issued'), created_at TIMESTAMPTZ NOT NULL DEFAULT now());

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['howdi_org_pos_counters','howdi_org_pos_assignments','howdi_org_pos_shifts','howdi_org_pos_bills','howdi_org_pos_bill_lines','howdi_org_pos_returns'] LOOP
    EXECUTE format('ALTER TABLE howdi_org.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE howdi_org.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR SELECT USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_select', t);
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR INSERT WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_insert', t);
    EXECUTE format('GRANT SELECT, INSERT ON howdi_org.%I TO howdi_app', t);
    EXECUTE format('GRANT USAGE ON SEQUENCE howdi_org.%I TO howdi_app', t || '_id_seq');
  END LOOP;
  FOREACH t IN ARRAY ARRAY['howdi_org_pos_counters','howdi_org_pos_assignments','howdi_org_pos_shifts','howdi_org_pos_bills','howdi_org_pos_bill_lines'] LOOP
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR UPDATE USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())
      WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_update', t);
    EXECUTE format('GRANT UPDATE ON howdi_org.%I TO howdi_app', t);
  END LOOP;
  EXECUTE $f$CREATE POLICY howdi_org_pos_bill_lines_delete ON howdi_org.howdi_org_pos_bill_lines FOR DELETE USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$;
  GRANT DELETE ON howdi_org.howdi_org_pos_bill_lines TO howdi_app;
END $$;

INSERT INTO howdi_org.howdi_org_capabilities (code, description) VALUES
  ('pos.view',    'See POS counters, shifts, bills and receipts'),
  ('pos.sell',    'Open a shift on an assigned counter and make, hold and finalise bills'),
  ('pos.manage',  'Create counters and assign cashiers'),
  ('pos.approve', 'Approve discounts, voids and returns');
INSERT INTO howdi_org.howdi_org_bundle_capabilities (bundle_id, capability)
SELECT b.id, m.cap FROM howdi_org.howdi_org_role_bundles b
JOIN (VALUES ('owner','pos.view'),('owner','pos.sell'),('owner','pos.manage'),('owner','pos.approve'),
             ('manager','pos.view'),('manager','pos.sell'),('manager','pos.manage'),('manager','pos.approve')) AS m(bundle, cap) ON m.bundle = b.code
WHERE b.tenant_kind IN ('store','startup','college','other') ON CONFLICT DO NOTHING;
