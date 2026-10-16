-- HOWDI Organisation OS — one-time database bootstrap (run by a database administrator, NOT by the app or the migration runner).
--
-- Run once per database with a privileged account, e.g.:
--   psql -v ON_ERROR_STOP=1 -v app_role=howdi_app -d <database> -f backend/migrations/bootstrap/org-roles-and-schema.sql
--
-- What it does (least privilege):
--   * howdi_org_owner  NOLOGIN  — owns the dedicated `howdi_org` schema and every Organisation OS table in it.
--   * howdi_migrator   LOGIN    — may act as howdi_org_owner (SET ROLE) to apply migrations; never used by the running app.
--   * <app_role>       LOGIN    — the running server. USAGE on `howdi_org` only: it can never CREATE, ALTER, DROP or own
--                                 anything in that schema. Its data access comes only from the GRANTs in migration 0002.
--   None of these roles is SUPERUSER or has BYPASSRLS. Row-level security therefore applies to all of them.
--
-- Roles are created by the environment owner (passwords are set out-of-band and never committed). This script only
-- verifies them and refuses to continue if any is privileged.
\set ON_ERROR_STOP on

SELECT set_config('howdi.bootstrap_app_role', :'app_role', false);

DO $$
DECLARE r record; app text := current_setting('howdi.bootstrap_app_role');
BEGIN
  IF app <> 'howdi_app' THEN
    RAISE EXCEPTION 'app_role must be howdi_app (migration 0002 grants to that role by name)';
  END IF;
  FOR r IN SELECT rolname, rolsuper, rolbypassrls FROM pg_roles
           WHERE rolname IN ('howdi_org_owner', 'howdi_migrator', app) LOOP
    IF r.rolsuper OR r.rolbypassrls THEN
      RAISE EXCEPTION 'Role % is SUPERUSER or BYPASSRLS; Organisation OS refuses to bootstrap', r.rolname;
    END IF;
  END LOOP;
  IF (SELECT count(*) FROM pg_roles WHERE rolname IN ('howdi_org_owner', 'howdi_migrator', app)) <> 3 THEN
    RAISE EXCEPTION 'Expected roles howdi_org_owner, howdi_migrator and the app role to exist before bootstrap';
  END IF;
END $$;

CREATE SCHEMA IF NOT EXISTS howdi_org AUTHORIZATION howdi_org_owner;
REVOKE ALL ON SCHEMA howdi_org FROM PUBLIC;
GRANT USAGE ON SCHEMA howdi_org TO howdi_migrator;
GRANT USAGE ON SCHEMA howdi_org TO :"app_role";
-- Explicitly no CREATE for the app role on howdi_org (default, restated for review):
REVOKE CREATE ON SCHEMA howdi_org FROM :"app_role";
