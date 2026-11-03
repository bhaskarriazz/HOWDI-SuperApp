CREATE TYPE idempotency_status AS ENUM (
  'PROCESSING',
  'COMPLETED',
  'FAILED'
);

CREATE TABLE core_idempotency_records (
  user_id               BIGINT NOT NULL REFERENCES users(id),
  client_op_id          UUID NOT NULL,
  idempotency_key       VARCHAR(128) NOT NULL,
  action_type           VARCHAR(64) NOT NULL,
  request_hash          CHAR(64) NOT NULL,
  status                idempotency_status NOT NULL DEFAULT 'PROCESSING',
  response_status_code  SMALLINT NULL,
  response_headers      JSONB NULL,
  response_body         JSONB NULL,
  response_ref_id       VARCHAR(128) NULL,
  error_code            VARCHAR(64) NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at            TIMESTAMPTZ NOT NULL,

  PRIMARY KEY (user_id, client_op_id),
  CONSTRAINT core_idempotency_response_body_limit
    CHECK (
      response_body IS NULL
      OR octet_length(response_body::text) <= 32768
    )
);

CREATE UNIQUE INDEX core_idempotency_key_unique
  ON core_idempotency_records (user_id, action_type, idempotency_key);

CREATE INDEX core_idempotency_expiry
  ON core_idempotency_records (expires_at)
  WHERE status IN ('COMPLETED', 'FAILED');

CREATE TABLE core_outbox_events (
  id                    BIGSERIAL PRIMARY KEY,
  user_id               BIGINT NOT NULL REFERENCES users(id),
  event_key             VARCHAR(256) NOT NULL,
  event_type            VARCHAR(64) NOT NULL,
  payload               JSONB NOT NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at          TIMESTAMPTZ NULL,

  CONSTRAINT core_outbox_event_key_unique UNIQUE (user_id, event_key)
);

CREATE INDEX core_outbox_pending
  ON core_outbox_events (created_at)
  WHERE processed_at IS NULL;
