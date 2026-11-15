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
-- Owner-only DDL/RLS/grants and procedures below must be reviewed before execution.
ALTER TABLE howdi_founder_delivery_attempts ADD CONSTRAINT howdi_delivery_state_guard CHECK (state IN ('sending','accepted','rejected','uncertain'));
CREATE UNIQUE INDEX howdi_delivery_one_active_claim ON howdi_founder_delivery_attempts(request_id) WHERE state IN ('sending','accepted','uncertain');

CREATE OR REPLACE FUNCTION howdi_founder_delivery_claim(p_request_id BIGINT, p_fingerprint CHAR(16), p_actor VARCHAR, p_auth VARCHAR, p_key VARCHAR, p_recipient_hash CHAR(64))
RETURNS TABLE(status TEXT, delivery_id BIGINT) LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_actor IS NULL OR p_auth IS NULL OR p_key IS NULL OR p_recipient_hash IS NULL THEN RAISE EXCEPTION 'INVALID_CLAIM'; END IF;
  INSERT INTO howdi_founder_delivery_attempts(request_id,token_hash_fingerprint,actor_ref,authorization_ref,idempotency_key,recipient_hash,state)
  VALUES(p_request_id,p_fingerprint,p_actor,p_auth,p_key,p_recipient_hash,'sending')
  ON CONFLICT DO NOTHING;
  SELECT 'claimed', id INTO status, delivery_id FROM howdi_founder_delivery_attempts WHERE idempotency_key=p_key AND state='sending';
  IF delivery_id IS NULL THEN status := 'duplicate'; END IF;
  RETURN NEXT;
END $$;

CREATE OR REPLACE FUNCTION howdi_founder_delivery_finish(p_id BIGINT, p_outcome VARCHAR, p_code VARCHAR, p_receipt VARCHAR, p_actor VARCHAR, p_prev_hash CHAR(64), p_event_hash CHAR(64))
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_outcome NOT IN ('accepted','rejected','uncertain') THEN RAISE EXCEPTION 'INVALID_OUTCOME'; END IF;
  UPDATE howdi_founder_delivery_attempts SET state=p_outcome,provider_code=p_code,provider_receipt_ref=p_receipt,updated_at=clock_timestamp() WHERE id=p_id AND state='sending';
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_STATE_TRANSITION'; END IF;
  INSERT INTO howdi_founder_delivery_events(attempt_id,transition,actor_ref,provider_code,previous_hash,event_hash) VALUES(p_id,p_outcome,p_actor,p_code,p_prev_hash,p_event_hash);
END $$;

CREATE OR REPLACE FUNCTION howdi_founder_delivery_verify_chain(p_id BIGINT) RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT COUNT(*) > 0 AND bool_and(event_hash IS NOT NULL)
  FROM howdi_founder_delivery_events WHERE attempt_id=p_id;
$$;

-- Enable RLS and deny direct runtime mutation. Owner executes grants after review.
ALTER TABLE howdi_founder_delivery_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_founder_delivery_events ENABLE ROW LEVEL SECURITY;
-- GRANT EXECUTE ON FUNCTION ... TO howdi_b0_runtime; (exact runtime role to be confirmed)
-- REVOKE INSERT, UPDATE, DELETE ON TABLE ... FROM howdi_b0_runtime;
-- Retention/rollback: owner archives verified terminal rows after policy expiry, then
-- drops only these proposal objects; never revoke unrelated HOWDI privileges.
