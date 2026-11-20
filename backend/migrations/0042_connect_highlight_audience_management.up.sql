-- Connect P0: persist Story privacy on a Highlight and provide stable owner ordering.
BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM howdi_connect_highlights
    WHERE source_story_id IS NOT NULL
    GROUP BY user_id,source_story_id
    HAVING COUNT(*)>1
  ) THEN
    RAISE EXCEPTION '0042 preflight blocked: duplicate story Highlights need owner review';
  END IF;
END $$;

ALTER TABLE howdi_connect_highlights
  ADD COLUMN IF NOT EXISTS source_audience VARCHAR(20) NOT NULL DEFAULT 'Only me'
    CHECK (source_audience IN ('Everyone','Friends','Close friends','Only me')),
  ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='howdi_connect_highlights_source_audience_check' AND conrelid='howdi_connect_highlights'::regclass) THEN
    ALTER TABLE howdi_connect_highlights ADD CONSTRAINT howdi_connect_highlights_source_audience_check
      CHECK (source_audience IN ('Everyone','Friends','Close friends','Only me'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='howdi_connect_highlights_sort_order_check' AND conrelid='howdi_connect_highlights'::regclass) THEN
    ALTER TABLE howdi_connect_highlights ADD CONSTRAINT howdi_connect_highlights_sort_order_check CHECK (sort_order>=0);
  END IF;
END $$;

WITH ranked AS (
  SELECT id,ROW_NUMBER() OVER(PARTITION BY user_id ORDER BY created_at,id)-1 AS new_order
  FROM howdi_connect_highlights
)
UPDATE howdi_connect_highlights h SET sort_order=ranked.new_order
FROM ranked WHERE ranked.id=h.id;

CREATE INDEX IF NOT EXISTS howdi_connect_highlights_owner_order_idx
  ON howdi_connect_highlights(user_id,sort_order,id);

CREATE UNIQUE INDEX IF NOT EXISTS howdi_connect_highlights_source_story_uidx
  ON howdi_connect_highlights(user_id,source_story_id)
  WHERE source_story_id IS NOT NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='howdi_b0_runtime') THEN
    GRANT SELECT ON TABLE howdi_connect_highlights TO howdi_b0_runtime;
    GRANT INSERT (user_id,source_story_id,title,content,media_data,media_type,music_track,filter_name,source_audience,sort_order)
      ON TABLE howdi_connect_highlights TO howdi_b0_runtime;
    GRANT UPDATE (title,sort_order) ON TABLE howdi_connect_highlights TO howdi_b0_runtime;
    GRANT DELETE ON TABLE howdi_connect_highlights TO howdi_b0_runtime;
    GRANT USAGE ON SEQUENCE public.howdi_connect_highlights_id_seq TO howdi_b0_runtime;
  END IF;
END $$;

COMMIT;
