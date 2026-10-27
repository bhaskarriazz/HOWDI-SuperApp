-- 0017_org_crm_territory_targets (up): sales territories, seller assignments, lead territory, and sales targets. Targets are goals measured against recorded leads, activities and
-- confirmed orders. There is NO commission, incentive or payout table: those stay disabled until financial rules are approved.
CREATE TABLE howdi_org.howdi_org_crm_territories (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), code VARCHAR(16), name VARCHAR(60) NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  note VARCHAR(200) NOT NULL DEFAULT '', status VARCHAR(6) NOT NULL DEFAULT 'active' CHECK (status IN ('active','closed')), created_by_user_id BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, code));
CREATE UNIQUE INDEX howdi_org_crm_territory_name ON howdi_org.howdi_org_crm_territories (tenant_id, lower(name));
CREATE TABLE howdi_org.howdi_org_crm_territory_sellers (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), territory_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_crm_territories (id),
  user_id BIGINT NOT NULL CHECK (user_id > 0), active BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (territory_id, user_id));
ALTER TABLE howdi_org.howdi_org_crm_leads ADD COLUMN territory_id BIGINT REFERENCES howdi_org.howdi_org_crm_territories (id);
CREATE TABLE howdi_org.howdi_org_crm_targets (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), code VARCHAR(16), user_id BIGINT NOT NULL CHECK (user_id > 0),
  metric VARCHAR(12) NOT NULL CHECK (metric IN ('orders_paise','leads_won','activities')), goal BIGINT NOT NULL CHECK (goal > 0 AND goal <= 100000000000),
  period_start DATE NOT NULL, period_end DATE NOT NULL, status VARCHAR(9) NOT NULL DEFAULT 'active' CHECK (status IN ('active','cancelled')),
  created_by_user_id BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (tenant_id, code), CHECK (period_end >= period_start AND period_end - period_start <= 366));
CREATE UNIQUE INDEX howdi_org_crm_target_one ON howdi_org.howdi_org_crm_targets (tenant_id, user_id, metric, period_start) WHERE status = 'active';
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['howdi_org_crm_territories','howdi_org_crm_territory_sellers','howdi_org_crm_targets'] LOOP
    EXECUTE format('ALTER TABLE howdi_org.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE howdi_org.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR SELECT USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_select', t);
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR INSERT WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_insert', t);
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR UPDATE USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())
      WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_update', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON howdi_org.%I TO howdi_app', t);
    EXECUTE format('GRANT USAGE ON SEQUENCE howdi_org.%I TO howdi_app', t || '_id_seq');
  END LOOP;
END $$;
