-- 0026 (up): operational workflows — organisation settings, service catalogue and operating hours; employee expense claims (RECORDS ONLY, no reimbursement);
-- purchase orders with goods-received matching (stock enters through the existing ledger); batch-aware POS lines; grocery return requests with staff review;
-- hotel housekeeping tasks and room-service orders. Same rules as before: tenant RLS, append-friendly, no payment/refund/settlement is created anywhere.
CREATE TABLE howdi_org.howdi_org_settings (
  tenant_id BIGINT PRIMARY KEY REFERENCES howdi_org.howdi_org_tenants (id), about VARCHAR(500) NOT NULL DEFAULT '', city VARCHAR(60) NOT NULL DEFAULT '', notice VARCHAR(200) NOT NULL DEFAULT '',
  updated_by_user_id BIGINT NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE howdi_org.howdi_org_services (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), public_code VARCHAR(10) NOT NULL UNIQUE CHECK (public_code ~ '^SVC-[A-Z2-7]{6}$'),
  name VARCHAR(80) NOT NULL, description VARCHAR(400) NOT NULL DEFAULT '', duration_minutes INTEGER CHECK (duration_minutes IS NULL OR duration_minutes BETWEEN 5 AND 1440),
  list_price_paise INTEGER CHECK (list_price_paise IS NULL OR list_price_paise BETWEEN 0 AND 100000000), branch_id BIGINT REFERENCES howdi_org.howdi_org_branches (id),
  status VARCHAR(8) NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')), created_by_user_id BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE howdi_org.howdi_org_branch_hours (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), branch_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_branches (id),
  weekday SMALLINT NOT NULL CHECK (weekday BETWEEN 0 AND 6), opens TIME, closes TIME, CHECK ((opens IS NULL) = (closes IS NULL)), CHECK (opens IS NULL OR closes > opens), UNIQUE (tenant_id, branch_id, weekday));
CREATE TABLE howdi_org.howdi_org_expense_claims (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), public_code VARCHAR(10) NOT NULL UNIQUE CHECK (public_code ~ '^EXP-[A-Z2-7]{6}$'),
  user_id BIGINT NOT NULL CHECK (user_id > 0), category VARCHAR(10) NOT NULL CHECK (category IN ('travel','meals','supplies','software','training','other')), description VARCHAR(300) NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise BETWEEN 1 AND 100000000), incurred_on DATE NOT NULL, receipt_ref VARCHAR(80) NOT NULL DEFAULT '',
  status VARCHAR(9) NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','approved','rejected','withdrawn')), decided_by_user_id BIGINT, decision_note VARCHAR(200), decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX howdi_org_exp_user ON howdi_org.howdi_org_expense_claims (tenant_id, user_id, id DESC);
CREATE TABLE howdi_org.howdi_org_purchase_orders (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), public_code VARCHAR(10) NOT NULL UNIQUE CHECK (public_code ~ '^PO-[A-Z2-7]{6}$'),
  supplier_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_suppliers (id), branch_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_branches (id), note VARCHAR(200) NOT NULL DEFAULT '',
  status VARCHAR(10) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','ordered','partial','received','cancelled')), created_by_user_id BIGINT NOT NULL, ordered_by_user_id BIGINT, ordered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE howdi_org.howdi_org_purchase_order_lines (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), po_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_purchase_orders (id),
  item_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_items (id), qty_ordered INTEGER NOT NULL CHECK (qty_ordered BETWEEN 1 AND 1000000), UNIQUE (po_id, item_id));
CREATE TABLE howdi_org.howdi_org_goods_receipts (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), po_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_purchase_orders (id),
  line_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_purchase_order_lines (id), qty_received INTEGER NOT NULL CHECK (qty_received BETWEEN 1 AND 1000000), batch_code VARCHAR(24), expiry_on DATE,
  note VARCHAR(200) NOT NULL DEFAULT '', received_by_user_id BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
ALTER TABLE howdi_org.howdi_org_pos_bill_lines ADD COLUMN batch_code VARCHAR(24), ADD COLUMN expiry_on DATE;
CREATE TABLE howdi_org.howdi_org_gro_returns (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), code VARCHAR(16), order_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_gro_orders (id),
  requested_by_user_id BIGINT NOT NULL, reason VARCHAR(10) NOT NULL CHECK (reason IN ('damaged','wrong_item','quality','missing','other')), note VARCHAR(300) NOT NULL DEFAULT '',
  status VARCHAR(10) NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','approved','rejected','received','cancelled')), reviewed_by_user_id BIGINT, review_note VARCHAR(200), reviewed_at TIMESTAMPTZ,
  received_by_user_id BIGINT, received_at TIMESTAMPTZ, restocked_by_user_id BIGINT, restocked_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (tenant_id, code));
CREATE TABLE howdi_org.howdi_org_gro_return_lines (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), return_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_gro_returns (id),
  order_line_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_gro_order_lines (id), qty_requested INTEGER NOT NULL CHECK (qty_requested BETWEEN 1 AND 1000000),
  qty_received INTEGER CHECK (qty_received >= 0), resellable BOOLEAN, UNIQUE (return_id, order_line_id));
ALTER TABLE howdi_org.howdi_org_hot_orders ALTER COLUMN kind TYPE VARCHAR(12);
ALTER TABLE howdi_org.howdi_org_hot_orders ADD COLUMN reservation_id BIGINT REFERENCES howdi_org.howdi_org_hot_reservations (id);
DO $$ DECLARE c record; BEGIN
  FOR c IN SELECT conname FROM pg_constraint WHERE conrelid = 'howdi_org.howdi_org_hot_orders'::regclass AND contype = 'c' AND (pg_get_constraintdef(oid) LIKE '%dine_in%') LOOP
    EXECUTE format('ALTER TABLE howdi_org.howdi_org_hot_orders DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;
ALTER TABLE howdi_org.howdi_org_hot_orders ADD CONSTRAINT howdi_org_hot_orders_kind_chk CHECK (kind IN ('dine_in','takeaway','room_service'));
ALTER TABLE howdi_org.howdi_org_hot_orders ADD CONSTRAINT howdi_org_hot_orders_shape_chk CHECK (
  (kind = 'dine_in' AND table_id IS NOT NULL AND reservation_id IS NULL) OR (kind = 'takeaway' AND table_id IS NULL AND reservation_id IS NULL AND (pickup_name IS NOT NULL OR customer_id IS NOT NULL))
  OR (kind = 'room_service' AND table_id IS NULL AND reservation_id IS NOT NULL));
CREATE TABLE howdi_org.howdi_org_hot_housekeeping (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), code VARCHAR(16), branch_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_branches (id),
  room_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_hot_rooms (id), kind VARCHAR(11) NOT NULL CHECK (kind IN ('clean','turndown','inspect','maintenance')),
  priority VARCHAR(6) NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal','urgent')), status VARCHAR(11) NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','done','cancelled')),
  note VARCHAR(200) NOT NULL DEFAULT '', assigned_user_id BIGINT, reservation_id BIGINT REFERENCES howdi_org.howdi_org_hot_reservations (id), created_by_user_id BIGINT NOT NULL, auto BOOLEAN NOT NULL DEFAULT FALSE,
  done_by_user_id BIGINT, done_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (tenant_id, code));
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['settings','services','branch_hours','expense_claims','purchase_orders','purchase_order_lines','goods_receipts','gro_returns','gro_return_lines','hot_housekeeping'] LOOP
    EXECUTE format('ALTER TABLE howdi_org.%I ENABLE ROW LEVEL SECURITY', 'howdi_org_' || t);
    EXECUTE format('ALTER TABLE howdi_org.%I FORCE ROW LEVEL SECURITY', 'howdi_org_' || t);
    EXECUTE format('CREATE POLICY %I ON howdi_org.%I FOR ALL USING (howdi_org.ctx_scope() = ''tenant'' AND tenant_id = howdi_org.ctx_tenant()) WITH CHECK (howdi_org.ctx_scope() = ''tenant'' AND tenant_id = howdi_org.ctx_tenant())', t || '_tenant', 'howdi_org_' || t);
    EXECUTE format('GRANT SELECT, INSERT ON howdi_org.%I TO howdi_app', 'howdi_org_' || t);
    IF t <> 'settings' THEN EXECUTE format('GRANT USAGE ON SEQUENCE howdi_org.%I TO howdi_app', 'howdi_org_' || t || '_id_seq'); END IF;
  END LOOP;
END $$;
GRANT UPDATE (about, city, notice, updated_by_user_id, updated_at) ON howdi_org.howdi_org_settings TO howdi_app;
GRANT UPDATE (name, description, duration_minutes, list_price_paise, branch_id, status) ON howdi_org.howdi_org_services TO howdi_app;
GRANT UPDATE (opens, closes) ON howdi_org.howdi_org_branch_hours TO howdi_app;
GRANT UPDATE (status, decided_by_user_id, decision_note, decided_at) ON howdi_org.howdi_org_expense_claims TO howdi_app;
GRANT UPDATE (status, note, ordered_by_user_id, ordered_at) ON howdi_org.howdi_org_purchase_orders TO howdi_app;
GRANT UPDATE (qty_ordered) ON howdi_org.howdi_org_purchase_order_lines TO howdi_app;
GRANT DELETE ON howdi_org.howdi_org_purchase_order_lines TO howdi_app;
GRANT UPDATE (code, status, review_note, reviewed_by_user_id, reviewed_at, received_by_user_id, received_at, restocked_by_user_id, restocked_at) ON howdi_org.howdi_org_gro_returns TO howdi_app;
GRANT UPDATE (qty_received, resellable) ON howdi_org.howdi_org_gro_return_lines TO howdi_app;
GRANT UPDATE (code, status, assigned_user_id, priority, note, done_by_user_id, done_at) ON howdi_org.howdi_org_hot_housekeeping TO howdi_app;
CREATE POLICY howdi_org_po_lines_delete ON howdi_org.howdi_org_purchase_order_lines FOR DELETE USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant());
