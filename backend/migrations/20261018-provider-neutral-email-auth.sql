-- Forward-only email identifier and purpose-bound OTP authority.
-- Existing users remain the canonical human identity; legacy addresses are
-- recorded as unverified until mailbox possession is demonstrated.
BEGIN;
ALTER TABLE auth_federated_identities ADD COLUMN IF NOT EXISTS email_normalized TEXT;
ALTER TABLE auth_federated_identities ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE;

DO $$
BEGIN
  IF to_regclass('public.users') IS NULL OR to_regclass('public.user_sessions') IS NULL THEN
    RAISE EXCEPTION 'EMAIL_AUTH_REQUIRES_CANONICAL_USERS_AND_USER_SESSIONS';
  END IF;
  IF EXISTS (
    SELECT normalize(lower(btrim(email)), NFC) FROM users
    WHERE email IS NOT NULL AND btrim(email) <> ''
      AND email ~ '^[^[:space:]@<>(),;:]+@[^[:space:]@<>(),;:]+\.[^[:space:]@<>(),;:]+$'
    GROUP BY normalize(lower(btrim(email)), NFC) HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'EMAIL_AUTH_LEGACY_CASEFOLD_COLLISION_REQUIRES_REVIEW';
  END IF;
  IF EXISTS (
    SELECT 1 FROM users WHERE email IS NOT NULL AND btrim(email) <> ''
      AND email !~ '^[^[:space:]@<>(),;:]+@[^[:space:]@<>(),;:]+\.[^[:space:]@<>(),;:]+$'
  ) THEN
    RAISE EXCEPTION 'EMAIL_AUTH_INVALID_LEGACY_IDENTIFIER_REQUIRES_REVIEW';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS auth_email_identifiers (
  email_normalized TEXT PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  status TEXT NOT NULL CHECK (status IN ('LEGACY_UNVERIFIED','VERIFIED','RETIRED')),
  source TEXT NOT NULL CHECK (source IN ('LEGACY_IMPORT','EMAIL_OTP_LOGIN','EMAIL_OTP_SIGNUP','EMAIL_OTP_LINK','EMAIL_OTP_LEGACY_CONFIRM')),
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  retired_at TIMESTAMPTZ,
  CHECK ((status='VERIFIED' AND verified_at IS NOT NULL) OR status<>'VERIFIED')
);
CREATE INDEX IF NOT EXISTS auth_email_identifiers_user_idx ON auth_email_identifiers(user_id,status);
CREATE TABLE IF NOT EXISTS auth_email_identifier_events (
  id BIGSERIAL PRIMARY KEY,
  email_normalized TEXT NOT NULL,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  actor_user_id BIGINT REFERENCES users(id) ON DELETE RESTRICT,
  session_id UUID REFERENCES user_sessions(id) ON DELETE RESTRICT,
  event_type TEXT NOT NULL CHECK (event_type IN ('LEGACY_IMPORTED','VERIFIED_LOGIN','LINKED','REVERIFIED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS auth_email_identifier_events_user_idx ON auth_email_identifier_events(user_id,created_at DESC);

INSERT INTO auth_email_identifiers(email_normalized,user_id,status,source)
SELECT normalize(lower(btrim(u.email)), NFC),u.id,'LEGACY_UNVERIFIED','LEGACY_IMPORT'
FROM users u
WHERE u.email IS NOT NULL AND btrim(u.email) <> ''
  AND u.email ~ '^[^[:space:]@<>(),;:]+@[^[:space:]@<>(),;:]+\.[^[:space:]@<>(),;:]+$'
ON CONFLICT (email_normalized) DO NOTHING;
INSERT INTO auth_email_identifier_events(email_normalized,user_id,event_type)
SELECT i.email_normalized,i.user_id,'LEGACY_IMPORTED'
FROM auth_email_identifiers i
WHERE i.source='LEGACY_IMPORT'
  AND NOT EXISTS (SELECT 1 FROM auth_email_identifier_events e
                  WHERE e.email_normalized=i.email_normalized AND e.event_type='LEGACY_IMPORTED');

CREATE TABLE IF NOT EXISTS auth_email_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email_normalized TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('LOGIN','LINK_EMAIL')),
  user_id BIGINT REFERENCES users(id) ON DELETE RESTRICT,
  session_id UUID REFERENCES user_sessions(id) ON DELETE RESTRICT,
  code_hash CHAR(64) NOT NULL CHECK (code_hash ~ '^[0-9a-f]{64}$'),
  request_fingerprint CHAR(32) NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts > 0),
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((purpose='LOGIN' AND user_id IS NULL AND session_id IS NULL) OR
         (purpose='LINK_EMAIL' AND user_id IS NOT NULL AND session_id IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS auth_email_login_one_live
  ON auth_email_challenges(email_normalized) WHERE purpose='LOGIN' AND consumed_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS auth_email_link_one_live
  ON auth_email_challenges(email_normalized,user_id,session_id) WHERE purpose='LINK_EMAIL' AND consumed_at IS NULL;
CREATE INDEX IF NOT EXISTS auth_email_challenges_rate_idx ON auth_email_challenges(email_normalized,purpose,created_at DESC);
CREATE INDEX IF NOT EXISTS auth_email_challenges_ip_rate_idx ON auth_email_challenges(request_fingerprint,created_at DESC);

COMMIT;
