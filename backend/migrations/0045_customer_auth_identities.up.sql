-- Google OIDC provider-subject binding. Proposal/source migration only;
-- do not apply until the database owner verifies the serving role and approves it.
-- Migration 0036 remains on HOLD and is not a dependency of this migration.
CREATE TABLE customer_auth_identities (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider VARCHAR(32) NOT NULL,
  issuer VARCHAR(255) NOT NULL,
  subject VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT customer_auth_identities_provider_ck CHECK (provider = 'google'),
  CONSTRAINT customer_auth_identities_issuer_ck CHECK (issuer = 'https://accounts.google.com'),
  CONSTRAINT customer_auth_identities_subject_ck CHECK (
    length(btrim(subject)) BETWEEN 1 AND 255 AND subject !~ '[[:cntrl:]]'
  ),
  CONSTRAINT customer_auth_identities_provider_subject_uq UNIQUE (provider, issuer, subject),
  CONSTRAINT customer_auth_identities_user_provider_uq UNIQUE (user_id, provider, issuer)
);

REVOKE ALL ON TABLE customer_auth_identities FROM PUBLIC;
REVOKE ALL ON SEQUENCE customer_auth_identities_id_seq FROM PUBLIC;

-- The verified serving role performs subject lookup, link insertion, and an
-- atomic minimal security-event append. It cannot mutate or read the audit log.
GRANT SELECT, INSERT ON TABLE customer_auth_identities TO howdi_b0_runtime;
GRANT USAGE ON SEQUENCE customer_auth_identities_id_seq TO howdi_b0_runtime;
GRANT INSERT ON TABLE user_security_events TO howdi_b0_runtime;
GRANT USAGE ON SEQUENCE user_security_events_id_seq TO howdi_b0_runtime;
