-- Assisted Sales Slice 3.2: explicit, audited transfer of organization saved-view ownership.
-- Ownership remains metadata; this migration adds no authorization grants.
BEGIN;

ALTER TABLE assisted_sales_saved_view_events
  DROP CONSTRAINT IF EXISTS assisted_sales_saved_view_events_event_kind_check;
ALTER TABLE assisted_sales_saved_view_events
  ADD CONSTRAINT assisted_sales_saved_view_events_event_kind_check
  CHECK (event_kind IN ('CREATED','DEACTIVATED','VIEW_UPDATED','VIEW_DEACTIVATED','VIEW_OWNERSHIP_TRANSFERRED'));

COMMIT;
