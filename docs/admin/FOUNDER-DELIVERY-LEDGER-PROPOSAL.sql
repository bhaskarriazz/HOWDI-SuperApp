-- Proposal only. DO NOT EXECUTE without separate DB-owner approval.
-- No migration number is assigned; migration 0036 remains HOLD.
CREATE TABLE howdi_founder_delivery_attempts (
  id BIGSERIAL PRIMARY KEY,
  request_id BIGINT NOT NULL,
  token_hash_fingerprint CHAR(16) NOT NULL,
  actor_ref VARCHAR(120) NOT NULL,
  authorization_ref VARCHAR(120) NOT NULL,
  idempotency_key VARCHAR(160) NOT NULL UNIQUE,
  recipient_hash CHAR(64) NOT NULL,
  state VARCHAR(16) NOT NULL CHECK (state IN ('sending','accepted','rejected','uncertain')),
  provider_code VARCHAR(40), provider_receipt_ref VARCHAR(120),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (request_id, token_hash_fingerprint)
);
CREATE TABLE howdi_founder_delivery_events (
  id BIGSERIAL PRIMARY KEY, attempt_id BIGINT NOT NULL REFERENCES howdi_founder_delivery_attempts(id),
  transition VARCHAR(24) NOT NULL, actor_ref VARCHAR(120) NOT NULL, provider_code VARCHAR(40),
  event_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(), previous_hash CHAR(64), event_hash CHAR(64) NOT NULL UNIQUE
);
-- Owner-only DDL/RLS/grants and claim/finish procedures must be reviewed before execution.
-- Runtime must not receive direct UPDATE/DELETE; procedures enforce state transitions:
-- sending -> accepted|rejected|uncertain, with uncertain requiring reconciliation.
