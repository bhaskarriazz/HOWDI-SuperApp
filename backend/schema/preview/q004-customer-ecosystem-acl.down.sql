-- Exact reversal of q004-customer-ecosystem-acl.up.sql.
BEGIN;
DO $guard$
BEGIN
  IF current_database() <> 'howdi_b0_preview' OR current_user <> 'howdi_b0_dba' THEN
    RAISE EXCEPTION 'Q004 customer ecosystem ACL rollback requires howdi_b0_preview as howdi_b0_dba';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles
    WHERE rolname='howdi_b0_runtime' AND rolcanlogin
      AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole
      AND NOT rolreplication AND NOT rolbypassrls
  ) THEN RAISE EXCEPTION 'howdi_b0_runtime is missing or has unsafe role attributes'; END IF;
END
$guard$;

REVOKE SELECT, INSERT, UPDATE ON TABLE works_job_journeys FROM howdi_b0_runtime;
DO $$ BEGIN
  IF to_regclass('public.works_job_journeys_id_seq') IS NOT NULL THEN
    EXECUTE 'REVOKE USAGE ON SEQUENCE works_job_journeys_id_seq FROM howdi_b0_runtime';
  END IF;
END $$;

REVOKE SELECT ON TABLE vibe_categories FROM howdi_b0_runtime;
REVOKE SELECT ON TABLE user_subscriptions FROM howdi_b0_runtime;
REVOKE SELECT, INSERT, UPDATE ON TABLE user_privacy_preferences FROM howdi_b0_runtime;

REVOKE SELECT ON TABLE howdi_referral_codes FROM howdi_b0_runtime;
REVOKE SELECT, INSERT, UPDATE ON TABLE support_tickets FROM howdi_b0_runtime;
DO $$ BEGIN
  IF to_regclass('public.support_tickets_id_seq') IS NOT NULL THEN
    EXECUTE 'REVOKE USAGE ON SEQUENCE support_tickets_id_seq FROM howdi_b0_runtime';
  END IF;
END $$;
REVOKE SELECT ON TABLE user_rewards_wallet FROM howdi_b0_runtime;

COMMIT;
