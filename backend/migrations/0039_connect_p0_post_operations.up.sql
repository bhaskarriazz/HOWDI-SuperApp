-- Connect P0: durable, account-scoped retry identity for ordinary post creation.
-- Apply only through the normal migration owner path; this file is not executed here.
BEGIN;

CREATE TABLE IF NOT EXISTS howdi_connect_post_operations (
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_operation_id VARCHAR(128) NOT NULL,
  payload_sha256 CHAR(64) NOT NULL CHECK (payload_sha256 ~ '^[0-9a-f]{64}$'),
  result_post_id BIGINT REFERENCES howdi_community_posts(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  PRIMARY KEY (user_id, client_operation_id),
  CHECK (client_operation_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$')
);

CREATE INDEX IF NOT EXISTS howdi_connect_post_operations_created_idx
  ON howdi_connect_post_operations (created_at);

CREATE TABLE IF NOT EXISTS howdi_connect_story_prompts (
  id BIGSERIAL PRIMARY KEY,
  creator_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text VARCHAR(80) NOT NULL CHECK (char_length(text) BETWEEN 1 AND 80),
  kind VARCHAR(20) NOT NULL CHECK (kind IN ('personal','community')),
  community_id BIGINT REFERENCES howdi_connect_communities(id) ON DELETE CASCADE,
  audience VARCHAR(20) NOT NULL DEFAULT 'everyone',
  duration_hours INTEGER NOT NULL CHECK (duration_hours IN (24,72,168)),
  starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ends_at TIMESTAMPTZ NOT NULL,
  removed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT howdi_connect_story_prompts_kind_community_check CHECK ((kind='community')=(community_id IS NOT NULL)),
  CONSTRAINT howdi_connect_story_prompts_audience_check CHECK (audience IN ('everyone','following','close_friends'))
);

ALTER TABLE howdi_connect_story_prompts
  DROP CONSTRAINT IF EXISTS howdi_connect_story_prompts_audience_check;
ALTER TABLE howdi_connect_story_prompts
  ADD CONSTRAINT howdi_connect_story_prompts_audience_check
  CHECK (audience IN ('everyone', 'following', 'close_friends'));

CREATE INDEX IF NOT EXISTS howdi_connect_story_prompts_live_idx
  ON howdi_connect_story_prompts(ends_at DESC) WHERE removed_at IS NULL;
CREATE INDEX IF NOT EXISTS howdi_connect_story_prompts_creator_idx
  ON howdi_connect_story_prompts(creator_user_id,created_at DESC);

ALTER TABLE IF EXISTS howdi_connect_stories
  ADD COLUMN IF NOT EXISTS prompt_id BIGINT REFERENCES howdi_connect_story_prompts(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS howdi_connect_stories_prompt_idx
  ON howdi_connect_stories(prompt_id,created_at DESC) WHERE prompt_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.howdi_connect_complete_post_operation(
  p_user_id BIGINT,
  p_client_operation_id VARCHAR(128),
  p_payload_sha256 CHAR(64),
  p_result_post_id BIGINT
) RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.howdi_community_posts p
    WHERE p.id=p_result_post_id AND p.user_id=p_user_id
  ) THEN
    RAISE EXCEPTION 'post operation result is not owned by operation account' USING ERRCODE='42501';
  END IF;
  UPDATE public.howdi_connect_post_operations
     SET result_post_id=p_result_post_id, completed_at=clock_timestamp()
   WHERE user_id=p_user_id
     AND client_operation_id=p_client_operation_id
     AND payload_sha256=p_payload_sha256
     AND result_post_id IS NULL
     AND completed_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'post operation finalization rejected' USING ERRCODE='40001';
  END IF;
  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.howdi_connect_complete_post_operation(BIGINT,VARCHAR,CHAR,BIGINT) FROM PUBLIC;
REVOKE ALL ON TABLE howdi_connect_post_operations FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'howdi_b0_runtime') THEN
    REVOKE ALL ON TABLE howdi_connect_post_operations FROM howdi_b0_runtime;
    GRANT SELECT ON TABLE howdi_connect_post_operations TO howdi_b0_runtime;
    GRANT INSERT (user_id,client_operation_id,payload_sha256) ON TABLE howdi_connect_post_operations TO howdi_b0_runtime;
    GRANT EXECUTE ON FUNCTION public.howdi_connect_complete_post_operation(BIGINT,VARCHAR,CHAR,BIGINT) TO howdi_b0_runtime;
    GRANT SELECT ON TABLE howdi_connect_story_prompts TO howdi_b0_runtime;
    GRANT INSERT (creator_user_id,text,kind,community_id,audience,duration_hours,ends_at)
      ON TABLE howdi_connect_story_prompts TO howdi_b0_runtime;
    GRANT USAGE ON SEQUENCE public.howdi_connect_story_prompts_id_seq TO howdi_b0_runtime;
    IF to_regclass('public.howdi_connect_stories') IS NOT NULL THEN
      GRANT INSERT (prompt_id) ON TABLE howdi_connect_stories TO howdi_b0_runtime;
      GRANT SELECT (prompt_id) ON TABLE howdi_connect_stories TO howdi_b0_runtime;
    END IF;
  END IF;
END $$;

COMMIT;
