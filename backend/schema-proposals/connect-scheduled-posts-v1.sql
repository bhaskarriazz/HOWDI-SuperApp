-- Unapplied SCHED-01 proposal. Requires separate authorization for the verified
-- disposable database and schema owner. No role creation, grants or legacy backfill.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $guard$
BEGIN
  IF current_user <> 'howdi_b0_dba'
     OR current_database() IS DISTINCT FROM current_setting('howdi.schedule_proposal_disposable_database', true)
     OR current_database() !~ '^[a-z0-9_]+_preview$'
     OR current_database() IN ('howdi_b0_preview', 'howdi_org_q004_preview',
                              'cw2_q004_wave5_20261115_preview', 'cw2_q004_wave5_org_20261115_preview')
     OR host(inet_server_addr()) IS DISTINCT FROM '127.0.0.1'
     OR inet_server_port() IS DISTINCT FROM 55433
     OR (SELECT oid::text FROM pg_catalog.pg_database WHERE datname = current_database())
        IS DISTINCT FROM current_setting('howdi.schedule_proposal_database_oid', true)
     OR (SELECT system_identifier::text FROM pg_catalog.pg_control_system()) IS DISTINCT FROM '7707858779484052080'
     OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class
                    WHERE oid = 'public.howdi_community_posts'::regclass
                      AND relowner = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = current_user)) THEN
    RAISE EXCEPTION 'Scheduled-post schema proposal target or owner mismatch';
  END IF;
END
$guard$;

ALTER TABLE public.howdi_community_posts
  ADD COLUMN schedule_managed boolean NOT NULL DEFAULT false,
  ADD COLUMN schedule_revision integer NOT NULL DEFAULT 1 CHECK (schedule_revision > 0),
  ADD COLUMN schedule_published_at timestamptz,
  ADD CONSTRAINT howdi_connect_managed_schedule_shape CHECK (
    (NOT schedule_managed AND schedule_published_at IS NULL)
    OR (schedule_managed AND post_type = 'POST' AND (
      (post_status = 'SCHEDULED' AND scheduled_for IS NOT NULL AND schedule_published_at IS NULL)
      OR (post_status = 'DRAFT' AND scheduled_for IS NULL AND schedule_published_at IS NULL)
      OR (post_status = 'PUBLISHED' AND scheduled_for IS NULL AND schedule_published_at IS NOT NULL)
      OR (post_status = 'DELETED' AND scheduled_for IS NULL)
    ))
  );

CREATE INDEX howdi_connect_managed_due_idx
  ON public.howdi_community_posts (scheduled_for, id)
  WHERE schedule_managed IS TRUE AND post_type = 'POST' AND post_status = 'SCHEDULED'
    AND schedule_published_at IS NULL;

CREATE TABLE public.howdi_connect_schedule_operations (
  owner_user_id bigint NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  key_sha256 text NOT NULL CHECK (key_sha256 ~ '^[a-f0-9]{64}$'),
  payload_sha256 text NOT NULL CHECK (payload_sha256 ~ '^[a-f0-9]{64}$'),
  result_status text,
  result_revision integer,
  result_scheduled_for timestamptz,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.clock_timestamp(),
  completed_at timestamptz,
  PRIMARY KEY (owner_user_id, key_sha256),
  CHECK ((completed_at IS NULL AND result_status IS NULL AND result_revision IS NULL AND result_scheduled_for IS NULL)
    OR (completed_at IS NOT NULL AND result_status IS NOT NULL AND result_revision IS NOT NULL AND result_revision > 0
      AND ((result_status = 'DRAFT' AND result_scheduled_for IS NULL)
        OR (result_status = 'SCHEDULED' AND result_scheduled_for IS NOT NULL))))
);

CREATE TABLE public.howdi_connect_schedule_eligibility (
  post_id bigint NOT NULL REFERENCES public.howdi_community_posts(id) ON DELETE CASCADE,
  revision integer NOT NULL CHECK (revision > 0),
  moderation_status text NOT NULL CHECK (moderation_status IN ('APPROVED', 'REVOKED')),
  audience_allowed boolean NOT NULL,
  safety_allowed boolean NOT NULL,
  publish_authority boolean NOT NULL,
  approved_at timestamptz NOT NULL DEFAULT pg_catalog.clock_timestamp(),
  expires_at timestamptz NOT NULL CHECK (expires_at > approved_at AND isfinite(expires_at)),
  revoked_at timestamptz,
  PRIMARY KEY (post_id, revision),
  CHECK ((moderation_status = 'APPROVED' AND revoked_at IS NULL)
     OR (moderation_status = 'REVOKED' AND revoked_at IS NOT NULL AND revoked_at >= approved_at))
);
REVOKE ALL ON TABLE public.howdi_connect_schedule_operations, public.howdi_connect_schedule_eligibility FROM PUBLIC;

CREATE FUNCTION public.howdi_connect_guard_schedule_eligibility()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $body$
BEGIN
  IF TG_OP = 'UPDATE' AND (
    OLD.moderation_status <> 'APPROVED' OR NEW.moderation_status <> 'REVOKED'
    OR ROW(OLD.post_id, OLD.revision, OLD.audience_allowed, OLD.safety_allowed,
           OLD.publish_authority, OLD.approved_at, OLD.expires_at)
       IS DISTINCT FROM
       ROW(NEW.post_id, NEW.revision, NEW.audience_allowed, NEW.safety_allowed,
           NEW.publish_authority, NEW.approved_at, NEW.expires_at)
  ) THEN
    RAISE EXCEPTION 'Schedule eligibility can only be revoked' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END
$body$;
REVOKE ALL ON FUNCTION public.howdi_connect_guard_schedule_eligibility() FROM PUBLIC;
CREATE TRIGGER howdi_connect_schedule_eligibility_guard
  BEFORE UPDATE ON public.howdi_connect_schedule_eligibility
  FOR EACH ROW EXECUTE FUNCTION public.howdi_connect_guard_schedule_eligibility();

CREATE FUNCTION public.howdi_connect_guard_managed_post()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $body$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.schedule_managed AND (current_user <> 'howdi_b0_dba'
       OR NEW.post_status <> 'DRAFT' OR NEW.schedule_revision <> 1 OR NEW.scheduled_for IS NOT NULL) THEN
      RAISE EXCEPTION 'Managed scheduling starts as an owner-enrolled draft' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  IF NOT OLD.schedule_managed THEN
    IF NEW.schedule_managed AND (current_user <> 'howdi_b0_dba' OR OLD.post_status <> 'DRAFT'
       OR NEW.post_status <> 'DRAFT' OR OLD.scheduled_for IS NOT NULL OR NEW.scheduled_for IS NOT NULL
       OR NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.schedule_revision <> 1
       OR EXISTS (SELECT 1 FROM public.howdi_connect_polls WHERE post_id = OLD.id)) THEN
      RAISE EXCEPTION 'Only an unscheduled draft can be explicitly enrolled' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  IF NOT NEW.schedule_managed OR NEW.id IS DISTINCT FROM OLD.id OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.post_type IS DISTINCT FROM OLD.post_type THEN
    RAISE EXCEPTION 'Managed schedule identity is immutable' USING ERRCODE = '42501';
  END IF;
  IF OLD.schedule_published_at IS NOT NULL AND (
    NEW.schedule_published_at IS DISTINCT FROM OLD.schedule_published_at
    OR NEW.post_status NOT IN ('PUBLISHED', 'DELETED') OR (OLD.post_status = 'DELETED' AND NEW.post_status <> 'DELETED')
  ) THEN
    RAISE EXCEPTION 'A committed publication cannot be reversed by schedule edits' USING ERRCODE = '42501';
  END IF;
  IF OLD.post_status = 'DELETED' AND NEW.post_status <> 'DELETED' THEN
    RAISE EXCEPTION 'A deleted post cannot re-enter the schedule' USING ERRCODE = '42501';
  END IF;
  IF OLD.schedule_published_at IS NULL AND NEW.schedule_published_at IS NOT NULL AND NEW.post_status <> 'PUBLISHED' THEN
    RAISE EXCEPTION 'Publication timestamp requires the published transition' USING ERRCODE = '42501';
  END IF;
  IF NEW.post_status = 'PUBLISHED' AND OLD.post_status <> 'PUBLISHED'
    AND (current_user <> 'howdi_b0_dba' OR OLD.post_status <> 'SCHEDULED'
      OR NEW.schedule_published_at IS NULL OR OLD.scheduled_for > NEW.schedule_published_at
      OR NEW.schedule_published_at > pg_catalog.clock_timestamp()) THEN
    RAISE EXCEPTION 'Managed publication requires the owner-controlled due transition' USING ERRCODE = '42501';
  END IF;
  IF OLD.post_status = 'DRAFT' AND NEW.post_status = 'SCHEDULED' AND current_user <> 'howdi_b0_dba' THEN
    RAISE EXCEPTION 'Managed scheduling requires the owner-controlled scheduling flow' USING ERRCODE = '42501';
  END IF;
  IF NEW.post_status = 'DELETED' THEN NEW.scheduled_for := NULL; END IF;
  IF OLD.schedule_revision = 2147483647 OR NEW.schedule_revision::bigint NOT IN
     (OLD.schedule_revision::bigint, OLD.schedule_revision::bigint + 1) THEN
    RAISE EXCEPTION 'Schedule revision must advance once' USING ERRCODE = '40001';
  END IF;
  -- Any managed post edit, including an existing legacy handler, invalidates approval.
  NEW.schedule_revision := OLD.schedule_revision + 1;
  RETURN NEW;
END
$body$;
REVOKE ALL ON FUNCTION public.howdi_connect_guard_managed_post() FROM PUBLIC;
CREATE TRIGGER howdi_connect_schedule_post_guard
  BEFORE INSERT OR UPDATE ON public.howdi_community_posts
  FOR EACH ROW EXECUTE FUNCTION public.howdi_connect_guard_managed_post();

CREATE FUNCTION public.howdi_connect_guard_managed_post_poll()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $body$
DECLARE managed boolean;
BEGIN
  SELECT p.schedule_managed INTO managed FROM public.howdi_community_posts p
  WHERE p.id = NEW.post_id FOR UPDATE;
  IF managed IS TRUE THEN
    RAISE EXCEPTION 'Managed scheduling does not support polls' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END
$body$;
REVOKE ALL ON FUNCTION public.howdi_connect_guard_managed_post_poll() FROM PUBLIC;
CREATE TRIGGER howdi_connect_schedule_poll_guard
  BEFORE INSERT OR UPDATE OF post_id ON public.howdi_connect_polls
  FOR EACH ROW EXECUTE FUNCTION public.howdi_connect_guard_managed_post_poll();

COMMIT;
