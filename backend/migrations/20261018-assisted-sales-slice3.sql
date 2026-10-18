-- Assisted Sales Slice 3: organization-scoped lead configuration, pipeline
-- publication lifecycle, saved views, and bounded reporting. Forward-only.
BEGIN;

CREATE UNIQUE INDEX IF NOT EXISTS organization_membership_org_id_scope_idx ON organization_membership_episodes(organization_id,id);
CREATE UNIQUE INDEX IF NOT EXISTS organization_membership_org_id_user_scope_idx ON organization_membership_episodes(organization_id,id,user_id);

ALTER TABLE assisted_sales_pipelines DROP CONSTRAINT IF EXISTS assisted_sales_pipelines_lifecycle_status_check;
ALTER TABLE assisted_sales_pipelines ADD CONSTRAINT assisted_sales_pipelines_lifecycle_status_check
  CHECK(lifecycle_status IN ('DRAFT','ACTIVE','INACTIVE','SUPERSEDED'));
ALTER TABLE assisted_sales_pipeline_events DROP CONSTRAINT IF EXISTS assisted_sales_pipeline_events_event_kind_check;
ALTER TABLE assisted_sales_pipeline_events ADD CONSTRAINT assisted_sales_pipeline_events_event_kind_check
  CHECK(event_kind IN ('CREATED','DRAFT_CREATED','VALIDATED','PUBLISHED','SUPERSEDED','DEACTIVATED'));

CREATE TABLE IF NOT EXISTS assisted_sales_lead_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  public_ref TEXT NOT NULL UNIQUE DEFAULT ('ASLS-'||encode(gen_random_bytes(12),'hex')),
  organization_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  source_key TEXT NOT NULL CHECK(source_key ~ '^[A-Z][A-Z0-9_]{0,39}$'),
  display_label TEXT NOT NULL CHECK(length(trim(display_label)) BETWEEN 1 AND 100),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0 CHECK(sort_order BETWEEN 0 AND 10000),
  created_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_by_membership_episode_id BIGINT NOT NULL REFERENCES organization_membership_episodes(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deactivated_by_user_id BIGINT REFERENCES users(id) ON DELETE RESTRICT,
  deactivated_at TIMESTAMPTZ,
  updated_by_user_id BIGINT REFERENCES users(id) ON DELETE RESTRICT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(organization_id,source_key), UNIQUE(organization_id,id),
  CHECK((is_active AND deactivated_at IS NULL AND deactivated_by_user_id IS NULL) OR
        (NOT is_active AND deactivated_at IS NOT NULL AND deactivated_by_user_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS assisted_sales_lead_sources_org_active_idx ON assisted_sales_lead_sources(organization_id,is_active,sort_order,source_key);
CREATE TABLE IF NOT EXISTS assisted_sales_lead_source_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), source_id UUID NOT NULL REFERENCES assisted_sales_lead_sources(id) ON DELETE RESTRICT,
  organization_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  actor_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  actor_membership_episode_id BIGINT NOT NULL REFERENCES organization_membership_episodes(id) ON DELETE RESTRICT,
  event_kind TEXT NOT NULL CHECK(event_kind IN ('CREATED','DEACTIVATED')),
  event_detail JSONB NOT NULL DEFAULT '{}'::jsonb, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY(organization_id,source_id) REFERENCES assisted_sales_lead_sources(organization_id,id) ON DELETE RESTRICT,
  FOREIGN KEY(organization_id,actor_membership_episode_id,actor_user_id) REFERENCES organization_membership_episodes(organization_id,id,user_id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS assisted_sales_loss_reasons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  public_ref TEXT NOT NULL UNIQUE DEFAULT ('ASLR-'||encode(gen_random_bytes(12),'hex')),
  organization_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  reason_key TEXT NOT NULL CHECK(reason_key ~ '^[A-Z][A-Z0-9_]{0,39}$'),
  display_label TEXT NOT NULL CHECK(length(trim(display_label)) BETWEEN 1 AND 100),
  category TEXT CHECK(category IS NULL OR category IN ('CUSTOMER','PRICE','COMPETITION','TIMING','CONTACT','OTHER')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0 CHECK(sort_order BETWEEN 0 AND 10000),
  created_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_by_membership_episode_id BIGINT NOT NULL REFERENCES organization_membership_episodes(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deactivated_by_user_id BIGINT REFERENCES users(id) ON DELETE RESTRICT,
  deactivated_at TIMESTAMPTZ,
  updated_by_user_id BIGINT REFERENCES users(id) ON DELETE RESTRICT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(organization_id,reason_key), UNIQUE(organization_id,id),
  CHECK((is_active AND deactivated_at IS NULL AND deactivated_by_user_id IS NULL) OR
        (NOT is_active AND deactivated_at IS NOT NULL AND deactivated_by_user_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS assisted_sales_loss_reasons_org_active_idx ON assisted_sales_loss_reasons(organization_id,is_active,sort_order,reason_key);
CREATE TABLE IF NOT EXISTS assisted_sales_loss_reason_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), reason_id UUID NOT NULL REFERENCES assisted_sales_loss_reasons(id) ON DELETE RESTRICT,
  organization_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  actor_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  actor_membership_episode_id BIGINT NOT NULL REFERENCES organization_membership_episodes(id) ON DELETE RESTRICT,
  event_kind TEXT NOT NULL CHECK(event_kind IN ('CREATED','DEACTIVATED')),
  event_detail JSONB NOT NULL DEFAULT '{}'::jsonb, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY(organization_id,reason_id) REFERENCES assisted_sales_loss_reasons(organization_id,id) ON DELETE RESTRICT,
  FOREIGN KEY(organization_id,actor_membership_episode_id,actor_user_id) REFERENCES organization_membership_episodes(organization_id,id,user_id) ON DELETE RESTRICT
);

ALTER TABLE assisted_sales_prospects ADD COLUMN IF NOT EXISTS lead_source_id UUID;
ALTER TABLE assisted_sales_prospects ADD COLUMN IF NOT EXISTS source_key_snapshot TEXT;
ALTER TABLE assisted_sales_prospects ADD COLUMN IF NOT EXISTS source_label_snapshot TEXT;
ALTER TABLE assisted_sales_cases ADD COLUMN IF NOT EXISTS lead_source_id UUID;
ALTER TABLE assisted_sales_cases ADD COLUMN IF NOT EXISTS source_key_snapshot TEXT;
ALTER TABLE assisted_sales_cases ADD COLUMN IF NOT EXISTS source_label_snapshot TEXT;
ALTER TABLE assisted_sales_cases ADD COLUMN IF NOT EXISTS loss_reason_id UUID;
ALTER TABLE assisted_sales_cases ADD COLUMN IF NOT EXISTS loss_reason_key_snapshot TEXT;
ALTER TABLE assisted_sales_cases ADD COLUMN IF NOT EXISTS loss_reason_label_snapshot TEXT;
ALTER TABLE assisted_sales_case_stage_events ADD COLUMN IF NOT EXISTS loss_reason_id UUID;
ALTER TABLE assisted_sales_case_stage_events ADD COLUMN IF NOT EXISTS loss_reason_key_snapshot TEXT;
ALTER TABLE assisted_sales_case_stage_events ADD COLUMN IF NOT EXISTS loss_reason_label_snapshot TEXT;
CREATE INDEX IF NOT EXISTS assisted_sales_prospects_source_idx ON assisted_sales_prospects(organization_id,lead_source_id) WHERE lead_source_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS assisted_sales_cases_source_idx ON assisted_sales_cases(organization_id,lead_source_id) WHERE lead_source_id IS NOT NULL;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='assisted_sales_source_creator_membership_fk') THEN
  ALTER TABLE assisted_sales_lead_sources ADD CONSTRAINT assisted_sales_source_creator_membership_fk FOREIGN KEY(organization_id,created_by_membership_episode_id,created_by_user_id) REFERENCES organization_membership_episodes(organization_id,id,user_id) ON DELETE RESTRICT;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='assisted_sales_reason_creator_membership_fk') THEN
  ALTER TABLE assisted_sales_loss_reasons ADD CONSTRAINT assisted_sales_reason_creator_membership_fk FOREIGN KEY(organization_id,created_by_membership_episode_id,created_by_user_id) REFERENCES organization_membership_episodes(organization_id,id,user_id) ON DELETE RESTRICT;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='assisted_sales_prospect_source_org_fk') THEN
  ALTER TABLE assisted_sales_prospects ADD CONSTRAINT assisted_sales_prospect_source_org_fk FOREIGN KEY(organization_id,lead_source_id) REFERENCES assisted_sales_lead_sources(organization_id,id) ON DELETE RESTRICT;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='assisted_sales_case_source_org_fk') THEN
  ALTER TABLE assisted_sales_cases ADD CONSTRAINT assisted_sales_case_source_org_fk FOREIGN KEY(organization_id,lead_source_id) REFERENCES assisted_sales_lead_sources(organization_id,id) ON DELETE RESTRICT;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='assisted_sales_case_loss_reason_org_fk') THEN
  ALTER TABLE assisted_sales_cases ADD CONSTRAINT assisted_sales_case_loss_reason_org_fk FOREIGN KEY(organization_id,loss_reason_id) REFERENCES assisted_sales_loss_reasons(organization_id,id) ON DELETE RESTRICT;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='assisted_sales_prospect_source_snapshot_ck') THEN
  ALTER TABLE assisted_sales_prospects ADD CONSTRAINT assisted_sales_prospect_source_snapshot_ck CHECK((lead_source_id IS NULL AND source_key_snapshot IS NULL AND source_label_snapshot IS NULL) OR (lead_source_id IS NOT NULL AND source_key_snapshot IS NOT NULL AND source_label_snapshot IS NOT NULL));
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='assisted_sales_case_source_snapshot_ck') THEN
  ALTER TABLE assisted_sales_cases ADD CONSTRAINT assisted_sales_case_source_snapshot_ck CHECK((lead_source_id IS NULL AND source_key_snapshot IS NULL AND source_label_snapshot IS NULL) OR (lead_source_id IS NOT NULL AND source_key_snapshot IS NOT NULL AND source_label_snapshot IS NOT NULL));
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='assisted_sales_case_loss_snapshot_ck') THEN
  ALTER TABLE assisted_sales_cases ADD CONSTRAINT assisted_sales_case_loss_snapshot_ck CHECK((loss_reason_id IS NULL AND loss_reason_key_snapshot IS NULL AND loss_reason_label_snapshot IS NULL) OR (loss_reason_id IS NOT NULL AND loss_reason_key_snapshot IS NOT NULL AND loss_reason_label_snapshot IS NOT NULL));
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='assisted_sales_case_stage_event_loss_fk') THEN
  ALTER TABLE assisted_sales_case_stage_events ADD CONSTRAINT assisted_sales_case_stage_event_loss_fk FOREIGN KEY(organization_id,loss_reason_id) REFERENCES assisted_sales_loss_reasons(organization_id,id) ON DELETE RESTRICT;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='assisted_sales_case_stage_event_loss_snapshot_ck') THEN
  ALTER TABLE assisted_sales_case_stage_events ADD CONSTRAINT assisted_sales_case_stage_event_loss_snapshot_ck CHECK((loss_reason_id IS NULL AND loss_reason_key_snapshot IS NULL AND loss_reason_label_snapshot IS NULL) OR (loss_reason_id IS NOT NULL AND loss_reason_key_snapshot IS NOT NULL AND loss_reason_label_snapshot IS NOT NULL));
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='assisted_sales_case_lost_reason_ck') THEN
  ALTER TABLE assisted_sales_cases ADD CONSTRAINT assisted_sales_case_lost_reason_ck CHECK((loss_reason_id IS NULL) OR current_stage_id IS NOT NULL);
 END IF;
END $$;

CREATE TABLE IF NOT EXISTS assisted_sales_saved_views (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  public_ref TEXT NOT NULL UNIQUE DEFAULT ('ASSV-'||encode(gen_random_bytes(12),'hex')),
  organization_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  owner_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  owner_membership_episode_id BIGINT NOT NULL REFERENCES organization_membership_episodes(id) ON DELETE RESTRICT,
  visibility TEXT NOT NULL CHECK(visibility IN ('PRIVATE','ORGANIZATION')),
  display_name TEXT NOT NULL CHECK(length(trim(display_name)) BETWEEN 1 AND 80),
  filter_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  sort_key TEXT NOT NULL DEFAULT 'CREATED_DESC' CHECK(sort_key IN ('CREATED_DESC','CREATED_ASC','FOLLOWUP_ASC','STAGE_ASC','SOURCE_ASC')),
  group_key TEXT CHECK(group_key IS NULL OR group_key IN ('STAGE','SOURCE','OUTCOME','LOSS_REASON')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(organization_id,id),
  FOREIGN KEY(organization_id,owner_membership_episode_id,owner_user_id) REFERENCES organization_membership_episodes(organization_id,id,user_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS assisted_sales_saved_views_org_idx ON assisted_sales_saved_views(organization_id,is_active,visibility,created_at DESC);
CREATE INDEX IF NOT EXISTS assisted_sales_saved_views_owner_idx ON assisted_sales_saved_views(organization_id,owner_user_id,is_active);
CREATE TABLE IF NOT EXISTS assisted_sales_saved_view_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), view_id UUID NOT NULL REFERENCES assisted_sales_saved_views(id) ON DELETE RESTRICT,
  organization_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  actor_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  actor_membership_episode_id BIGINT NOT NULL REFERENCES organization_membership_episodes(id) ON DELETE RESTRICT,
  event_kind TEXT NOT NULL CHECK(event_kind IN ('CREATED','DEACTIVATED')),
  event_detail JSONB NOT NULL DEFAULT '{}'::jsonb, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY(organization_id,view_id) REFERENCES assisted_sales_saved_views(organization_id,id) ON DELETE RESTRICT,
  FOREIGN KEY(organization_id,actor_membership_episode_id,actor_user_id) REFERENCES organization_membership_episodes(organization_id,id,user_id) ON DELETE RESTRICT
);
CREATE TABLE IF NOT EXISTS assisted_sales_report_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), organization_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  actor_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  actor_membership_episode_id BIGINT NOT NULL REFERENCES organization_membership_episodes(id) ON DELETE RESTRICT,
  report_key TEXT NOT NULL CHECK(report_key IN ('CASE_COUNTS','FOLLOWUP_COUNTS')),
  dimension_key TEXT CHECK(dimension_key IS NULL OR dimension_key IN ('PIPELINE','STAGE','SOURCE','OUTCOME','LOSS_REASON')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY(organization_id,actor_membership_episode_id,actor_user_id) REFERENCES organization_membership_episodes(organization_id,id,user_id) ON DELETE RESTRICT
);

INSERT INTO organization_permissions(permission_key) VALUES
 ('sales.source.manage'),('sales.loss_reason.manage'),('sales.view.manage'),('sales.report.read')
ON CONFLICT(permission_key) DO NOTHING;

CREATE OR REPLACE FUNCTION assisted_sales_slice3_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'ASSISTED_SALES_SLICE3_APPEND_ONLY' USING ERRCODE='23514'; END $$;
CREATE OR REPLACE FUNCTION assisted_sales_slice3_config_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'ASSISTED_SALES_SLICE3_CONFIG_IMMUTABLE' USING ERRCODE='23514'; END IF;
 IF (to_jsonb(NEW)-ARRAY['is_active','deactivated_by_user_id','deactivated_at','updated_by_user_id','updated_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['is_active','deactivated_by_user_id','deactivated_at','updated_by_user_id','updated_at'])
    OR NOT (OLD.is_active=TRUE AND NEW.is_active=FALSE AND NEW.deactivated_by_user_id IS NOT NULL AND NEW.deactivated_at IS NOT NULL AND NEW.updated_by_user_id=NEW.deactivated_by_user_id AND NEW.updated_at=NEW.deactivated_at)
    AND ROW(NEW.is_active,NEW.deactivated_by_user_id,NEW.deactivated_at,NEW.updated_by_user_id,NEW.updated_at) IS DISTINCT FROM ROW(OLD.is_active,OLD.deactivated_by_user_id,OLD.deactivated_at,OLD.updated_by_user_id,OLD.updated_at) THEN
  RAISE EXCEPTION 'ASSISTED_SALES_SLICE3_CONFIG_IMMUTABLE' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION assisted_sales_pipeline_lifecycle_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'ASSISTED_SALES_PIPELINE_IMMUTABLE' USING ERRCODE='23514'; END IF;
 IF ROW(NEW.organization_id,NEW.pipeline_key,NEW.display_name,NEW.version,NEW.created_by_user_id,NEW.created_by_membership_episode_id,NEW.created_at)
    IS DISTINCT FROM ROW(OLD.organization_id,OLD.pipeline_key,OLD.display_name,OLD.version,OLD.created_by_user_id,OLD.created_by_membership_episode_id,OLD.created_at) THEN
  RAISE EXCEPTION 'ASSISTED_SALES_PIPELINE_CONFIG_IMMUTABLE' USING ERRCODE='23514';
 END IF;
 IF NOT ((OLD.lifecycle_status='ACTIVE' AND NEW.lifecycle_status IN ('INACTIVE','SUPERSEDED') AND NEW.deactivated_at IS NOT NULL AND NEW.deactivated_by_user_id IS NOT NULL)
      OR (OLD.lifecycle_status='DRAFT' AND NEW.lifecycle_status='ACTIVE' AND NEW.deactivated_at IS NULL AND NEW.deactivated_by_user_id IS NULL)) THEN
  RAISE EXCEPTION 'ASSISTED_SALES_PIPELINE_LIFECYCLE_INVALID' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
DO $$ DECLARE t TEXT; BEGIN
 FOREACH t IN ARRAY ARRAY['assisted_sales_lead_source_events','assisted_sales_loss_reason_events','assisted_sales_saved_view_events','assisted_sales_report_events'] LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgname=t||'_append_only' AND tgrelid=t::regclass) THEN
   EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION assisted_sales_slice3_append_only()',t||'_append_only',t);
  END IF;
 END LOOP;
 FOREACH t IN ARRAY ARRAY['assisted_sales_lead_sources','assisted_sales_loss_reasons'] LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgname=t||'_config_guard' AND tgrelid=t::regclass) THEN
   EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION assisted_sales_slice3_config_guard()',t||'_config_guard',t);
  END IF;
 END LOOP;
END $$;
COMMIT;
