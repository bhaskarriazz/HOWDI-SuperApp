-- Q-004 additive synthetic-preview workflow. Run only as the approved preview DBA.
-- This is not migration 0036 and creates no production transport or money capability.
BEGIN;
DO $$ BEGIN IF current_database() !~ '_preview$' THEN RAISE EXCEPTION 'Preview database required'; END IF; END $$;
CREATE TABLE IF NOT EXISTS howdi_move_preview_providers (
  user_id BIGINT PRIMARY KEY REFERENCES users(id),
  categories TEXT[] NOT NULL CHECK(categories <@ ARRAY['ride','parcel','goods','crops','machinery']::TEXT[]),
  approved BOOLEAN NOT NULL DEFAULT FALSE,
  synthetic_only BOOLEAN NOT NULL DEFAULT TRUE CHECK(synthetic_only),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS howdi_move_preview_quotes (
  code TEXT PRIMARY KEY,
  customer_id BIGINT NOT NULL REFERENCES users(id),
  category TEXT NOT NULL CHECK(category IN ('ride','parcel','goods','crops','machinery')),
  payload JSONB NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS howdi_move_preview_requests (
  code TEXT PRIMARY KEY,
  customer_id BIGINT NOT NULL REFERENCES users(id),
  provider_id BIGINT REFERENCES users(id),
  quote_code TEXT NOT NULL UNIQUE REFERENCES howdi_move_preview_quotes(code),
  request_key TEXT NOT NULL,
  category TEXT NOT NULL CHECK(category IN ('ride','parcel','goods','crops','machinery')),
  payload JSONB NOT NULL,
  state TEXT NOT NULL DEFAULT 'requested' CHECK(state IN ('requested','assigned','in_transit','completed','cancelled')),
  scheduled_at TIMESTAMPTZ,
  synthetic_only BOOLEAN NOT NULL DEFAULT TRUE CHECK(synthetic_only),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(customer_id,request_key),
  CHECK(provider_id IS NULL OR provider_id<>customer_id)
);
CREATE INDEX IF NOT EXISTS howdi_move_preview_requests_customer_idx ON howdi_move_preview_requests(customer_id,created_at DESC);
CREATE INDEX IF NOT EXISTS howdi_move_preview_requests_provider_idx ON howdi_move_preview_requests(provider_id,created_at DESC);
CREATE TABLE IF NOT EXISTS howdi_move_preview_events (
  request_code TEXT NOT NULL REFERENCES howdi_move_preview_requests(code),
  state TEXT NOT NULL CHECK(state IN ('requested','assigned','in_transit','completed','cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
GRANT SELECT ON howdi_move_preview_providers TO howdi_b0_runtime;
GRANT SELECT,INSERT ON howdi_move_preview_quotes,howdi_move_preview_events TO howdi_b0_runtime;
GRANT SELECT,INSERT ON howdi_move_preview_requests TO howdi_b0_runtime;
GRANT UPDATE(provider_id,state,updated_at) ON howdi_move_preview_requests TO howdi_b0_runtime;
COMMIT;
