-- Connect repost attribution: materialize a session-owned feed row linked to the original post.
-- Apply only through the reviewed migration-owner process; this file is not run at startup.
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.howdi_connect_reposts') IS NULL OR to_regclass('public.howdi_community_posts') IS NULL THEN
    RAISE EXCEPTION '0044 requires the existing repost and Connect post tables; no objects were changed';
  END IF;
END $$;

ALTER TABLE public.howdi_connect_reposts
  ADD COLUMN IF NOT EXISTS repost_post_id BIGINT REFERENCES public.howdi_community_posts(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS howdi_connect_reposts_feed_post_unique
  ON public.howdi_connect_reposts(repost_post_id) WHERE repost_post_id IS NOT NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='howdi_b0_runtime') THEN
    GRANT SELECT ON TABLE public.howdi_connect_reposts TO howdi_b0_runtime;
    GRANT INSERT (post_id,user_id,repost_post_id) ON TABLE public.howdi_connect_reposts TO howdi_b0_runtime;
    GRANT DELETE ON TABLE public.howdi_connect_reposts TO howdi_b0_runtime;
  END IF;
END $$;

COMMIT;
