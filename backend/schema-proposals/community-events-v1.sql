-- HOWDI native Community Events proposal. Review only; do not execute or assign
-- a migration number. It does not use Organisation Events, Vibe Live RSVP, or
-- the Vibe community-events audit table as an event store.
-- Preconditions: DB-owner verifies exact disposable target, public community
-- table definitions, roles, current runtime grants and moderation identities.

BEGIN;
SET LOCAL ROLE howdi_b0_dba;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '10s';

CREATE SCHEMA howdi_connect_events AUTHORIZATION howdi_b0_dba;
REVOKE ALL ON SCHEMA howdi_connect_events FROM PUBLIC;

CREATE TABLE howdi_connect_events.events (
  event_id BIGSERIAL PRIMARY KEY,
  public_ref TEXT NOT NULL UNIQUE CHECK (public_ref ~ '^evt_[A-Za-z0-9_-]{22}$'),
  community_id BIGINT NOT NULL REFERENCES public.howdi_connect_communities(id) ON DELETE CASCADE,
  organizer_user_id BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  title VARCHAR(120) NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 120),
  description VARCHAR(2000) NOT NULL DEFAULT '',
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  time_zone TEXT NOT NULL CHECK (length(time_zone) BETWEEN 1 AND 100),
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PENDING_REVIEW','PUBLISHED','REJECTED','CANCELLED')),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  submitted_at TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  CHECK (ends_at > starts_at),
  CHECK ((status = 'PUBLISHED' AND published_at IS NOT NULL) OR status <> 'PUBLISHED'),
  CHECK ((status = 'CANCELLED' AND cancelled_at IS NOT NULL) OR status <> 'CANCELLED')
);
CREATE INDEX events_community_listing_idx
  ON howdi_connect_events.events(community_id,status,starts_at,public_ref);

CREATE TABLE howdi_connect_events.rsvps (
  event_id BIGINT NOT NULL REFERENCES howdi_connect_events.events(event_id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  response TEXT NOT NULL CHECK (response IN ('GOING','NOT_GOING','CANCELLED')),
  attendee_list_consent BOOLEAN NOT NULL DEFAULT FALSE,
  consent_updated_at TIMESTAMPTZ,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  PRIMARY KEY (event_id,user_id),
  CHECK (response <> 'CANCELLED' OR attendee_list_consent = FALSE),
  CHECK (response = 'GOING' OR attendee_list_consent = FALSE),
  CHECK ((attendee_list_consent = FALSE) OR consent_updated_at IS NOT NULL)
);
CREATE INDEX events_rsvp_consent_idx ON howdi_connect_events.rsvps(event_id,response,user_id)
  WHERE response = 'GOING' AND attendee_list_consent = TRUE;

-- Idempotency storage intentionally holds no request/result body; only hashes,
-- opaque event ref and a small status/version receipt.
CREATE TABLE howdi_connect_events.operations (
  actor_user_id BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  key_hash TEXT NOT NULL CHECK (key_hash ~ '^[0-9a-f]{64}$'),
  request_hash TEXT NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
  http_status SMALLINT CHECK (http_status BETWEEN 200 AND 299),
  event_ref TEXT CHECK (event_ref IS NULL OR event_ref ~ '^evt_[A-Za-z0-9_-]{22}$'),
  result_version INTEGER CHECK (result_version IS NULL OR result_version > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  completed_at TIMESTAMPTZ,
  PRIMARY KEY(actor_user_id,key_hash),
  CHECK ((http_status IS NULL AND completed_at IS NULL) OR (http_status IS NOT NULL AND completed_at IS NOT NULL))
);

-- Versions are database-owned. The runtime role cannot choose or reset them.
CREATE FUNCTION howdi_connect_events.bump_version()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, howdi_connect_events
AS $$
BEGIN
  IF TG_TABLE_NAME = 'rsvps' THEN
    IF TG_OP = 'INSERT' THEN
      NEW.version := 1;
      NEW.consent_updated_at := CASE WHEN NEW.attendee_list_consent THEN pg_catalog.clock_timestamp() ELSE NULL END;
    ELSE
      NEW.version := OLD.version + 1;
      NEW.consent_updated_at := CASE
        WHEN NEW.attendee_list_consent IS DISTINCT FROM OLD.attendee_list_consent
          THEN CASE WHEN NEW.attendee_list_consent THEN pg_catalog.clock_timestamp() ELSE NULL END
        ELSE OLD.consent_updated_at
      END;
    END IF;
  ELSE
    NEW.version := OLD.version + 1;
  END IF;
  IF TG_OP = 'UPDATE' THEN NEW.updated_at := pg_catalog.clock_timestamp(); END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION howdi_connect_events.bump_version() OWNER TO howdi_b0_dba;
REVOKE ALL ON FUNCTION howdi_connect_events.bump_version() FROM PUBLIC;
CREATE TRIGGER events_bump_version BEFORE UPDATE ON howdi_connect_events.events
  FOR EACH ROW EXECUTE FUNCTION howdi_connect_events.bump_version();
CREATE TRIGGER rsvps_bump_version BEFORE INSERT OR UPDATE ON howdi_connect_events.rsvps
  FOR EACH ROW EXECUTE FUNCTION howdi_connect_events.bump_version();

ALTER TABLE howdi_connect_events.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_connect_events.events FORCE ROW LEVEL SECURITY;
ALTER TABLE howdi_connect_events.rsvps ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_connect_events.rsvps FORCE ROW LEVEL SECURITY;
ALTER TABLE howdi_connect_events.operations ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_connect_events.operations FORCE ROW LEVEL SECURITY;

-- This RLS context is defense in depth only. The application must set it from
-- the verified active Customer session, never a body/query account identifier.
CREATE POLICY events_actor_read ON howdi_connect_events.events FOR SELECT TO howdi_b0_runtime USING (
  EXISTS (SELECT 1 FROM public.howdi_connect_communities c
    WHERE c.id=community_id AND c.community_type='GROUP' AND c.status='ACTIVE'
      AND (c.privacy='PUBLIC' OR c.owner_user_id::text=pg_catalog.current_setting('howdi.connect_event_user',true)
        OR EXISTS (SELECT 1 FROM public.howdi_connect_community_members m
        WHERE m.community_id=c.id AND m.user_id::text=pg_catalog.current_setting('howdi.connect_event_user',true)
          AND m.membership_status='ACTIVE'))
      AND NOT EXISTS (SELECT 1 FROM public.howdi_connect_space_blocks sb WHERE sb.community_id=c.id
        AND sb.blocked_user_id::text=pg_catalog.current_setting('howdi.connect_event_user',true))
      AND NOT EXISTS (SELECT 1 FROM public.howdi_connect_profile_blocks pb WHERE
        ((pb.blocker_user_id::text=pg_catalog.current_setting('howdi.connect_event_user',true) AND pb.blocked_user_id=c.owner_user_id)
          OR (pb.blocked_user_id::text=pg_catalog.current_setting('howdi.connect_event_user',true) AND pb.blocker_user_id=c.owner_user_id)))
      AND NOT EXISTS (SELECT 1 FROM public.howdi_connect_profile_blocks eb WHERE
        ((eb.blocker_user_id::text=pg_catalog.current_setting('howdi.connect_event_user',true) AND eb.blocked_user_id=howdi_connect_events.events.organizer_user_id)
          OR (eb.blocked_user_id::text=pg_catalog.current_setting('howdi.connect_event_user',true) AND eb.blocker_user_id=howdi_connect_events.events.organizer_user_id)))
  ) AND (
    status IN ('PUBLISHED','CANCELLED')
    OR (organizer_user_id::text=pg_catalog.current_setting('howdi.connect_event_user',true)
      AND EXISTS (SELECT 1 FROM public.howdi_connect_community_members om
        WHERE om.community_id=howdi_connect_events.events.community_id
          AND om.user_id::text=pg_catalog.current_setting('howdi.connect_event_user',true)
          AND om.membership_status='ACTIVE'))
    OR EXISTS (SELECT 1 FROM public.howdi_connect_community_members m
      WHERE m.community_id=howdi_connect_events.events.community_id
        AND m.user_id::text=pg_catalog.current_setting('howdi.connect_event_user',true)
        AND m.membership_status='ACTIVE' AND m.member_role IN ('OWNER','ADMIN','MODERATOR'))
    OR EXISTS (SELECT 1 FROM public.howdi_connect_communities c
      WHERE c.id=howdi_connect_events.events.community_id
        AND c.owner_user_id::text=pg_catalog.current_setting('howdi.connect_event_user',true))
  )
);
CREATE POLICY events_actor_create ON howdi_connect_events.events FOR INSERT TO howdi_b0_runtime WITH CHECK (
  status='DRAFT' AND submitted_at IS NULL AND published_at IS NULL AND cancelled_at IS NULL
  AND organizer_user_id::text=pg_catalog.current_setting('howdi.connect_event_user',true)
  AND EXISTS (SELECT 1 FROM public.howdi_connect_communities c
    WHERE c.id=community_id AND c.community_type='GROUP' AND c.status='ACTIVE'
      AND (c.owner_user_id::text=pg_catalog.current_setting('howdi.connect_event_user',true)
        OR EXISTS (SELECT 1 FROM public.howdi_connect_community_members m
          WHERE m.community_id=c.id AND m.user_id::text=pg_catalog.current_setting('howdi.connect_event_user',true)
            AND m.membership_status='ACTIVE' AND m.member_role IN ('OWNER','ADMIN','MODERATOR'))))
);
CREATE POLICY events_runtime_owner_update ON howdi_connect_events.events FOR UPDATE TO howdi_b0_runtime USING (
  (status='DRAFT' AND organizer_user_id::text=pg_catalog.current_setting('howdi.connect_event_user',true)
    AND EXISTS (SELECT 1 FROM public.howdi_connect_community_members om
      WHERE om.community_id=howdi_connect_events.events.community_id
        AND om.user_id::text=pg_catalog.current_setting('howdi.connect_event_user',true)
        AND om.membership_status='ACTIVE'))
  OR EXISTS (SELECT 1 FROM public.howdi_connect_communities c
    JOIN public.howdi_connect_community_members m ON m.community_id=c.id
    WHERE c.id=howdi_connect_events.events.community_id AND c.status='ACTIVE'
      AND m.user_id::text=pg_catalog.current_setting('howdi.connect_event_user',true)
      AND m.membership_status='ACTIVE' AND m.member_role IN ('OWNER','ADMIN','MODERATOR'))
  OR EXISTS (SELECT 1 FROM public.howdi_connect_communities c
    WHERE c.id=howdi_connect_events.events.community_id AND c.status='ACTIVE'
      AND c.owner_user_id::text=pg_catalog.current_setting('howdi.connect_event_user',true))
) WITH CHECK (status='DRAFT');

CREATE POLICY event_rsvp_self_read ON howdi_connect_events.rsvps FOR SELECT TO howdi_b0_runtime USING (
  user_id::text=pg_catalog.current_setting('howdi.connect_event_user',true)
  OR (
    response='GOING' AND attendee_list_consent=TRUE
    AND EXISTS (
      SELECT 1 FROM howdi_connect_events.events e
      JOIN public.howdi_connect_communities c ON c.id=e.community_id
      JOIN public.howdi_connect_community_members vm ON vm.community_id=e.community_id
      JOIN public.howdi_connect_community_members am ON am.community_id=e.community_id
        AND am.user_id=howdi_connect_events.rsvps.user_id
      WHERE e.event_id=howdi_connect_events.rsvps.event_id AND e.status='PUBLISHED'
        AND c.status='ACTIVE' AND c.community_type='GROUP'
        AND vm.user_id::text=pg_catalog.current_setting('howdi.connect_event_user',true)
        AND vm.membership_status='ACTIVE' AND am.membership_status='ACTIVE'
        AND NOT EXISTS (SELECT 1 FROM public.howdi_connect_space_blocks sb
          WHERE sb.community_id=c.id AND sb.blocked_user_id::text=pg_catalog.current_setting('howdi.connect_event_user',true))
        AND NOT EXISTS (SELECT 1 FROM public.howdi_connect_space_blocks sb
          WHERE sb.community_id=c.id AND sb.blocked_user_id=howdi_connect_events.rsvps.user_id)
        AND NOT EXISTS (SELECT 1 FROM public.howdi_connect_profile_blocks pb
          WHERE (pb.blocker_user_id::text=pg_catalog.current_setting('howdi.connect_event_user',true)
            AND pb.blocked_user_id=howdi_connect_events.rsvps.user_id)
            OR (pb.blocked_user_id::text=pg_catalog.current_setting('howdi.connect_event_user',true)
            AND pb.blocker_user_id=howdi_connect_events.rsvps.user_id))
    )
  )
);
CREATE POLICY event_rsvp_self_insert ON howdi_connect_events.rsvps FOR INSERT TO howdi_b0_runtime WITH CHECK (
  user_id::text=pg_catalog.current_setting('howdi.connect_event_user',true)
  AND response IN ('GOING','NOT_GOING')
  AND EXISTS (SELECT 1 FROM howdi_connect_events.events e
    JOIN public.howdi_connect_communities c ON c.id=e.community_id
    JOIN public.howdi_connect_community_members m ON m.community_id=e.community_id
      AND m.user_id=howdi_connect_events.rsvps.user_id
    WHERE e.event_id=howdi_connect_events.rsvps.event_id AND e.status='PUBLISHED'
      AND e.starts_at > pg_catalog.now() AND e.ends_at > pg_catalog.now()
      AND c.community_type='GROUP' AND c.status='ACTIVE' AND m.membership_status='ACTIVE'
      AND NOT EXISTS (SELECT 1 FROM public.howdi_connect_space_blocks sb
        WHERE sb.community_id=c.id AND sb.blocked_user_id=howdi_connect_events.rsvps.user_id)
      AND NOT EXISTS (SELECT 1 FROM public.howdi_connect_profile_blocks pb
        WHERE (pb.blocker_user_id=howdi_connect_events.rsvps.user_id AND pb.blocked_user_id=e.organizer_user_id)
          OR (pb.blocked_user_id=howdi_connect_events.rsvps.user_id AND pb.blocker_user_id=e.organizer_user_id)))
);
CREATE POLICY event_rsvp_self_update ON howdi_connect_events.rsvps FOR UPDATE TO howdi_b0_runtime
  USING (user_id::text=pg_catalog.current_setting('howdi.connect_event_user',true))
  WITH CHECK (
    user_id::text=pg_catalog.current_setting('howdi.connect_event_user',true)
    AND EXISTS (SELECT 1 FROM howdi_connect_events.events e
      JOIN public.howdi_connect_communities c ON c.id=e.community_id
      JOIN public.howdi_connect_community_members m ON m.community_id=e.community_id
        AND m.user_id=howdi_connect_events.rsvps.user_id
      WHERE e.event_id=howdi_connect_events.rsvps.event_id AND e.status='PUBLISHED'
        AND e.starts_at > pg_catalog.now() AND e.ends_at > pg_catalog.now()
        AND c.community_type='GROUP' AND c.status='ACTIVE' AND m.membership_status='ACTIVE'
        AND NOT EXISTS (SELECT 1 FROM public.howdi_connect_space_blocks sb
          WHERE sb.community_id=c.id AND sb.blocked_user_id=howdi_connect_events.rsvps.user_id))
  );
CREATE POLICY events_operations_actor ON howdi_connect_events.operations FOR ALL TO howdi_b0_runtime
  USING (actor_user_id::text=pg_catalog.current_setting('howdi.connect_event_user',true))
  WITH CHECK (actor_user_id::text=pg_catalog.current_setting('howdi.connect_event_user',true));
CREATE POLICY events_owner_all ON howdi_connect_events.events TO howdi_b0_dba USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY rsvps_owner_all ON howdi_connect_events.rsvps TO howdi_b0_dba USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY operations_owner_all ON howdi_connect_events.operations TO howdi_b0_dba USING (TRUE) WITH CHECK (TRUE);

REVOKE ALL ON ALL TABLES IN SCHEMA howdi_connect_events FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA howdi_connect_events FROM howdi_b0_runtime;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA howdi_connect_events FROM PUBLIC, howdi_b0_runtime;
GRANT USAGE ON SCHEMA howdi_connect_events TO howdi_b0_runtime;
GRANT SELECT ON howdi_connect_events.events TO howdi_b0_runtime;
GRANT INSERT (public_ref,community_id,organizer_user_id,title,description,starts_at,ends_at,time_zone)
  ON howdi_connect_events.events TO howdi_b0_runtime;
GRANT USAGE ON SEQUENCE howdi_connect_events.events_event_id_seq TO howdi_b0_runtime;
GRANT UPDATE (title,description,starts_at,ends_at,time_zone)
  ON howdi_connect_events.events TO howdi_b0_runtime;
GRANT SELECT,INSERT (event_id,user_id,response,attendee_list_consent)
  ON howdi_connect_events.rsvps TO howdi_b0_runtime;
GRANT UPDATE (response,attendee_list_consent)
  ON howdi_connect_events.rsvps TO howdi_b0_runtime;
GRANT SELECT ON howdi_connect_events.operations TO howdi_b0_runtime;
GRANT INSERT (actor_user_id,key_hash,request_hash) ON howdi_connect_events.operations TO howdi_b0_runtime;
GRANT UPDATE (http_status,event_ref,result_version,completed_at) ON howdi_connect_events.operations TO howdi_b0_runtime;

COMMIT;

-- BLOCKED: this schema does not authorize publication. A reviewed operation
-- must bind a global, individually authenticated howdi_staff session holding
-- the existing global moderation.manage grant, produce an append-only audited
-- decision and prevent maker=self-review. The existing moderation route is a
-- report queue, not an event-content approval route. Do not grant event
-- publication through the Customer runtime principal or expose PENDING rows.
-- Collaborative Moments intentionally have no table here until private media,
-- moderation, attendee-only delivery and expiry cleanup receive separate review.
