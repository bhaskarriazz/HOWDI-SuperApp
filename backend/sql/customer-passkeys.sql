-- Separate owner-reviewed provisioning. Never execute this in the application.
-- Before applying, the operator must establish the database identity and owner
-- independently and set howdi.passkey_provision_database to that exact database.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '15s';
DO $guard$
BEGIN
  IF current_setting('howdi.passkey_provision_database', true) IS DISTINCT FROM current_database()
     OR current_user <> 'howdi_b0_dba'
     OR (SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname = current_database()) <> current_user
     OR NOT EXISTS (
       SELECT FROM pg_roles WHERE rolname = 'howdi_b0_runtime' AND rolcanlogin
         AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)
     ) OR pg_has_role('howdi_b0_runtime', current_user, 'MEMBER')
     OR to_regclass('public.users') IS NULL
  THEN
    RAISE EXCEPTION 'Verify the Customer passkey database, owner, restricted role and identity schema';
  END IF;
END
$guard$;
CREATE TABLE public.howdi_customer_passkey_users (
  user_id BIGINT PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  user_handle TEXT NOT NULL UNIQUE CHECK (user_handle ~ '^[A-Za-z0-9_-]{43}$')
);
CREATE TABLE public.howdi_customer_passkeys (
  reference TEXT PRIMARY KEY CHECK (reference ~ '^[A-Za-z0-9_-]{43}$'),
  user_id BIGINT NOT NULL REFERENCES public.howdi_customer_passkey_users(user_id) ON DELETE CASCADE,
  credential_id TEXT NOT NULL UNIQUE CHECK (credential_id ~ '^[A-Za-z0-9_-]{1,1024}$'),
  public_key BYTEA NOT NULL,
  sign_count BIGINT NOT NULL CHECK (sign_count BETWEEN 0 AND 4294967295),
  transports TEXT[] NOT NULL,
  label TEXT NOT NULL CHECK (length(label) BETWEEN 1 AND 80),
  device_type TEXT NOT NULL CHECK (device_type IN ('singleDevice', 'multiDevice')),
  backed_up BOOLEAN NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ
);
CREATE INDEX howdi_customer_passkeys_owner_idx
  ON public.howdi_customer_passkeys(user_id, created_at DESC) WHERE revoked_at IS NULL;
CREATE TABLE public.howdi_customer_passkey_challenges (
  reference_hash TEXT PRIMARY KEY CHECK (reference_hash ~ '^[a-f0-9]{64}$'),
  kind TEXT NOT NULL CHECK (kind IN ('authenticate', 'register')),
  challenge TEXT NOT NULL,
  user_id BIGINT REFERENCES public.howdi_customer_passkey_users(user_id) ON DELETE CASCADE,
  session_ref TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  CHECK ((kind = 'register' AND user_id IS NOT NULL AND session_ref IS NOT NULL) OR
         (kind = 'authenticate' AND user_id IS NULL AND session_ref IS NULL))
);
CREATE INDEX howdi_customer_passkey_challenge_expiry_idx ON public.howdi_customer_passkey_challenges(expires_at);
REVOKE ALL ON public.howdi_customer_passkey_users, public.howdi_customer_passkeys,
  public.howdi_customer_passkey_challenges FROM PUBLIC, howdi_b0_runtime;
GRANT SELECT, INSERT ON public.howdi_customer_passkey_users TO howdi_b0_runtime;
GRANT SELECT, INSERT, UPDATE (label, sign_count, last_used_at, revoked_at, backed_up)
  ON public.howdi_customer_passkeys TO howdi_b0_runtime;
GRANT SELECT, INSERT, DELETE ON public.howdi_customer_passkey_challenges TO howdi_b0_runtime;
COMMIT;
