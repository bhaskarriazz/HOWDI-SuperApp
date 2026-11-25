-- Review proposal only. No migration number. Keep separate from the migration runner.
-- Proposed roles: howdi_b0_dba owns the schema, howdi_b0_runtime is the restricted application role.
-- Execute only after a separate DB-owner decision, with the exact database preflight and a reviewed retention job.

BEGIN;
SET LOCAL ROLE howdi_b0_dba;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '10s';

CREATE SCHEMA howdi_personal_goals AUTHORIZATION howdi_b0_dba;
REVOKE ALL ON SCHEMA howdi_personal_goals FROM PUBLIC;

CREATE TABLE howdi_personal_goals.goals (
  user_id BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  goal_ref TEXT NOT NULL CHECK (goal_ref ~ '^goal_[0-9a-f]{32}$'),
  goal_type TEXT NOT NULL CHECK (goal_type IN ('walking','learning')),
  cadence TEXT NOT NULL CHECK (cadence IN ('daily','weekly')),
  target_minutes INTEGER NOT NULL CHECK (target_minutes BETWEEN 1 AND CASE WHEN cadence = 'daily' THEN 1440 ELSE 10080 END),
  timezone TEXT NOT NULL CHECK (length(timezone) BETWEEN 1 AND 64),
  state TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active','paused')),
  starts_on DATE NOT NULL,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  consent_version TEXT NOT NULL CHECK (consent_version = 'personal-goals.v1'),
  consented_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  PRIMARY KEY (user_id, goal_ref),
  UNIQUE (user_id, goal_type)
);

CREATE TABLE howdi_personal_goals.periods (
  user_id BIGINT NOT NULL,
  goal_ref TEXT NOT NULL,
  period_start DATE NOT NULL,
  target_minutes INTEGER NOT NULL CHECK (target_minutes BETWEEN 1 AND 10080),
  PRIMARY KEY (user_id, goal_ref, period_start),
  FOREIGN KEY (user_id, goal_ref) REFERENCES howdi_personal_goals.goals(user_id, goal_ref) ON DELETE CASCADE
);

CREATE TABLE howdi_personal_goals.days (
  user_id BIGINT NOT NULL,
  goal_ref TEXT NOT NULL,
  day DATE NOT NULL,
  period_start DATE NOT NULL CHECK (period_start BETWEEN day - 6 AND day),
  kind TEXT NOT NULL CHECK (kind IN ('progress','rest')),
  minutes INTEGER,
  PRIMARY KEY (user_id, goal_ref, day),
  FOREIGN KEY (user_id, goal_ref, period_start)
    REFERENCES howdi_personal_goals.periods(user_id, goal_ref, period_start) ON DELETE CASCADE,
  CHECK ((kind = 'rest' AND minutes IS NULL) OR
         (kind = 'progress' AND minutes IS NOT NULL AND minutes BETWEEN 1 AND 1440))
);

-- Short-lived retry metadata only. An opaque receipt stays replayable after goal deletion
-- for its original key window. The record contains no stored progress or goal content.
CREATE TABLE howdi_personal_goals.operations (
  user_id BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  key_hash TEXT NOT NULL CHECK (key_hash ~ '^[0-9a-f]{64}$'),
  request_hash TEXT NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
  http_status SMALLINT CHECK (http_status IN (200,201)),
  result_ref TEXT CHECK (result_ref ~ '^goal_[0-9a-f]{32}$'),
  result_version INTEGER CHECK (result_version > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  PRIMARY KEY (user_id, key_hash),
  CHECK ((http_status IS NULL AND result_ref IS NULL AND result_version IS NULL)
      OR (http_status IS NOT NULL AND result_ref IS NOT NULL AND result_version IS NOT NULL))
);

ALTER TABLE howdi_personal_goals.goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_personal_goals.goals FORCE ROW LEVEL SECURITY;
ALTER TABLE howdi_personal_goals.periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_personal_goals.periods FORCE ROW LEVEL SECURITY;
ALTER TABLE howdi_personal_goals.days ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_personal_goals.days FORCE ROW LEVEL SECURITY;
ALTER TABLE howdi_personal_goals.operations ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_personal_goals.operations FORCE ROW LEVEL SECURITY;

CREATE POLICY personal_goals_actor ON howdi_personal_goals.goals TO howdi_b0_runtime
  USING (user_id::text = pg_catalog.current_setting('howdi.personal_goals_user', true))
  WITH CHECK (user_id::text = pg_catalog.current_setting('howdi.personal_goals_user', true));
CREATE POLICY personal_goals_actor ON howdi_personal_goals.periods TO howdi_b0_runtime
  USING (user_id::text = pg_catalog.current_setting('howdi.personal_goals_user', true))
  WITH CHECK (user_id::text = pg_catalog.current_setting('howdi.personal_goals_user', true));
CREATE POLICY personal_goals_actor ON howdi_personal_goals.days TO howdi_b0_runtime
  USING (user_id::text = pg_catalog.current_setting('howdi.personal_goals_user', true))
  WITH CHECK (user_id::text = pg_catalog.current_setting('howdi.personal_goals_user', true));
CREATE POLICY personal_goals_actor ON howdi_personal_goals.operations TO howdi_b0_runtime
  USING (user_id::text = pg_catalog.current_setting('howdi.personal_goals_user', true))
  WITH CHECK (user_id::text = pg_catalog.current_setting('howdi.personal_goals_user', true));

-- Role is trusted to bind session-derived actor. No grants to customer SQL principals.
-- Owner is enabled for separately approved retention and disposal activities.
CREATE POLICY personal_goals_owner ON howdi_personal_goals.goals TO howdi_b0_dba USING (true) WITH CHECK (true);
CREATE POLICY personal_goals_owner ON howdi_personal_goals.periods TO howdi_b0_dba USING (true) WITH CHECK (true);
CREATE POLICY personal_goals_owner ON howdi_personal_goals.days TO howdi_b0_dba USING (true) WITH CHECK (true);
CREATE POLICY personal_goals_owner ON howdi_personal_goals.operations TO howdi_b0_dba USING (true) WITH CHECK (true);

REVOKE ALL ON ALL TABLES IN SCHEMA howdi_personal_goals FROM PUBLIC;
GRANT USAGE ON SCHEMA howdi_personal_goals TO howdi_b0_runtime;
GRANT SELECT, DELETE ON howdi_personal_goals.goals TO howdi_b0_runtime;
GRANT INSERT (user_id,goal_ref,goal_type,cadence,target_minutes,timezone,starts_on,consent_version),
      UPDATE (target_minutes,state,version) ON howdi_personal_goals.goals TO howdi_b0_runtime;
GRANT SELECT, INSERT ON howdi_personal_goals.periods TO howdi_b0_runtime;
GRANT SELECT, INSERT, DELETE ON howdi_personal_goals.days TO howdi_b0_runtime;
GRANT UPDATE (kind,minutes) ON howdi_personal_goals.days TO howdi_b0_runtime;
GRANT SELECT ON howdi_personal_goals.operations TO howdi_b0_runtime;
GRANT INSERT (user_id,key_hash,request_hash), UPDATE (http_status,result_ref,result_version)
  ON howdi_personal_goals.operations TO howdi_b0_runtime;

COMMIT;

-- Bounded daily retention transaction for the owner to review separately:
-- DELETE FROM howdi_personal_goals.days d USING howdi_personal_goals.goals g
--   WHERE (d.user_id,d.goal_ref) = (g.user_id,g.goal_ref)
--   AND d.day < (pg_catalog.now() AT TIME ZONE g.timezone)::date - 179;
-- DELETE FROM howdi_personal_goals.periods p USING howdi_personal_goals.goals g
--   WHERE (p.user_id,p.goal_ref) = (g.user_id,g.goal_ref)
--   AND p.period_start < (pg_catalog.now() AT TIME ZONE g.timezone)::date - 185
--   AND NOT EXISTS (SELECT 1 FROM howdi_personal_goals.days d
--     WHERE (d.user_id,d.goal_ref,d.period_start) = (p.user_id,p.goal_ref,p.period_start));
-- DELETE FROM howdi_personal_goals.operations WHERE created_at < pg_catalog.now() - INTERVAL '30 days';
--
-- Empty isolated rollback, with application stopped and object identity verified:
-- DROP TABLE howdi_personal_goals.days, howdi_personal_goals.periods,
--            howdi_personal_goals.goals, howdi_personal_goals.operations;
-- DROP SCHEMA howdi_personal_goals RESTRICT;
