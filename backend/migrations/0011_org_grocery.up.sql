-- 0011_org_grocery (up): grocery layer ON TOP OF Store Operations — it reuses items and the stock ledger (0008) and CRM customers (0010), and adds
-- categories, produce details, per-branch ordering switches, delivery/pickup slots, repeat baskets and orders with a picking/packing/handover state machine.
-- Orders start switched OFF per branch. Stock only leaves (via the ledger) when an order is packed. No payment is collected and no courier is dispatched.
CREATE TABLE howdi_org.howdi_org_gro_categories (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  code VARCHAR(16) NOT NULL CHECK (code ~ '^[A-Z0-9_-]{1,16}$'), name VARCHAR(60) NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 60), UNIQUE (tenant_id, code));
CREATE TABLE howdi_org.howdi_org_gro_item_details (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), item_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_items (id),
  category_id BIGINT REFERENCES howdi_org.howdi_org_gro_categories (id), sell_by VARCHAR(6) NOT NULL DEFAULT 'unit' CHECK (sell_by IN ('unit','weight')),
  weight_step_g INTEGER NOT NULL DEFAULT 100 CHECK (weight_step_g BETWEEN 1 AND 10000), origin VARCHAR(60), shelf_life_days INTEGER CHECK (shelf_life_days BETWEEN 0 AND 3650),
  organic BOOLEAN NOT NULL DEFAULT FALSE, substitutable BOOLEAN NOT NULL DEFAULT TRUE, UNIQUE (tenant_id, item_id));
CREATE TABLE howdi_org.howdi_org_gro_branch_settings (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), branch_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_branches (id),
  accepts_orders BOOLEAN NOT NULL DEFAULT FALSE, delivery BOOLEAN NOT NULL DEFAULT FALSE, pickup BOOLEAN NOT NULL DEFAULT FALSE, UNIQUE (tenant_id, branch_id));
CREATE TABLE howdi_org.howdi_org_gro_slots (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), branch_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_branches (id),
  day DATE NOT NULL, starts_at TIME NOT NULL, ends_at TIME NOT NULL CHECK (ends_at > starts_at), mode VARCHAR(8) NOT NULL CHECK (mode IN ('delivery','pickup')),
  capacity INTEGER NOT NULL CHECK (capacity BETWEEN 1 AND 1000), status VARCHAR(6) NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')), UNIQUE (tenant_id, branch_id, day, starts_at, mode));
CREATE TABLE howdi_org.howdi_org_gro_baskets (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), customer_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_crm_customers (id),
  name VARCHAR(60) NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 60), UNIQUE (tenant_id, customer_id, name));
CREATE TABLE howdi_org.howdi_org_gro_basket_lines (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), basket_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_gro_baskets (id),
  item_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_items (id), qty INTEGER NOT NULL CHECK (qty BETWEEN 1 AND 100000), UNIQUE (basket_id, item_id));
CREATE TABLE howdi_org.howdi_org_gro_orders (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), code VARCHAR(16),
  branch_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_branches (id), customer_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_crm_customers (id),
  slot_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_gro_slots (id), mode VARCHAR(8) NOT NULL CHECK (mode IN ('delivery','pickup')),
  status VARCHAR(16) NOT NULL DEFAULT 'placed' CHECK (status IN ('placed','picking','packed','ready','out_for_delivery','delivered','collected','cancelled')),
  substitution VARCHAR(5) NOT NULL DEFAULT 'none' CHECK (substitution IN ('allow','none','call')), note VARCHAR(200) NOT NULL DEFAULT '',
  picker_user_id BIGINT, created_by_user_id BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (tenant_id, code));
CREATE INDEX howdi_org_gro_orders_slot ON howdi_org.howdi_org_gro_orders (tenant_id, slot_id);
CREATE TABLE howdi_org.howdi_org_gro_order_lines (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), order_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_gro_orders (id),
  item_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_items (id), qty INTEGER NOT NULL CHECK (qty BETWEEN 1 AND 1000000), price_paise INTEGER NOT NULL CHECK (price_paise >= 0),
  picked_qty INTEGER CHECK (picked_qty >= 0), line_status VARCHAR(11) NOT NULL DEFAULT 'pending' CHECK (line_status IN ('pending','picked','short','substituted')),
  substitute_item_id BIGINT REFERENCES howdi_org.howdi_org_items (id));

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['howdi_org_gro_categories','howdi_org_gro_item_details','howdi_org_gro_branch_settings','howdi_org_gro_slots','howdi_org_gro_baskets','howdi_org_gro_basket_lines','howdi_org_gro_orders','howdi_org_gro_order_lines'] LOOP
    EXECUTE format('ALTER TABLE howdi_org.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE howdi_org.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR SELECT USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_select', t);
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR INSERT WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_insert', t);
    EXECUTE format('GRANT SELECT, INSERT ON howdi_org.%I TO howdi_app', t);
    EXECUTE format('GRANT USAGE ON SEQUENCE howdi_org.%I TO howdi_app', t || '_id_seq');
  END LOOP;
  FOREACH t IN ARRAY ARRAY['howdi_org_gro_item_details','howdi_org_gro_branch_settings','howdi_org_gro_slots','howdi_org_gro_baskets','howdi_org_gro_basket_lines','howdi_org_gro_orders','howdi_org_gro_order_lines'] LOOP
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR UPDATE USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())
      WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_update', t);
    EXECUTE format('GRANT UPDATE ON howdi_org.%I TO howdi_app', t);
  END LOOP;
  EXECUTE $f$CREATE POLICY howdi_org_gro_basket_lines_delete ON howdi_org.howdi_org_gro_basket_lines FOR DELETE USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$;
  GRANT DELETE ON howdi_org.howdi_org_gro_basket_lines TO howdi_app;
END $$;

INSERT INTO howdi_org.howdi_org_capabilities (code, description) VALUES
  ('gro.view',    'See grocery settings, categories, slots, baskets and orders'),
  ('gro.manage',  'Switch ordering on or off per branch, manage categories, produce details, slots and baskets'),
  ('gro.order',   'Place and cancel grocery orders on behalf of a customer'),
  ('gro.pick',    'Pick and pack grocery orders'),
  ('gro.deliver', 'Hand packed orders over for delivery or pickup');
INSERT INTO howdi_org.howdi_org_bundle_capabilities (bundle_id, capability)
SELECT b.id, m.cap FROM howdi_org.howdi_org_role_bundles b
JOIN (VALUES ('owner','gro.view'),('owner','gro.manage'),('owner','gro.order'),('owner','gro.pick'),('owner','gro.deliver'),
             ('manager','gro.view'),('manager','gro.manage'),('manager','gro.order'),('manager','gro.pick'),('manager','gro.deliver'),
             ('catalog','gro.view'),('catalog','gro.manage'),('packing','gro.view'),('packing','gro.pick'),('delivery','gro.view'),('delivery','gro.deliver')) AS m(bundle, cap) ON m.bundle = b.code
WHERE b.tenant_kind IN ('store','startup','college','other') ON CONFLICT DO NOTHING;
