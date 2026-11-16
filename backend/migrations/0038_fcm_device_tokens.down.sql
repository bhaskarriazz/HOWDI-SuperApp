-- Migration 0038 rollback
DROP VIEW IF EXISTS howdi_stale_device_tokens;
DROP TABLE IF EXISTS howdi_device_tokens;
