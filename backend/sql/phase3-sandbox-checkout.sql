-- Provision ONLY in an explicitly authorized disposable HOWDI *_preview database.
-- No production wallet, order, stock, vendor, address or payment table is touched.
BEGIN;
DO $$ BEGIN
  IF current_database() !~ '^howdi_[a-z0-9_]+_preview$' THEN
    RAISE EXCEPTION 'Dedicated HOWDI preview database required';
  END IF;
END $$;
CREATE TABLE IF NOT EXISTS howdi_sandbox_checkout_accounts (
  user_id BIGINT PRIMARY KEY CHECK(user_id>0),
  balance_paise BIGINT NOT NULL CHECK(balance_paise>=0 AND balance_paise<=200000)
);
CREATE TABLE IF NOT EXISTS howdi_sandbox_checkout_orders (
  code VARCHAR(28) PRIMARY KEY CHECK(code ~ '^SCX-[A-F0-9]{24}$'),
  user_id BIGINT NOT NULL REFERENCES howdi_sandbox_checkout_accounts(user_id),
  request_key VARCHAR(100) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  payload JSONB NOT NULL,
  state VARCHAR(30) NOT NULL CHECK(state IN ('simulated_paid','simulated_declined')),
  balance_after BIGINT NOT NULL CHECK(balance_after>=0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id,request_key)
);
CREATE INDEX IF NOT EXISTS howdi_sandbox_checkout_owner_idx ON howdi_sandbox_checkout_orders(user_id,created_at DESC);
COMMIT;
