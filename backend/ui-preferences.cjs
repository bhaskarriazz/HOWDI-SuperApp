'use strict';

const MAX_BYTES = 8 * 1024;
const TOP_LEVEL = new Set(['schema', 'appearance', 'a11y', 'lang', 'data', 'auto']);
const SHAPES = Object.freeze({
  appearance: {
    theme: (v) => ['light', 'dark', 'system'].includes(v),
    textScale: (v) => Number.isInteger(v) && v >= 80 && v <= 200,
    reducedMotion: bool,
    highContrast: bool,
    captions: bool,
  },
  a11y: { bold: bool, colourblind: bool, largeTargets: bool, vibration: bool, captions: bool, describe: bool },
  lang: { translateChats: bool, translateListings: bool, readAloud: bool },
  data: { saver: bool, lowCalls: bool, photoQ: quality, videoQ: quality },
  auto: { photos: boolTriplet, videos: boolTriplet, audio: boolTriplet, docs: boolTriplet },
});
function bool(v) { return typeof v === 'boolean'; }
function quality(v) { return ['low', 'standard', 'high'].includes(v); }
function boolTriplet(v) { return Array.isArray(v) && v.length === 3 && v.every(bool); }
function invalid(message) { return Object.assign(new Error(message), { code: 'INVALID_UI_PREFERENCES', http: 400 }); }

function validateDocument(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid('UI preferences must be an object.');
  let bytes;
  try { bytes = Buffer.byteLength(JSON.stringify(value), 'utf8'); } catch { throw invalid('UI preferences must be valid JSON.'); }
  if (bytes > MAX_BYTES) throw invalid('UI preferences exceed the 8 KB limit.');
  for (const key of Object.keys(value)) if (!TOP_LEVEL.has(key)) throw invalid('UI preferences contain an unsupported section.');
  if (value.schema !== 1) throw invalid('Unsupported UI preferences schema.');
  for (const section of ['appearance', 'a11y', 'lang', 'data', 'auto']) {
    if (value[section] === undefined) continue;
    const object = value[section], shape = SHAPES[section];
    if (!object || typeof object !== 'object' || Array.isArray(object)) throw invalid(`UI preferences ${section} must be an object.`);
    for (const [key, item] of Object.entries(object)) {
      if (!Object.hasOwn(shape, key) || !shape[key](item)) throw invalid(`UI preferences contain an invalid ${section}.${key} value.`);
    }
  }
  return value;
}

function expectedVersion(value) {
  if (!Number.isSafeInteger(value) || value < 0 || value >= 2147483647) throw invalid('A valid UI preferences version is required.');
  return value;
}

function uiView(row) {
  return { ui_preferences: row?.ui_preferences || {}, ui_preferences_version: Number(row?.ui_preferences_version || 0) };
}

// P-02 is advertised only when the expected additive schema and its constraints exist.
// This catalog-only check is read-only and does not create or alter any database object.
async function schemaReady(pool) {
  const result = await pool.query(`
    WITH target AS (SELECT pg_catalog.to_regclass('public.user_preferences')::oid AS oid)
    SELECT (target.oid IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM pg_catalog.pg_attribute a
        WHERE a.attrelid = target.oid AND a.attname = 'ui_preferences'
          AND a.atttypid = 'pg_catalog.jsonb'::pg_catalog.regtype
          AND NOT a.attnotnull AND NOT a.attisdropped
      )
      AND EXISTS (
        SELECT 1 FROM pg_catalog.pg_attribute a
        JOIN pg_catalog.pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
        WHERE a.attrelid = target.oid AND a.attname = 'ui_preferences_version'
          AND a.atttypid = 'pg_catalog.int4'::pg_catalog.regtype
          AND a.attnotnull AND NOT a.attisdropped
          AND pg_catalog.pg_get_expr(d.adbin, d.adrelid) = '0'
      )
      AND EXISTS (
        SELECT 1 FROM pg_catalog.pg_constraint c
        WHERE c.conrelid = target.oid AND c.conname = 'user_preferences_ui_version_ck'
          AND c.contype = 'c' AND c.convalidated
      )
      AND EXISTS (
        SELECT 1 FROM pg_catalog.pg_constraint c
        WHERE c.conrelid = target.oid AND c.conname = 'user_preferences_ui_document_ck'
          AND c.contype = 'c' AND c.convalidated
      )) AS ready
    FROM target
  `);
  return result.rows[0]?.ready === true;
}

// The existing row is compare-and-swapped first. A first-save insert is attempted only
// for version 0; ON CONFLICT DO NOTHING makes concurrent first writers fail closed.
async function saveUiPreferences(pool, userId, version, document) {
  const expected = expectedVersion(version), clean = validateDocument(document);
  const result = await pool.query(`
    WITH updated AS (
      UPDATE user_preferences AS p
         SET ui_preferences = $2::jsonb,
             ui_preferences_version = p.ui_preferences_version + 1,
             updated_at = NOW()
       WHERE p.user_id = $1
         AND p.ui_preferences_version = $3
      RETURNING p.ui_preferences, p.ui_preferences_version
    ), inserted AS (
      INSERT INTO user_preferences (user_id, ui_preferences, ui_preferences_version)
      SELECT $1, $2::jsonb, 1
       WHERE $3 = 0 AND NOT EXISTS (SELECT 1 FROM updated)
      ON CONFLICT (user_id) DO NOTHING
      RETURNING ui_preferences, ui_preferences_version
    )
    SELECT ui_preferences, ui_preferences_version FROM updated
    UNION ALL
    SELECT ui_preferences, ui_preferences_version FROM inserted
  `, [String(userId), JSON.stringify(clean), expected]);
  if (result.rows[0]) return { saved: true, ...uiView(result.rows[0]) };
  const current = await pool.query('SELECT ui_preferences, ui_preferences_version FROM user_preferences WHERE user_id = $1', [String(userId)]);
  return { saved: false, ...uiView(current.rows[0]) };
}

module.exports = { MAX_BYTES, validateDocument, expectedVersion, uiView, schemaReady, saveUiPreferences };
