-- Additive forward-only Subject, typed Relationship, and minimal Approval
-- foundation. Historical rows are deliberately not read or backfilled.
-- History-bearing foreign keys use RESTRICT, never destructive CASCADE.

CREATE TABLE IF NOT EXISTS subjects (
  id BIGSERIAL PRIMARY KEY,
  public_ref UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  organization_id BIGINT REFERENCES organizations(id) ON DELETE RESTRICT,
  person_user_id BIGINT UNIQUE REFERENCES users(id) ON DELETE RESTRICT,
  created_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  lifecycle_status TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (lifecycle_status IN ('ACTIVE','ARCHIVED')),
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) BETWEEN 16 AND 128),
  request_fingerprint CHAR(64) NOT NULL CHECK (request_fingerprint ~ '^[0-9a-f]{64}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (created_by_user_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS subjects_organization_status_idx
  ON subjects(organization_id, lifecycle_status);

CREATE TABLE IF NOT EXISTS subject_events (
  id BIGSERIAL PRIMARY KEY,
  subject_id BIGINT NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
  actor_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  event_kind TEXT NOT NULL CHECK (event_kind IN ('CREATED','PERSON_LINKED','ARCHIVED','RESTORED')),
  event_detail JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS subject_events_subject_time_idx
  ON subject_events(subject_id, created_at, id);

CREATE TABLE IF NOT EXISTS subject_relationships (
  id BIGSERIAL PRIMARY KEY,
  public_ref UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  subject_id BIGINT NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
  person_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  relationship_type TEXT NOT NULL CHECK (relationship_type IN ('GUARDIAN','CO_OWNER','DELEGATE')),
  lifecycle_status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (lifecycle_status IN ('PENDING','ACTIVE','REJECTED','REVOKED','EXPIRED')),
  scope TEXT[] NOT NULL CHECK (
    cardinality(scope) > 0 AND
    scope <@ ARRAY['subject.read','subject.manage','subject.claim']::text[]
  ),
  consent_evidence_digest CHAR(64) NOT NULL CHECK (consent_evidence_digest ~ '^[0-9a-f]{64}$'),
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) BETWEEN 16 AND 128),
  request_fingerprint CHAR(64) NOT NULL CHECK (request_fingerprint ~ '^[0-9a-f]{64}$'),
  created_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  verified_by_user_id BIGINT REFERENCES users(id) ON DELETE RESTRICT,
  effective_from TIMESTAMPTZ,
  effective_to TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  revoked_by_user_id BIGINT REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (effective_to IS NULL OR effective_from IS NULL OR effective_to >= effective_from),
  UNIQUE (subject_id, person_user_id, idempotency_key)
);
CREATE UNIQUE INDEX IF NOT EXISTS subject_relationship_one_current_episode
  ON subject_relationships(subject_id, person_user_id, relationship_type)
  WHERE lifecycle_status IN ('PENDING','ACTIVE');
CREATE INDEX IF NOT EXISTS subject_relationship_authority_idx
  ON subject_relationships(person_user_id, subject_id, lifecycle_status);

CREATE TABLE IF NOT EXISTS subject_relationship_events (
  id BIGSERIAL PRIMARY KEY,
  relationship_id BIGINT NOT NULL REFERENCES subject_relationships(id) ON DELETE RESTRICT,
  actor_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  event_kind TEXT NOT NULL CHECK (event_kind IN ('REQUESTED','APPROVED','REJECTED','REVOKED','EXPIRED')),
  event_detail JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS subject_relationship_events_time_idx
  ON subject_relationship_events(relationship_id, created_at, id);

-- Policies are versioned configuration. No active policy is seeded by this
-- migration: an unconfigured approval action fails closed. Resource-specific
-- route adapters must validate the referenced resource before requesting or
-- deciding an approval; polymorphic resource keys alone confer no authority.
CREATE TABLE IF NOT EXISTS approval_policies (
  id BIGSERIAL PRIMARY KEY,
  organization_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  resource_type TEXT NOT NULL CHECK (length(resource_type) BETWEEN 1 AND 80),
  action_key TEXT NOT NULL CHECK (length(action_key) BETWEEN 1 AND 100),
  policy_version INTEGER NOT NULL CHECK (policy_version > 0),
  request_permission_key TEXT NOT NULL CHECK (length(request_permission_key) BETWEEN 1 AND 120),
  decision_permission_key TEXT NOT NULL CHECK (length(decision_permission_key) BETWEEN 1 AND 120),
  allow_self_approval BOOLEAN NOT NULL DEFAULT FALSE,
  lifecycle_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (lifecycle_status IN ('ACTIVE','REVOKED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, resource_type, action_key, policy_version)
);
CREATE UNIQUE INDEX IF NOT EXISTS approval_policy_one_active_version
  ON approval_policies(organization_id, resource_type, action_key)
  WHERE lifecycle_status = 'ACTIVE';

CREATE TABLE IF NOT EXISTS approval_requests (
  id BIGSERIAL PRIMARY KEY,
  public_ref UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  organization_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  policy_id BIGINT NOT NULL REFERENCES approval_policies(id) ON DELETE RESTRICT,
  policy_version INTEGER NOT NULL CHECK (policy_version > 0),
  request_permission_key TEXT NOT NULL,
  decision_permission_key TEXT NOT NULL,
  allow_self_approval BOOLEAN NOT NULL,
  policy_snapshot JSONB NOT NULL,
  resource_type TEXT NOT NULL CHECK (length(resource_type) BETWEEN 1 AND 80),
  resource_ref TEXT NOT NULL CHECK (length(resource_ref) BETWEEN 1 AND 180),
  action_key TEXT NOT NULL CHECK (length(action_key) BETWEEN 1 AND 100),
  requester_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) BETWEEN 16 AND 128),
  request_fingerprint CHAR(64) NOT NULL CHECK (request_fingerprint ~ '^[0-9a-f]{64}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (requester_user_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS approval_requests_resource_idx
  ON approval_requests(organization_id, resource_type, resource_ref, action_key);

CREATE TABLE IF NOT EXISTS approval_request_events (
  id BIGSERIAL PRIMARY KEY,
  request_id BIGINT NOT NULL REFERENCES approval_requests(id) ON DELETE RESTRICT,
  sequence_no SMALLINT NOT NULL CHECK (sequence_no IN (1,2)),
  event_kind TEXT NOT NULL CHECK (event_kind IN ('REQUESTED','APPROVED','REJECTED')),
  actor_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  reason_code TEXT NOT NULL CHECK (length(reason_code) BETWEEN 1 AND 80),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (request_id, sequence_no),
  CHECK ((sequence_no = 1 AND event_kind = 'REQUESTED') OR
         (sequence_no = 2 AND event_kind IN ('APPROVED','REJECTED')))
);
CREATE INDEX IF NOT EXISTS approval_request_events_time_idx
  ON approval_request_events(request_id, sequence_no);

CREATE OR REPLACE FUNCTION howdi_reject_append_only_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'append-only evidence rows cannot be updated or deleted'
    USING ERRCODE = '55000';
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='subject_events_append_only' AND NOT tgisinternal) THEN
    CREATE TRIGGER subject_events_append_only BEFORE UPDATE OR DELETE ON subject_events
      FOR EACH ROW EXECUTE FUNCTION howdi_reject_append_only_mutation();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='subject_relationship_events_append_only' AND NOT tgisinternal) THEN
    CREATE TRIGGER subject_relationship_events_append_only BEFORE UPDATE OR DELETE ON subject_relationship_events
      FOR EACH ROW EXECUTE FUNCTION howdi_reject_append_only_mutation();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='approval_request_events_append_only' AND NOT tgisinternal) THEN
    CREATE TRIGGER approval_request_events_append_only BEFORE UPDATE OR DELETE ON approval_request_events
      FOR EACH ROW EXECUTE FUNCTION howdi_reject_append_only_mutation();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='approval_requests_append_only' AND NOT tgisinternal) THEN
    CREATE TRIGGER approval_requests_append_only BEFORE UPDATE OR DELETE ON approval_requests
      FOR EACH ROW EXECUTE FUNCTION howdi_reject_append_only_mutation();
  END IF;
END;
$$;
