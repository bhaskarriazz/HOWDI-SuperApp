-- Connect comments: one-level replies, edits, tombstones, likes, and public-handle mentions.
-- Apply through the normal reviewed migration process; never run at application startup.
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.howdi_community_comments') IS NULL
     OR NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('public.howdi_community_comments') AND attname='id' AND NOT attisdropped)
     OR NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('public.howdi_community_comments') AND attname='post_id' AND NOT attisdropped)
     OR to_regclass('public.users') IS NULL THEN
    RAISE EXCEPTION '0043 requires the existing comments and users schema; no objects were changed';
  END IF;
END $$;

ALTER TABLE public.howdi_community_comments
  ADD COLUMN IF NOT EXISTS parent_comment_id BIGINT,
  ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname='howdi_community_comments_parent_fk'
      AND conrelid='public.howdi_community_comments'::regclass
  ) THEN
    ALTER TABLE public.howdi_community_comments
      ADD CONSTRAINT howdi_community_comments_parent_fk
      FOREIGN KEY (parent_comment_id) REFERENCES public.howdi_community_comments(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname='howdi_community_comments_not_self_parent'
      AND conrelid='public.howdi_community_comments'::regclass
  ) THEN
    ALTER TABLE public.howdi_community_comments
      ADD CONSTRAINT howdi_community_comments_not_self_parent
      CHECK (parent_comment_id IS NULL OR parent_comment_id <> id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS howdi_community_comments_parent_page_idx
  ON public.howdi_community_comments(post_id,parent_comment_id,id);

CREATE TABLE IF NOT EXISTS public.howdi_connect_comment_likes (
  comment_id BIGINT NOT NULL REFERENCES public.howdi_community_comments(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(comment_id,user_id)
);

CREATE TABLE IF NOT EXISTS public.howdi_connect_comment_mentions (
  comment_id BIGINT NOT NULL REFERENCES public.howdi_community_comments(id) ON DELETE CASCADE,
  mentioned_user_id BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  public_username VARCHAR(30) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(comment_id,mentioned_user_id)
);

CREATE INDEX IF NOT EXISTS howdi_connect_comment_mentions_user_idx
  ON public.howdi_connect_comment_mentions(mentioned_user_id,created_at DESC);

CREATE OR REPLACE FUNCTION public.howdi_connect_comment_parent_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE parent_row RECORD;
BEGIN
  IF NEW.parent_comment_id IS NULL THEN RETURN NEW; END IF;
  SELECT id,post_id,parent_comment_id,deleted_at INTO parent_row
    FROM public.howdi_community_comments WHERE id=NEW.parent_comment_id FOR KEY SHARE;
  IF NOT FOUND OR parent_row.post_id<>NEW.post_id OR parent_row.parent_comment_id IS NOT NULL OR parent_row.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'comment reply parent must be a visible top-level comment on the same post';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS howdi_connect_comment_parent_guard_trg ON public.howdi_community_comments;
CREATE TRIGGER howdi_connect_comment_parent_guard_trg
  BEFORE INSERT OR UPDATE OF post_id,parent_comment_id ON public.howdi_community_comments
  FOR EACH ROW EXECUTE FUNCTION public.howdi_connect_comment_parent_guard();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='howdi_b0_runtime') THEN
    GRANT SELECT,INSERT,DELETE ON TABLE public.howdi_connect_comment_likes TO howdi_b0_runtime;
    GRANT SELECT,INSERT,DELETE ON TABLE public.howdi_connect_comment_mentions TO howdi_b0_runtime;
    GRANT INSERT (post_id,user_id,content,parent_comment_id), UPDATE (content,edited_at,deleted_at)
      ON TABLE public.howdi_community_comments TO howdi_b0_runtime;
    GRANT USAGE,SELECT ON SEQUENCE public.howdi_community_comments_id_seq TO howdi_b0_runtime;
  END IF;
END $$;

COMMIT;
