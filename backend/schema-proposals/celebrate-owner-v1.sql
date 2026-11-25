-- CELEB-01 owner-editor storage proposal only.
-- Do not execute from the application or assign a migration number here.
-- Requires separate DB-owner approval, exact disposable target verification,
-- schema review, and PostgreSQL/RLS acceptance before any serving enablement.
-- Proposed owner/runtime roles must be verified against the target first.

BEGIN;
SET LOCAL ROLE howdi_b0_dba;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '10s';

CREATE SCHEMA howdi_celebrate_owner AUTHORIZATION howdi_b0_dba;
REVOKE ALL ON SCHEMA howdi_celebrate_owner FROM PUBLIC;

CREATE TABLE howdi_celebrate_owner.important_dates (
  owner_user_id BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  public_ref TEXT NOT NULL CHECK (public_ref ~ '^oc_[A-Za-z0-9_-]{22}$'),
  type TEXT NOT NULL CHECK (type IN ('birthday','anniversary','graduation','certification','milestone')),
  label TEXT,
  recurrence TEXT NOT NULL CHECK (recurrence IN ('annual','once')),
  month SMALLINT NOT NULL CHECK (month BETWEEN 1 AND 12),
  day SMALLINT NOT NULL CHECK (day BETWEEN 1 AND 31),
  year SMALLINT,
  time_zone TEXT NOT NULL CHECK (length(time_zone) BETWEEN 1 AND 100),
  audience TEXT NOT NULL DEFAULT 'only_me' CHECK (audience = 'only_me'),
  share_consent BOOLEAN NOT NULL DEFAULT FALSE CHECK (share_consent = FALSE),
  wishes_enabled BOOLEAN NOT NULL DEFAULT FALSE CHECK (wishes_enabled = FALSE),
  reminders_enabled BOOLEAN NOT NULL DEFAULT FALSE CHECK (reminders_enabled = FALSE),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  PRIMARY KEY (owner_user_id, public_ref),
  UNIQUE (public_ref),
  CHECK ((type = 'birthday' AND recurrence = 'annual' AND year IS NULL)
      OR (type <> 'birthday' AND recurrence = 'annual' AND year IS NULL)
      OR (type <> 'birthday' AND recurrence = 'once' AND year BETWEEN 1900 AND 9999)),
  CHECK ((type = 'milestone' AND (label IS NULL OR length(btrim(label)) BETWEEN 1 AND 80))
      OR (type <> 'milestone' AND label IS NULL)),
  CHECK (day <= CASE month
    WHEN 2 THEN CASE WHEN recurrence = 'annual' OR (year % 4 = 0 AND (year % 100 <> 0 OR year % 400 = 0)) THEN 29 ELSE 28 END
    WHEN 4 THEN 30 WHEN 6 THEN 30 WHEN 9 THEN 30 WHEN 11 THEN 30 ELSE 31 END)
);
CREATE INDEX important_dates_owner_live_idx
  ON howdi_celebrate_owner.important_dates(owner_user_id,created_at DESC,public_ref)
  WHERE deleted_at IS NULL;

-- UUID keys arrive from the client; only SHA-256 hashes are stored. The keyed
-- request hash prevents stored metadata from disclosing low-entropy date/label
-- combinations. Operation rows retain only hashes, an opaque reference and
-- version/status metadata, not a duplicate JSON copy of the private date.
CREATE TABLE howdi_celebrate_owner.operations (
  owner_user_id BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  key_hash TEXT NOT NULL CHECK (key_hash ~ '^[0-9a-f]{64}$'),
  request_hash TEXT NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
  http_status SMALLINT CHECK (http_status IN (200,201,204)),
  result_ref TEXT CHECK (result_ref ~ '^oc_[A-Za-z0-9_-]{22}$'),
  result_version INTEGER CHECK (result_version > 0),
  result_etag TEXT CHECK (result_etag IS NULL OR result_etag ~ '^"ocv1-[1-9][0-9]{0,9}"$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  completed_at TIMESTAMPTZ,
  PRIMARY KEY (owner_user_id,key_hash),
  CHECK ((http_status IS NULL AND result_ref IS NULL AND result_version IS NULL
          AND result_etag IS NULL AND completed_at IS NULL)
      OR (http_status IN (200,201) AND result_ref IS NOT NULL AND result_version IS NOT NULL
          AND result_etag IS NOT NULL AND completed_at IS NOT NULL)
      OR (http_status = 204 AND result_ref IS NOT NULL AND result_version IS NOT NULL
          AND result_etag IS NOT NULL AND completed_at IS NOT NULL))
);

ALTER TABLE howdi_celebrate_owner.important_dates ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_celebrate_owner.important_dates FORCE ROW LEVEL SECURITY;
ALTER TABLE howdi_celebrate_owner.operations ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_celebrate_owner.operations FORCE ROW LEVEL SECURITY;

CREATE POLICY important_dates_runtime_actor ON howdi_celebrate_owner.important_dates
  TO howdi_b0_runtime
  USING (owner_user_id::text = pg_catalog.current_setting('howdi.celebrate_owner_user',true))
  WITH CHECK (owner_user_id::text = pg_catalog.current_setting('howdi.celebrate_owner_user',true));
CREATE POLICY important_dates_dba ON howdi_celebrate_owner.important_dates
  TO howdi_b0_dba USING (true) WITH CHECK (true);
CREATE POLICY important_dates_operations_runtime_actor ON howdi_celebrate_owner.operations
  TO howdi_b0_runtime
  USING (owner_user_id::text = pg_catalog.current_setting('howdi.celebrate_owner_user',true))
  WITH CHECK (owner_user_id::text = pg_catalog.current_setting('howdi.celebrate_owner_user',true));
CREATE POLICY important_dates_operations_dba ON howdi_celebrate_owner.operations
  TO howdi_b0_dba USING (true) WITH CHECK (true);

REVOKE ALL ON ALL TABLES IN SCHEMA howdi_celebrate_owner FROM PUBLIC;
GRANT USAGE ON SCHEMA howdi_celebrate_owner TO howdi_b0_runtime;
GRANT SELECT, INSERT ON howdi_celebrate_owner.important_dates TO howdi_b0_runtime;
GRANT UPDATE (type,label,recurrence,month,day,year,time_zone,audience,share_consent,
  wishes_enabled,reminders_enabled,version,deleted_at,updated_at)
  ON howdi_celebrate_owner.important_dates TO howdi_b0_runtime;
GRANT SELECT ON howdi_celebrate_owner.operations TO howdi_b0_runtime;
GRANT INSERT (owner_user_id,key_hash,request_hash) ON howdi_celebrate_owner.operations TO howdi_b0_runtime;
GRANT UPDATE (http_status,result_ref,result_version,result_etag,completed_at)
  ON howdi_celebrate_owner.operations TO howdi_b0_runtime;

COMMIT;

-- Design limitations: custom GUC RLS is defense-in-depth against missing SQL
-- predicates; the trusted server must bind it only from the verified session.
-- The runtime role must not own this schema or tables. No reminder/share worker
-- or external side effect is authorized by this proposal.
