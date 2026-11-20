-- Guarded rollback for 0039. Refuse to remove the newly supported prompt scopes
-- if live data has begun using them; an operator must first preserve/migrate it.
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.howdi_connect_story_prompts') IS NOT NULL AND EXISTS (
    SELECT 1 FROM howdi_connect_story_prompts
  ) THEN
    RAISE EXCEPTION '0039 rollback blocked: prompt records exist';
  END IF;
  IF to_regclass('public.howdi_connect_stories') IS NOT NULL AND EXISTS (
    SELECT 1 FROM howdi_connect_stories WHERE prompt_id IS NOT NULL
  ) THEN
    RAISE EXCEPTION '0039 rollback blocked: Stories are linked to prompts';
  END IF;
  IF to_regclass('public.howdi_connect_story_prompts') IS NOT NULL AND EXISTS (
    SELECT 1 FROM howdi_connect_story_prompts
    WHERE audience NOT IN ('everyone')
  ) THEN
    RAISE EXCEPTION '0039 rollback blocked: limited-audience prompts exist';
  END IF;
END $$;

DROP INDEX IF EXISTS howdi_connect_stories_prompt_idx;
ALTER TABLE IF EXISTS howdi_connect_stories DROP COLUMN IF EXISTS prompt_id;
DROP INDEX IF EXISTS howdi_connect_story_prompts_live_idx;
DROP INDEX IF EXISTS howdi_connect_story_prompts_creator_idx;
DROP TABLE IF EXISTS howdi_connect_story_prompts;

DROP FUNCTION IF EXISTS public.howdi_connect_complete_post_operation(BIGINT,VARCHAR,CHAR,BIGINT);
DROP TABLE IF EXISTS howdi_connect_post_operations;
DROP INDEX IF EXISTS howdi_connect_post_operations_created_idx;

COMMIT;
