-- 0008_org_store_ops (up): items, suppliers, an append-only stock movement ledger and reorder levels, inside `howdi_org`.
-- Same model as 0002/0005/0007: tenant-scoped row-level security, no admin policy, account ids by value. Stock on hand is ALWAYS the sum of the
-- ledger (nothing stores a running balance that could drift), and the ledger can only be appended to: no UPDATE or DELETE is granted and a
-- trigger refuses both. Money is whole paise. Nothing here moves money.
CREATE FUNCTION howdi_org.org_append_only() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'howdi_org: % rows are append-only', TG_TABLE_NAME USING ERRCODE = 'insufficient_privilege';
END $$;
REVOKE ALL ON FUNCTION howdi_org.org_append_only() FROM PUBLIC;

CREATE TABLE howdi_org.howdi_org_items (
  id             BIGSERIAL PRIMARY KEY,
  tenant_id      BIGINT       NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  sku            VARCHAR(32)  NOT NULL CHECK (sku ~ '^[A-Z0-9][A-Z0-9_.-]{0,31}$'),
  name           VARCHAR(100) NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
  unit           VARCHAR(12)  NOT NULL DEFAULT 'pcs' CHECK (char_length(btrim(unit)) BETWEEN 1 AND 12),
  barcode        VARCHAR(40),
  price_paise    INTEGER      NOT NULL DEFAULT 0 CHECK (price_paise >= 0 AND price_paise <= 100000000),
  tracks_batches BOOLEAN      NOT NULL DEFAULT FALSE,
  status         VARCHAR(8)   NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, sku)
);
CREATE UNIQUE INDEX howdi_org_items_barcode ON howdi_org.howdi_org_items (tenant_id, barcode) WHERE barcode IS NOT NULL;

CREATE TABLE howdi_org.howdi_org_suppliers (
  id         BIGSERIAL PRIMARY KEY,
  tenant_id  BIGINT       NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  code       VARCHAR(16)  NOT NULL CHECK (code ~ '^[A-Z0-9_-]{1,16}$'),
  name       VARCHAR(100) NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
  status     VARCHAR(8)   NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, code)
);

CREATE TABLE howdi_org.howdi_org_stock_movements (
  id                 BIGSERIAL PRIMARY KEY,
  tenant_id          BIGINT       NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  item_id            BIGINT       NOT NULL REFERENCES howdi_org.howdi_org_items (id),
  branch_id          BIGINT       NOT NULL REFERENCES howdi_org.howdi_org_branches (id),
  kind               VARCHAR(14)  NOT NULL CHECK (kind IN ('inward', 'transfer_out', 'transfer_in', 'adjustment', 'sale', 'return', 'void_restore')),
  qty                INTEGER      NOT NULL CHECK (qty <> 0 AND abs(qty) <= 1000000),
  batch_code         VARCHAR(24),
  expiry_on          DATE,
  supplier_id        BIGINT       REFERENCES howdi_org.howdi_org_suppliers (id),
  ref                VARCHAR(40),
  note               VARCHAR(200) NOT NULL DEFAULT '',
  created_by_user_id BIGINT       NOT NULL CHECK (created_by_user_id > 0),
  created_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CHECK ((kind IN ('inward', 'transfer_in', 'return', 'void_restore') AND qty > 0) OR (kind IN ('transfer_out', 'sale') AND qty < 0) OR kind = 'adjustment')
);
CREATE INDEX howdi_org_stock_item_branch ON howdi_org.howdi_org_stock_movements (tenant_id, item_id, branch_id);
CREATE TRIGGER howdi_org_stock_movements_no_change BEFORE UPDATE OR DELETE ON howdi_org.howdi_org_stock_movements
  FOR EACH ROW EXECUTE FUNCTION howdi_org.org_append_only();
CREATE TRIGGER howdi_org_stock_movements_no_truncate BEFORE TRUNCATE ON howdi_org.howdi_org_stock_movements
  FOR EACH STATEMENT EXECUTE FUNCTION howdi_org.org_append_only();

CREATE TABLE howdi_org.howdi_org_reorder_levels (
  id         BIGSERIAL PRIMARY KEY,
  tenant_id  BIGINT      NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  item_id    BIGINT      NOT NULL REFERENCES howdi_org.howdi_org_items (id),
  branch_id  BIGINT      NOT NULL REFERENCES howdi_org.howdi_org_branches (id),
  level      INTEGER     NOT NULL CHECK (level >= 0 AND level <= 1000000),
  UNIQUE (tenant_id, item_id, branch_id)
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['howdi_org_items', 'howdi_org_suppliers', 'howdi_org_stock_movements', 'howdi_org_reorder_levels'] LOOP
    EXECUTE format('ALTER TABLE howdi_org.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE howdi_org.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR SELECT USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_select', t);
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR INSERT WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_insert', t);
    EXECUTE format('GRANT SELECT, INSERT ON howdi_org.%I TO howdi_app', t);
    EXECUTE format('GRANT USAGE ON SEQUENCE howdi_org.%I TO howdi_app', t || '_id_seq');
  END LOOP;
  -- the only tables that legitimately change: items (archive/price/name), suppliers (archive), reorder levels
  FOREACH t IN ARRAY ARRAY['howdi_org_items', 'howdi_org_suppliers', 'howdi_org_reorder_levels'] LOOP
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR UPDATE USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())
      WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_update', t);
    EXECUTE format('GRANT UPDATE ON howdi_org.%I TO howdi_app', t);
  END LOOP;
END $$;

INSERT INTO howdi_org.howdi_org_capabilities (code, description) VALUES
  ('stock.view',   'See items, stock by branch, suppliers and the stock ledger'),
  ('stock.manage', 'Add items and suppliers, record stock inward, transfers and adjustments, and set reorder levels');
INSERT INTO howdi_org.howdi_org_bundle_capabilities (bundle_id, capability)
SELECT b.id, m.cap FROM howdi_org.howdi_org_role_bundles b
JOIN (VALUES
  ('owner', 'stock.view'), ('owner', 'stock.manage'), ('manager', 'stock.view'), ('manager', 'stock.manage'),
  ('catalog', 'stock.view'), ('packing', 'stock.view')
) AS m(bundle, cap) ON m.bundle = b.code
WHERE b.tenant_kind IN ('store', 'startup', 'college', 'other')
ON CONFLICT DO NOTHING;
