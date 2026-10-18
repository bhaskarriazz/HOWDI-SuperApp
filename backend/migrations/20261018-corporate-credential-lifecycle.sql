-- Additive, forward-only corporate credential lifecycle.
-- A configured company domain proves organization administration scope only;
-- it never creates a HOWDI identity or membership.
BEGIN;

ALTER TABLE auth_email_identifiers
  ADD COLUMN IF NOT EXISTS identifier_kind TEXT NOT NULL DEFAULT 'PERSONAL';
ALTER TABLE auth_email_identifiers
  DROP CONSTRAINT IF EXISTS auth_email_identifiers_identifier_kind_check;
ALTER TABLE auth_email_identifiers
  ADD CONSTRAINT auth_email_identifiers_identifier_kind_check
  CHECK (identifier_kind IN ('PERSONAL','ORGANIZATION_MANAGED'));
ALTER TABLE auth_email_identifiers
  DROP CONSTRAINT IF EXISTS auth_email_identifiers_source_check;
ALTER TABLE auth_email_identifiers
  ADD CONSTRAINT auth_email_identifiers_source_check
  CHECK (source IN ('LEGACY_IMPORT','EMAIL_OTP_LOGIN','EMAIL_OTP_SIGNUP','EMAIL_OTP_LINK','EMAIL_OTP_LEGACY_CONFIRM','EMAIL_OTP_CORPORATE_REASSIGN'));

ALTER TABLE auth_recovery_challenges ADD COLUMN IF NOT EXISTS email_normalized TEXT;
CREATE INDEX IF NOT EXISTS auth_recovery_email_open_idx
  ON auth_recovery_challenges(email_normalized,user_id) WHERE consumed_at IS NULL;

CREATE TABLE IF NOT EXISTS organization_managed_email_domains (
  domain TEXT PRIMARY KEY CHECK (domain=lower(domain) AND domain !~ '[^a-z0-9.-]' AND position('.' in domain)>1),
  organization_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  lifecycle_status TEXT NOT NULL CHECK (lifecycle_status IN ('VERIFIED','SUSPENDED','REVOKED')),
  verification_method TEXT NOT NULL CHECK (verification_method IN ('TRUSTED_ADMIN_CONFIGURATION','DNS_PROOF','ENTERPRISE_IDP')),
  verification_reference_digest CHAR(64) CHECK (verification_reference_digest IS NULL OR verification_reference_digest ~ '^[0-9a-f]{64}$'),
  configured_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  configured_by_membership_episode_id BIGINT NOT NULL REFERENCES organization_membership_episodes(id) ON DELETE RESTRICT,
  verified_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(domain,organization_id)
);
CREATE INDEX IF NOT EXISTS organization_managed_email_domains_org_idx
  ON organization_managed_email_domains(organization_id,lifecycle_status);
CREATE UNIQUE INDEX IF NOT EXISTS organization_membership_org_id_user_scope_idx
  ON organization_membership_episodes(organization_id,id,user_id);

CREATE TABLE IF NOT EXISTS organization_membership_lifecycle_events (
  id BIGSERIAL PRIMARY KEY,
  organization_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  membership_episode_id BIGINT NOT NULL REFERENCES organization_membership_episodes(id) ON DELETE RESTRICT,
  subject_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  actor_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  actor_membership_episode_id BIGINT NOT NULL REFERENCES organization_membership_episodes(id) ON DELETE RESTRICT,
  actor_session_id UUID NOT NULL REFERENCES user_sessions(id) ON DELETE RESTRICT,
  event_type TEXT NOT NULL CHECK(event_type IN ('PROVISIONED','REJOINED','SUSPENDED','REVOKED')),
  prior_status TEXT NOT NULL CHECK(prior_status IN ('NONE','INVITED','ACTIVE','SUSPENDED')),
  reason_code TEXT NOT NULL CHECK(length(reason_code) BETWEEN 1 AND 80),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY(organization_id,membership_episode_id,subject_user_id)
    REFERENCES organization_membership_episodes(organization_id,id,user_id) ON DELETE RESTRICT,
  FOREIGN KEY(organization_id,actor_membership_episode_id,actor_user_id)
    REFERENCES organization_membership_episodes(organization_id,id,user_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS organization_membership_lifecycle_events_subject_idx
  ON organization_membership_lifecycle_events(organization_id,subject_user_id,created_at,id);

CREATE OR REPLACE FUNCTION reject_organization_membership_lifecycle_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'ORGANIZATION_MEMBERSHIP_LIFECYCLE_EVENTS_APPEND_ONLY';
END $$;
DROP TRIGGER IF EXISTS organization_membership_lifecycle_events_immutable ON organization_membership_lifecycle_events;
CREATE TRIGGER organization_membership_lifecycle_events_immutable
  BEFORE UPDATE OR DELETE ON organization_membership_lifecycle_events
  FOR EACH ROW EXECUTE FUNCTION reject_organization_membership_lifecycle_event_mutation();

CREATE TABLE IF NOT EXISTS auth_corporate_email_reassignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email_normalized TEXT NOT NULL,
  organization_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  previous_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  new_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  provisioned_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  provisioned_by_membership_episode_id BIGINT NOT NULL REFERENCES organization_membership_episodes(id) ON DELETE RESTRICT,
  provisioned_by_session_id UUID NOT NULL REFERENCES user_sessions(id) ON DELETE RESTRICT,
  lifecycle_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (lifecycle_status IN ('PENDING','VERIFIED','CANCELLED','EXPIRED')),
  expires_at TIMESTAMPTZ NOT NULL,
  verified_at TIMESTAMPTZ,
  verified_by_session_id UUID REFERENCES user_sessions(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (previous_user_id<>new_user_id),
  CHECK ((lifecycle_status='VERIFIED' AND verified_at IS NOT NULL) OR lifecycle_status<>'VERIFIED')
);
CREATE UNIQUE INDEX IF NOT EXISTS auth_corporate_email_one_pending
  ON auth_corporate_email_reassignments(email_normalized) WHERE lifecycle_status='PENDING';
CREATE INDEX IF NOT EXISTS auth_corporate_email_reassignment_target_idx
  ON auth_corporate_email_reassignments(new_user_id,lifecycle_status,expires_at);

CREATE TABLE IF NOT EXISTS auth_corporate_email_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reassignment_id UUID NOT NULL REFERENCES auth_corporate_email_reassignments(id) ON DELETE RESTRICT,
  email_normalized TEXT NOT NULL,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  session_id UUID NOT NULL REFERENCES user_sessions(id) ON DELETE RESTRICT,
  code_hash CHAR(64) NOT NULL CHECK (code_hash ~ '^[0-9a-f]{64}$'),
  request_fingerprint CHAR(32) NOT NULL CHECK (request_fingerprint ~ '^[0-9a-f]{32}$'),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts>=0),
  max_attempts INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts>0),
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS auth_corporate_email_one_live_challenge
  ON auth_corporate_email_challenges(email_normalized) WHERE consumed_at IS NULL;
CREATE INDEX IF NOT EXISTS auth_corporate_email_challenge_rate_idx
  ON auth_corporate_email_challenges(request_fingerprint,created_at DESC);

CREATE TABLE IF NOT EXISTS auth_corporate_email_ownership_events (
  id BIGSERIAL PRIMARY KEY,
  email_normalized TEXT NOT NULL,
  organization_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  event_type TEXT NOT NULL CHECK (event_type IN ('RETIRED','REASSIGNMENT_PROVISIONED','OWNERSHIP_REASSIGNED')),
  previous_user_id BIGINT REFERENCES users(id) ON DELETE RESTRICT,
  new_user_id BIGINT REFERENCES users(id) ON DELETE RESTRICT,
  actor_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  actor_membership_episode_id BIGINT NOT NULL REFERENCES organization_membership_episodes(id) ON DELETE RESTRICT,
  actor_session_id UUID NOT NULL REFERENCES user_sessions(id) ON DELETE RESTRICT,
  reassignment_id UUID REFERENCES auth_corporate_email_reassignments(id) ON DELETE RESTRICT,
  event_detail JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(event_detail)='object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (previous_user_id IS DISTINCT FROM new_user_id)
);
CREATE INDEX IF NOT EXISTS auth_corporate_email_ownership_history_idx
  ON auth_corporate_email_ownership_events(email_normalized,created_at,id);

CREATE OR REPLACE FUNCTION reject_auth_corporate_email_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'AUTH_CORPORATE_EMAIL_OWNERSHIP_EVENTS_APPEND_ONLY';
END $$;
DROP TRIGGER IF EXISTS auth_corporate_email_ownership_events_immutable ON auth_corporate_email_ownership_events;
CREATE TRIGGER auth_corporate_email_ownership_events_immutable
  BEFORE UPDATE OR DELETE ON auth_corporate_email_ownership_events
  FOR EACH ROW EXECUTE FUNCTION reject_auth_corporate_email_event_mutation();

COMMIT;
