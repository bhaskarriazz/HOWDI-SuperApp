-- REVIEW PROPOSAL ONLY. Never execute on production or persistent preview.
-- Requires a separately approved, fresh disposable PostgreSQL database.
-- Actor/webhook transaction contexts are HMAC-signed in the backend, authorized
-- once per transaction here, then constrained by FORCE RLS to the account/order.
BEGIN;
SET LOCAL search_path = pg_catalog, public;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '15s';

DO $guard$
DECLARE
  db_owner TEXT;
  owner_super BOOLEAN;
  owner_bypass BOOLEAN;
  runtime_login BOOLEAN;
  runtime_super BOOLEAN;
  runtime_bypass BOOLEAN;
  runtime_createdb BOOLEAN;
  runtime_createrole BOOLEAN;
  runtime_replication BOOLEAN;
BEGIN
  SELECT pg_catalog.pg_get_userbyid(d.datdba), r.rolsuper, r.rolbypassrls
    INTO db_owner, owner_super, owner_bypass
    FROM pg_catalog.pg_database d JOIN pg_catalog.pg_roles r ON r.rolname=pg_catalog.pg_get_userbyid(d.datdba)
   WHERE d.datname=pg_catalog.current_database();
  SELECT rolcanlogin, rolsuper, rolbypassrls, rolcreatedb, rolcreaterole, rolreplication
    INTO runtime_login, runtime_super, runtime_bypass, runtime_createdb, runtime_createrole, runtime_replication
    FROM pg_catalog.pg_roles WHERE rolname='howdi_b0_runtime';
  IF pg_catalog.current_database() IN ('howdi_b0_preview','howdi_b0_runtime') OR NOT (
      pg_catalog.current_database() IN ('howdi_disposable_preview','howdi_sandbox_preview') OR
      pg_catalog.current_database() ~ '^howdi_disposable_[a-z0-9_]+$'
    ) OR current_user IS DISTINCT FROM db_owner OR current_user IS DISTINCT FROM 'howdi_b0_dba'
    OR owner_super IS DISTINCT FROM FALSE OR owner_bypass IS DISTINCT FROM FALSE
    OR NOT pg_catalog.has_schema_privilege(current_user,'public','USAGE')
    OR NOT pg_catalog.has_schema_privilege(current_user,'public','CREATE')
    OR pg_catalog.has_schema_privilege('howdi_b0_runtime','public','CREATE')
    OR pg_catalog.to_regclass('public.users') IS NULL
    OR pg_catalog.to_regclass('public.howdi_sandbox_checkout_accounts') IS NULL
    OR pg_catalog.to_regclass('public.howdi_sandbox_checkout_orders') IS NULL
    OR pg_catalog.to_regclass('public.howdi_sandbox_provider_orders') IS NOT NULL
    OR pg_catalog.to_regclass('public.howdi_sandbox_provider_events') IS NOT NULL
    OR pg_catalog.to_regclass('public.howdi_sandbox_provider_refunds') IS NOT NULL
    OR pg_catalog.to_regclass('public.howdi_sandbox_provider_refund_events') IS NOT NULL
    OR NOT pg_catalog.has_column_privilege(current_user,'public.users','id','REFERENCES')
    OR NOT pg_catalog.has_column_privilege(current_user,'public.users','id','SELECT')
    OR NOT pg_catalog.has_column_privilege(current_user,'public.users','is_active','SELECT')
    OR NOT COALESCE(runtime_login AND NOT runtime_super AND NOT runtime_bypass AND NOT runtime_createdb
      AND NOT runtime_createrole AND NOT runtime_replication, FALSE)
    OR pg_catalog.pg_has_role('howdi_b0_runtime',current_user,'MEMBER')
    OR EXISTS (
      WITH RECURSIVE runtime_role_tree(oid) AS (
        SELECT oid FROM pg_catalog.pg_roles WHERE rolname='howdi_b0_runtime'
        UNION
        SELECT m.roleid FROM pg_catalog.pg_auth_members m JOIN runtime_role_tree t ON m.member=t.oid
      )
      SELECT 1 FROM runtime_role_tree t JOIN pg_catalog.pg_roles r ON r.oid=t.oid
       WHERE r.rolsuper OR r.rolbypassrls OR r.rolname='howdi_b0_dba'
    )
    OR EXISTS (SELECT 1 FROM pg_catalog.pg_extension e JOIN pg_catalog.pg_namespace n ON n.oid=e.extnamespace
      WHERE e.extname='pgcrypto' AND n.nspname <> 'public')
  THEN RAISE EXCEPTION 'Verified fresh disposable database owner, pgcrypto placement, and restricted non-owner runtime role required';
  END IF;
END
$guard$;

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public;

CREATE TABLE public.howdi_sandbox_payment_actor_keys (
  key_id VARCHAR(64) PRIMARY KEY CHECK (key_id ~ '^[a-z0-9][a-z0-9._-]{0,63}$'),
  secret BYTEA NOT NULL CHECK (octet_length(secret)=32),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX howdi_sandbox_payment_one_active_actor_key
  ON public.howdi_sandbox_payment_actor_keys(active) WHERE active;
COMMENT ON TABLE public.howdi_sandbox_payment_actor_keys IS 'howdi-sandbox-payment-actor-keys-v1';

CREATE TABLE public.howdi_sandbox_payment_context_nonces (
  key_id VARCHAR(64) NOT NULL REFERENCES public.howdi_sandbox_payment_actor_keys(key_id),
  nonce UUID NOT NULL,
  scope_type VARCHAR(16) NOT NULL CHECK (scope_type IN ('actor','webhook')),
  user_id BIGINT REFERENCES public.users(id),
  provider VARCHAR(32) CHECK (provider IN ('razorpay_test','cashfree_sandbox')),
  provider_order_id VARCHAR(100),
  issued_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  transaction_id BIGINT NOT NULL,
  backend_pid INTEGER NOT NULL,
  PRIMARY KEY(key_id,nonce),
  CHECK ((scope_type='actor' AND user_id IS NOT NULL AND provider IS NULL AND provider_order_id IS NULL) OR
         (scope_type='webhook' AND user_id IS NULL AND provider IS NOT NULL AND provider_order_id IS NOT NULL))
);
CREATE INDEX howdi_sandbox_payment_context_nonce_expiry
  ON public.howdi_sandbox_payment_context_nonces(expires_at);
COMMENT ON TABLE public.howdi_sandbox_payment_context_nonces IS 'howdi-sandbox-payment-context-nonces-v1';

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
COMMENT ON TABLE public.howdi_sandbox_provider_orders IS 'howdi-sandbox-provider-orders-v3-rls';

CREATE TABLE public.howdi_sandbox_provider_events (
  provider VARCHAR(32) NOT NULL CHECK (provider IN ('razorpay_test','cashfree_sandbox')),
  event_id VARCHAR(128) NOT NULL,
  order_code VARCHAR(28) NOT NULL,
  user_id BIGINT NOT NULL REFERENCES public.users(id),
  payload_sha256 CHAR(64) NOT NULL CHECK (payload_sha256 ~ '^[a-f0-9]{64}$'),
  verified_state VARCHAR(16) NOT NULL CHECK (verified_state IN ('pending','paid','declined','failed','expired','uncertain','cancelled')),
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(provider,event_id),
  FOREIGN KEY(order_code,user_id) REFERENCES public.howdi_sandbox_provider_orders(code,user_id)
);
CREATE INDEX howdi_sandbox_provider_events_order_idx
  ON public.howdi_sandbox_provider_events(order_code,received_at DESC);
COMMENT ON TABLE public.howdi_sandbox_provider_events IS 'howdi-sandbox-provider-events-v3-rls';

CREATE TABLE public.howdi_sandbox_provider_refunds (
  code VARCHAR(28) PRIMARY KEY CHECK (code ~ '^SFR-[A-F0-9]{24}$'),
  user_id BIGINT NOT NULL REFERENCES public.users(id),
  order_code VARCHAR(28) NOT NULL,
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
  UNIQUE(code,user_id),
  FOREIGN KEY(order_code,user_id) REFERENCES public.howdi_sandbox_provider_orders(code,user_id),
  CHECK (provider <> 'cashfree_sandbox' OR provider_refund_id IS NOT NULL)
);
CREATE INDEX howdi_sandbox_provider_refunds_order_idx
  ON public.howdi_sandbox_provider_refunds(order_code,created_at DESC);
COMMENT ON TABLE public.howdi_sandbox_provider_refunds IS 'howdi-sandbox-provider-refunds-v2-rls';

CREATE TABLE public.howdi_sandbox_provider_refund_events (
  provider VARCHAR(32) NOT NULL CHECK (provider IN ('razorpay_test','cashfree_sandbox')),
  event_id VARCHAR(128) NOT NULL,
  refund_code VARCHAR(28) NOT NULL,
  user_id BIGINT NOT NULL REFERENCES public.users(id),
  payload_sha256 CHAR(64) NOT NULL CHECK (payload_sha256 ~ '^[a-f0-9]{64}$'),
  verified_state VARCHAR(16) NOT NULL CHECK (verified_state IN ('pending','succeeded','failed','uncertain')),
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(provider,event_id),
  FOREIGN KEY(refund_code,user_id) REFERENCES public.howdi_sandbox_provider_refunds(code,user_id)
);
CREATE INDEX howdi_sandbox_provider_refund_events_refund_idx
  ON public.howdi_sandbox_provider_refund_events(refund_code,received_at DESC);
COMMENT ON TABLE public.howdi_sandbox_provider_refund_events IS 'howdi-sandbox-provider-refund-events-v2-rls';

CREATE OR REPLACE FUNCTION public.howdi_sandbox_payment_constant_time_equal(a BYTEA,b BYTEA)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $fn$
DECLARE v_diff INTEGER := 0; v_index INTEGER;
BEGIN
  IF a IS NULL OR b IS NULL OR octet_length(a)<>32 OR octet_length(b)<>32 THEN RETURN FALSE; END IF;
  FOR v_index IN 0..31 LOOP
    v_diff := v_diff | (get_byte(a,v_index) # get_byte(b,v_index));
  END LOOP;
  RETURN v_diff=0;
END
$fn$;

-- Transaction-scoped signed context verification. The one-use nonce record is
-- committed with the surrounding transaction and tied to its backend PID/xid;
-- a replay in another transaction cannot satisfy the RLS predicates.
CREATE OR REPLACE FUNCTION public.howdi_sandbox_payment_actor_payload_valid()
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $fn$
DECLARE v_key TEXT; v_user TEXT; v_issued TEXT; v_nonce TEXT; v_sig TEXT; v_secret BYTEA; v_ts BIGINT; v_payload TEXT;
BEGIN
  v_key := current_setting('howdi.payment_actor_key_id',true);
  v_user := current_setting('howdi.payment_actor_user_id',true);
  v_issued := current_setting('howdi.payment_actor_issued_at',true);
  v_nonce := current_setting('howdi.payment_actor_nonce',true);
  v_sig := current_setting('howdi.payment_actor_signature',true);
  IF v_key !~ '^[a-z0-9][a-z0-9._-]{0,63}$' OR v_user !~ '^[1-9][0-9]{0,18}$' OR
     v_issued !~ '^[0-9]{10}$' OR v_nonce !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' OR
     v_sig !~ '^[0-9a-f]{64}$' THEN RETURN FALSE; END IF;
  v_ts := v_issued::BIGINT;
  IF abs(floor(extract(epoch FROM clock_timestamp()))::BIGINT-v_ts) > 60 THEN RETURN FALSE; END IF;
  SELECT secret INTO v_secret FROM public.howdi_sandbox_payment_actor_keys
   WHERE key_id=v_key AND active IS TRUE;
  IF v_secret IS NULL THEN RETURN FALSE; END IF;
  v_payload := 'howdi-payment-sandbox-actor-v1' || E'\n' || v_key || E'\n' || v_user || E'\n' || v_issued || E'\n' || v_nonce;
  RETURN public.howdi_sandbox_payment_constant_time_equal(
    public.hmac(convert_to(v_payload,'UTF8'),v_secret,'sha256'),decode(v_sig,'hex'));
EXCEPTION WHEN OTHERS THEN RETURN FALSE;
END
$fn$;

CREATE OR REPLACE FUNCTION public.howdi_sandbox_payment_webhook_payload_valid()
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $fn$
DECLARE v_key TEXT; v_provider TEXT; v_order TEXT; v_issued TEXT; v_nonce TEXT; v_sig TEXT; v_secret BYTEA; v_ts BIGINT; v_payload TEXT;
BEGIN
  v_key := current_setting('howdi.payment_webhook_key_id',true);
  v_provider := current_setting('howdi.payment_webhook_provider',true);
  v_order := current_setting('howdi.payment_webhook_order_id',true);
  v_issued := current_setting('howdi.payment_webhook_issued_at',true);
  v_nonce := current_setting('howdi.payment_webhook_nonce',true);
  v_sig := current_setting('howdi.payment_webhook_signature',true);
  IF v_key !~ '^[a-z0-9][a-z0-9._-]{0,63}$' OR v_provider NOT IN ('razorpay_test','cashfree_sandbox') OR
     v_order IS NULL OR length(v_order)<3 OR length(v_order)>100 OR v_order ~ '[[:cntrl:]]' OR
     v_issued !~ '^[0-9]{10}$' OR v_nonce !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' OR
     v_sig !~ '^[0-9a-f]{64}$' THEN RETURN FALSE; END IF;
  v_ts := v_issued::BIGINT;
  IF abs(floor(extract(epoch FROM clock_timestamp()))::BIGINT-v_ts) > 60 THEN RETURN FALSE; END IF;
  SELECT secret INTO v_secret FROM public.howdi_sandbox_payment_actor_keys
   WHERE key_id=v_key AND active IS TRUE;
  IF v_secret IS NULL THEN RETURN FALSE; END IF;
  v_payload := 'howdi-payment-sandbox-webhook-v1' || E'\n' || v_key || E'\n' || v_provider || E'\n' || v_order || E'\n' || v_issued || E'\n' || v_nonce;
  RETURN public.howdi_sandbox_payment_constant_time_equal(
    public.hmac(convert_to(v_payload,'UTF8'),v_secret,'sha256'),decode(v_sig,'hex'));
EXCEPTION WHEN OTHERS THEN RETURN FALSE;
END
$fn$;

CREATE OR REPLACE FUNCTION public.howdi_sandbox_payment_authorize_actor_context()
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $fn$
DECLARE v_key TEXT; v_nonce UUID; v_user BIGINT; v_issued TIMESTAMPTZ;
BEGIN
  IF NOT public.howdi_sandbox_payment_actor_payload_valid() THEN RETURN FALSE; END IF;
  v_key := current_setting('howdi.payment_actor_key_id',true);
  v_nonce := current_setting('howdi.payment_actor_nonce',true)::UUID;
  v_user := current_setting('howdi.payment_actor_user_id',true)::BIGINT;
  v_issued := to_timestamp(current_setting('howdi.payment_actor_issued_at',true)::BIGINT);
  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id=v_user AND is_active IS TRUE) THEN RETURN FALSE; END IF;
  INSERT INTO public.howdi_sandbox_payment_context_nonces
    (key_id,nonce,scope_type,user_id,provider,provider_order_id,issued_at,expires_at,transaction_id,backend_pid)
  VALUES(v_key,v_nonce,'actor',v_user,NULL,NULL,v_issued,v_issued+INTERVAL '5 minutes',txid_current(),pg_backend_pid())
  ON CONFLICT(key_id,nonce) DO NOTHING;
  RETURN FOUND;
EXCEPTION WHEN OTHERS THEN RETURN FALSE;
END
$fn$;

CREATE OR REPLACE FUNCTION public.howdi_sandbox_payment_authorize_webhook_context()
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $fn$
DECLARE v_key TEXT; v_nonce UUID; v_provider TEXT; v_order TEXT; v_issued TIMESTAMPTZ;
BEGIN
  IF NOT public.howdi_sandbox_payment_webhook_payload_valid() THEN RETURN FALSE; END IF;
  v_key := current_setting('howdi.payment_webhook_key_id',true);
  v_nonce := current_setting('howdi.payment_webhook_nonce',true)::UUID;
  v_provider := current_setting('howdi.payment_webhook_provider',true);
  v_order := current_setting('howdi.payment_webhook_order_id',true);
  v_issued := to_timestamp(current_setting('howdi.payment_webhook_issued_at',true)::BIGINT);
  INSERT INTO public.howdi_sandbox_payment_context_nonces
    (key_id,nonce,scope_type,user_id,provider,provider_order_id,issued_at,expires_at,transaction_id,backend_pid)
  VALUES(v_key,v_nonce,'webhook',NULL,v_provider,v_order,v_issued,v_issued+INTERVAL '5 minutes',txid_current(),pg_backend_pid())
  ON CONFLICT(key_id,nonce) DO NOTHING;
  RETURN FOUND;
EXCEPTION WHEN OTHERS THEN RETURN FALSE;
END
$fn$;

CREATE OR REPLACE FUNCTION public.howdi_sandbox_payment_actor_context_valid()
RETURNS BOOLEAN LANGUAGE sql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $fn$
  SELECT public.howdi_sandbox_payment_actor_payload_valid() AND EXISTS (
    SELECT 1 FROM public.howdi_sandbox_payment_context_nonces n
     WHERE n.key_id=current_setting('howdi.payment_actor_key_id',true)
       AND n.nonce=current_setting('howdi.payment_actor_nonce',true)::UUID AND n.scope_type='actor'
       AND n.user_id=current_setting('howdi.payment_actor_user_id',true)::BIGINT
       AND n.transaction_id=txid_current() AND n.backend_pid=pg_backend_pid() AND n.expires_at>clock_timestamp())
$fn$;

CREATE OR REPLACE FUNCTION public.howdi_sandbox_payment_actor_id()
RETURNS BIGINT LANGUAGE sql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $fn$
  SELECT CASE WHEN public.howdi_sandbox_payment_actor_context_valid()
    THEN current_setting('howdi.payment_actor_user_id',true)::BIGINT ELSE NULL END
$fn$;

CREATE OR REPLACE FUNCTION public.howdi_sandbox_payment_webhook_scope(p_provider TEXT,p_order_id TEXT)
RETURNS BOOLEAN LANGUAGE sql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $fn$
  SELECT public.howdi_sandbox_payment_webhook_payload_valid()
    AND p_provider=current_setting('howdi.payment_webhook_provider',true)
    AND p_order_id=current_setting('howdi.payment_webhook_order_id',true)
    AND EXISTS (SELECT 1 FROM public.howdi_sandbox_payment_context_nonces n
      WHERE n.key_id=current_setting('howdi.payment_webhook_key_id',true)
        AND n.nonce=current_setting('howdi.payment_webhook_nonce',true)::UUID AND n.scope_type='webhook'
        AND n.provider=p_provider AND n.provider_order_id=p_order_id
        AND n.transaction_id=txid_current() AND n.backend_pid=pg_backend_pid() AND n.expires_at>clock_timestamp())
$fn$;

CREATE OR REPLACE FUNCTION public.howdi_sandbox_payment_actor_context_ready()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $fn$
  SELECT EXISTS (SELECT 1 FROM public.howdi_sandbox_payment_actor_keys WHERE active AND octet_length(secret)=32)
$fn$;

CREATE OR REPLACE FUNCTION public.howdi_sandbox_payment_cleanup_context_nonces()
RETURNS BIGINT LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $fn$
DECLARE v_deleted BIGINT;
BEGIN
  DELETE FROM public.howdi_sandbox_payment_context_nonces WHERE expires_at < clock_timestamp()-INTERVAL '1 day';
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END
$fn$;

ALTER TABLE public.howdi_sandbox_payment_actor_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.howdi_sandbox_payment_actor_keys FORCE ROW LEVEL SECURITY;
ALTER TABLE public.howdi_sandbox_payment_context_nonces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.howdi_sandbox_payment_context_nonces FORCE ROW LEVEL SECURITY;
ALTER TABLE public.howdi_sandbox_provider_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.howdi_sandbox_provider_orders FORCE ROW LEVEL SECURITY;
ALTER TABLE public.howdi_sandbox_provider_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.howdi_sandbox_provider_events FORCE ROW LEVEL SECURITY;
ALTER TABLE public.howdi_sandbox_provider_refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.howdi_sandbox_provider_refunds FORCE ROW LEVEL SECURITY;
ALTER TABLE public.howdi_sandbox_provider_refund_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.howdi_sandbox_provider_refund_events FORCE ROW LEVEL SECURITY;

CREATE POLICY howdi_sandbox_payment_actor_keys_owner ON public.howdi_sandbox_payment_actor_keys
  FOR ALL TO howdi_b0_dba USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY howdi_sandbox_payment_nonces_owner ON public.howdi_sandbox_payment_context_nonces
  FOR ALL TO howdi_b0_dba USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY howdi_sandbox_provider_orders_scope ON public.howdi_sandbox_provider_orders
  FOR ALL TO howdi_b0_runtime
  USING (user_id=public.howdi_sandbox_payment_actor_id() OR public.howdi_sandbox_payment_webhook_scope(provider,provider_order_id))
  WITH CHECK (user_id=public.howdi_sandbox_payment_actor_id());
CREATE POLICY howdi_sandbox_provider_events_scope ON public.howdi_sandbox_provider_events
  FOR ALL TO howdi_b0_runtime USING (user_id=public.howdi_sandbox_payment_actor_id())
  WITH CHECK (user_id=public.howdi_sandbox_payment_actor_id());
CREATE POLICY howdi_sandbox_provider_refunds_scope ON public.howdi_sandbox_provider_refunds
  FOR ALL TO howdi_b0_runtime USING (user_id=public.howdi_sandbox_payment_actor_id())
  WITH CHECK (user_id=public.howdi_sandbox_payment_actor_id());
CREATE POLICY howdi_sandbox_provider_refund_events_scope ON public.howdi_sandbox_provider_refund_events
  FOR ALL TO howdi_b0_runtime USING (user_id=public.howdi_sandbox_payment_actor_id())
  WITH CHECK (user_id=public.howdi_sandbox_payment_actor_id());
CREATE POLICY howdi_sandbox_provider_orders_owner ON public.howdi_sandbox_provider_orders
  FOR ALL TO howdi_b0_dba USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY howdi_sandbox_provider_events_owner ON public.howdi_sandbox_provider_events
  FOR ALL TO howdi_b0_dba USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY howdi_sandbox_provider_refunds_owner ON public.howdi_sandbox_provider_refunds
  FOR ALL TO howdi_b0_dba USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY howdi_sandbox_provider_refund_events_owner ON public.howdi_sandbox_provider_refund_events
  FOR ALL TO howdi_b0_dba USING (TRUE) WITH CHECK (TRUE);

REVOKE ALL ON public.howdi_sandbox_payment_actor_keys, public.howdi_sandbox_payment_context_nonces FROM PUBLIC, howdi_b0_runtime;
REVOKE ALL ON public.howdi_sandbox_provider_orders, public.howdi_sandbox_provider_events,
  public.howdi_sandbox_provider_refunds, public.howdi_sandbox_provider_refund_events FROM PUBLIC, howdi_b0_runtime;
GRANT SELECT, INSERT ON public.howdi_sandbox_provider_orders TO howdi_b0_runtime;
GRANT UPDATE (state,provider_order_id,payment_session_id,provider_payment_id,last_verified_at,updated_at)
  ON public.howdi_sandbox_provider_orders TO howdi_b0_runtime;
GRANT SELECT, INSERT ON public.howdi_sandbox_provider_events TO howdi_b0_runtime;
GRANT SELECT, INSERT ON public.howdi_sandbox_provider_refunds TO howdi_b0_runtime;
GRANT UPDATE (state,provider_refund_id,last_verified_at,updated_at)
  ON public.howdi_sandbox_provider_refunds TO howdi_b0_runtime;
GRANT SELECT, INSERT ON public.howdi_sandbox_provider_refund_events TO howdi_b0_runtime;

REVOKE ALL ON FUNCTION public.howdi_sandbox_payment_actor_payload_valid() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.howdi_sandbox_payment_constant_time_equal(BYTEA,BYTEA) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.howdi_sandbox_payment_webhook_payload_valid() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.howdi_sandbox_payment_authorize_actor_context() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.howdi_sandbox_payment_authorize_webhook_context() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.howdi_sandbox_payment_actor_context_valid() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.howdi_sandbox_payment_actor_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.howdi_sandbox_payment_webhook_scope(TEXT,TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.howdi_sandbox_payment_actor_context_ready() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.howdi_sandbox_payment_cleanup_context_nonces() FROM PUBLIC, howdi_b0_runtime;
GRANT EXECUTE ON FUNCTION public.howdi_sandbox_payment_authorize_actor_context() TO howdi_b0_runtime;
GRANT EXECUTE ON FUNCTION public.howdi_sandbox_payment_authorize_webhook_context() TO howdi_b0_runtime;
GRANT EXECUTE ON FUNCTION public.howdi_sandbox_payment_actor_id() TO howdi_b0_runtime;
GRANT EXECUTE ON FUNCTION public.howdi_sandbox_payment_webhook_scope(TEXT,TEXT) TO howdi_b0_runtime;
GRANT EXECUTE ON FUNCTION public.howdi_sandbox_payment_actor_context_ready() TO howdi_b0_runtime;

COMMIT;
