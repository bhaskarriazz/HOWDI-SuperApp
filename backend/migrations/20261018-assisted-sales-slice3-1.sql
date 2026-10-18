-- Assisted Sales Slice 3.1: auditable saved-view update/deactivation lifecycle.
-- Additive: preserve saved views and historical event rows.
BEGIN;

ALTER TABLE assisted_sales_saved_view_events
  DROP CONSTRAINT IF EXISTS assisted_sales_saved_view_events_event_kind_check;
ALTER TABLE assisted_sales_saved_view_events
  ADD CONSTRAINT assisted_sales_saved_view_events_event_kind_check
  CHECK (event_kind IN ('CREATED','DEACTIVATED','VIEW_UPDATED','VIEW_DEACTIVATED'));

COMMIT;
