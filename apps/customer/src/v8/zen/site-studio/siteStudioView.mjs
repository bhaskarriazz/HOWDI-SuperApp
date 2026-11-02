// Q-012-A Site Studio: pure view-model helpers for the template gallery (WEB-003) and the structured page editor (WEB-008).
// No React, no network, no storage. Every change goes through studio-model.mjs (applyStudioAction), so an invalid command is refused there.
// Q-012-A-R1: nothing here persists a draft. Drafts live in memory only and are bound to one signed-in account (see draftScope).
import { FREE_TEMPLATE_CATALOG, applyStudioAction } from './studio-model.mjs';

export const CATEGORY_LABELS = Object.freeze({
  CREATOR: 'Creator', RETAIL: 'Retail', SERVICES: 'Services', EDUCATION: 'Education', STARTUP: 'Startup',
  FARM: 'Farm', HOSPITALITY: 'Hospitality', COMMUNITY: 'Community',
});

export const SECTION_LABELS = Object.freeze({
  hero: 'Hero', text: 'Text', gallery: 'Gallery', productGrid: 'Product grid', faq: 'Questions', contact: 'Contact', footer: 'Footer',
});

export const THEME_LABELS = Object.freeze({ 'zen-blue-light': 'Light (Zen blue)', 'zen-blue-dark': 'Dark (Zen blue)' });

// Gallery filtering: category chip ('ALL' or a category key) and a plain-text search over name and category label.
export function filterTemplates({ category = 'ALL', query = '' } = {}) {
  const q = String(query || '').trim().toLowerCase();
  return FREE_TEMPLATE_CATALOG.filter((t) => {
    if (category !== 'ALL' && t.category !== category) return false;
    if (!q) return true;
    return t.name.toLowerCase().includes(q) || (CATEGORY_LABELS[t.category] || '').toLowerCase().includes(q);
  });
}

export function categoryChips() {
  const keys = [...new Set(FREE_TEMPLATE_CATALOG.map((t) => t.category))];
  return [['ALL', 'All'], ...keys.map((k) => [k, CATEGORY_LABELS[k] || k])];
}

// Editor rows: one per section, with the position-aware controls enabled or disabled so the UI never offers an invalid move.
export function editorRows(draft) {
  const n = draft.sections.length;
  return draft.sections.map((s, i) => ({
    id: s.id,
    type: s.type,
    typeLabel: SECTION_LABELS[s.type] || s.type,
    heading: s.heading,
    visible: s.visible,
    canUp: i > 0,
    canDown: i < n - 1,
    canRemove: n > 1,
  }));
}

export function addSectionOptions() {
  return Object.entries(SECTION_LABELS).map(([k, label]) => [k, label]);
}

// Stable, user-readable reasons for refusals returned by studio-model.mjs. Nothing internal (no stack, no code path) is shown.
const REASONS = Object.freeze({
  INVALID_TEXT: 'Use plain text of 1–100 characters, without < > or control characters.',
  INVALID_THEME: 'That theme is not available.',
  INVALID_ACTION: 'That change could not be applied. Refresh the page and try again.',
  SECTION_LIMIT: 'A page can have up to 24 sections.',
  UNSUPPORTED_ACTION: 'That change is not supported.',
  UNSAFE_FIELD: 'That change includes a field that is not allowed.',
  UNKNOWN_TEMPLATE: 'That template is not in the free catalogue.',
});
export function reasonFor(err) {
  return REASONS[err && err.code] || 'That change could not be saved.';
}

// Apply one command and return either {ok:true, draft} or {ok:false, message}. The input draft is never mutated.
export function tryAction(draft, command) {
  try {
    return { ok: true, draft: applyStudioAction(draft, command) };
  } catch (err) {
    return { ok: false, message: reasonFor(err) };
  }
}

// ---- Q-012-A-R1 account scope ----------------------------------------------------------------------------------------------------
// A draft belongs to exactly one signed-in account. The scope is derived from the session user's internal id, which is used only
// as an in-memory comparison key and is never rendered, logged or written anywhere. Guests have no scope and no draft.
export function draftScope(user) {
  if (!user || user.id === undefined || user.id === null || user.id === '') return null;
  return String(user.id);
}

// Returns the draft state that may be shown for `scope`. A different (or missing) scope never sees the previous account's draft.
export function scopedState(prev, scope, makeFresh) {
  if (scope === null) return { scope: null, draft: null };
  if (prev && prev.scope === scope && prev.draft) return prev;
  return { scope, draft: makeFresh() };
}

// Applies a command only if the state still belongs to `scope`. A response or edit from a previous account is dropped.
export function applyToScope(state, scope, command) {
  if (!state || state.scope !== scope || scope === null || !state.draft) return { state, ok: false, message: 'This draft is no longer available.' };
  const r = tryAction(state.draft, command);
  if (!r.ok) return { state, ok: false, message: r.message };
  return { state: { scope, draft: r.draft }, ok: true };
}
