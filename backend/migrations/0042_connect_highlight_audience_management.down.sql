-- Refuse rollback once users have changed disclosure or highlight order.
BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM howdi_connect_highlights WHERE source_audience<>'Only me') OR EXISTS (
    WITH ranked AS (
      SELECT id,ROW_NUMBER() OVER(PARTITION BY user_id ORDER BY created_at,id)-1 AS expected_order
      FROM howdi_connect_highlights
    )
    SELECT 1 FROM howdi_connect_highlights h JOIN ranked r USING(id) WHERE h.sort_order<>r.expected_order
  ) THEN
    RAISE EXCEPTION '0042 rollback blocked: highlight privacy or ordering changes exist';
  END IF;
END $$;

DROP INDEX IF EXISTS howdi_connect_highlights_owner_order_idx;
DROP INDEX IF EXISTS howdi_connect_highlights_source_story_uidx;
ALTER TABLE howdi_connect_highlights DROP COLUMN IF EXISTS sort_order;
ALTER TABLE howdi_connect_highlights DROP COLUMN IF EXISTS source_audience;

COMMIT;
