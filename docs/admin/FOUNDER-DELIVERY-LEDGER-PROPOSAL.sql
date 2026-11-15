-- Proposal only. DO NOT EXECUTE without separate DB-owner approval.
-- No migration number is assigned; migration 0036 remains HOLD.
-- Dependency (not currently present): owner-created howdi_founder_issuance_approvals
-- (request_id, operator_ref, authorization_ref, operation, status, expires_at),
-- protected from runtime roles. Claim fails closed until this authoritative source exists.
CREATE TABLE howdi_founder_issuance_approvals (
  id BIGSERIAL PRIMARY KEY, request_id BIGINT NOT NULL, operator_ref VARCHAR(120) NOT NULL,
  authorization_ref VARCHAR(120) NOT NULL, operation VARCHAR(32) NOT NULL,
  status VARCHAR(16) NOT NULL CHECK (status IN ('pending','approved','revoked','expired')),
  approver_ref VARCHAR(120) NOT NULL, audit_ref VARCHAR(160) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(), expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ, UNIQUE(request_id, authorization_ref)
);
CREATE OR REPLACE FUNCTION howdi_founder_delivery_event_payload(p_attempt_id BIGINT, p_transition VARCHAR, p_actor VARCHAR, p_code VARCHAR, p_prev_hash CHAR(64))
RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT jsonb_build_object('attempt_id',p_attempt_id,'transition',p_transition,'actor',COALESCE(p_actor,''),'code',COALESCE(p_code,''),'previous_hash',COALESCE(p_prev_hash,''))::text;
$$;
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
DECLARE existing_id BIGINT; existing_state VARCHAR; req_kind VARCHAR; req_status VARCHAR; req_operator VARCHAR; req_audit INT; founder_ok BOOLEAN;
BEGIN
  IF p_actor IS NULL OR p_auth IS NULL OR p_key IS NULL OR p_recipient_hash IS NULL THEN RAISE EXCEPTION 'INVALID_CLAIM'; END IF;
  SELECT r.kind,r.status,r.operator INTO req_kind,req_status,req_operator FROM howdi_staff_recovery_requests r WHERE r.id=p_request_id FOR UPDATE;
  IF to_regclass('public.howdi_founder_issuance_approvals') IS NULL THEN RAISE EXCEPTION 'AUTHORIZATION_APPROVAL_STORAGE_UNAVAILABLE'; END IF;
  SELECT COUNT(*)=1 INTO founder_ok FROM howdi_staff_recovery_requests r JOIN howdi_staff s ON s.id=r.staff_id
    WHERE r.id=p_request_id AND r.kind='reissue_invite' AND r.status='executed' AND s.role='founder' AND s.status='invited';
  SELECT COUNT(*)::int INTO req_audit FROM howdi_staff_audit WHERE action='FOUNDER_RECOVERY_EXECUTED' AND metadata->>'request'=p_request_id::text;
  IF NOT EXISTS (SELECT 1 FROM howdi_founder_issuance_approvals a WHERE a.request_id=p_request_id AND a.operator_ref=p_actor AND a.authorization_ref=p_auth AND a.operation='reissue_invite' AND a.status='approved' AND a.expires_at>clock_timestamp()) THEN RAISE EXCEPTION 'AUTHORIZATION_DENIED'; END IF;
  IF NOT founder_ok OR req_audit <> 1 OR p_actor <> req_operator THEN RAISE EXCEPTION 'AUTHORIZATION_DENIED'; END IF;
  SELECT a.id,a.state INTO existing_id,existing_state FROM howdi_founder_delivery_attempts a WHERE a.request_id=p_request_id ORDER BY a.id DESC LIMIT 1 FOR UPDATE;
  IF existing_id IS NOT NULL AND existing_state IN ('sending','accepted','uncertain') THEN status := 'duplicate'; delivery_id := existing_id; RETURN NEXT; RETURN; END IF;
  INSERT INTO howdi_founder_delivery_attempts(request_id,token_hash_fingerprint,actor_ref,authorization_ref,idempotency_key,recipient_hash,state)
  VALUES(p_request_id,p_fingerprint,p_actor,p_auth,p_key,p_recipient_hash,'sending')
  ON CONFLICT DO NOTHING;
  SELECT 'claimed'::text, a.id INTO status, delivery_id FROM howdi_founder_delivery_attempts a WHERE a.idempotency_key=p_key AND a.state='sending';
  IF delivery_id IS NULL THEN status := 'duplicate'; END IF;
  RETURN NEXT;
END $$;

CREATE OR REPLACE FUNCTION howdi_founder_delivery_finish(p_id BIGINT, p_outcome VARCHAR, p_code VARCHAR, p_receipt VARCHAR, p_actor VARCHAR, p_prev_hash CHAR(64))
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE old_state VARCHAR; canonical TEXT; computed CHAR(64); prior CHAR(64);
BEGIN
  IF p_outcome NOT IN ('accepted','rejected','uncertain') THEN RAISE EXCEPTION 'INVALID_OUTCOME'; END IF;
  SELECT state INTO old_state FROM howdi_founder_delivery_attempts WHERE id=p_id FOR UPDATE;
  IF old_state <> 'sending' THEN RAISE EXCEPTION 'INVALID_STATE_TRANSITION'; END IF;
  SELECT event_hash INTO prior FROM howdi_founder_delivery_events WHERE attempt_id=p_id ORDER BY id DESC LIMIT 1;
  IF COALESCE(prior,'') <> COALESCE(p_prev_hash,'') THEN RAISE EXCEPTION 'HASH_CHAIN_MISMATCH'; END IF;
  canonical := howdi_founder_delivery_event_payload(p_id,p_outcome,p_actor,p_code,p_prev_hash);
  computed := encode(digest(canonical,'sha256'),'hex');
  UPDATE howdi_founder_delivery_attempts SET state=p_outcome,provider_code=p_code,provider_receipt_ref=p_receipt,updated_at=clock_timestamp() WHERE id=p_id AND state='sending';
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_STATE_TRANSITION'; END IF;
  INSERT INTO howdi_founder_delivery_events(attempt_id,transition,actor_ref,provider_code,previous_hash,event_hash) VALUES(p_id,p_outcome,p_actor,p_code,p_prev_hash,computed);
END $$;

CREATE OR REPLACE FUNCTION howdi_founder_delivery_verify_chain(p_id BIGINT) RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e RECORD; attempt_state VARCHAR; prev CHAR(64); expected CHAR(64); n INT := 0;
BEGIN
  SELECT state INTO attempt_state FROM howdi_founder_delivery_attempts WHERE id=p_id;
  IF attempt_state IS NULL THEN RETURN FALSE; END IF;
  FOR e IN SELECT * FROM howdi_founder_delivery_events WHERE attempt_id=p_id ORDER BY id LOOP
    expected := encode(digest(howdi_founder_delivery_event_payload(e.attempt_id,e.transition,e.actor_ref,e.provider_code,e.previous_hash),'sha256'),'hex');
    IF COALESCE(e.previous_hash,'') <> COALESCE(prev,'') OR e.event_hash <> expected THEN RETURN FALSE; END IF;
    prev := e.event_hash; n := n + 1;
  END LOOP;
  RETURN n > 0 AND (SELECT transition FROM howdi_founder_delivery_events WHERE attempt_id=p_id ORDER BY id DESC LIMIT 1) = attempt_state;
END $$;

-- Enable RLS and deny direct runtime mutation. Owner executes grants after review.
ALTER TABLE howdi_founder_delivery_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_founder_delivery_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_founder_delivery_attempts FORCE ROW LEVEL SECURITY;
ALTER TABLE howdi_founder_delivery_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE howdi_founder_delivery_attempts, howdi_founder_delivery_events FROM PUBLIC;
REVOKE ALL ON FUNCTION howdi_founder_delivery_claim(BIGINT,CHAR,VARCHAR,VARCHAR,VARCHAR,CHAR) FROM PUBLIC;
REVOKE ALL ON FUNCTION howdi_founder_delivery_finish(BIGINT,VARCHAR,VARCHAR,VARCHAR,VARCHAR,CHAR) FROM PUBLIC;
REVOKE ALL ON FUNCTION howdi_founder_delivery_verify_chain(BIGINT) FROM PUBLIC;
-- Grant EXECUTE only to a dedicated recovery service role after owner review.
-- Do not grant these functions to howdi_b0_runtime or ordinary staff roles.
-- Retention/rollback: owner archives verified terminal rows after policy expiry, then
-- drops only these proposal objects; never revoke unrelated HOWDI privileges.
