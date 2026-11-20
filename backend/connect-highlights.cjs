'use strict';

const AUDIENCES = new Set(['Everyone', 'Friends', 'Close friends', 'Only me']);

function normalizeHighlightTitle(value, fallback = 'Highlight') {
  const title = String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g, '').trim();
  const result = (title || fallback).slice(0, 120).trim();
  return result ? { ok: true, title: result } : { ok: false, code: 'INVALID_HIGHLIGHT_TITLE' };
}

function normalizeHighlightPatch(body = {}) {
  const allowed = new Set(['title', 'sort_order']);
  // K5E stamps session-derived actor context before dispatch. Ignore only its
  // normalized actor fields; never use them to select the actor or relax the
  // allowlist for actual Highlight fields.
  const trustedActorContext = new Set(['userId', 'user_id']);
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some((key) => !allowed.has(key) && !trustedActorContext.has(key))) {
    return { ok: false, status: 400, code: 'INVALID_HIGHLIGHT_FIELDS' };
  }
  const patch = {};
  if (Object.hasOwn(body, 'title')) {
    const title = normalizeHighlightTitle(body.title, '');
    if (!title.ok) return { ok: false, status: 400, code: title.code };
    patch.title = title.title;
  }
  if (Object.hasOwn(body, 'sort_order')) {
    const sortOrder = Number(body.sort_order);
    if (!Number.isSafeInteger(sortOrder) || sortOrder < 0 || sortOrder > 1000000) {
      return { ok: false, status: 400, code: 'INVALID_HIGHLIGHT_ORDER' };
    }
    patch.sortOrder = sortOrder;
  }
  if (!Object.keys(patch).length) return { ok: false, status: 400, code: 'EMPTY_HIGHLIGHT_PATCH' };
  return { ok: true, ...patch };
}

function normalizeHighlightAudience(value) {
  const audience = String(value || 'Only me').trim();
  return AUDIENCES.has(audience) ? audience : 'Only me';
}

module.exports = { normalizeHighlightTitle, normalizeHighlightPatch, normalizeHighlightAudience };
