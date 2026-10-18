-- Assisted Sales Foundation Slice 2: organization-local prospect, pipeline,
-- activity, and conversion-handoff primitives. Forward-only; no legacy rows
-- are scanned, linked, or backfilled by this migration.
BEGIN;

CREATE TABLE IF NOT EXISTS assisted_sales_prospects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  public_ref TEXT NOT NULL UNIQUE DEFAULT ('ASP-'||encode(gen_random_bytes(12),'hex')),
  organization_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  contact_name TEXT NOT NULL CHECK(length(trim(contact_name)) BETWEEN 1 AND 160),
  contact_email TEXT CHECK(contact_email IS NULL OR length(contact_email)<=254),
  contact_phone TEXT CHECK(contact_phone IS NULL OR length(contact_phone)<=32),
  lifecycle_status TEXT NOT NULL DEFAULT 'OPEN' CHECK(lifecycle_status IN ('OPEN','CONVERTED','CLOSED')),
  created_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_by_membership_episode_id BIGINT NOT NULL REFERENCES organization_membership_episodes(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK(contact_email IS NOT NULL OR contact_phone IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS assisted_sales_prospects_org_idx ON assisted_sales_prospects(organization_id,lifecycle_status,created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS assisted_sales_prospects_org_id_idx ON assisted_sales_prospects(organization_id,id);

CREATE TABLE IF NOT EXISTS assisted_sales_pipelines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  public_ref TEXT NOT NULL UNIQUE DEFAULT ('ASPIP-'||encode(gen_random_bytes(12),'hex')),
  organization_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  pipeline_key TEXT NOT NULL CHECK(length(pipeline_key) BETWEEN 1 AND 80),
  display_name TEXT NOT NULL CHECK(length(trim(display_name)) BETWEEN 1 AND 120),
  version INTEGER NOT NULL CHECK(version>0),
  lifecycle_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(lifecycle_status IN ('ACTIVE','INACTIVE')),
  created_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_by_membership_episode_id BIGINT NOT NULL REFERENCES organization_membership_episodes(id) ON DELETE RESTRICT,
  deactivated_by_user_id BIGINT REFERENCES users(id) ON DELETE RESTRICT,
  deactivated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(organization_id,pipeline_key,version),
  UNIQUE(organization_id,id)
);
CREATE UNIQUE INDEX IF NOT EXISTS assisted_sales_pipeline_one_active_version_idx ON assisted_sales_pipelines(organization_id,pipeline_key) WHERE lifecycle_status='ACTIVE';
CREATE TABLE IF NOT EXISTS assisted_sales_pipeline_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pipeline_id UUID NOT NULL REFERENCES assisted_sales_pipelines(id) ON DELETE RESTRICT,
  organization_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  actor_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  actor_membership_episode_id BIGINT NOT NULL REFERENCES organization_membership_episodes(id) ON DELETE RESTRICT,
  event_kind TEXT NOT NULL CHECK(event_kind IN ('CREATED','DEACTIVATED')),
  event_detail JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS assisted_sales_pipeline_stages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pipeline_id UUID NOT NULL REFERENCES assisted_sales_pipelines(id) ON DELETE RESTRICT,
  stage_key TEXT NOT NULL CHECK(stage_key ~ '^[A-Z][A-Z0-9_]{0,39}$'),
  display_name TEXT NOT NULL CHECK(length(trim(display_name)) BETWEEN 1 AND 100),
  stage_order INTEGER NOT NULL CHECK(stage_order>=0),
  outcome TEXT NOT NULL CHECK(outcome IN ('OPEN','WON','LOST')),
  is_initial BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(pipeline_id,id),
  UNIQUE(pipeline_id,stage_key),
  UNIQUE(pipeline_id,stage_order)
);
CREATE UNIQUE INDEX IF NOT EXISTS assisted_sales_pipeline_one_initial_stage_idx ON assisted_sales_pipeline_stages(pipeline_id) WHERE is_initial;
CREATE TABLE IF NOT EXISTS assisted_sales_stage_transitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pipeline_id UUID NOT NULL REFERENCES assisted_sales_pipelines(id) ON DELETE RESTRICT,
  from_stage_id UUID NOT NULL,
  to_stage_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK(from_stage_id<>to_stage_id),
  UNIQUE(pipeline_id,from_stage_id,to_stage_id),
  FOREIGN KEY(pipeline_id,from_stage_id) REFERENCES assisted_sales_pipeline_stages(pipeline_id,id) ON DELETE RESTRICT,
  FOREIGN KEY(pipeline_id,to_stage_id) REFERENCES assisted_sales_pipeline_stages(pipeline_id,id) ON DELETE RESTRICT
);
-- The composite event FK below needs this referenced key before it is added.
CREATE UNIQUE INDEX IF NOT EXISTS assisted_sales_cases_org_id_idx ON assisted_sales_cases(organization_id,id);
CREATE TABLE IF NOT EXISTS assisted_sales_case_stage_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id UUID NOT NULL REFERENCES assisted_sales_cases(id) ON DELETE RESTRICT,
  organization_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  pipeline_id UUID NOT NULL REFERENCES assisted_sales_pipelines(id) ON DELETE RESTRICT,
  from_stage_id UUID REFERENCES assisted_sales_pipeline_stages(id) ON DELETE RESTRICT,
  to_stage_id UUID NOT NULL REFERENCES assisted_sales_pipeline_stages(id) ON DELETE RESTRICT,
  actor_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  actor_membership_episode_id BIGINT NOT NULL REFERENCES organization_membership_episodes(id) ON DELETE RESTRICT,
  idempotency_key TEXT NOT NULL CHECK(length(idempotency_key) BETWEEN 16 AND 128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(case_id,idempotency_key)
);
CREATE INDEX IF NOT EXISTS assisted_sales_case_stage_events_time_idx ON assisted_sales_case_stage_events(case_id,created_at,id);
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='assisted_sales_stage_events_case_org_fk') THEN
  ALTER TABLE assisted_sales_case_stage_events ADD CONSTRAINT assisted_sales_stage_events_case_org_fk FOREIGN KEY(organization_id,case_id) REFERENCES assisted_sales_cases(organization_id,id) ON DELETE RESTRICT;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='assisted_sales_stage_events_pipeline_org_fk') THEN
  ALTER TABLE assisted_sales_case_stage_events ADD CONSTRAINT assisted_sales_stage_events_pipeline_org_fk FOREIGN KEY(organization_id,pipeline_id) REFERENCES assisted_sales_pipelines(organization_id,id) ON DELETE RESTRICT;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='assisted_sales_stage_events_from_pipeline_fk') THEN
  ALTER TABLE assisted_sales_case_stage_events ADD CONSTRAINT assisted_sales_stage_events_from_pipeline_fk FOREIGN KEY(pipeline_id,from_stage_id) REFERENCES assisted_sales_pipeline_stages(pipeline_id,id) ON DELETE RESTRICT;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='assisted_sales_stage_events_to_pipeline_fk') THEN
  ALTER TABLE assisted_sales_case_stage_events ADD CONSTRAINT assisted_sales_stage_events_to_pipeline_fk FOREIGN KEY(pipeline_id,to_stage_id) REFERENCES assisted_sales_pipeline_stages(pipeline_id,id) ON DELETE RESTRICT;
 END IF;
END $$;

CREATE TABLE IF NOT EXISTS assisted_sales_prospect_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prospect_id UUID NOT NULL REFERENCES assisted_sales_prospects(id) ON DELETE RESTRICT,
  organization_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  actor_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  actor_membership_episode_id BIGINT NOT NULL REFERENCES organization_membership_episodes(id) ON DELETE RESTRICT,
  event_kind TEXT NOT NULL CHECK(event_kind IN ('CREATED','CASE_OPENED','CONVERTED','CLOSED')),
  event_detail JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS assisted_sales_prospect_events_time_idx ON assisted_sales_prospect_events(prospect_id,created_at,id);
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='assisted_sales_prospect_events_org_fk') THEN
  ALTER TABLE assisted_sales_prospect_events ADD CONSTRAINT assisted_sales_prospect_events_org_fk FOREIGN KEY(organization_id,prospect_id) REFERENCES assisted_sales_prospects(organization_id,id) ON DELETE RESTRICT;
 END IF;
END $$;

ALTER TABLE assisted_sales_cases ADD COLUMN IF NOT EXISTS prospect_id UUID REFERENCES assisted_sales_prospects(id) ON DELETE RESTRICT;
ALTER TABLE assisted_sales_cases ADD COLUMN IF NOT EXISTS pipeline_id UUID REFERENCES assisted_sales_pipelines(id) ON DELETE RESTRICT;
ALTER TABLE assisted_sales_cases ADD COLUMN IF NOT EXISTS current_stage_id UUID REFERENCES assisted_sales_pipeline_stages(id) ON DELETE RESTRICT;
ALTER TABLE assisted_sales_cases ADD COLUMN IF NOT EXISTS stage_version BIGINT NOT NULL DEFAULT 0 CHECK(stage_version>=0);
CREATE INDEX IF NOT EXISTS assisted_sales_cases_prospect_idx ON assisted_sales_cases(organization_id,prospect_id) WHERE prospect_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS assisted_sales_cases_stage_idx ON assisted_sales_cases(organization_id,pipeline_id,current_stage_id,status);
CREATE UNIQUE INDEX IF NOT EXISTS assisted_sales_cases_org_id_idx ON assisted_sales_cases(organization_id,id);
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='assisted_sales_cases_prospect_org_fk') THEN
  ALTER TABLE assisted_sales_cases ADD CONSTRAINT assisted_sales_cases_prospect_org_fk FOREIGN KEY(organization_id,prospect_id) REFERENCES assisted_sales_prospects(organization_id,id) ON DELETE RESTRICT;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='assisted_sales_cases_pipeline_org_fk') THEN
  ALTER TABLE assisted_sales_cases ADD CONSTRAINT assisted_sales_cases_pipeline_org_fk FOREIGN KEY(organization_id,pipeline_id) REFERENCES assisted_sales_pipelines(organization_id,id) ON DELETE RESTRICT;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='assisted_sales_cases_stage_pipeline_fk') THEN
  ALTER TABLE assisted_sales_cases ADD CONSTRAINT assisted_sales_cases_stage_pipeline_fk FOREIGN KEY(pipeline_id,current_stage_id) REFERENCES assisted_sales_pipeline_stages(pipeline_id,id) ON DELETE RESTRICT;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='assisted_sales_cases_pipeline_stage_pair_ck') THEN
  ALTER TABLE assisted_sales_cases ADD CONSTRAINT assisted_sales_cases_pipeline_stage_pair_ck CHECK((pipeline_id IS NULL)=(current_stage_id IS NULL));
 END IF;
END $$;

CREATE TABLE IF NOT EXISTS assisted_sales_activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  public_ref TEXT NOT NULL UNIQUE DEFAULT ('ASA-'||encode(gen_random_bytes(12),'hex')),
  organization_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  case_id UUID NOT NULL REFERENCES assisted_sales_cases(id) ON DELETE RESTRICT,
  assigned_membership_episode_id BIGINT REFERENCES organization_membership_episodes(id) ON DELETE RESTRICT,
  activity_type TEXT NOT NULL CHECK(activity_type IN ('CALL','MEETING','VIRTUAL_MEETING','FOLLOW_UP','NOTE','HOME_VISIT')),
  lifecycle_status TEXT NOT NULL DEFAULT 'SCHEDULED' CHECK(lifecycle_status IN ('SCHEDULED','COMPLETED','CANCELLED')),
  scheduled_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  notes TEXT CHECK(notes IS NULL OR length(notes)<=1200),
  outcome TEXT CHECK(outcome IS NULL OR length(outcome)<=500),
  created_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_by_membership_episode_id BIGINT NOT NULL REFERENCES organization_membership_episodes(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK((lifecycle_status='COMPLETED' AND completed_at IS NOT NULL) OR lifecycle_status<>'COMPLETED')
);
CREATE INDEX IF NOT EXISTS assisted_sales_activities_queue_idx ON assisted_sales_activities(organization_id,assigned_membership_episode_id,lifecycle_status,scheduled_at);
CREATE UNIQUE INDEX IF NOT EXISTS assisted_sales_activities_scope_fk_idx ON assisted_sales_activities(organization_id,case_id,id);
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='assisted_sales_activities_case_org_fk') THEN
  ALTER TABLE assisted_sales_activities ADD CONSTRAINT assisted_sales_activities_case_org_fk FOREIGN KEY(organization_id,case_id) REFERENCES assisted_sales_cases(organization_id,id) ON DELETE RESTRICT;
 END IF;
END $$;
CREATE TABLE IF NOT EXISTS assisted_sales_activity_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  activity_id UUID NOT NULL REFERENCES assisted_sales_activities(id) ON DELETE RESTRICT,
  case_id UUID NOT NULL REFERENCES assisted_sales_cases(id) ON DELETE RESTRICT,
  organization_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  actor_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  actor_membership_episode_id BIGINT NOT NULL REFERENCES organization_membership_episodes(id) ON DELETE RESTRICT,
  event_kind TEXT NOT NULL CHECK(event_kind IN ('SCHEDULED','COMPLETED','CANCELLED')),
  event_detail JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS assisted_sales_activity_events_time_idx ON assisted_sales_activity_events(activity_id,created_at,id);
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='assisted_sales_activity_events_scope_fk') THEN
  ALTER TABLE assisted_sales_activity_events ADD CONSTRAINT assisted_sales_activity_events_scope_fk FOREIGN KEY(organization_id,case_id,activity_id) REFERENCES assisted_sales_activities(organization_id,case_id,id) ON DELETE RESTRICT;
 END IF;
END $$;

CREATE TABLE IF NOT EXISTS assisted_sales_conversion_handoffs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  public_ref TEXT NOT NULL UNIQUE DEFAULT ('ASCH-'||encode(gen_random_bytes(12),'hex')),
  organization_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  case_id UUID NOT NULL UNIQUE REFERENCES assisted_sales_cases(id) ON DELETE RESTRICT,
  quote_id UUID NOT NULL UNIQUE REFERENCES assisted_sales_quotes(id) ON DELETE RESTRICT,
  purchase_link_id UUID NOT NULL UNIQUE REFERENCES assisted_sales_purchase_links(id) ON DELETE RESTRICT,
  learn_purchase_id UUID NOT NULL UNIQUE REFERENCES learn_lc_purchases(id) ON DELETE RESTRICT,
  customer_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(organization_id,id)
);
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='assisted_sales_conversion_case_org_fk') THEN
  ALTER TABLE assisted_sales_conversion_handoffs ADD CONSTRAINT assisted_sales_conversion_case_org_fk FOREIGN KEY(organization_id,case_id) REFERENCES assisted_sales_cases(organization_id,id) ON DELETE RESTRICT;
 END IF;
END $$;
CREATE INDEX IF NOT EXISTS assisted_sales_conversion_org_idx ON assisted_sales_conversion_handoffs(organization_id,created_at DESC);

INSERT INTO organization_permissions(permission_key) VALUES
 ('sales.pipeline.manage'),('sales.case.stage'),('sales.activity.manage'),('sales.case.convert')
ON CONFLICT(permission_key) DO NOTHING;

CREATE OR REPLACE FUNCTION assisted_sales_slice2_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'ASSISTED_SALES_SLICE2_APPEND_ONLY' USING ERRCODE='23514'; END $$;
CREATE OR REPLACE FUNCTION assisted_sales_pipeline_lifecycle_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'ASSISTED_SALES_PIPELINE_IMMUTABLE' USING ERRCODE='23514'; END IF;
 IF ROW(NEW.organization_id,NEW.pipeline_key,NEW.display_name,NEW.version,NEW.created_by_user_id,NEW.created_by_membership_episode_id,NEW.created_at)
    IS DISTINCT FROM ROW(OLD.organization_id,OLD.pipeline_key,OLD.display_name,OLD.version,OLD.created_by_user_id,OLD.created_by_membership_episode_id,OLD.created_at) THEN
  RAISE EXCEPTION 'ASSISTED_SALES_PIPELINE_CONFIG_IMMUTABLE' USING ERRCODE='23514';
 END IF;
 IF OLD.lifecycle_status<>'ACTIVE' OR NEW.lifecycle_status<>'INACTIVE' OR NEW.deactivated_at IS NULL OR NEW.deactivated_by_user_id IS NULL THEN
  RAISE EXCEPTION 'ASSISTED_SALES_PIPELINE_LIFECYCLE_INVALID' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
DO $$ DECLARE t TEXT; BEGIN
 FOREACH t IN ARRAY ARRAY['assisted_sales_pipeline_events','assisted_sales_prospect_events','assisted_sales_case_stage_events','assisted_sales_activity_events'] LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgname=t||'_append_only' AND tgrelid=t::regclass) THEN
   EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION assisted_sales_slice2_append_only()',t||'_append_only',t);
  END IF;
 END LOOP;
 FOREACH t IN ARRAY ARRAY['assisted_sales_pipeline_stages','assisted_sales_stage_transitions'] LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgname=t||'_immutable' AND tgrelid=t::regclass) THEN
   EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION assisted_sales_slice2_append_only()',t||'_immutable',t);
  END IF;
 END LOOP;
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='assisted_sales_pipeline_lifecycle_guard' AND tgrelid='assisted_sales_pipelines'::regclass) THEN
  CREATE TRIGGER assisted_sales_pipeline_lifecycle_guard BEFORE UPDATE OR DELETE ON assisted_sales_pipelines FOR EACH ROW EXECUTE FUNCTION assisted_sales_pipeline_lifecycle_guard();
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='assisted_sales_conversion_handoffs_immutable' AND tgrelid='assisted_sales_conversion_handoffs'::regclass) THEN
  CREATE TRIGGER assisted_sales_conversion_handoffs_immutable BEFORE UPDATE OR DELETE ON assisted_sales_conversion_handoffs FOR EACH ROW EXECUTE FUNCTION assisted_sales_slice2_append_only();
 END IF;
END $$;

COMMIT;
