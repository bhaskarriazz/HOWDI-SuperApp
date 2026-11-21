'use strict';

const MAX_COMMENT_LENGTH = 1000;
const MAX_COMMENT_MENTIONS = 10;
const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 50;

function parsePublicMentions(value) {
  const content = String(value ?? '');
  const handles = new Set();
  const expression = /(^|[^a-z0-9_.])@([a-z0-9._]{3,30})(?![a-z0-9_.])/gi;
  for (const match of content.matchAll(expression)) handles.add(match[2].toLowerCase());
  return [...handles];
}

function validateMentionCount(value) {
  const count = parsePublicMentions(value).length;
  return { ok: count <= MAX_COMMENT_MENTIONS, count, limit: MAX_COMMENT_MENTIONS };
}

function normalizePageSize(value) {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, MAX_PAGE_SIZE) : DEFAULT_PAGE_SIZE;
}

function normalizeCursor(value) {
  const text = String(value ?? '').trim();
  if (!text) return 0;
  if (!/^[1-9]\d{0,17}$/.test(text)) return null;
  const parsed = Number(text);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function validateCommentText(value) {
  const content = String(value ?? '').trim();
  if (!content || content.length > MAX_COMMENT_LENGTH) return { ok: false, content, code: 'COMMENT_LENGTH' };
  return { ok: true, content };
}

async function lifecycleSchemaReady(queryable) {
  const result = await queryable.query(`
    SELECT
      to_regclass('public.howdi_community_comments') IS NOT NULL
      AND to_regclass('public.howdi_connect_comment_likes') IS NOT NULL
      AND to_regclass('public.howdi_connect_comment_mentions') IS NOT NULL
      AND EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('public.howdi_community_comments') AND attname='parent_comment_id' AND NOT attisdropped)
      AND EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('public.howdi_community_comments') AND attname='edited_at' AND NOT attisdropped)
      AND EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('public.howdi_community_comments') AND attname='deleted_at' AND NOT attisdropped)
      AS ready
  `);
  return result.rows[0]?.ready === true;
}

module.exports = { DEFAULT_PAGE_SIZE, MAX_COMMENT_LENGTH, MAX_COMMENT_MENTIONS, MAX_PAGE_SIZE, lifecycleSchemaReady, normalizeCursor, normalizePageSize, parsePublicMentions, validateCommentText, validateMentionCount };
