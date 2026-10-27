-- 0072 down — DISPOSABLE DATABASES ONLY. Refuses when audit rows exist.
BEGIN;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM howdi_staff_audit) THEN RAISE EXCEPTION '0072 down refused: staff audit rows exist; roll forward instead'; END IF;
END $$;
DROP TRIGGER IF EXISTS howdi_staff_audit_notrunc_trg ON howdi_staff_audit;
DROP TRIGGER IF EXISTS howdi_staff_audit_ro_trg ON howdi_staff_audit;
DROP FUNCTION IF EXISTS howdi_staff_audit_append_only();
DROP TABLE IF EXISTS howdi_staff_audit;
COMMIT;
