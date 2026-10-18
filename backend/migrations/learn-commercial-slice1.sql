-- Additive Slice 1. Apply explicitly after the authoritative runtime bootstrap.
BEGIN;
CREATE TABLE IF NOT EXISTS learn_lc_purchases (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), ref TEXT NOT NULL UNIQUE DEFAULT ('LCP-'||encode(gen_random_bytes(12),'hex')), purchaser_id BIGINT NOT NULL REFERENCES users(id), currency TEXT NOT NULL CHECK(currency='INR'),
 total BIGINT NOT NULL CHECK(total>=0), policy JSONB NOT NULL, operator_ref TEXT NOT NULL, purchaser_adult_evidence TEXT NOT NULL CHECK(length(purchaser_adult_evidence)>0), created_at TIMESTAMPTZ NOT NULL DEFAULT now());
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
 disposition TEXT NOT NULL DEFAULT 'DELIVERED' CHECK(disposition IN('DELIVERED','UNRESOLVED_ACTIVITY')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS learn_lc_episodes (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), component_id UUID NOT NULL UNIQUE REFERENCES learn_lc_components(id), starts_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS learn_lc_legacy_links (
 component_id UUID PRIMARY KEY REFERENCES learn_lc_components(id), legacy_purchase_id UUID NOT NULL REFERENCES learning_course_purchases(id),
 mapping_evidence TEXT NOT NULL CHECK(length(mapping_evidence)>0));
CREATE TABLE IF NOT EXISTS learn_lc_funding (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), component_id UUID NOT NULL UNIQUE REFERENCES learn_lc_components(id),
 transaction_id BIGINT NOT NULL REFERENCES payment_transactions(id), payer_id BIGINT NOT NULL REFERENCES users(id), payer_adult_evidence TEXT NOT NULL CHECK(length(payer_adult_evidence)>0), amount BIGINT NOT NULL CHECK(amount>=0));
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
-- Cross-path caps: legacy refund writers cannot reserve funds already promised
-- by a commercial adjustment. These triggers are inert for unmapped payments.
CREATE OR REPLACE FUNCTION learn_lc_funding_cap() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE paid NUMERIC; allocated NUMERIC; BEGIN
 SELECT round(amount*100) INTO paid FROM payment_transactions WHERE id=NEW.transaction_id FOR UPDATE;
 SELECT COALESCE(sum(amount),0) INTO allocated FROM learn_lc_funding WHERE transaction_id=NEW.transaction_id;
 IF paid IS NULL OR allocated+NEW.amount>paid THEN RAISE EXCEPTION 'LEARN_FUNDING_CAP' USING ERRCODE='23514'; END IF;
 RETURN NEW; END $$;
CREATE OR REPLACE FUNCTION learn_lc_obligation_cap() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE tx BIGINT; cap BIGINT; paid NUMERIC; used NUMERIC; legacy NUMERIC; component_used NUMERIC; BEGIN
 SELECT transaction_id,amount INTO tx,cap FROM learn_lc_funding WHERE id=NEW.funding_id;
 SELECT round(amount*100) INTO paid FROM payment_transactions WHERE id=tx FOR UPDATE;
 SELECT COALESCE(sum(l.amount),0) INTO used FROM learn_lc_ledger l JOIN learn_lc_funding f ON f.id=l.funding_id WHERE f.transaction_id=tx;
 SELECT COALESCE(sum(amount),0) INTO component_used FROM learn_lc_ledger WHERE funding_id=NEW.funding_id;
 SELECT COALESCE(sum(round(amount*100)),0) INTO legacy FROM payment_refunds WHERE transaction_id=tx AND status IN('REQUESTED','APPROVED','PROCESSED');
 IF paid IS NULL OR used+legacy+NEW.amount>paid OR component_used+NEW.amount>cap THEN RAISE EXCEPTION 'LEARN_REFUND_CAP' USING ERRCODE='23514'; END IF;
 RETURN NEW; END $$;
CREATE OR REPLACE FUNCTION learn_lc_legacy_refund_cap() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE paid NUMERIC; used NUMERIC; reserved NUMERIC; BEGIN
 IF NEW.status NOT IN('REQUESTED','APPROVED','PROCESSED') OR NOT EXISTS(SELECT 1 FROM learn_lc_funding WHERE transaction_id=NEW.transaction_id) THEN RETURN NEW; END IF;
 SELECT round(amount*100) INTO paid FROM payment_transactions WHERE id=NEW.transaction_id FOR UPDATE;
 SELECT COALESCE(sum(l.amount),0) INTO used FROM learn_lc_ledger l JOIN learn_lc_funding f ON f.id=l.funding_id WHERE f.transaction_id=NEW.transaction_id;
 SELECT COALESCE(sum(round(amount*100)),0) INTO reserved FROM payment_refunds WHERE transaction_id=NEW.transaction_id AND id<>NEW.id AND status IN('REQUESTED','APPROVED','PROCESSED');
 IF used+reserved+round(NEW.amount*100)>paid THEN RAISE EXCEPTION 'LEARN_REFUND_CAP' USING ERRCODE='23514'; END IF;
 RETURN NEW; END $$;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='learn_lc_funding_cap') THEN CREATE TRIGGER learn_lc_funding_cap BEFORE INSERT ON learn_lc_funding FOR EACH ROW EXECUTE FUNCTION learn_lc_funding_cap(); END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='learn_lc_obligation_cap') THEN CREATE TRIGGER learn_lc_obligation_cap BEFORE INSERT ON learn_lc_ledger FOR EACH ROW EXECUTE FUNCTION learn_lc_obligation_cap(); END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='learn_lc_legacy_refund_cap') THEN CREATE TRIGGER learn_lc_legacy_refund_cap BEFORE INSERT OR UPDATE ON payment_refunds FOR EACH ROW EXECUTE FUNCTION learn_lc_legacy_refund_cap(); END IF;
END $$;
CREATE OR REPLACE FUNCTION learn_lc_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 RAISE EXCEPTION 'LEARN_COMMERCIAL_IMMUTABLE' USING ERRCODE='23514'; END $$;
DO $$ DECLARE t TEXT; BEGIN
 FOREACH t IN ARRAY ARRAY['purchases','items','beneficiaries','components','evidence','episodes','legacy_links','funding','adjustments','quotes','consents','events','ledger','idempotency'] LOOP
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='learn_lc_immutable_'||t AND tgrelid=('learn_lc_'||t)::regclass) THEN
 EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION learn_lc_immutable()', 'learn_lc_immutable_'||t,'learn_lc_'||t);
 END IF; END LOOP; END $$;
COMMIT;
