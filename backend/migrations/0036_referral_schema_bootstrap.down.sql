-- 0036_referral_schema_bootstrap (down)
-- Deliberately non-destructive.  Referral profiles, referrals, counters and
-- status history are historical/operational data; this rollback refuses to
-- drop or rewrite populated objects.  A future owner-approved rollback must
-- provide an explicit empty-state proof and a separate data-retention decision.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '10s';
SELECT pg_advisory_xact_lock(hashtextextended('howdi.referral.schema.v1', 0));
DO $rollback$
BEGIN
  IF to_regclass('public.user_referral_profiles') IS NOT NULL OR to_regclass('public.user_referrals') IS NOT NULL THEN
    RAISE EXCEPTION 'REFERRAL_BOOTSTRAP_ROLLBACK_REFUSED_PRESERVE_HISTORICAL_OBJECTS';
  END IF;
END
$rollback$;
COMMIT;
