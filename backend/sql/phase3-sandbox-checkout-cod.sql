-- Run as the existing checkout-table owner after phase3-sandbox-checkout.sql.
-- Scope is the sandbox order state constraint in an authorized disposable database.
BEGIN;
SET LOCAL search_path = pg_catalog, public;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '10s';

DO $$
DECLARE
  orders regclass;
BEGIN
  IF current_database() IN ('howdi_b0_preview', 'howdi_b0_runtime') OR NOT (
    current_database() IN ('howdi_disposable_preview', 'howdi_sandbox_preview') OR
    current_database() ~ '^howdi_disposable_[a-z0-9_]+$'
  ) THEN
    RAISE EXCEPTION 'Approved disposable HOWDI database required';
  END IF;

  orders := to_regclass('public.howdi_sandbox_checkout_orders');
  IF NOT EXISTS (
    SELECT 1 FROM pg_class
    WHERE oid = orders AND relkind = 'r' AND pg_get_userbyid(relowner) = current_user
  ) THEN
    RAISE EXCEPTION 'Existing sandbox order table and its exact owner required';
  END IF;

  LOCK TABLE public.howdi_sandbox_checkout_orders IN ACCESS EXCLUSIVE MODE;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = orders AND conname = 'howdi_sandbox_checkout_orders_state_check'
      AND contype = 'c' AND convalidated
  ) OR EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = orders AND conname = 'howdi_sandbox_checkout_orders_method_state_check'
  ) THEN
    RAISE EXCEPTION 'Original validated sandbox order state constraint required';
  END IF;

  ALTER TABLE public.howdi_sandbox_checkout_orders
    DROP CONSTRAINT howdi_sandbox_checkout_orders_state_check,
    ADD CONSTRAINT howdi_sandbox_checkout_orders_method_state_check CHECK (
      (state IN ('simulated_paid', 'simulated_declined') AND (payload->>'payment_method') IS NOT DISTINCT FROM 'test_wallet') OR
      (state = 'cod_pending' AND (payload->>'payment_method') IS NOT DISTINCT FROM 'cod_test')
    );
  COMMENT ON CONSTRAINT howdi_sandbox_checkout_orders_method_state_check
    ON public.howdi_sandbox_checkout_orders IS 'howdi-sandbox-checkout-cod-v1';
END $$;

COMMIT;
