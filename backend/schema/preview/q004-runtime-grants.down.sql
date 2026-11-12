-- Exact rollback for Q004-2026-11-12-01, only after confirming no later ACL
-- change depends on these grants. It removes privileges granted by its .up.sql.
REVOKE SELECT ON TABLE
  howdi_connect_home_specials, howdi_connect_home_hero, vibe_stats,
  vendor_products, vendor_profiles, vendor_product_variants,
  howdi_shop_product_moderation_v162c
FROM howdi_b0_runtime;
REVOKE SELECT, INSERT, UPDATE ON TABLE howdi_connect_feed_sessions FROM howdi_b0_runtime;
REVOKE SELECT, INSERT ON TABLE howdi_public_refs FROM howdi_b0_runtime;
REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE howdi_shop_cart_items FROM howdi_b0_runtime;
REVOKE USAGE ON SEQUENCE howdi_shop_cart_items_id_seq FROM howdi_b0_runtime;
REVOKE SELECT, DELETE ON TABLE customer_notifications FROM howdi_b0_runtime;
REVOKE INSERT (user_id,notification_type,title,message,action_label,action_path,reference_type,reference_id)
  ON TABLE customer_notifications FROM howdi_b0_runtime;
REVOKE UPDATE (is_read,read_at) ON TABLE customer_notifications FROM howdi_b0_runtime;
REVOKE USAGE ON SEQUENCE customer_notifications_id_seq FROM howdi_b0_runtime;
REVOKE SELECT ON TABLE
  learning_courses, user_course_enrollments, learning_course_entitlements,
  learning_course_modules, learning_course_lessons,
  learning_teacher_course_assignments, learning_teacher_profiles,
  learning_live_bookings, learning_batches, learning_batch_memberships,
  learning_batch_sessions, learning_batch_session_attendance,
  user_learning_certificates, learning_policy_rules, learning_lesson_progress
FROM howdi_b0_runtime;
REVOKE SELECT ON TABLE user_onboarding, user_personas FROM howdi_b0_runtime;
