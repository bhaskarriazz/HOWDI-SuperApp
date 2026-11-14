-- Revoke only the privileges introduced by q004-admin-runtime-grants.up.sql.
REVOKE CONNECT ON DATABASE howdi_b0_preview FROM howdi_b0_runtime;
REVOKE USAGE ON SCHEMA public FROM howdi_b0_runtime;
REVOKE SELECT (id, staff_code, email, display_name, role, status, password_hash,
  invite_token_hash, invite_expires_at, mfa_secret_enc, mfa_pending_enc, mfa_enrolled_at,
  mfa_last_step, failed_attempts, locked_until, organization_id, created_at, updated_at),
  INSERT (staff_code, email, display_name, role, organization_id, invite_token_hash,
  invite_expires_at, created_by_staff_id, created_by_shared),
  UPDATE (password_hash, status, invite_token_hash, invite_expires_at, mfa_secret_enc,
  mfa_pending_enc, mfa_enrolled_at, mfa_last_step, failed_attempts, locked_until, updated_at)
  ON TABLE public.howdi_staff FROM howdi_b0_runtime;
REVOKE USAGE ON SEQUENCE public.howdi_staff_id_seq FROM howdi_b0_runtime;
REVOKE SELECT (id, token_hash, staff_id, step, tries, expires_at, used, created_at),
  INSERT (token_hash, staff_id, step, expires_at), UPDATE (tries, used)
  ON TABLE public.howdi_staff_pending FROM howdi_b0_runtime;
REVOKE INSERT (actor_staff_id, actor_label, session_id, action, target_staff_id, organization_id, ip_address, metadata)
  ON TABLE public.howdi_staff_audit FROM howdi_b0_runtime;
REVOKE USAGE ON SEQUENCE public.howdi_staff_audit_id_seq FROM howdi_b0_runtime;
REVOKE SELECT (staff_id, action, organization_id, revoked_at) ON TABLE public.howdi_staff_grants FROM howdi_b0_runtime;
REVOKE SELECT (id, username, token_hash, ip_address, user_agent, is_active, created_at, last_seen_at,
  expires_at, revoked_at, revoked_reason, staff_id, auth_method, mfa_verified_at),
  INSERT (username, token_hash, ip_address, user_agent, expires_at, staff_id, auth_method, mfa_verified_at),
  UPDATE (is_active, last_seen_at, revoked_at, revoked_reason, mfa_verified_at)
  ON TABLE public.howdi_admin_sessions FROM howdi_b0_runtime;
REVOKE INSERT (session_id, username, action, method, path, ip_address, metadata)
  ON TABLE public.howdi_admin_security_audit FROM howdi_b0_runtime;
REVOKE USAGE ON SEQUENCE public.howdi_admin_security_audit_id_seq FROM howdi_b0_runtime;
REVOKE SELECT (id, staff_id, code_hash, created_at, used_at, key_id),
  INSERT (staff_id, code_hash, key_id), UPDATE (used_at)
  ON TABLE public.howdi_staff_recovery_codes FROM howdi_b0_runtime;
REVOKE USAGE ON SEQUENCE public.howdi_staff_recovery_codes_id_seq FROM howdi_b0_runtime;
