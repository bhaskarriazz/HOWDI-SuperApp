-- 0023_org_hospitality_hours (up): each restaurant branch publishes its own weekly operating hours and slot rules, replacing the fixed window used by online table booking.
-- A day with NULL opens/closes is closed. No hours at all means the branch offers no online table slots (staff can still book tables). Existing bookings are never touched by a change.
ALTER TABLE howdi_org.howdi_org_hot_settings ADD COLUMN IF NOT EXISTS slot_minutes INTEGER NOT NULL DEFAULT 90 CHECK (slot_minutes BETWEEN 30 AND 240);
ALTER TABLE howdi_org.howdi_org_hot_settings ADD COLUMN IF NOT EXISTS slot_step INTEGER NOT NULL DEFAULT 60 CHECK (slot_step IN (15, 30, 60));
CREATE TABLE howdi_org.howdi_org_hot_hours (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), branch_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_branches (id),
  weekday SMALLINT NOT NULL CHECK (weekday BETWEEN 0 AND 6), opens TIME, closes TIME,
  CHECK ((opens IS NULL) = (closes IS NULL)), CHECK (opens IS NULL OR closes > opens), UNIQUE (tenant_id, branch_id, weekday));
ALTER TABLE howdi_org.howdi_org_hot_hours ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_org.howdi_org_hot_hours FORCE ROW LEVEL SECURITY;
CREATE POLICY howdi_org_hot_hours_select ON howdi_org.howdi_org_hot_hours FOR SELECT USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant());
CREATE POLICY howdi_org_hot_hours_insert ON howdi_org.howdi_org_hot_hours FOR INSERT WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant());
CREATE POLICY howdi_org_hot_hours_update ON howdi_org.howdi_org_hot_hours FOR UPDATE USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())
  WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant());
GRANT SELECT, INSERT, UPDATE ON howdi_org.howdi_org_hot_hours TO howdi_app;
GRANT USAGE ON SEQUENCE howdi_org.howdi_org_hot_hours_id_seq TO howdi_app;
