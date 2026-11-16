-- Migration 0038: howdi_device_tokens — FCM push notification device token store
-- Migration 0036 remains HOLD. This is the next safe sequential migration.
-- Linked to the internal user BIGINT id; public @username exposed via join only (never stored here).

CREATE TABLE IF NOT EXISTS howdi_device_tokens (
  id               BIGSERIAL PRIMARY KEY,
  user_id          BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- FCM registration token (up to ~4 KB but we cap at 4096 for safety)
  fcm_token        VARCHAR(4096) NOT NULL,
  -- Platform: WEB, ANDROID, IOS
  platform         VARCHAR(16) NOT NULL DEFAULT 'WEB'
                     CHECK (platform IN ('WEB','ANDROID','IOS')),
  -- App bundle / sender ID context (optional, helps multi-app scenarios)
  app_bundle       VARCHAR(255),
  -- Last activity — used to prune stale tokens (> 90 days inactive)
  last_seen_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Soft-delete so deregister is safe across concurrent sessions
  revoked_at       TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- One active token per device per user (upsert-safe)
  CONSTRAINT howdi_device_tokens_user_token_uq UNIQUE (user_id, fcm_token)
);

CREATE INDEX IF NOT EXISTS howdi_device_tokens_user_id_active_idx
  ON howdi_device_tokens (user_id)
  WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS howdi_device_tokens_last_seen_idx
  ON howdi_device_tokens (last_seen_at)
  WHERE revoked_at IS NULL;

-- Prune helper view: tokens idle for 90+ days (used by maintenance route)
CREATE OR REPLACE VIEW howdi_stale_device_tokens AS
  SELECT id, user_id, platform, last_seen_at
  FROM howdi_device_tokens
  WHERE revoked_at IS NULL
    AND last_seen_at < NOW() - INTERVAL '90 days';

COMMENT ON TABLE howdi_device_tokens IS
  'FCM push notification registration tokens linked to internal user accounts. '
  'Public @username is never stored here — it is joined at query time only.';
