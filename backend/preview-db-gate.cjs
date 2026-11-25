'use strict';

// Customer/Works previews must be explicitly bound to an approved disposable DB.
// A `_preview` suffix alone is not sufficient: persistent and paused HOWDI preview DBs
// also use that suffix. Configure HOWDI_PREVIEW_DB_ALLOWLIST with exact DB names.
const PREVIEW_FLAG_NAMES = new Set([
  'HOWDI_WORKS_PREVIEW', 'HOWDI_V8_CUSTOMER_PREVIEW', 'HOWDI_RIDES_PREVIEW', 'HOWDI_CONNECT_SCHEDULE_WORKER',
  'HOWDI_CONNECT_SCHEDULE_READS',
]);
const PREVIEW_SUBFEATURE_FLAGS = new Set(['HOWDI_ACTIVE_DAYS', 'HOWDI_TODAY_PREFS', 'HOWDI_PERSONAL_GOALS']);
const NON_PRODUCTION_ENVS = new Set(['development', 'test', 'staging']);
const NEVER_PREVIEW_DATABASES = new Set([
  'howdi_b0_preview',
  'howdi_org_q004_preview',
  'cw2_q004_wave5_20261115_preview',
  'cw2_q004_wave5_org_20261115_preview',
]);

function isApprovedDisposablePreviewDatabase(env, dbName) {
  const e = env || {};
  const name = String(dbName || '').trim();
  if (!name || !/_preview$/.test(name) || NEVER_PREVIEW_DATABASES.has(name.toLowerCase())) return false;
  const allowlist = String(e.HOWDI_PREVIEW_DB_ALLOWLIST || '')
    .split(',').map((item) => item.trim()).filter(Boolean);
  return allowlist.includes(name);
}

function previewFeatureEnabled(env, dbName, featureFlag) {
  const e = env || {};
  if (!PREVIEW_FLAG_NAMES.has(String(featureFlag || ''))) return false;
  return e[featureFlag] === '1'
    && e.HOWDI_PREVIEW_SANDBOX === '1'
    && NON_PRODUCTION_ENVS.has(String(e.NODE_ENV || '').toLowerCase())
    && isApprovedDisposablePreviewDatabase(e, dbName);
}

function previewSubfeatureEnabled(env, dbName, featureFlag) {
  const e = env || {};
  return PREVIEW_SUBFEATURE_FLAGS.has(String(featureFlag || ''))
    && e[featureFlag] === '1'
    && previewFeatureEnabled(e, dbName, 'HOWDI_V8_CUSTOMER_PREVIEW');
}

module.exports = { isApprovedDisposablePreviewDatabase, previewFeatureEnabled, previewSubfeatureEnabled };
