-- Exact reversal of q004-home-orders-timeline-acl.up.sql.
BEGIN;
DO $guard$
BEGIN
  IF current_database() <> 'howdi_b0_preview' OR current_user <> 'howdi_b0_dba' THEN
    RAISE EXCEPTION 'Q004 activity ACL rollback requires howdi_b0_preview as howdi_b0_dba';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='howdi_b0_runtime' AND rolcanlogin
    AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolreplication AND NOT rolbypassrls) THEN
    RAISE EXCEPTION 'howdi_b0_runtime is missing or has unsafe role attributes';
  END IF;
END
$guard$;
REVOKE SELECT (id, order_number, user_id, status, payment_status, payment_method, order_kind, updated_at, created_at) ON orders FROM howdi_b0_runtime;
REVOKE SELECT (order_id, product_name, created_at, id) ON order_items FROM howdi_b0_runtime;
REVOKE SELECT (order_id, status) ON order_shipments FROM howdi_b0_runtime;
REVOKE SELECT (order_id, amount, status, requested_at, processed_at, rejected_at, failed_at) ON payment_refunds FROM howdi_b0_runtime;
REVOKE SELECT (entity_type, entity_key, public_code) ON howdi_v8_refs2 FROM howdi_b0_runtime;
COMMIT;
