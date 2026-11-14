-- Q-004 isolated preview only. Apply as howdi_b0_dba after verifying the
-- owner-prepared Admin schema. No schema CREATE/DDL or elevated attributes.
GRANT CONNECT ON DATABASE howdi_b0_preview TO howdi_b0_runtime;
GRANT USAGE ON SCHEMA public TO howdi_b0_runtime;

GRANT SELECT (
  id, staff_code, email, display_name, role, status, password_hash,
  invite_token_hash, invite_expires_at, mfa_secret_enc, mfa_pending_enc,
  mfa_enrolled_at, mfa_last_step, failed_attempts, locked_until,
  organization_id, created_at, updated_at
) ON TABLE public.howdi_staff TO howdi_b0_runtime;
GRANT INSERT (
  staff_code, email, display_name, role, organization_id, invite_token_hash,
  invite_expires_at, created_by_staff_id, created_by_shared
) ON TABLE public.howdi_staff TO howdi_b0_runtime;
GRANT UPDATE (
  password_hash, status, invite_token_hash, invite_expires_at, mfa_secret_enc,
  mfa_pending_enc, mfa_enrolled_at, mfa_last_step, failed_attempts,
  locked_until, updated_at
) ON TABLE public.howdi_staff TO howdi_b0_runtime;
GRANT USAGE ON SEQUENCE public.howdi_staff_id_seq TO howdi_b0_runtime;

GRANT SELECT (id, token_hash, staff_id, step, tries, expires_at, used, created_at)
  ON TABLE public.howdi_staff_pending TO howdi_b0_runtime;
GRANT INSERT (token_hash, staff_id, step, expires_at)
  ON TABLE public.howdi_staff_pending TO howdi_b0_runtime;
GRANT UPDATE (tries, used) ON TABLE public.howdi_staff_pending TO howdi_b0_runtime;

GRANT INSERT (actor_staff_id, actor_label, session_id, action, target_staff_id, organization_id, ip_address, metadata)
  ON TABLE public.howdi_staff_audit TO howdi_b0_runtime;
GRANT USAGE ON SEQUENCE public.howdi_staff_audit_id_seq TO howdi_b0_runtime;

GRANT SELECT (staff_id, action, organization_id, revoked_at)
  ON TABLE public.howdi_staff_grants TO howdi_b0_runtime;

GRANT SELECT (id, username, token_hash, ip_address, user_agent, is_active, created_at, last_seen_at,
  expires_at, revoked_at, revoked_reason, staff_id, auth_method, mfa_verified_at)
  ON TABLE public.howdi_admin_sessions TO howdi_b0_runtime;
GRANT INSERT (username, token_hash, ip_address, user_agent, expires_at, staff_id, auth_method, mfa_verified_at)
  ON TABLE public.howdi_admin_sessions TO howdi_b0_runtime;
GRANT UPDATE (is_active, last_seen_at, revoked_at, revoked_reason, mfa_verified_at)
  ON TABLE public.howdi_admin_sessions TO howdi_b0_runtime;

GRANT INSERT (session_id, username, action, method, path, ip_address, metadata)
  ON TABLE public.howdi_admin_security_audit TO howdi_b0_runtime;
GRANT USAGE ON SEQUENCE public.howdi_admin_security_audit_id_seq TO howdi_b0_runtime;

GRANT SELECT (id, staff_id, code_hash, created_at, used_at, key_id)
  ON TABLE public.howdi_staff_recovery_codes TO howdi_b0_runtime;
GRANT INSERT (staff_id, code_hash, key_id) ON TABLE public.howdi_staff_recovery_codes TO howdi_b0_runtime;
GRANT UPDATE (used_at) ON TABLE public.howdi_staff_recovery_codes TO howdi_b0_runtime;
GRANT USAGE ON SEQUENCE public.howdi_staff_recovery_codes_id_seq TO howdi_b0_runtime;
