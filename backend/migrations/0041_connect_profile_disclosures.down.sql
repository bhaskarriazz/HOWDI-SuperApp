-- Guarded rollback: disclosure choices contain owner-authored privacy state.
BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM howdi_connect_profile_disclosures) THEN
    RAISE EXCEPTION '0041 rollback blocked: profile disclosure settings exist';
  END IF;
END $$;

DROP TABLE IF EXISTS howdi_connect_profile_disclosures;

COMMIT;
