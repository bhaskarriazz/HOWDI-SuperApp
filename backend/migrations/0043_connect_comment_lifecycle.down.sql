-- Rollback is intentionally guarded: preserve user-authored lifecycle data.
BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.howdi_community_comments WHERE parent_comment_id IS NOT NULL OR edited_at IS NOT NULL OR deleted_at IS NOT NULL)
     OR EXISTS (SELECT 1 FROM public.howdi_connect_comment_likes)
     OR EXISTS (SELECT 1 FROM public.howdi_connect_comment_mentions) THEN
    RAISE EXCEPTION '0043 rollback blocked: comment replies, edits, tombstones, likes, or mentions exist; owner review and export required';
  END IF;
END $$;

DROP TRIGGER IF EXISTS howdi_connect_comment_parent_guard_trg ON public.howdi_community_comments;
DROP FUNCTION IF EXISTS public.howdi_connect_comment_parent_guard();
DROP TABLE IF EXISTS public.howdi_connect_comment_likes;
DROP TABLE IF EXISTS public.howdi_connect_comment_mentions;
DROP INDEX IF EXISTS public.howdi_community_comments_parent_page_idx;
ALTER TABLE public.howdi_community_comments
  DROP CONSTRAINT IF EXISTS howdi_community_comments_parent_fk,
  DROP CONSTRAINT IF EXISTS howdi_community_comments_not_self_parent,
  DROP COLUMN IF EXISTS parent_comment_id,
  DROP COLUMN IF EXISTS edited_at,
  DROP COLUMN IF EXISTS deleted_at;

COMMIT;
