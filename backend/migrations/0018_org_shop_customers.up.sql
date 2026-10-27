-- 0018_org_shop_customers (up): links a signed-in HOWDI (Shop) account to that organisation's own CRM customer record, so a shopper can place and see only THEIR grocery orders.
-- One link per account per organisation; the customer record is the organisation's (reused, not duplicated). No payment or address data is stored here.
CREATE TABLE howdi_org.howdi_org_gro_shoppers (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), user_id BIGINT NOT NULL CHECK (user_id > 0),
  customer_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_crm_customers (id), created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (tenant_id, user_id), UNIQUE (customer_id));
ALTER TABLE howdi_org.howdi_org_gro_shoppers ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_org.howdi_org_gro_shoppers FORCE ROW LEVEL SECURITY;
CREATE POLICY gro_shoppers_select ON howdi_org.howdi_org_gro_shoppers FOR SELECT USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant());
CREATE POLICY gro_shoppers_insert ON howdi_org.howdi_org_gro_shoppers FOR INSERT WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant());
GRANT SELECT, INSERT ON howdi_org.howdi_org_gro_shoppers TO howdi_app;
GRANT USAGE ON SEQUENCE howdi_org.howdi_org_gro_shoppers_id_seq TO howdi_app;
