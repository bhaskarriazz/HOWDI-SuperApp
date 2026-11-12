-- Unnumbered Shop-only bootstrap proposal. Owner applies explicitly; never request-side DDL.
-- Requires existing users, orders and order_items. Does not depend on disputed migration 0036.
BEGIN;
DO $$
BEGIN
  IF current_database() !~ '_preview$' THEN RAISE EXCEPTION 'Shop review schema requires a *_preview database'; END IF;
  IF current_user <> 'howdi_b0_dba' THEN RAISE EXCEPTION 'Apply Shop review schema using the approved preview DBA role'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='howdi_b0_runtime' AND rolcanlogin
    AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolbypassrls)
    THEN RAISE EXCEPTION 'The restricted howdi_b0_runtime role is missing or has unsafe attributes'; END IF;
END $$;
CREATE TABLE IF NOT EXISTS howdi_shop_reviews (
  code text PRIMARY KEY, user_id bigint NOT NULL REFERENCES users(id),
  order_item_id uuid NOT NULL REFERENCES order_items(id), product_id text NOT NULL,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  tags jsonb NOT NULL DEFAULT '[]', thank_maker boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  idempotency_key text NOT NULL, fingerprint text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), decided_at timestamptz,
  UNIQUE (user_id, order_item_id), UNIQUE (user_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS howdi_shop_reviews_public ON howdi_shop_reviews(product_id, created_at DESC) WHERE status='APPROVED';
CREATE TABLE IF NOT EXISTS howdi_shop_review_events (
  id bigserial PRIMARY KEY, review_code text NOT NULL REFERENCES howdi_shop_reviews(code),
  actor_kind text NOT NULL CHECK (actor_kind IN ('CUSTOMER','STAFF')), actor_id bigint NOT NULL,
  action text NOT NULL, note text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE FUNCTION howdi_shop_review_event_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Shop review events are append-only'; END $$;
DROP TRIGGER IF EXISTS howdi_shop_review_event_immutable ON howdi_shop_review_events;
CREATE TRIGGER howdi_shop_review_event_immutable BEFORE UPDATE OR DELETE ON howdi_shop_review_events
FOR EACH ROW EXECUTE FUNCTION howdi_shop_review_event_immutable();
GRANT SELECT, INSERT ON howdi_shop_reviews TO howdi_b0_runtime;
GRANT UPDATE(status, decided_at) ON howdi_shop_reviews TO howdi_b0_runtime;
GRANT INSERT ON howdi_shop_review_events TO howdi_b0_runtime;
GRANT USAGE, SELECT ON SEQUENCE howdi_shop_review_events_id_seq TO howdi_b0_runtime;
COMMIT;
