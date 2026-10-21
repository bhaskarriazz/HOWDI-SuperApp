-- 0002_org_rls (up): row-level security, least-privilege grants and the append-only audit lock.
--
-- Context model. The server sets these per transaction only (set_config(..., is_local => true)), after it has verified
-- the session and the membership itself. Nothing in a request body or query string ever reaches them.
--   howdi_org.scope      'user'   — an account acting for itself (e.g. listing its own Spaces, applying)
--                        'tenant' — an account acting inside one verified organisation
--                        'admin'  — a verified, named HOWDI admin session (Admin API v1)
--   howdi_org.tenant_id  the verified organisation (tenant scope)
--   howdi_org.user_id    the verified account
--   howdi_org.admin      the verified admin username (admin scope)
-- No scope set => every policy is false => zero rows. FORCE ROW LEVEL SECURITY applies the rules to the table owner too.
-- The app role (howdi_app) is not the owner, not SUPERUSER and not BYPASSRLS, so it is always subject to these rules.

CREATE FUNCTION howdi_org.ctx_scope() RETURNS text
  LANGUAGE sql STABLE SET search_path = pg_catalog
  AS $$ SELECT NULLIF(current_setting('howdi_org.scope', true), '') $$;
CREATE FUNCTION howdi_org.ctx_tenant() RETURNS bigint
  LANGUAGE sql STABLE SET search_path = pg_catalog
  AS $$ SELECT NULLIF(current_setting('howdi_org.tenant_id', true), '')::bigint $$;
CREATE FUNCTION howdi_org.ctx_user() RETURNS bigint
  LANGUAGE sql STABLE SET search_path = pg_catalog
  AS $$ SELECT NULLIF(current_setting('howdi_org.user_id', true), '')::bigint $$;
CREATE FUNCTION howdi_org.ctx_is_admin() RETURNS boolean
  LANGUAGE sql STABLE SET search_path = pg_catalog
  AS $$ SELECT coalesce(NULLIF(current_setting('howdi_org.scope', true), '') = 'admin'
                        AND NULLIF(current_setting('howdi_org.admin', true), '') IS NOT NULL, false) $$;
REVOKE ALL ON FUNCTION howdi_org.ctx_scope(), howdi_org.ctx_tenant(), howdi_org.ctx_user(), howdi_org.ctx_is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION howdi_org.ctx_scope(), howdi_org.ctx_tenant(), howdi_org.ctx_user(), howdi_org.ctx_is_admin() TO howdi_app;
REVOKE ALL ON FUNCTION howdi_org.check_membership_bundle_kind() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION howdi_org.check_membership_bundle_kind() TO howdi_app;

-- ---------- tenants ----------
ALTER TABLE howdi_org.howdi_org_tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_org.howdi_org_tenants FORCE ROW LEVEL SECURITY;
CREATE POLICY tenants_select ON howdi_org.howdi_org_tenants FOR SELECT USING (
  howdi_org.ctx_is_admin()
  OR (howdi_org.ctx_scope() = 'tenant' AND id = howdi_org.ctx_tenant())
  OR (howdi_org.ctx_scope() = 'user' AND (
        created_by_user_id = howdi_org.ctx_user()
        OR EXISTS (SELECT 1 FROM howdi_org.howdi_org_memberships m
                   WHERE m.tenant_id = howdi_org_tenants.id AND m.user_id = howdi_org.ctx_user() AND m.status = 'active')))
);
CREATE POLICY tenants_insert ON howdi_org.howdi_org_tenants FOR INSERT WITH CHECK (
  howdi_org.ctx_scope() = 'user' AND created_by_user_id = howdi_org.ctx_user() AND status = 'applied'
);
CREATE POLICY tenants_update ON howdi_org.howdi_org_tenants FOR UPDATE
  USING (howdi_org.ctx_is_admin()) WITH CHECK (howdi_org.ctx_is_admin());
-- No DELETE policy and no DELETE grant: organisations are closed through the lifecycle, never deleted by the app.

-- ---------- memberships ----------
ALTER TABLE howdi_org.howdi_org_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_org.howdi_org_memberships FORCE ROW LEVEL SECURITY;
CREATE POLICY memberships_select ON howdi_org.howdi_org_memberships FOR SELECT USING (
  howdi_org.ctx_is_admin()
  OR (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())
  OR (howdi_org.ctx_scope() = 'user' AND user_id = howdi_org.ctx_user())
);
CREATE POLICY memberships_insert ON howdi_org.howdi_org_memberships FOR INSERT WITH CHECK (
  howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant()
);
CREATE POLICY memberships_update ON howdi_org.howdi_org_memberships FOR UPDATE
  USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())
  WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant());
-- No DELETE: memberships are ended (status = 'ended'), never deleted by the app.

-- ---------- audit events (append-only) ----------
ALTER TABLE howdi_org.howdi_org_audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_org.howdi_org_audit_events FORCE ROW LEVEL SECURITY;
CREATE POLICY audit_select ON howdi_org.howdi_org_audit_events FOR SELECT USING (
  howdi_org.ctx_is_admin()
  OR (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())
);
CREATE POLICY audit_insert ON howdi_org.howdi_org_audit_events FOR INSERT WITH CHECK (
  howdi_org.ctx_is_admin()
  OR (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())
);
CREATE FUNCTION howdi_org.audit_events_immutable() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'howdi_org audit events are append-only' USING ERRCODE = 'insufficient_privilege';
END $$;
REVOKE ALL ON FUNCTION howdi_org.audit_events_immutable() FROM PUBLIC;
CREATE TRIGGER howdi_org_audit_no_update_delete
  BEFORE UPDATE OR DELETE ON howdi_org.howdi_org_audit_events
  FOR EACH ROW EXECUTE FUNCTION howdi_org.audit_events_immutable();
CREATE TRIGGER howdi_org_audit_no_truncate
  BEFORE TRUNCATE ON howdi_org.howdi_org_audit_events
  FOR EACH STATEMENT EXECUTE FUNCTION howdi_org.audit_events_immutable();

-- ---------- least-privilege grants for the running app ----------
GRANT SELECT, INSERT ON howdi_org.howdi_org_tenants TO howdi_app;
GRANT UPDATE (status, updated_at) ON howdi_org.howdi_org_tenants TO howdi_app;
GRANT SELECT, INSERT ON howdi_org.howdi_org_memberships TO howdi_app;
GRANT UPDATE (status, ended_at, bundle_id) ON howdi_org.howdi_org_memberships TO howdi_app;
GRANT SELECT, INSERT ON howdi_org.howdi_org_audit_events TO howdi_app;
GRANT SELECT ON howdi_org.howdi_org_capabilities, howdi_org.howdi_org_role_bundles, howdi_org.howdi_org_bundle_capabilities TO howdi_app;
GRANT USAGE ON SEQUENCE howdi_org.howdi_org_tenants_id_seq, howdi_org.howdi_org_memberships_id_seq,
  howdi_org.howdi_org_audit_events_id_seq TO howdi_app;
