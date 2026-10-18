-- Additive Slice 1. Apply explicitly after the authoritative runtime bootstrap.
BEGIN;
CREATE TABLE IF NOT EXISTS learn_lc_purchases (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), ref TEXT NOT NULL UNIQUE DEFAULT ('LCP-'||encode(gen_random_bytes(12),'hex')), purchaser_id BIGINT NOT NULL REFERENCES users(id), currency TEXT NOT NULL CHECK(currency='INR'),
 total BIGINT NOT NULL CHECK(total>=0), policy JSONB NOT NULL, operator_ref TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS learn_lc_items (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), purchase_id UUID NOT NULL REFERENCES learn_lc_purchases(id), ordinal INT NOT NULL CHECK(ordinal>=0),
 gross BIGINT NOT NULL CHECK(gross>=0), discount BIGINT NOT NULL CHECK(discount>=0 AND discount<=gross), tax BIGINT NOT NULL CHECK(tax>=0),
 UNIQUE(purchase_id,ordinal));
CREATE TABLE IF NOT EXISTS learn_lc_beneficiaries (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), item_id UUID NOT NULL REFERENCES learn_lc_items(id), learner_id BIGINT NOT NULL REFERENCES users(id),
 adult_evidence TEXT NOT NULL CHECK(length(adult_evidence)>0), ordinal INT NOT NULL, UNIQUE(item_id,ordinal));
CREATE TABLE IF NOT EXISTS learn_lc_components (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), ref TEXT NOT NULL UNIQUE DEFAULT ('LCC-'||encode(gen_random_bytes(12),'hex')), beneficiary_id UUID NOT NULL REFERENCES learn_lc_beneficiaries(id), course_id UUID NOT NULL REFERENCES learning_courses(id),
 period TEXT NOT NULL, ordinal INT NOT NULL, units BIGINT NOT NULL CHECK(units>0), gross BIGINT NOT NULL CHECK(gross>=0),
 discount BIGINT NOT NULL CHECK(discount>=0 AND discount<=gross), tax BIGINT NOT NULL CHECK(tax>=0), UNIQUE(beneficiary_id,ordinal));
CREATE TABLE IF NOT EXISTS learn_lc_evidence (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), component_id UUID NOT NULL REFERENCES learn_lc_components(id),
 source_ref TEXT NOT NULL UNIQUE, units BIGINT NOT NULL CHECK(units>0), admin_ref TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS learn_lc_episodes (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), component_id UUID NOT NULL UNIQUE REFERENCES learn_lc_components(id), starts_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS learn_lc_legacy_links (
 component_id UUID PRIMARY KEY REFERENCES learn_lc_components(id), legacy_purchase_id UUID NOT NULL REFERENCES learning_course_purchases(id),
 mapping_evidence TEXT NOT NULL CHECK(length(mapping_evidence)>0));
CREATE TABLE IF NOT EXISTS learn_lc_funding (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), component_id UUID NOT NULL UNIQUE REFERENCES learn_lc_components(id),
 transaction_id BIGINT NOT NULL REFERENCES payment_transactions(id), payer_id BIGINT NOT NULL REFERENCES users(id), amount BIGINT NOT NULL CHECK(amount>=0));
CREATE TABLE IF NOT EXISTS learn_lc_adjustments (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), ref TEXT NOT NULL UNIQUE DEFAULT ('LCA-'||encode(gen_random_bytes(12),'hex')), purchase_id UUID NOT NULL REFERENCES learn_lc_purchases(id), requester_id BIGINT NOT NULL REFERENCES users(id),
 component_id UUID NOT NULL REFERENCES learn_lc_components(id), operation TEXT NOT NULL CHECK(operation='CANCEL_UNUSED'), created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS learn_lc_quotes (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), ref TEXT NOT NULL UNIQUE DEFAULT ('LCQ-'||encode(gen_random_bytes(12),'hex')), adjustment_id UUID NOT NULL REFERENCES learn_lc_adjustments(id),
 amount BIGINT NOT NULL CHECK(amount>=0), fingerprint TEXT NOT NULL, expires_at TIMESTAMPTZ NOT NULL, valuation JSONB NOT NULL);
CREATE TABLE IF NOT EXISTS learn_lc_consents (
 quote_id UUID NOT NULL REFERENCES learn_lc_quotes(id), actor_id BIGINT NOT NULL REFERENCES users(id),
 session_id UUID NOT NULL REFERENCES user_sessions(id), created_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY(quote_id,actor_id));
CREATE TABLE IF NOT EXISTS learn_lc_events (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), adjustment_id UUID NOT NULL REFERENCES learn_lc_adjustments(id), quote_id UUID REFERENCES learn_lc_quotes(id),
 component_id UUID NOT NULL REFERENCES learn_lc_components(id), actor_id BIGINT NOT NULL REFERENCES users(id), kind TEXT NOT NULL CHECK(kind IN ('APPLIED','WITHDRAWN')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(adjustment_id));
CREATE UNIQUE INDEX IF NOT EXISTS learn_lc_component_cancel ON learn_lc_events(component_id) WHERE kind='APPLIED';
CREATE TABLE IF NOT EXISTS learn_lc_ledger (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), adjustment_id UUID NOT NULL UNIQUE REFERENCES learn_lc_adjustments(id),
 funding_id UUID NOT NULL REFERENCES learn_lc_funding(id), amount BIGINT NOT NULL CHECK(amount>=0),
 kind TEXT NOT NULL CHECK(kind='REFUND_OBLIGATION'), created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS learn_lc_idempotency (
 actor_id BIGINT NOT NULL REFERENCES users(id), operation TEXT NOT NULL, key TEXT NOT NULL, fingerprint TEXT NOT NULL,
 response JSONB NOT NULL, status INT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY(actor_id,operation,key));
CREATE INDEX IF NOT EXISTS learn_lc_component_learner ON learn_lc_beneficiaries(learner_id);
CREATE INDEX IF NOT EXISTS learn_lc_funding_tx ON learn_lc_funding(transaction_id);
CREATE INDEX IF NOT EXISTS learn_lc_links_purchase ON learn_lc_legacy_links(legacy_purchase_id);
CREATE OR REPLACE FUNCTION learn_lc_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 RAISE EXCEPTION 'LEARN_COMMERCIAL_IMMUTABLE' USING ERRCODE='23514'; END $$;
DO $$ DECLARE t TEXT; BEGIN
 FOREACH t IN ARRAY ARRAY['purchases','items','beneficiaries','components','evidence','episodes','legacy_links','funding','adjustments','quotes','consents','events','ledger','idempotency'] LOOP
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='learn_lc_immutable_'||t AND tgrelid=('learn_lc_'||t)::regclass) THEN
 EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION learn_lc_immutable()', 'learn_lc_immutable_'||t,'learn_lc_'||t);
 END IF; END LOOP; END $$;
COMMIT;
