// Q-012-A Site Studio: pure view-model helpers for the template gallery (WEB-003) and the structured page editor (WEB-008).
// No React, no network, no storage. Every change goes through studio-model.mjs (applyStudioAction), so an invalid command is refused there.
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
  return REASONS[err && err.code] || 'That change could not be saved on this device.';
}

// Apply one command and return either {ok:true, draft} or {ok:false, message}. The input draft is never mutated.
export function tryAction(draft, command) {
  try {
    return { ok: true, draft: applyStudioAction(draft, command) };
  } catch (err) {
    return { ok: false, message: reasonFor(err) };
  }
}

// Device-only draft store. localStorage may be unavailable (private mode, blocked storage), so every access is guarded and
// anything read back is re-validated through the model: a corrupted or edited value is discarded, never rendered.
// Device-only drafts are scoped to the immutable active account ID, never a reusable public handle.
export const DRAFT_KEY = 'howdi.siteStudio.draft.v1';

// A public handle is mutable and may be reused. A live immutable account ID is the
// owner of signed-in drafts; guests have a separate device-only key.
export function resolveSiteStudioOwnerRef({ accountId, sessionReady = false, guest = false } = {}) {
  if (!sessionReady) return null;
  if (accountId != null && String(accountId).trim()) return `account-${String(accountId).trim()}`;
  return guest ? 'guest' : null;
}

export function getDraftKey(ownerRef) {
  if (ownerRef === undefined) return DRAFT_KEY;
  const owner = String(ownerRef || '').trim();
  return owner ? `${DRAFT_KEY}.${encodeURIComponent(owner)}` : `${DRAFT_KEY}.guest`;
}

export function readStoredDraft(storage, validate, accountHandle) {
  try {
    const key = accountHandle !== undefined ? getDraftKey(accountHandle) : DRAFT_KEY;
    const raw = storage && storage.getItem(key);
    if (!raw) return null;
    return validate(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function writeStoredDraft(storage, draft, accountHandle) {
  try {
    const key = accountHandle !== undefined ? getDraftKey(accountHandle) : DRAFT_KEY;
    storage.setItem(key, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function clearStoredDraft(storage, accountHandle) {
  try {
    const key = accountHandle !== undefined ? getDraftKey(accountHandle) : DRAFT_KEY;
    if (storage && typeof storage.removeItem === 'function') {
      storage.removeItem(key);
    }
    return true;
  } catch {
    return false;
  }
}
