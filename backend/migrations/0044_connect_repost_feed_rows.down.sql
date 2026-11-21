-- Guarded rollback. A published repost wrapper must be explicitly reconciled before removing this link.
BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.howdi_connect_reposts WHERE repost_post_id IS NOT NULL) THEN
    RAISE EXCEPTION '0044 rollback blocked: repost feed rows exist; preserve or reconcile them before rollback';
  END IF;
END $$;

DROP INDEX IF EXISTS public.howdi_connect_reposts_feed_post_unique;
ALTER TABLE public.howdi_connect_reposts DROP COLUMN IF EXISTS repost_post_id;

COMMIT;
