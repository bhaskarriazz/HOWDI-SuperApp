-- Founder decision 2026-11-14: preserve HOWDI_MEMBER/HOWDI_PLUS/HOWDI_PREMIUM.
-- Keep organisation memberships in their separate verified organisation database.
-- Preserve alternate historical catalog rows; do not map, delete or activate them.
BEGIN;
DO $$ BEGIN
 IF current_database()<>'howdi_b0_preview' OR current_user<>'howdi_b0_dba' THEN RAISE EXCEPTION 'Approved preview owner required'; END IF;
 IF (SELECT count(*) FROM membership_plans WHERE plan_code IN ('HOWDI_MEMBER','HOWDI_PLUS','HOWDI_PREMIUM'))<>3 THEN RAISE EXCEPTION 'Canonical plan catalog differs from the accepted historical data'; END IF;
 IF EXISTS(SELECT 1 FROM user_subscriptions s LEFT JOIN membership_plans p ON p.id=s.plan_id WHERE p.id IS NULL OR p.plan_code NOT IN ('HOWDI_MEMBER','HOWDI_PLUS','HOWDI_PREMIUM')) THEN RAISE EXCEPTION 'Historical subscription needs separate review'; END IF;
 IF NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='user_subscriptions' AND column_name='id' AND data_type='bigint') OR NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='subscription_billing_history' AND column_name='subscription_id' AND data_type='bigint') THEN RAISE EXCEPTION 'Canonical subscription identity must remain BIGINT'; END IF;
END $$;
REVOKE ALL ON TABLE subscription_plans FROM howdi_b0_runtime;
REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON TABLE user_subscriptions,subscription_billing_history,membership_plans FROM howdi_b0_runtime;
GRANT SELECT ON membership_plans,user_subscriptions TO howdi_b0_runtime;
GRANT SELECT(id,user_id,subscription_id,plan_code,billing_cycle,action,amount,created_at) ON subscription_billing_history TO howdi_b0_runtime;
COMMIT;
