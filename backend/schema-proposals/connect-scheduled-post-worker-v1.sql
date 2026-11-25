-- Unapplied SCHED-01 worker proposal. Review after connect-scheduled-posts-v1.sql.
-- A dedicated LOGIN must be separately provisioned and reviewed. This creates no roles.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $guard$
DECLARE worker_oid oid;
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
                      AND relowner = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = current_user))
     OR pg_catalog.to_regclass('public.howdi_connect_schedule_eligibility') IS NULL THEN
    RAISE EXCEPTION 'Scheduled-post worker proposal target or storage mismatch';
  END IF;
  SELECT oid INTO worker_oid FROM pg_catalog.pg_roles
    WHERE rolname = 'howdi_connect_schedule_worker' AND rolcanlogin
      AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls);
  IF worker_oid IS NULL OR EXISTS (SELECT 1 FROM pg_catalog.pg_auth_members WHERE member = worker_oid) THEN
    RAISE EXCEPTION 'Dedicated unprivileged worker role required';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(ARRAY['public.users','public.howdi_community_posts',
       'public.howdi_connect_polls','public.howdi_connect_schedule_operations',
       'public.howdi_connect_schedule_eligibility']) AS protected(table_name)
     WHERE pg_catalog.has_any_column_privilege(worker_oid, protected.table_name, 'SELECT,INSERT,UPDATE')
        OR pg_catalog.has_table_privilege(worker_oid, protected.table_name, 'DELETE,TRUNCATE,TRIGGER')) THEN
    RAISE EXCEPTION 'Worker role has unexpected direct source privileges';
  END IF;
END
$guard$;

CREATE FUNCTION public.howdi_connect_schedule_plain_scope(p public.howdi_community_posts)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $body$
  SELECT (p).post_type = 'POST' AND (p).category = 'GENERAL'
    AND (p).audience_scope IN ('EVERYONE','FOLLOWERS','CLOSE_FRIENDS')
    AND nullif(btrim((p).content), '') IS NOT NULL
    AND (p).content !~* '(https?://|www[.]|howdi:)'
    AND coalesce((p).media_data, '') = '' AND coalesce((p).media_type, '') = ''
    AND (p).media_gallery = '[]'::jsonb
    AND coalesce((p).article_title, '') = '' AND coalesce((p).article_cover_url, '') = ''
    AND coalesce((p).article_cover_data, '') = ''
    AND (p).subscribers_only IS FALSE AND (p).subscriber_only IS FALSE
    AND (p).required_subscription_plan_id IS NULL
    AND (p).parent_post_id IS NULL AND (p).collaborator_user_id IS NULL
    AND (p).collaboration_status = 'NONE'
    AND (p).intent_type = 'SHARE' AND (p).intent_status = 'OPEN' AND (p).intent_expires_at IS NULL
    AND (p).source_kind IN ('COMMUNITY','PERSONAL_OPINION')
    AND coalesce((p).source_url, '') = '' AND coalesce((p).resource_url, '') = ''
    AND coalesce((p).resource_title, '') = ''
    AND (p).series_id IS NULL AND (p).series_part IS NULL
    AND coalesce((p).quiz_question, '') = '' AND (p).quiz_options = '[]'::jsonb
    AND (p).quiz_correct_index IS NULL AND coalesce((p).quiz_explanation, '') = ''
    AND coalesce((p).location_name, '') = '' AND coalesce((p).local_city, '') = ''
    AND coalesce((p).opportunity_type, '') = '' AND coalesce((p).opportunity_location, '') = '';
$body$;
REVOKE ALL ON FUNCTION public.howdi_connect_schedule_plain_scope(public.howdi_community_posts) FROM PUBLIC;

CREATE FUNCTION public.howdi_connect_publish_due_v1(p_limit integer)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $body$
DECLARE
  picked record;
  claim_at timestamptz := pg_catalog.clock_timestamp();
  released_at timestamptz;
  approval_deadline timestamptz;
  published_count integer := 0;
BEGIN
  IF session_user <> 'howdi_connect_schedule_worker' THEN
    RAISE EXCEPTION 'Scheduled-post worker session required' USING ERRCODE = '42501';
  END IF;
  IF pg_catalog.current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'Read committed transaction required' USING ERRCODE = '25000';
  END IF;
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 25 THEN
    RAISE EXCEPTION 'Invalid scheduled-post batch size' USING ERRCODE = '22023';
  END IF;
  FOR picked IN
    SELECT p.id, p.user_id, p.schedule_revision
    FROM public.howdi_community_posts p
    JOIN public.users u ON u.id = p.user_id
    JOIN public.howdi_connect_schedule_eligibility e ON e.post_id = p.id AND e.revision = p.schedule_revision
    WHERE p.schedule_managed IS TRUE AND p.post_type = 'POST' AND p.post_status = 'SCHEDULED'
      AND p.schedule_published_at IS NULL AND p.scheduled_for <= claim_at AND isfinite(p.scheduled_for)
      AND p.schedule_revision < 2147483647
      AND u.is_active IS TRUE AND upper(btrim(coalesce(u.account_status, ''))) = 'ACTIVE'
      AND e.moderation_status = 'APPROVED' AND e.audience_allowed IS TRUE AND e.safety_allowed IS TRUE
      AND e.publish_authority IS TRUE AND e.revoked_at IS NULL AND e.approved_at <= claim_at AND e.expires_at > claim_at
      AND public.howdi_connect_schedule_plain_scope(p) IS TRUE
      AND NOT EXISTS (SELECT 1 FROM public.howdi_connect_polls poll WHERE poll.post_id = p.id)
      AND EXISTS (SELECT 1 FROM public.howdi_public_refs ref
                  WHERE ref.entity_type = 'POST' AND ref.entity_key = p.id::text
                    AND ref.public_code ~ '^PST-[A-Z0-9]{12}$')
    ORDER BY p.scheduled_for, p.id LIMIT p_limit FOR UPDATE OF p SKIP LOCKED
  LOOP
    -- Acquire locks in post, account, then approval order. Fresh statements
    -- see any cancellation, account change or revocation committed before the lock.
    PERFORM 1 FROM public.users u WHERE u.id = picked.user_id AND u.is_active IS TRUE
      AND upper(btrim(coalesce(u.account_status, ''))) = 'ACTIVE'
      FOR SHARE OF u SKIP LOCKED;
    IF NOT FOUND THEN CONTINUE; END IF;

    SELECT e.expires_at INTO approval_deadline FROM public.howdi_connect_schedule_eligibility e
    WHERE e.post_id = picked.id AND e.revision = picked.schedule_revision
      AND e.moderation_status = 'APPROVED' AND e.audience_allowed IS TRUE AND e.safety_allowed IS TRUE
      AND e.publish_authority IS TRUE AND e.revoked_at IS NULL
      AND e.approved_at <= pg_catalog.clock_timestamp() AND e.expires_at > pg_catalog.clock_timestamp()
    FOR SHARE OF e SKIP LOCKED;
    IF NOT FOUND THEN CONTINUE; END IF;

    released_at := pg_catalog.clock_timestamp();
    UPDATE public.howdi_community_posts p
    SET post_status = 'PUBLISHED', scheduled_for = NULL, schedule_published_at = released_at,
        updated_at = released_at, schedule_revision = p.schedule_revision + 1
    WHERE p.id = picked.id AND p.user_id = picked.user_id AND p.schedule_revision = picked.schedule_revision
      AND p.schedule_managed IS TRUE AND p.post_status = 'SCHEDULED' AND p.schedule_published_at IS NULL
      AND p.scheduled_for <= released_at AND released_at < approval_deadline
      AND public.howdi_connect_schedule_plain_scope(p) IS TRUE
      AND NOT EXISTS (SELECT 1 FROM public.howdi_connect_polls poll WHERE poll.post_id = p.id);
    IF FOUND THEN published_count := published_count + 1; END IF;
  END LOOP;
  RETURN published_count;
END
$body$;
REVOKE ALL ON FUNCTION public.howdi_connect_publish_due_v1(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.howdi_connect_publish_due_v1(integer) TO howdi_connect_schedule_worker;

COMMIT;
