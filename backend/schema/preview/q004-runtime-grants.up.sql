-- HOWDI B0 preview runtime ACL patch Q004-2026-11-12-01.
-- ACL-only, additive, reversible. Does not create/alter/drop schema objects.
-- Apply only to howdi_b0_preview as howdi_b0_dba. Do not pass through the
-- numbered Org migration runner. Migration 0036 remains HOLD.
DO $guard$
DECLARE missing text;
BEGIN
  IF current_database() <> 'howdi_b0_preview' OR current_user <> 'howdi_b0_dba' THEN
    RAISE EXCEPTION 'Q004 preview ACL patch requires howdi_b0_preview as howdi_b0_dba';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles
    WHERE rolname='howdi_b0_runtime' AND rolcanlogin
      AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole
      AND NOT rolreplication AND NOT rolbypassrls
  ) THEN RAISE EXCEPTION 'howdi_b0_runtime is missing or has unsafe role attributes'; END IF;
  SELECT string_agg(x.name, ', ') INTO missing
  FROM unnest(ARRAY[
    'public.howdi_connect_home_specials','public.howdi_connect_home_hero',
    'public.howdi_connect_feed_sessions','public.howdi_public_refs','public.vibe_stats',
    'public.vendor_products','public.vendor_profiles','public.vendor_product_variants',
    'public.howdi_shop_product_moderation_v162c','public.howdi_shop_cart_items','public.customer_notifications',
    'public.learning_courses','public.user_course_enrollments','public.learning_course_entitlements',
    'public.learning_course_modules','public.learning_course_lessons',
    'public.learning_teacher_course_assignments','public.learning_teacher_profiles',
    'public.learning_live_bookings','public.learning_batches','public.learning_batch_memberships',
    'public.learning_batch_sessions','public.learning_batch_session_attendance',
    'public.user_learning_certificates','public.learning_policy_rules','public.learning_lesson_progress',
    'public.user_onboarding','public.user_personas'
  ]) AS x(name)
  WHERE to_regclass(x.name) IS NULL;
  IF missing IS NOT NULL THEN RAISE EXCEPTION 'Q004 ACL target(s) missing: %', missing; END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(ARRAY[
      'public.howdi_connect_home_specials','public.howdi_connect_home_hero',
      'public.howdi_connect_feed_sessions','public.howdi_public_refs','public.vibe_stats',
      'public.vendor_products','public.vendor_profiles','public.vendor_product_variants',
      'public.howdi_shop_product_moderation_v162c','public.howdi_shop_cart_items','public.customer_notifications',
      'public.learning_courses','public.user_course_enrollments','public.learning_course_entitlements',
      'public.learning_course_modules','public.learning_course_lessons',
      'public.learning_teacher_course_assignments','public.learning_teacher_profiles',
      'public.learning_live_bookings','public.learning_batches','public.learning_batch_memberships',
      'public.learning_batch_sessions','public.learning_batch_session_attendance',
      'public.user_learning_certificates','public.learning_policy_rules','public.learning_lesson_progress',
      'public.user_onboarding','public.user_personas'
    ]) AS x(name)
    JOIN pg_class c ON c.oid=to_regclass(x.name)
    WHERE c.relkind <> 'r' OR c.relowner <> (SELECT oid FROM pg_roles WHERE rolname='howdi_b0_dba')
       OR c.relrowsecurity OR c.relforcerowsecurity
  ) THEN RAISE EXCEPTION 'Q004 ACL target ownership/type/RLS differs from audited preview state'; END IF;
END
$guard$;

GRANT SELECT ON TABLE
  howdi_connect_home_specials, howdi_connect_home_hero, vibe_stats,
  vendor_products, vendor_profiles, vendor_product_variants,
  howdi_shop_product_moderation_v162c
TO howdi_b0_runtime;
GRANT SELECT, INSERT, UPDATE ON TABLE howdi_connect_feed_sessions TO howdi_b0_runtime;
GRANT SELECT, INSERT ON TABLE howdi_public_refs TO howdi_b0_runtime;
-- Per-customer saved-cart persistence only. This grants no order, checkout,
-- payment, fulfillment, or financial capability; MONEY_DISABLED remains true.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE howdi_shop_cart_items TO howdi_b0_runtime;
GRANT USAGE ON SEQUENCE howdi_shop_cart_items_id_seq TO howdi_b0_runtime;
-- Customer notifications are session-scoped in the route guard. Column-limited
-- writes support create/read-state only; no privilege is granted on ownership
-- fields during UPDATE, and the API always derives user_id from the session.
GRANT SELECT, DELETE ON TABLE customer_notifications TO howdi_b0_runtime;
GRANT INSERT (user_id,notification_type,title,message,action_label,action_path,reference_type,reference_id)
  ON TABLE customer_notifications TO howdi_b0_runtime;
GRANT UPDATE (is_read,read_at) ON TABLE customer_notifications TO howdi_b0_runtime;
GRANT USAGE ON SEQUENCE customer_notifications_id_seq TO howdi_b0_runtime;

-- Learn customer reads only. No enrollment, entitlement, purchase, lesson-progress,
-- teacher, or payment writes are enabled by this patch.
GRANT SELECT ON TABLE
  learning_courses, user_course_enrollments, learning_course_entitlements,
  learning_course_modules, learning_course_lessons,
  learning_teacher_course_assignments, learning_teacher_profiles,
  learning_live_bookings, learning_batches, learning_batch_memberships,
  learning_batch_sessions, learning_batch_session_attendance,
  user_learning_certificates, learning_policy_rules, learning_lesson_progress
TO howdi_b0_runtime;
-- These are account-scoped reads in GET /api/onboarding/state. Persona writes
-- and role grants remain unavailable to this runtime ACL patch.
GRANT SELECT ON TABLE user_onboarding, user_personas TO howdi_b0_runtime;
