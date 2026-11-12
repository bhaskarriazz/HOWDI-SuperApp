-- HOWDI B0 preview additive ACL correction, 2026-11-12.
-- Existing owner-created objects only; no DDL, migration-ledger changes, or 0036.
BEGIN;
DO $guard$
DECLARE missing text;
BEGIN
  IF current_database() <> 'howdi_b0_preview' OR current_user <> 'howdi_b0_dba' THEN
    RAISE EXCEPTION 'Q004 ACL correction requires howdi_b0_preview as howdi_b0_dba';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='howdi_b0_runtime' AND rolcanlogin
    AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolreplication AND NOT rolbypassrls) THEN
    RAISE EXCEPTION 'howdi_b0_runtime is missing or has unsafe role attributes';
  END IF;
  SELECT string_agg(x.name, ', ') INTO missing
  FROM unnest(ARRAY[
    'public.user_wishlist', 'public.howdi_offers', 'public.howdi_offer_target_rules',
    'public.howdi_offer_impressions', 'public.howdi_connect_daily_quotes', 'public.vibe_creator_blocks',
    'public.howdi_offer_impressions_id_seq'
  ]) AS x(name)
  WHERE to_regclass(x.name) IS NULL;
  IF missing IS NOT NULL THEN RAISE EXCEPTION 'Q004 ACL target(s) missing: %', missing; END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(ARRAY[
      'public.user_wishlist', 'public.howdi_offers', 'public.howdi_offer_target_rules',
      'public.howdi_offer_impressions', 'public.howdi_connect_daily_quotes', 'public.vibe_creator_blocks'
    ]) AS x(name)
    JOIN pg_class c ON c.oid=to_regclass(x.name)
    WHERE c.relkind <> 'r' OR c.relowner <> (SELECT oid FROM pg_roles WHERE rolname='howdi_b0_dba')
       OR c.relrowsecurity OR c.relforcerowsecurity
  ) THEN RAISE EXCEPTION 'Q004 ACL target table type/owner/RLS differs from audited state'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname='howdi_offer_impressions_id_seq'
      AND c.relkind='S' AND c.relowner=(SELECT oid FROM pg_roles WHERE rolname='howdi_b0_dba')
  ) THEN RAISE EXCEPTION 'Q004 offers sequence type/owner differs from audited state'; END IF;
END
$guard$;

-- Customer wishlist contract. Identity is taken from the authenticated session
-- and every route query predicates on that user_id. No RLS or owner-column UPDATE.
GRANT SELECT (user_id, product_id, created_at) ON user_wishlist TO howdi_b0_runtime;
GRANT INSERT (user_id, product_id, product_name, product_data, updated_at) ON user_wishlist TO howdi_b0_runtime;
GRANT UPDATE (updated_at) ON user_wishlist TO howdi_b0_runtime;
GRANT DELETE ON user_wishlist TO howdi_b0_runtime;

-- Offers are public read-only catalog rows; personalization reads only the
-- listed target-rule columns. Customer tracking can append an impression only.
GRANT SELECT (id, title, description, offer_type, badge, promo_code, terms, audience,
  starts_at, ends_at, priority, is_active, created_at) ON howdi_offers TO howdi_b0_runtime;
GRANT SELECT (offer_id, rule_type, rule_value) ON howdi_offer_target_rules TO howdi_b0_runtime;
GRANT INSERT (offer_id, user_id, event_type) ON howdi_offer_impressions TO howdi_b0_runtime;
GRANT USAGE ON SEQUENCE howdi_offer_impressions_id_seq TO howdi_b0_runtime;

-- Home uses daily quotes and the signed-in Vibes recommendation exclusion.
GRANT SELECT (id, quote_text, author) ON howdi_connect_daily_quotes TO howdi_b0_runtime;
GRANT SELECT (blocker_user_id, blocked_creator_user_id) ON vibe_creator_blocks TO howdi_b0_runtime;
COMMIT;
