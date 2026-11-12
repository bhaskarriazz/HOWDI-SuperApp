-- Reversible read-only ACL correction for the authenticated Home activity panel.
-- No DDL, data changes, migration ledger changes, or 0036.
BEGIN;
DO $guard$
DECLARE missing text;
BEGIN
  IF current_database() <> 'howdi_b0_preview' OR current_user <> 'howdi_b0_dba' THEN
    RAISE EXCEPTION 'Q004 activity ACL requires howdi_b0_preview as howdi_b0_dba';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='howdi_b0_runtime' AND rolcanlogin
    AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolreplication AND NOT rolbypassrls) THEN
    RAISE EXCEPTION 'howdi_b0_runtime is missing or has unsafe role attributes';
  END IF;
  SELECT string_agg(x.name, ', ') INTO missing
  FROM unnest(ARRAY['public.orders','public.order_items','public.order_shipments','public.payment_refunds','public.howdi_v8_refs2']) AS x(name)
  WHERE to_regclass(x.name) IS NULL;
  IF missing IS NOT NULL THEN RAISE EXCEPTION 'Q004 activity ACL target(s) missing: %', missing; END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(ARRAY['public.orders','public.order_items','public.order_shipments','public.payment_refunds','public.howdi_v8_refs2']) AS x(name)
    JOIN pg_class c ON c.oid=to_regclass(x.name)
    WHERE c.relkind <> 'r' OR c.relowner <> (SELECT oid FROM pg_roles WHERE rolname='howdi_b0_dba')
       OR c.relrowsecurity OR c.relforcerowsecurity
  ) THEN RAISE EXCEPTION 'Q004 activity ACL target type/owner/RLS differs from audited state'; END IF;
END
$guard$;

-- Home activity timeline is read-only and scopes every source query to the
-- authenticated user's id. Grant only the columns referenced by those queries.
GRANT SELECT (id, order_number, user_id, status, payment_status, payment_method, order_kind, updated_at, created_at)
  ON orders TO howdi_b0_runtime;
GRANT SELECT (order_id, product_name, created_at, id) ON order_items TO howdi_b0_runtime;
GRANT SELECT (order_id, status) ON order_shipments TO howdi_b0_runtime;
GRANT SELECT (order_id, amount, status, requested_at, processed_at, rejected_at, failed_at)
  ON payment_refunds TO howdi_b0_runtime;
GRANT SELECT (entity_type, entity_key, public_code) ON howdi_v8_refs2 TO howdi_b0_runtime;
COMMIT;
