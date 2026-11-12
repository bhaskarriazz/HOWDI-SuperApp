-- HOWDI B0 preview runtime customer ecosystem ACL patch Q004-2026-11-12-02.
-- Restores authenticated customer connectivity for Profile, Works, HPay, Vibes,
-- Social Spaces, Subscriptions, Preferences, Referrals, Support, and Learning.
-- ACL-only, additive, reversible. Does not create/alter/drop schema objects.
-- Apply only to howdi_b0_preview as howdi_b0_dba. Do not pass through the
-- numbered Org migration runner. Migration 0036 remains HOLD.
BEGIN;
DO $guard$
DECLARE missing text;
BEGIN
  IF current_database() <> 'howdi_b0_preview' OR current_user <> 'howdi_b0_dba' THEN
    RAISE EXCEPTION 'Q004 customer ecosystem ACL patch requires howdi_b0_preview as howdi_b0_dba';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles
    WHERE rolname='howdi_b0_runtime' AND rolcanlogin
      AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole
      AND NOT rolreplication AND NOT rolbypassrls
  ) THEN RAISE EXCEPTION 'howdi_b0_runtime is missing or has unsafe role attributes'; END IF;
  SELECT string_agg(x.name, ', ') INTO missing
  FROM unnest(ARRAY[
    'public.howdi_connect_profile_featured',
    'public.howdi_connect_profile_projects',
    'public.howdi_connect_profile_experience',
    'public.howdi_connect_profile_education',
    'public.howdi_connect_profile_skills',
    'public.howdi_connect_profile_badges',
    'public.howdi_connect_profile_verification_requests',
    'public.works_job_journeys',
    'public.hpay_accounts',
    'public.hpay_transactions',
    'public.hpay_payment_requests',
    'public.user_wallets',
    'public.vibe_categories',
    'public.howdi_connect_social_spaces',
    'public.user_subscriptions',
    'public.user_privacy_preferences',
    'public.howdi_referral_codes',
    'public.support_tickets',
    'public.user_rewards_wallet'
  ]) AS x(name)
  WHERE to_regclass(x.name) IS NULL;
  IF missing IS NOT NULL THEN RAISE EXCEPTION 'Q004 customer ecosystem ACL target(s) missing: %', missing; END IF;
END
$guard$;

-- 1. Connect Profile Extended Sections (Resolves unhandled rejection & 500s)
GRANT SELECT ON TABLE
  howdi_connect_profile_featured,
  howdi_connect_profile_projects,
  howdi_connect_profile_experience,
  howdi_connect_profile_education,
  howdi_connect_profile_skills,
  howdi_connect_profile_badges,
  howdi_connect_profile_verification_requests
TO howdi_b0_runtime;

-- 2. Works Customer Bookings & Tasks
GRANT SELECT, INSERT, UPDATE ON TABLE works_job_journeys TO howdi_b0_runtime;
DO $$ BEGIN
  IF to_regclass('public.works_job_journeys_id_seq') IS NOT NULL THEN
    EXECUTE 'GRANT USAGE ON SEQUENCE works_job_journeys_id_seq TO howdi_b0_runtime';
  END IF;
END $$;

-- 3. HPay Read & Non-Financial State (MONEY_DISABLED=true preserved)
GRANT SELECT, INSERT, UPDATE ON TABLE hpay_accounts TO howdi_b0_runtime;
GRANT SELECT, INSERT ON TABLE hpay_transactions TO howdi_b0_runtime;
GRANT SELECT, INSERT, UPDATE ON TABLE hpay_payment_requests TO howdi_b0_runtime;
GRANT SELECT, INSERT, UPDATE ON TABLE user_wallets TO howdi_b0_runtime;
DO $$ BEGIN
  IF to_regclass('public.hpay_accounts_id_seq') IS NOT NULL THEN
    EXECUTE 'GRANT USAGE ON SEQUENCE hpay_accounts_id_seq TO howdi_b0_runtime';
  END IF;
  IF to_regclass('public.hpay_payment_requests_id_seq') IS NOT NULL THEN
    EXECUTE 'GRANT USAGE ON SEQUENCE hpay_payment_requests_id_seq TO howdi_b0_runtime';
  END IF;
  IF to_regclass('public.user_wallets_id_seq') IS NOT NULL THEN
    EXECUTE 'GRANT USAGE ON SEQUENCE user_wallets_id_seq TO howdi_b0_runtime';
  END IF;
END $$;

-- 4. Vibes & Discovery
GRANT SELECT ON TABLE vibe_categories TO howdi_b0_runtime;

-- 5. Social Spaces
GRANT SELECT ON TABLE howdi_connect_social_spaces TO howdi_b0_runtime;

-- 6. User Subscriptions & Preferences
GRANT SELECT ON TABLE user_subscriptions TO howdi_b0_runtime;
GRANT SELECT, INSERT, UPDATE ON TABLE user_privacy_preferences TO howdi_b0_runtime;

-- 7. Referrals, Support & Rewards
GRANT SELECT ON TABLE howdi_referral_codes TO howdi_b0_runtime;
GRANT SELECT, INSERT, UPDATE ON TABLE support_tickets TO howdi_b0_runtime;
DO $$ BEGIN
  IF to_regclass('public.support_tickets_id_seq') IS NOT NULL THEN
    EXECUTE 'GRANT USAGE ON SEQUENCE support_tickets_id_seq TO howdi_b0_runtime';
  END IF;
END $$;
GRANT SELECT ON TABLE user_rewards_wallet TO howdi_b0_runtime;

COMMIT;
