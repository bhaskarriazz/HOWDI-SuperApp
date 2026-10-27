-- 0072_admin_staff_audit_owner.up.sql (REVIEW DRAFT)
-- Creates the staff-identity and staff-audit objects under the migration-controlled owner role.
-- The application runtime role must NOT own these objects and must NOT run DDL.
-- Source DDL: backend/admin-staff.cjs ensureSchema at 9ce3cd8 (lines 37–95), restricted to the staff tables used by the grant audit.
BEGIN;
CREATE TABLE IF NOT EXISTS howdi_staff_audit (
  id BIGSERIAL PRIMARY KEY, at TIMESTAMPTZ NOT NULL DEFAULT NOW(), actor_staff_id BIGINT, actor_label VARCHAR(80) NOT NULL,
  session_id UUID, action VARCHAR(60) NOT NULL, target_staff_id BIGINT, organization_id BIGINT,
  ip_address VARCHAR(100), metadata JSONB NOT NULL DEFAULT '{}'::jsonb);
CREATE OR REPLACE FUNCTION howdi_staff_audit_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'howdi_staff_audit is append-only' USING ERRCODE = 'insufficient_privilege'; END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'howdi_staff_audit_ro_trg') THEN
    CREATE TRIGGER howdi_staff_audit_ro_trg BEFORE UPDATE OR DELETE ON howdi_staff_audit
      FOR EACH ROW EXECUTE FUNCTION howdi_staff_audit_append_only();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'howdi_staff_audit_notrunc_trg') THEN
    CREATE TRIGGER howdi_staff_audit_notrunc_trg BEFORE TRUNCATE ON howdi_staff_audit
      FOR EACH STATEMENT EXECUTE FUNCTION howdi_staff_audit_append_only();
  END IF;
END $$;
-- Runtime privileges: INSERT and SELECT only. No ownership, no TRIGGER, no REFERENCES, no TRUNCATE.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'howdi_app') THEN
    REVOKE ALL ON howdi_staff_audit FROM howdi_app;
    GRANT SELECT, INSERT ON howdi_staff_audit TO howdi_app;
    GRANT USAGE, SELECT ON SEQUENCE howdi_staff_audit_id_seq TO howdi_app;
  END IF;
END $$;
COMMIT;
