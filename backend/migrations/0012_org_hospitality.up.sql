-- 0012_org_hospitality (up): hotel and restaurant operations on top of the organisation model. A PROPERTY is an existing branch (0007); a GUEST is an existing
-- CRM customer (0010) — no second identity record. Double-booking is prevented by locking the room / table row and checking overlaps in the same transaction.
-- Bills are RECORDS: no payment, refund or settlement is created and no external booking channel is connected.
CREATE TABLE howdi_org.howdi_org_hot_settings (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), branch_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_branches (id),
  hotel BOOLEAN NOT NULL DEFAULT FALSE, restaurant BOOLEAN NOT NULL DEFAULT FALSE, UNIQUE (tenant_id, branch_id));
CREATE TABLE howdi_org.howdi_org_hot_room_types (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), branch_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_branches (id),
  code VARCHAR(16) NOT NULL CHECK (code ~ '^[A-Z0-9_-]{1,16}$'), name VARCHAR(60) NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  capacity INTEGER NOT NULL CHECK (capacity BETWEEN 1 AND 20), rate_paise INTEGER NOT NULL CHECK (rate_paise BETWEEN 0 AND 100000000), UNIQUE (tenant_id, branch_id, code));
CREATE TABLE howdi_org.howdi_org_hot_rooms (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), branch_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_branches (id),
  room_type_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_hot_room_types (id), number VARCHAR(10) NOT NULL CHECK (number ~ '^[A-Z0-9-]{1,10}$'),
  status VARCHAR(14) NOT NULL DEFAULT 'active' CHECK (status IN ('active','out_of_service')), UNIQUE (tenant_id, branch_id, number));
CREATE TABLE howdi_org.howdi_org_hot_reservations (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), code VARCHAR(16),
  branch_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_branches (id), room_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_hot_rooms (id),
  customer_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_crm_customers (id), check_in DATE NOT NULL, check_out DATE NOT NULL, CHECK (check_out > check_in),
  guests INTEGER NOT NULL DEFAULT 1 CHECK (guests BETWEEN 1 AND 20), rate_paise INTEGER NOT NULL CHECK (rate_paise >= 0),
  status VARCHAR(11) NOT NULL DEFAULT 'booked' CHECK (status IN ('booked','checked_in','checked_out','cancelled','no_show')), note VARCHAR(200) NOT NULL DEFAULT '',
  checked_in_at TIMESTAMPTZ, checked_out_at TIMESTAMPTZ, created_by_user_id BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (tenant_id, code));
CREATE INDEX howdi_org_hot_res_room ON howdi_org.howdi_org_hot_reservations (tenant_id, room_id, check_in);
CREATE TABLE howdi_org.howdi_org_hot_menu_items (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), branch_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_branches (id),
  code VARCHAR(16) NOT NULL CHECK (code ~ '^[A-Z0-9_-]{1,16}$'), name VARCHAR(80) NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80), section VARCHAR(40) NOT NULL DEFAULT 'Main',
  price_paise INTEGER NOT NULL CHECK (price_paise BETWEEN 0 AND 100000000), available BOOLEAN NOT NULL DEFAULT TRUE, UNIQUE (tenant_id, branch_id, code));
CREATE TABLE howdi_org.howdi_org_hot_tables (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), branch_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_branches (id),
  code VARCHAR(10) NOT NULL CHECK (code ~ '^[A-Z0-9-]{1,10}$'), seats INTEGER NOT NULL CHECK (seats BETWEEN 1 AND 50), status VARCHAR(8) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')), UNIQUE (tenant_id, branch_id, code));
CREATE TABLE howdi_org.howdi_org_hot_table_bookings (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), code VARCHAR(16),
  branch_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_branches (id), table_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_hot_tables (id),
  customer_id BIGINT REFERENCES howdi_org.howdi_org_crm_customers (id), party INTEGER NOT NULL CHECK (party BETWEEN 1 AND 50),
  starts_at TIMESTAMPTZ NOT NULL, ends_at TIMESTAMPTZ NOT NULL, CHECK (ends_at > starts_at),
  status VARCHAR(9) NOT NULL DEFAULT 'booked' CHECK (status IN ('booked','seated','completed','cancelled','no_show')), created_by_user_id BIGINT NOT NULL, UNIQUE (tenant_id, code));
CREATE INDEX howdi_org_hot_tb_table ON howdi_org.howdi_org_hot_table_bookings (tenant_id, table_id, starts_at);
CREATE TABLE howdi_org.howdi_org_hot_orders (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), code VARCHAR(16),
  branch_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_branches (id), kind VARCHAR(8) NOT NULL CHECK (kind IN ('dine_in','takeaway')),
  table_id BIGINT REFERENCES howdi_org.howdi_org_hot_tables (id), customer_id BIGINT REFERENCES howdi_org.howdi_org_crm_customers (id), pickup_name VARCHAR(60),
  status VARCHAR(10) NOT NULL DEFAULT 'placed' CHECK (status IN ('placed','preparing','ready','served','collected','cancelled')), note VARCHAR(200) NOT NULL DEFAULT '',
  created_by_user_id BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (tenant_id, code),
  CHECK ((kind = 'dine_in' AND table_id IS NOT NULL) OR (kind = 'takeaway' AND table_id IS NULL AND (pickup_name IS NOT NULL OR customer_id IS NOT NULL))));
CREATE TABLE howdi_org.howdi_org_hot_order_lines (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), order_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_hot_orders (id),
  menu_item_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_hot_menu_items (id), qty INTEGER NOT NULL CHECK (qty BETWEEN 1 AND 100), price_paise INTEGER NOT NULL CHECK (price_paise >= 0), note VARCHAR(80) NOT NULL DEFAULT '');
CREATE TABLE howdi_org.howdi_org_hot_bills (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), code VARCHAR(16),
  reservation_id BIGINT REFERENCES howdi_org.howdi_org_hot_reservations (id), order_id BIGINT REFERENCES howdi_org.howdi_org_hot_orders (id),
  status VARCHAR(9) NOT NULL DEFAULT 'open' CHECK (status IN ('open','final','void')), void_reason VARCHAR(200), created_by_user_id BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, code), CHECK ((reservation_id IS NULL) <> (order_id IS NULL)));
CREATE UNIQUE INDEX howdi_org_hot_bill_res ON howdi_org.howdi_org_hot_bills (reservation_id) WHERE reservation_id IS NOT NULL AND status <> 'void';
CREATE UNIQUE INDEX howdi_org_hot_bill_ord ON howdi_org.howdi_org_hot_bills (order_id) WHERE order_id IS NOT NULL AND status <> 'void';
CREATE TABLE howdi_org.howdi_org_hot_bill_lines (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), bill_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_hot_bills (id),
  description VARCHAR(100) NOT NULL, qty INTEGER NOT NULL CHECK (qty BETWEEN 1 AND 10000), unit_paise INTEGER NOT NULL CHECK (unit_paise >= 0));

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['hot_settings','hot_room_types','hot_rooms','hot_reservations','hot_menu_items','hot_tables','hot_table_bookings','hot_orders','hot_order_lines','hot_bills','hot_bill_lines'] LOOP
    t := 'howdi_org_' || t;
    EXECUTE format('ALTER TABLE howdi_org.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE howdi_org.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR SELECT USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_select', t);
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR INSERT WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_insert', t);
    EXECUTE format('GRANT SELECT, INSERT ON howdi_org.%I TO howdi_app', t);
    EXECUTE format('GRANT USAGE ON SEQUENCE howdi_org.%I TO howdi_app', t || '_id_seq');
  END LOOP;
  FOREACH t IN ARRAY ARRAY['hot_settings','hot_room_types','hot_rooms','hot_reservations','hot_menu_items','hot_tables','hot_table_bookings','hot_orders','hot_bills'] LOOP
    t := 'howdi_org_' || t;
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR UPDATE USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())
      WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_update', t);
    EXECUTE format('GRANT UPDATE ON howdi_org.%I TO howdi_app', t);
  END LOOP;
END $$;

INSERT INTO howdi_org.howdi_org_capabilities (code, description) VALUES
  ('hot.view',    'See hospitality settings, rooms, reservations, tables, menus, orders and bills'),
  ('hot.front',   'Take reservations, check guests in and out, book tables and place restaurant orders'),
  ('hot.kitchen', 'Move restaurant orders through preparation'),
  ('hot.manage',  'Set up properties, room types, rooms, tables and menus, and finalise or void bill records');
INSERT INTO howdi_org.howdi_org_role_bundles (tenant_kind, code, label) VALUES ('store', 'front_desk', 'Front desk'), ('store', 'kitchen', 'Kitchen') ON CONFLICT DO NOTHING;
INSERT INTO howdi_org.howdi_org_bundle_capabilities (bundle_id, capability)
SELECT b.id, m.cap FROM howdi_org.howdi_org_role_bundles b
JOIN (VALUES ('owner','hot.view'),('owner','hot.front'),('owner','hot.kitchen'),('owner','hot.manage'),('manager','hot.view'),('manager','hot.front'),('manager','hot.kitchen'),('manager','hot.manage'),
             ('front_desk','hot.view'),('front_desk','hot.front'),('kitchen','hot.view'),('kitchen','hot.kitchen')) AS m(bundle, cap) ON m.bundle = b.code
WHERE b.tenant_kind IN ('store','startup','college','other') ON CONFLICT DO NOTHING;
