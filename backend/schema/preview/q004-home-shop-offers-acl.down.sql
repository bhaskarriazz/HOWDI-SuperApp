-- Exact reversal for q004-home-shop-offers-acl.up.sql; no object/data changes.
BEGIN;
DO $guard$
BEGIN
  IF current_database() <> 'howdi_b0_preview' OR current_user <> 'howdi_b0_dba' THEN
    RAISE EXCEPTION 'Q004 ACL rollback requires howdi_b0_preview as howdi_b0_dba';
  END IF;
END
$guard$;
REVOKE SELECT (user_id, product_id, created_at) ON user_wishlist FROM howdi_b0_runtime;
REVOKE INSERT (user_id, product_id, product_name, product_data, updated_at) ON user_wishlist FROM howdi_b0_runtime;
REVOKE UPDATE (updated_at) ON user_wishlist FROM howdi_b0_runtime;
REVOKE DELETE ON user_wishlist FROM howdi_b0_runtime;
REVOKE SELECT (id, title, description, offer_type, badge, promo_code, terms, audience,
  starts_at, ends_at, priority, is_active, created_at) ON howdi_offers FROM howdi_b0_runtime;
REVOKE SELECT (offer_id, rule_type, rule_value) ON howdi_offer_target_rules FROM howdi_b0_runtime;
REVOKE INSERT (offer_id, user_id, event_type) ON howdi_offer_impressions FROM howdi_b0_runtime;
REVOKE USAGE ON SEQUENCE howdi_offer_impressions_id_seq FROM howdi_b0_runtime;
REVOKE SELECT (id, quote_text, author) ON howdi_connect_daily_quotes FROM howdi_b0_runtime;
REVOKE SELECT (blocker_user_id, blocked_creator_user_id) ON vibe_creator_blocks FROM howdi_b0_runtime;
COMMIT;
