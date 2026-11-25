-- Owner-run schema for Razorpay Test / Cashfree Sandbox orders only.
-- This is not a production payment migration and must not be run on persistent preview.
BEGIN;
SET LOCAL search_path = pg_catalog, public;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '15s';

DO $guard$
DECLARE
  db_owner TEXT;
BEGIN
  SELECT pg_get_userbyid(datdba) INTO db_owner FROM pg_database WHERE datname=current_database();
  IF current_database() IN ('howdi_b0_preview','howdi_b0_runtime') OR NOT (
      current_database() IN ('howdi_disposable_preview','howdi_sandbox_preview') OR
      current_database() ~ '^howdi_disposable_[a-z0-9_]+$'
    ) OR current_user IS DISTINCT FROM db_owner OR current_user IS DISTINCT FROM 'howdi_b0_dba'
    OR NOT pg_catalog.has_schema_privilege(current_user,'public','CREATE')
    OR to_regclass('public.users') IS NULL
    OR to_regclass('public.howdi_sandbox_checkout_accounts') IS NULL
    OR to_regclass('public.howdi_sandbox_checkout_orders') IS NULL
    OR to_regclass('public.howdi_sandbox_provider_orders') IS NOT NULL
    OR to_regclass('public.howdi_sandbox_provider_events') IS NOT NULL
    OR to_regclass('public.howdi_sandbox_provider_refunds') IS NOT NULL
    OR to_regclass('public.howdi_sandbox_provider_refund_events') IS NOT NULL
    OR NOT pg_catalog.has_column_privilege(current_user,'public.users','id','REFERENCES')
    OR NOT EXISTS (
      SELECT FROM pg_roles WHERE rolname='howdi_b0_runtime' AND rolcanlogin
        AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)
    ) OR pg_has_role('howdi_b0_runtime', current_user, 'MEMBER')
  THEN RAISE EXCEPTION 'Verified disposable database owner, existing sandbox schema and restricted runtime role required';
  END IF;
END
$guard$;

CREATE TABLE public.howdi_sandbox_provider_orders (
  code VARCHAR(28) PRIMARY KEY CHECK (code ~ '^SCP-[A-F0-9]{24}$'),
  user_id BIGINT NOT NULL REFERENCES public.users(id),
  request_key VARCHAR(100) NOT NULL CHECK (request_key ~ '^[A-Za-z0-9_-]{16,100}$'),
  request_hash CHAR(64) NOT NULL CHECK (request_hash ~ '^[a-f0-9]{64}$'),
  provider VARCHAR(32) NOT NULL CHECK (provider IN ('razorpay_test','cashfree_sandbox')),
  items JSONB NOT NULL CHECK (jsonb_typeof(items)='array'),
  total_paise BIGINT NOT NULL CHECK (total_paise>=100),
  currency CHAR(3) NOT NULL CHECK (currency='INR'),
  state VARCHAR(16) NOT NULL CHECK (state IN ('creating','pending','paid','declined','failed','expired','uncertain','cancelled')),
  provider_order_id VARCHAR(100),
  payment_session_id VARCHAR(2048),
  provider_payment_id VARCHAR(100),
  last_verified_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id,request_key),
  UNIQUE(provider,provider_order_id),
  UNIQUE(code,user_id),
  CHECK (provider <> 'razorpay_test' OR payment_session_id IS NULL),
  CHECK (state NOT IN ('pending','paid') OR provider_order_id IS NOT NULL),
  CHECK (provider <> 'cashfree_sandbox' OR state NOT IN ('pending','paid') OR payment_session_id IS NOT NULL)
);
CREATE INDEX howdi_sandbox_provider_orders_owner_idx
  ON public.howdi_sandbox_provider_orders(user_id,created_at DESC);
COMMENT ON TABLE public.howdi_sandbox_provider_orders IS 'howdi-sandbox-provider-orders-v2';

CREATE TABLE public.howdi_sandbox_provider_events (
  provider VARCHAR(32) NOT NULL CHECK (provider IN ('razorpay_test','cashfree_sandbox')),
  event_id VARCHAR(128) NOT NULL,
  order_code VARCHAR(28) NOT NULL,
  payload_sha256 CHAR(64) NOT NULL CHECK (payload_sha256 ~ '^[a-f0-9]{64}$'),
  verified_state VARCHAR(16) NOT NULL CHECK (verified_state IN ('pending','paid','declined','failed','expired','uncertain','cancelled')),
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(provider,event_id)
);
CREATE INDEX howdi_sandbox_provider_events_order_idx
  ON public.howdi_sandbox_provider_events(order_code,received_at DESC);
COMMENT ON TABLE public.howdi_sandbox_provider_events IS 'howdi-sandbox-provider-events-v2';

CREATE TABLE public.howdi_sandbox_provider_refunds (
  code VARCHAR(28) PRIMARY KEY CHECK (code ~ '^SFR-[A-F0-9]{24}$'),
  user_id BIGINT NOT NULL REFERENCES public.users(id),
  order_code VARCHAR(28) NOT NULL REFERENCES public.howdi_sandbox_provider_orders(code),
  request_key VARCHAR(100) NOT NULL CHECK (request_key ~ '^[A-Za-z0-9_-]{16,100}$'),
  request_hash CHAR(64) NOT NULL CHECK (request_hash ~ '^[a-f0-9]{64}$'),
  provider VARCHAR(32) NOT NULL CHECK (provider IN ('razorpay_test','cashfree_sandbox')),
  provider_payment_id VARCHAR(100) NOT NULL,
  provider_refund_id VARCHAR(100),
  amount_paise BIGINT NOT NULL CHECK (amount_paise>=100),
  currency CHAR(3) NOT NULL CHECK (currency='INR'),
  state VARCHAR(16) NOT NULL CHECK (state IN ('creating','pending','succeeded','failed','uncertain')),
  last_verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id,request_key),
  UNIQUE(provider,provider_refund_id),
  FOREIGN KEY(order_code,user_id) REFERENCES public.howdi_sandbox_provider_orders(code,user_id),
  CHECK (provider <> 'cashfree_sandbox' OR provider_refund_id IS NOT NULL)
);
CREATE INDEX howdi_sandbox_provider_refunds_order_idx
  ON public.howdi_sandbox_provider_refunds(order_code,created_at DESC);
COMMENT ON TABLE public.howdi_sandbox_provider_refunds IS 'howdi-sandbox-provider-refunds-v1';

CREATE TABLE public.howdi_sandbox_provider_refund_events (
  provider VARCHAR(32) NOT NULL CHECK (provider IN ('razorpay_test','cashfree_sandbox')),
  event_id VARCHAR(128) NOT NULL,
  refund_code VARCHAR(28) NOT NULL REFERENCES public.howdi_sandbox_provider_refunds(code),
  payload_sha256 CHAR(64) NOT NULL CHECK (payload_sha256 ~ '^[a-f0-9]{64}$'),
  verified_state VARCHAR(16) NOT NULL CHECK (verified_state IN ('pending','succeeded','failed','uncertain')),
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(provider,event_id)
);
CREATE INDEX howdi_sandbox_provider_refund_events_refund_idx
  ON public.howdi_sandbox_provider_refund_events(refund_code,received_at DESC);
COMMENT ON TABLE public.howdi_sandbox_provider_refund_events IS 'howdi-sandbox-provider-refund-events-v1';

REVOKE ALL ON public.howdi_sandbox_provider_orders, public.howdi_sandbox_provider_events,
  public.howdi_sandbox_provider_refunds, public.howdi_sandbox_provider_refund_events FROM PUBLIC;
REVOKE ALL ON public.howdi_sandbox_provider_orders, public.howdi_sandbox_provider_events,
  public.howdi_sandbox_provider_refunds, public.howdi_sandbox_provider_refund_events FROM howdi_b0_runtime;
GRANT SELECT, INSERT ON public.howdi_sandbox_provider_orders TO howdi_b0_runtime;
GRANT UPDATE (state,provider_order_id,payment_session_id,provider_payment_id,last_verified_at,updated_at)
  ON public.howdi_sandbox_provider_orders TO howdi_b0_runtime;
GRANT SELECT, INSERT ON public.howdi_sandbox_provider_events TO howdi_b0_runtime;
GRANT SELECT, INSERT ON public.howdi_sandbox_provider_refunds TO howdi_b0_runtime;
GRANT UPDATE (state,provider_refund_id,last_verified_at,updated_at)
  ON public.howdi_sandbox_provider_refunds TO howdi_b0_runtime;
GRANT SELECT, INSERT ON public.howdi_sandbox_provider_refund_events TO howdi_b0_runtime;

COMMIT;
