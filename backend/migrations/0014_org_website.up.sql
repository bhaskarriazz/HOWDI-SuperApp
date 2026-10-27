-- 0014_org_website (up): DRAFT-ONLY website builder records. Status is pinned to 'draft' by a CHECK: nothing here can be published, there are no domains, DNS, scripts or payments.
-- Content is plain text sections; versions are append-only snapshots that can be restored into the draft.
CREATE TABLE howdi_org.howdi_org_web_sites (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), code VARCHAR(16),
  name VARCHAR(80) NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80), kind VARCHAR(12) NOT NULL CHECK (kind IN ('business','shop','portfolio','blog','restaurant','school')),
  template VARCHAR(16) NOT NULL DEFAULT 'basic', theme VARCHAR(16) NOT NULL DEFAULT 'light', status VARCHAR(5) NOT NULL DEFAULT 'draft' CHECK (status = 'draft'),
  seo_title VARCHAR(70), seo_description VARCHAR(160), created_by_user_id BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (tenant_id, code));
CREATE TABLE howdi_org.howdi_org_web_pages (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), site_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_web_sites (id),
  slug VARCHAR(40) NOT NULL CHECK (slug ~ '^[a-z0-9][a-z0-9-]{0,39}$'), title VARCHAR(80) NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 80),
  position INTEGER NOT NULL DEFAULT 0, in_menu BOOLEAN NOT NULL DEFAULT TRUE, UNIQUE (site_id, slug));
CREATE TABLE howdi_org.howdi_org_web_sections (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), page_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_web_pages (id),
  position INTEGER NOT NULL DEFAULT 0, kind VARCHAR(8) NOT NULL CHECK (kind IN ('heading','text','list','contact')), heading VARCHAR(100) NOT NULL DEFAULT '', body VARCHAR(2000) NOT NULL DEFAULT '');
CREATE TABLE howdi_org.howdi_org_web_versions (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), site_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_web_sites (id),
  number INTEGER NOT NULL, note VARCHAR(120) NOT NULL DEFAULT '', snapshot JSONB NOT NULL, created_by_user_id BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (site_id, number));
CREATE TRIGGER howdi_org_web_versions_no_change BEFORE UPDATE OR DELETE ON howdi_org.howdi_org_web_versions FOR EACH ROW EXECUTE FUNCTION howdi_org.org_append_only();
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['howdi_org_web_sites','howdi_org_web_pages','howdi_org_web_sections','howdi_org_web_versions'] LOOP
    EXECUTE format('ALTER TABLE howdi_org.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE howdi_org.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR SELECT USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_select', t);
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR INSERT WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_insert', t);
    EXECUTE format('GRANT SELECT, INSERT ON howdi_org.%I TO howdi_app', t);
    EXECUTE format('GRANT USAGE ON SEQUENCE howdi_org.%I TO howdi_app', t || '_id_seq');
  END LOOP;
  FOREACH t IN ARRAY ARRAY['howdi_org_web_sites','howdi_org_web_pages','howdi_org_web_sections'] LOOP
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR UPDATE USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())
      WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_update', t);
    EXECUTE format('GRANT UPDATE ON howdi_org.%I TO howdi_app', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['howdi_org_web_pages','howdi_org_web_sections'] LOOP
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR DELETE USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_delete', t);
    EXECUTE format('GRANT DELETE ON howdi_org.%I TO howdi_app', t);
  END LOOP;
END $$;
INSERT INTO howdi_org.howdi_org_capabilities (code, description) VALUES
  ('web.view',  'See the organisation''s website drafts, previews and versions'),
  ('web.edit',  'Create and edit website drafts, choose templates and themes, and save or restore versions');
INSERT INTO howdi_org.howdi_org_bundle_capabilities (bundle_id, capability)
SELECT b.id, m.cap FROM howdi_org.howdi_org_role_bundles b
JOIN (VALUES ('owner','web.view'),('owner','web.edit'),('manager','web.view'),('manager','web.edit'),('catalog','web.view'),('catalog','web.edit')) AS m(bundle, cap) ON m.bundle = b.code
WHERE b.tenant_kind IN ('store','startup','college','other','school') ON CONFLICT DO NOTHING;
