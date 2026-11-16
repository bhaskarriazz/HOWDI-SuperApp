-- Customer auth schema proposal. Migration 0036 remains HOLD; execute only through the canonical ledger.
CREATE TABLE customer_email_verification_tokens (
  id BIGSERIAL PRIMARY KEY, user_id BIGINT REFERENCES users(id), email VARCHAR(255) NOT NULL,
  token_hash CHAR(64) NOT NULL, expires_at TIMESTAMPTZ NOT NULL, used_at TIMESTAMPTZ,
  attempt_count INTEGER NOT NULL DEFAULT 0, last_sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE(token_hash)
);
CREATE INDEX customer_email_verification_email_idx ON customer_email_verification_tokens(LOWER(email),created_at DESC);
