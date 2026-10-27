-- 0010_org_crm (up): organisation-scoped sales records — customers, leads, follow-ups, an append-only activity history, quotations and sales orders.
-- These are the ORGANISATION's own records, not HOWDI identities: nothing here links to or reads another account. No payment, invoice or commission is created.
CREATE TABLE howdi_org.howdi_org_crm_customers (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  code VARCHAR(16), name VARCHAR(100) NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
  phone VARCHAR(20) CHECK (phone IS NULL OR phone ~ '^[0-9+ -]{6,20}$'), email VARCHAR(120) CHECK (email IS NULL OR email ~ '^[^@\s]+@[^@\s]+$'),
  note VARCHAR(300) NOT NULL DEFAULT '', created_by_user_id BIGINT NOT NULL CHECK (created_by_user_id > 0), created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, code));
CREATE UNIQUE INDEX howdi_org_crm_customer_phone ON howdi_org.howdi_org_crm_customers (tenant_id, phone) WHERE phone IS NOT NULL;
CREATE TABLE howdi_org.howdi_org_crm_leads (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), code VARCHAR(16),
  name VARCHAR(100) NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
  phone VARCHAR(20) CHECK (phone IS NULL OR phone ~ '^[0-9+ -]{6,20}$'), source VARCHAR(30) NOT NULL DEFAULT 'walk-in',
  stage VARCHAR(10) NOT NULL DEFAULT 'new' CHECK (stage IN ('new','contacted','qualified','proposal','won','lost')),
  assigned_user_id BIGINT, customer_id BIGINT REFERENCES howdi_org.howdi_org_crm_customers (id), lost_reason VARCHAR(200),
  created_by_user_id BIGINT NOT NULL CHECK (created_by_user_id > 0), created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (tenant_id, code));
CREATE TABLE howdi_org.howdi_org_crm_activities (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  lead_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_crm_leads (id),
  kind VARCHAR(10) NOT NULL CHECK (kind IN ('note','call','visit','demo','stage','assign','quote','order')),
  summary VARCHAR(300) NOT NULL, happened_on DATE NOT NULL, by_user_id BIGINT NOT NULL CHECK (by_user_id > 0), created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX howdi_org_crm_act_lead ON howdi_org.howdi_org_crm_activities (tenant_id, lead_id, id);
CREATE TRIGGER howdi_org_crm_activities_no_change BEFORE UPDATE OR DELETE ON howdi_org.howdi_org_crm_activities FOR EACH ROW EXECUTE FUNCTION howdi_org.org_append_only();
CREATE TABLE howdi_org.howdi_org_crm_followups (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  lead_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_crm_leads (id), due_on DATE NOT NULL, kind VARCHAR(10) NOT NULL DEFAULT 'call' CHECK (kind IN ('call','visit','demo','other')),
  note VARCHAR(200) NOT NULL DEFAULT '', assigned_user_id BIGINT NOT NULL, status VARCHAR(9) NOT NULL DEFAULT 'open' CHECK (status IN ('open','done','cancelled')), created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE howdi_org.howdi_org_crm_quotes (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), code VARCHAR(16),
  lead_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_crm_leads (id), status VARCHAR(9) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','sent','accepted','rejected')),
  created_by_user_id BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (tenant_id, code));
CREATE TABLE howdi_org.howdi_org_crm_quote_lines (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), quote_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_crm_quotes (id),
  item_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_items (id), qty INTEGER NOT NULL CHECK (qty BETWEEN 1 AND 100000), price_paise INTEGER NOT NULL CHECK (price_paise >= 0));
CREATE TABLE howdi_org.howdi_org_crm_orders (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), code VARCHAR(16),
  quote_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_crm_quotes (id), lead_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_crm_leads (id),
  status VARCHAR(9) NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed','cancelled')), total_paise INTEGER NOT NULL CHECK (total_paise >= 0),
  created_by_user_id BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (tenant_id, code), UNIQUE (tenant_id, quote_id));

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['howdi_org_crm_customers','howdi_org_crm_leads','howdi_org_crm_activities','howdi_org_crm_followups','howdi_org_crm_quotes','howdi_org_crm_quote_lines','howdi_org_crm_orders'] LOOP
    EXECUTE format('ALTER TABLE howdi_org.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE howdi_org.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR SELECT USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_select', t);
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR INSERT WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_insert', t);
    EXECUTE format('GRANT SELECT, INSERT ON howdi_org.%I TO howdi_app', t);
    EXECUTE format('GRANT USAGE ON SEQUENCE howdi_org.%I TO howdi_app', t || '_id_seq');
  END LOOP;
  FOREACH t IN ARRAY ARRAY['howdi_org_crm_customers','howdi_org_crm_leads','howdi_org_crm_followups','howdi_org_crm_quotes','howdi_org_crm_orders'] LOOP
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR UPDATE USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())
      WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_update', t);
    EXECUTE format('GRANT UPDATE ON howdi_org.%I TO howdi_app', t);
  END LOOP;
END $$;

INSERT INTO howdi_org.howdi_org_capabilities (code, description) VALUES
  ('crm.view',   'See every lead, customer, quotation and sales order, and sales reports'),
  ('crm.sell',   'Work the leads assigned to you: log calls, visits and demos, schedule follow-ups, prepare quotations'),
  ('crm.manage', 'Add and import leads and customers, assign leads, and confirm sales orders');
INSERT INTO howdi_org.howdi_org_role_bundles (tenant_kind, code, label) VALUES ('store', 'sales', 'Sales') ON CONFLICT DO NOTHING;
INSERT INTO howdi_org.howdi_org_bundle_capabilities (bundle_id, capability)
SELECT b.id, m.cap FROM howdi_org.howdi_org_role_bundles b
JOIN (VALUES ('owner','crm.view'),('owner','crm.sell'),('owner','crm.manage'),('manager','crm.view'),('manager','crm.sell'),('manager','crm.manage'),('sales','crm.sell')) AS m(bundle, cap) ON m.bundle = b.code
WHERE b.tenant_kind IN ('store','startup','college','other') ON CONFLICT DO NOTHING;
