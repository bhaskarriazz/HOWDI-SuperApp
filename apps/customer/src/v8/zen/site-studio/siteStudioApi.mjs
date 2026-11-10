// Q-012-A2 — Website Studio server adapter. Pure: no React, no browser storage. Source of truth: Codex Main backend commit 0194dcd
// (backend/org/org-website.cjs, org-routes-v8.cjs, migration 0034). Every route is organisation-scoped through X-HOWDI-Space and the
// signed-in session; the browser never supplies a user id.
//
// Response envelope (org-routes-v8.cjs): object results arrive as { space, item }, arrays as { space, rows }; POST success is HTTP 201.
// Text limit: the backend refuses titles and headings over 80 characters (studioText default), so the editor uses the same limit.

export const STUDIO_TEXT_MAX = 80;
export const STUDIO_NOTE_MAX = 120;

export const STUDIO_PATHS = Object.freeze({
  catalogue: '/api/v8/org/web/studio/catalogue',
  drafts: '/api/v8/org/web/studio/drafts',            // GET list, POST create
  draft: (code) => `/api/v8/org/web/studio/draft?code=${encodeURIComponent(code)}`,
  save: '/api/v8/org/web/studio/drafts/save',
  versions: (code) => `/api/v8/org/web/studio/versions?code=${encodeURIComponent(code)}`, // GET list
  checkpoint: '/api/v8/org/web/studio/versions',      // POST checkpoint
  restore: '/api/v8/org/web/studio/versions/restore',
});

const SPACE = (space) => ({ 'X-HOWDI-Space': String(space) });

// `item` for a single object, the object itself otherwise. Never throws.
export function unwrapItem(body) {
  if (body && typeof body === 'object' && body.item && typeof body.item === 'object' && !Array.isArray(body.item)) return body.item;
  return body && typeof body === 'object' ? body : null;
}
export function unwrapRows(body) {
  if (Array.isArray(body)) return body;
  return body && Array.isArray(body.rows) ? body.rows : [];
}

// Retry-safe creation key. Matches the backend pattern ^[A-Za-z0-9._:-]{8,80}$ by construction.
export function newRequestKey(now = Date.now(), rand = Math.random) {
  const tail = String(rand()).replace(/[^0-9]/g, '').slice(2, 14).padEnd(8, '0');
  return `studio-${now.toString(36)}-${tail}`;
}

// The browser-side scope used to decide whether a draft may be shown. Derived from the session user and the selected organisation.
// It is a memory-only comparison key and is never rendered. Null means "do not show or fetch any draft".
export function studioScopeKey(user, space, code) {
  if (!user || user.id === undefined || user.id === null || user.id === '') return null;
  if (typeof space !== 'string' || !space || typeof code !== 'string' || !code) return null;
  return [String(user.id), space, code].join('|');
}

// The wire shape the backend accepts. Only the six approved keys are sent, so no extra client field reaches the server.
export function toWireDraft(draft) {
  if (!draft || typeof draft !== 'object') return null;
  return {
    schemaVersion: 1,
    templateId: draft.templateId,
    title: draft.title,
    theme: draft.theme,
    sections: (draft.sections || []).map((s) => ({ id: s.id, type: s.type, heading: s.heading, visible: s.visible })),
    nextSectionId: draft.nextSectionId,
  };
}

// Reads a draft item from the server. Returns null if the shape is not the one the editor understands.
export function parseDraftItem(item) {
  if (!item || typeof item !== 'object') return null;
  const d = item.draft;
  const revision = Number(item.revision);
  if (!d || typeof d !== 'object' || d.schemaVersion !== 1 || typeof d.templateId !== 'string' || !Array.isArray(d.sections)) return null;
  if (!Number.isSafeInteger(revision) || revision < 1 || typeof item.code !== 'string') return null;
  return { code: item.code, revision, draft: d };
}

// A checkpoint note as the backend accepts it (plain(), 1–120 characters, no < or >). Empty means "no note": the server then labels the
// version itself. Returns { note } to send (undefined when empty) or { error } in words; nothing is cut silently.
export function checkpointNote(value) {
  const t = typeof value === 'string' ? value.trim() : '';
  if (!t) return { note: undefined };
  if (t.length > STUDIO_NOTE_MAX) return { error: `Keep the note to ${STUDIO_NOTE_MAX} characters.` };
  if (/[<>]/.test(t)) return { error: 'Use plain text in the note, without < or >.' };
  return { note: t };
}

// Gallery rows from the server catalogue, normalised to what the screen shows. Only free starter entries are kept.
export function galleryEntries(rows) {
  return (Array.isArray(rows) ? rows : []).filter((r) => r && typeof r.template_id === 'string' && Number(r.price_paise || 0) === 0)
    .map((r) => ({ id: r.template_id, name: String(r.name || ''), category: String(r.category || ''), layout: Array.isArray(r.layout) ? r.layout : [] }));
}

export function filterGallery(entries, { category = 'ALL', query = '', labels = {} } = {}) {
  const q = String(query || '').trim().toLowerCase();
  return entries.filter((t) => {
    if (category !== 'ALL' && t.category !== category) return false;
    if (!q) return true;
    return t.name.toLowerCase().includes(q) || String(labels[t.category] || '').toLowerCase().includes(q);
  });
}

// Plain-language message for an error from zenApi. Nothing internal (status text, stack, ids) is shown.
const MESSAGES = Object.freeze({
  DRAFT_CONFLICT: 'This draft was changed somewhere else. Reload the latest version before saving.',
  NOT_ALLOWED: 'Your role in this organisation cannot change website drafts.',
  INVALID_DRAFT: `Check the title and headings: use plain text, up to ${STUDIO_TEXT_MAX} characters, without < > or control characters.`,
  INVALID_THEME: 'That look is not available.',
  INVALID_TEMPLATE: 'Choose an available starter template.',
  INVALID_REVISION: 'Reload the draft and try again.',
  INVALID_VERSION: 'Choose a saved version.',
  INVALID_IDEMPOTENCY_KEY: 'Something went wrong starting the draft. Try again.',
  IDEMPOTENCY_KEY_REQUIRED: 'Something went wrong starting the draft. Try again.',
  DRAFT_TOO_LARGE: 'This draft is too large to save. Remove a section or shorten the text.',
  IDEMPOTENCY_KEY_REUSED: 'That request was already used for a different draft. Reload and try again.',
  LIMIT: 'Your organisation already has the maximum of 5 site drafts.',
  NOT_STUDIO_DRAFT: 'This site is not a Website Studio draft.',
  STUDIO_EDITOR_REQUIRED: 'Edit this site in Website Studio.',
  NOT_FOUND: 'That draft could not be found. It may have been removed.',
  TEMPLATE_NOT_FOUND: 'That starter template is not available.',
  VERSION_NOT_FOUND: 'That saved version no longer exists.',
  TEMPLATE_INVALID: 'The starter templates are unavailable right now.',
});

export function messageFor(err) {
  if (!err) return '';
  if (err.offlineBeforeSend) return "You're offline, so nothing was sent. Your changes are still on this screen. Reconnect to save.";
  if (err.timedOut) return 'The server took too long to answer. Try again.';
  if (err.sent && !err.status) return 'The connection dropped after the request was sent, so we cannot confirm it. Reload the draft to check before trying again.';
  if (err.status === 401) return 'Your session has ended. Sign in again to continue.';
  if (err.status === 403) return MESSAGES.NOT_ALLOWED;
  if (err.code && MESSAGES[err.code]) return MESSAGES[err.code];
  if (err.status >= 500) return "The website service isn't responding right now. Your changes are still on this screen.";
  if (err.status === 400) return 'Check what you entered and try again.';
  return "That didn't work. Please try again.";
}

// ---- transport (ctx.api(path, opts) from ZenHost) -----------------------------------------------------------------------------------
export const apiCatalogue = (api, space) => api(STUDIO_PATHS.catalogue, { headers: SPACE(space) }).then(unwrapItem);
export const apiListDrafts = (api, space) => api(STUDIO_PATHS.drafts, { headers: SPACE(space) }).then(unwrapRows);
export const apiLoadDraft = (api, space, code) => api(STUDIO_PATHS.draft(code), { headers: SPACE(space) }).then(unwrapItem);
export const apiCreateDraft = (api, space, { templateId, title, requestKey }) =>
  api(STUDIO_PATHS.drafts, { method: 'POST', headers: SPACE(space), body: { templateId, ...(title === undefined ? {} : { title }), requestKey } }).then(unwrapItem);
export const apiSaveDraft = (api, space, { code, expectedRevision, draft }) =>
  api(STUDIO_PATHS.save, { method: 'POST', headers: SPACE(space), body: { code, expectedRevision, draft: toWireDraft(draft) } }).then(unwrapItem);
export const apiListVersions = (api, space, code) => api(STUDIO_PATHS.versions(code), { headers: SPACE(space) }).then(unwrapRows);
export const apiCheckpoint = (api, space, { code, note }) =>
  api(STUDIO_PATHS.checkpoint, { method: 'POST', headers: SPACE(space), body: note ? { code, note } : { code } }).then(unwrapItem);
export const apiRestore = (api, space, { code, number, expectedRevision }) =>
  api(STUDIO_PATHS.restore, { method: 'POST', headers: SPACE(space), body: { code, number, expectedRevision } }).then(unwrapItem);

// ---- Q-012-A3 hub helpers (WEB-001 My website, WEB-002 What kind of website?, WEB-004 Free template preview) -----------------------
export const DRAFT_LIMIT = 5; // backend MAX.sites: an organisation can hold five site drafts.

// Headings shown in a template preview. The server writes its own headings on create; these only describe the layout.
export const PREVIEW_HEADINGS = Object.freeze({ hero: 'Welcome', text: 'About us', gallery: 'Gallery', productGrid: 'Explore products', faq: 'Frequently asked questions', contact: 'Contact', footer: 'More information' });

// Categories present in the catalogue, with how many free starters each holds. Sorted by identifier so the order is stable.
export function categoriesFromEntries(entries) {
  const counts = new Map();
  for (const e of Array.isArray(entries) ? entries : []) counts.set(e.category, (counts.get(e.category) || 0) + 1);
  return [...counts].map(([id, count]) => ({ id, count })).sort((a, b) => a.id.localeCompare(b.id));
}

export function findEntry(entries, id) {
  return (Array.isArray(entries) ? entries : []).find((e) => e.id === id) || null;
}

// The sections a template starts with, as a read-only preview (no content is invented beyond the layout and standard headings).
export function previewSections(entry) {
  return (entry && Array.isArray(entry.layout) ? entry.layout : []).map((type, i) => ({ id: `p-${i + 1}`, type, heading: PREVIEW_HEADINGS[type] || type }));
}

export function draftCapacity(count) {
  const used = Math.max(0, Number(count) || 0);
  return { used, limit: DRAFT_LIMIT, full: used >= DRAFT_LIMIT, left: Math.max(0, DRAFT_LIMIT - used) };
}

// ---- Q-012-A7 theme store helpers (WBD-002 Theme store, WBD-003 Theme detail) -----------------------------------------------------
// The catalogue item is { templates, themes: [token…], premium, publishing } (studioCatalogue, Codex 0194dcd). `labels` maps the tokens this
// app can draw to their names. A token the server offers but this app cannot draw is counted, never shown as a look and never guessed at.
export function catalogueLooks(item, labels = {}) {
  const tokens = item && Array.isArray(item.themes) ? [...new Set(item.themes.filter((t) => typeof t === 'string' && t))] : [];
  const known = tokens.filter((t) => Object.hasOwn(labels, t));
  return { looks: known.map((token) => ({ token, label: labels[token] })), unsupported: tokens.length - known.length };
}
// Premium is offered only when the server says exactly 'available'. Anything else, including a missing field, is "not available".
export const premiumAvailable = (item) => Boolean(item) && item.premium === 'available';
export const publishingAvailable = (item) => Boolean(item) && item.publishing === 'available';
// The organisation's drafts (rows of GET studio/drafts) that currently use a look. Malformed rows are ignored.
export function draftsUsingLook(rows, token) {
  return (Array.isArray(rows) ? rows : []).filter((r) => r && typeof r.code === 'string' && r.code && r.theme === token)
    .map((r) => ({ code: r.code, title: typeof r.title === 'string' && r.title ? r.title : 'Untitled site' }));
}
export function draftsNotUsingLook(rows, token) {
  return (Array.isArray(rows) ? rows : []).filter((r) => r && typeof r.code === 'string' && r.code && r.theme !== token)
    .map((r) => ({ code: r.code, title: typeof r.title === 'string' && r.title ? r.title : 'Untitled site' }));
}
// How a failed catalogue read is described. 404 with no recognised code means the Studio routes are not on this server.
export function catalogueFailure(err) {
  if (err && err.status === 404 && !MESSAGES[err.code]) return { kind: 'unavailable', text: 'The theme store is not available on this server yet. No looks can be listed.' };
  if (err && err.status === 403) return { kind: 'denied', text: err.code === 'NOT_A_MEMBER' ? 'You are not a member of this organisation.' : 'Your role in this organisation does not include website work, so looks are not shown.' };
  return { kind: 'error', text: messageFor(err) };
}

// ---- Q-012-A8 My website (WEB-001): what one row of GET studio/drafts says about a draft. The look is named only when the app knows the
// token; an unknown or missing token is stated as such, never replaced by a default.
export function draftSummaryLine(row, labels = {}, whenText = '') {
  const r = row || {};
  const look = typeof r.theme === 'string' && Object.hasOwn(labels, r.theme) ? labels[r.theme] : 'look not recognised by this app';
  const starter = typeof r.template_id === 'string' && r.template_id ? `Starter ${r.template_id}` : 'Starter not recorded';
  return `${starter} · ${look} · last saved ${whenText || 'recently'}`;
}
