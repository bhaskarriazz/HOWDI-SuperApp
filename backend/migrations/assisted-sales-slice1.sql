-- Assisted Sales Foundation Slice 1.
-- Apply after authoritative runtime bootstrap and learn-commercial-slice1.sql.
-- Policy rows are provisioned only by an approved policy authority; this
-- migration intentionally inserts no pricing, tax, schedule, or commission policy.
BEGIN;

CREATE TABLE IF NOT EXISTS assisted_sales_policy_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  policy_ref TEXT NOT NULL UNIQUE,
  organization_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  currency TEXT NOT NULL CHECK(currency='INR'),
  base_minor BIGINT NOT NULL CHECK(base_minor>=0),
  tax_minor BIGINT NOT NULL CHECK(tax_minor>=0),
  tax_policy_ref TEXT NOT NULL CHECK(length(tax_policy_ref)>0),
  schedule_policy_ref TEXT NOT NULL CHECK(length(schedule_policy_ref)>0),
  schedule_kind TEXT NOT NULL CHECK(schedule_kind IN ('FULL','PART','TOKEN','INSTALLMENT','EMI','PAY_LATER','CUSTOM')),
  schedule_snapshot JSONB NOT NULL,
  discount_cap_minor BIGINT NOT NULL DEFAULT 0 CHECK(discount_cap_minor>=0),
  commission_policy_ref TEXT NOT NULL CHECK(length(commission_policy_ref)>0),
  commission_snapshot JSONB NOT NULL,
  approved_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  approved_membership_episode_id BIGINT NOT NULL REFERENCES organization_membership_episodes(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS assisted_sales_policy_revocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), policy_id UUID NOT NULL REFERENCES assisted_sales_policy_snapshots(id) ON DELETE RESTRICT,
  revoked_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  reason TEXT NOT NULL CHECK(length(reason)>0), created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(policy_id)
);
CREATE TABLE IF NOT EXISTS assisted_sales_offerings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), public_ref TEXT NOT NULL UNIQUE DEFAULT ('ASO-'||encode(gen_random_bytes(12),'hex')),
  organization_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  course_id UUID NOT NULL REFERENCES learning_courses(id) ON DELETE RESTRICT,
  policy_id UUID NOT NULL REFERENCES assisted_sales_policy_snapshots(id) ON DELETE RESTRICT,
  visibility TEXT NOT NULL CHECK(visibility IN ('PUBLIC','PRIVATE_ASSISTED_ONLY')),
  lifecycle_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(lifecycle_status IN ('ACTIVE','WITHDRAWN')),
  created_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_by_membership_episode_id BIGINT NOT NULL REFERENCES organization_membership_episodes(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), CHECK((visibility='PUBLIC') OR visibility='PRIVATE_ASSISTED_ONLY')
);
CREATE INDEX IF NOT EXISTS assisted_sales_offering_org_idx ON assisted_sales_offerings(organization_id,lifecycle_status);
CREATE TABLE IF NOT EXISTS assisted_sales_offering_revocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), offering_id UUID NOT NULL UNIQUE REFERENCES assisted_sales_offerings(id) ON DELETE RESTRICT,
  revoked_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT, reason TEXT NOT NULL CHECK(length(reason)>0), created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS assisted_sales_team_queues (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), organization_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  queue_key TEXT NOT NULL, display_name TEXT NOT NULL, is_active BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(organization_id,queue_key)
);
CREATE TABLE IF NOT EXISTS assisted_sales_cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), public_ref TEXT NOT NULL UNIQUE DEFAULT ('ASC-'||encode(gen_random_bytes(12),'hex')),
  organization_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  customer_user_id BIGINT REFERENCES users(id) ON DELETE RESTRICT,
  channel TEXT NOT NULL CHECK(channel IN ('SELF_SERVICE','ASSISTED')),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','PURCHASED','CLOSED')),
  created_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_by_membership_episode_id BIGINT REFERENCES organization_membership_episodes(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK((channel='SELF_SERVICE' AND created_by_membership_episode_id IS NULL) OR (channel='ASSISTED' AND created_by_membership_episode_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS assisted_sales_cases_org_idx ON assisted_sales_cases(organization_id,status,created_at DESC);
CREATE TABLE IF NOT EXISTS assisted_sales_case_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), case_id UUID NOT NULL REFERENCES assisted_sales_cases(id) ON DELETE RESTRICT,
  organization_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  actor_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  actor_membership_episode_id BIGINT REFERENCES organization_membership_episodes(id) ON DELETE RESTRICT,
  event_kind TEXT NOT NULL CHECK(event_kind IN ('CASE_OPENED','FOLLOW_UP','DEMO_SCHEDULED','DEMO_COMPLETED','CUSTOMER_LINKED','QUOTE_ISSUED','PURCHASE_ACCEPTED')),
  detail JSONB NOT NULL DEFAULT '{}'::jsonb, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS assisted_sales_case_assignment_current (
  case_id UUID PRIMARY KEY REFERENCES assisted_sales_cases(id) ON DELETE RESTRICT,
  organization_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  membership_episode_id BIGINT REFERENCES organization_membership_episodes(id) ON DELETE RESTRICT,
  team_queue_id UUID REFERENCES assisted_sales_team_queues(id) ON DELETE RESTRICT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK((membership_episode_id IS NULL) <> (team_queue_id IS NULL))
);
CREATE TABLE IF NOT EXISTS assisted_sales_assignment_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), case_id UUID NOT NULL REFERENCES assisted_sales_cases(id) ON DELETE RESTRICT,
  organization_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  from_membership_episode_id BIGINT REFERENCES organization_membership_episodes(id) ON DELETE RESTRICT,
  from_team_queue_id UUID REFERENCES assisted_sales_team_queues(id) ON DELETE RESTRICT,
  to_membership_episode_id BIGINT REFERENCES organization_membership_episodes(id) ON DELETE RESTRICT,
  to_team_queue_id UUID REFERENCES assisted_sales_team_queues(id) ON DELETE RESTRICT,
  actor_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  actor_membership_episode_id BIGINT REFERENCES organization_membership_episodes(id) ON DELETE RESTRICT,
  reason TEXT NOT NULL CHECK(length(reason)>0), created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK((to_membership_episode_id IS NULL) <> (to_team_queue_id IS NULL))
);
CREATE TABLE IF NOT EXISTS assisted_sales_quotes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), public_ref TEXT NOT NULL UNIQUE DEFAULT ('ASQ-'||encode(gen_random_bytes(12),'hex')),
  case_id UUID NOT NULL REFERENCES assisted_sales_cases(id) ON DELETE RESTRICT,
  offering_id UUID NOT NULL REFERENCES assisted_sales_offerings(id) ON DELETE RESTRICT,
  policy_id UUID NOT NULL REFERENCES assisted_sales_policy_snapshots(id) ON DELETE RESTRICT,
  organization_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  channel TEXT NOT NULL CHECK(channel IN ('SELF_SERVICE','ASSISTED')),
  created_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_by_membership_episode_id BIGINT REFERENCES organization_membership_episodes(id) ON DELETE RESTRICT,
  sold_by_user_id BIGINT REFERENCES users(id) ON DELETE RESTRICT,
  sold_by_membership_episode_id BIGINT REFERENCES organization_membership_episodes(id) ON DELETE RESTRICT,
  gross_minor BIGINT NOT NULL CHECK(gross_minor>=0), discount_minor BIGINT NOT NULL CHECK(discount_minor>=0 AND discount_minor<=gross_minor),
  tax_minor BIGINT NOT NULL CHECK(tax_minor>=0), payable_minor BIGINT NOT NULL CHECK(payable_minor>=0), currency TEXT NOT NULL CHECK(currency='INR'),
  policy_snapshot JSONB NOT NULL, expires_at TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK((channel='SELF_SERVICE' AND sold_by_user_id IS NULL AND sold_by_membership_episode_id IS NULL AND created_by_membership_episode_id IS NULL)
     OR (channel='ASSISTED' AND sold_by_user_id IS NOT NULL AND sold_by_membership_episode_id IS NOT NULL AND created_by_membership_episode_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS assisted_sales_quotes_org_idx ON assisted_sales_quotes(organization_id,created_at DESC);
CREATE TABLE IF NOT EXISTS assisted_sales_discount_approvals (
  quote_id UUID PRIMARY KEY REFERENCES assisted_sales_quotes(id) ON DELETE RESTRICT,
  approver_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  approver_membership_episode_id BIGINT NOT NULL REFERENCES organization_membership_episodes(id) ON DELETE RESTRICT,
  session_id UUID NOT NULL REFERENCES user_sessions(id) ON DELETE RESTRICT,
  approved_discount_minor BIGINT NOT NULL CHECK(approved_discount_minor>0), permission_key TEXT NOT NULL CHECK(permission_key='sales.discount.approve'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS assisted_sales_consents (
  quote_id UUID NOT NULL REFERENCES assisted_sales_quotes(id) ON DELETE RESTRICT,
  customer_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  session_id UUID NOT NULL REFERENCES user_sessions(id) ON DELETE RESTRICT,
  adult_self_attested BOOLEAN NOT NULL CHECK(adult_self_attested=TRUE), accepted_terms_hash TEXT NOT NULL,
  consented_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY(quote_id,customer_user_id)
);
CREATE TABLE IF NOT EXISTS assisted_sales_purchase_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), quote_id UUID NOT NULL UNIQUE REFERENCES assisted_sales_quotes(id) ON DELETE RESTRICT,
  learn_purchase_id UUID NOT NULL UNIQUE REFERENCES learn_lc_purchases(id) ON DELETE RESTRICT,
  organization_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  channel TEXT NOT NULL CHECK(channel IN ('SELF_SERVICE','ASSISTED')),
  sold_by_user_id BIGINT REFERENCES users(id) ON DELETE RESTRICT,
  sold_by_membership_episode_id BIGINT REFERENCES organization_membership_episodes(id) ON DELETE RESTRICT,
  discount_approver_user_id BIGINT REFERENCES users(id) ON DELETE RESTRICT,
  discount_approver_membership_episode_id BIGINT REFERENCES organization_membership_episodes(id) ON DELETE RESTRICT,
  attribution_snapshot JSONB NOT NULL, linked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK((channel='SELF_SERVICE' AND sold_by_user_id IS NULL AND sold_by_membership_episode_id IS NULL)
     OR (channel='ASSISTED' AND sold_by_user_id IS NOT NULL AND sold_by_membership_episode_id IS NOT NULL))
);
CREATE TABLE IF NOT EXISTS assisted_sales_idempotency (
  actor_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT, operation TEXT NOT NULL, key TEXT NOT NULL,
  fingerprint TEXT NOT NULL, response JSONB NOT NULL, status INTEGER NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(actor_user_id,operation,key)
);

INSERT INTO organization_permissions(permission_key) VALUES
 ('sales.offering.manage'),('sales.case.create'),('sales.case.read'),('sales.case.follow_up'),
 ('sales.case.assign'),('sales.quote.create'),('sales.discount.approve')
ON CONFLICT(permission_key) DO NOTHING;

CREATE OR REPLACE FUNCTION assisted_sales_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'ASSISTED_SALES_IMMUTABLE' USING ERRCODE='23514'; END $$;
CREATE OR REPLACE FUNCTION assisted_sales_case_identity_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF ROW(NEW.organization_id,NEW.customer_user_id,NEW.channel,NEW.created_by_user_id,NEW.created_by_membership_episode_id,NEW.created_at)
     IS DISTINCT FROM ROW(OLD.organization_id,OLD.customer_user_id,OLD.channel,OLD.created_by_user_id,OLD.created_by_membership_episode_id,OLD.created_at) THEN
    RAISE EXCEPTION 'ASSISTED_SALES_CASE_IDENTITY_IMMUTABLE' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='assisted_sales_case_identity_immutable' AND tgrelid='assisted_sales_cases'::regclass) THEN
  CREATE TRIGGER assisted_sales_case_identity_immutable BEFORE UPDATE ON assisted_sales_cases FOR EACH ROW EXECUTE FUNCTION assisted_sales_case_identity_immutable();
 END IF;
END $$;
DO $$ DECLARE t TEXT; BEGIN
 FOREACH t IN ARRAY ARRAY['policy_snapshots','policy_revocations','offerings','offering_revocations','case_events','assignment_events','quotes','discount_approvals','consents','purchase_links','idempotency'] LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='assisted_sales_immutable_'||t AND tgrelid=('assisted_sales_'||t)::regclass) THEN
   EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION assisted_sales_immutable()','assisted_sales_immutable_'||t,'assisted_sales_'||t);
  END IF;
 END LOOP;
END $$;
COMMIT;
