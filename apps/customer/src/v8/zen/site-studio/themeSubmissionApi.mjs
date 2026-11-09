// Q-012-A6 — Website Studio creator theme submissions (WBD-007). Pure: no React, no browser storage.
// Source of truth: Codex Main backend commit 9d60474 (backend/org/org-website.cjs, migration 0035,
// docs/handoffs/Q012-C6-WEBSITE-STUDIO-THEME-SUBMISSIONS.md). Every route is organisation-scoped through X-HOWDI-Space and the signed-in
// session; the browser never supplies a tenant, user or author identity. A submission is TEXT METADATA ONLY: no theme file, HTML, CSS,
// script or asset is uploaded, nothing is published, priced, sold, approved or verified here. Records are append-only on the server:
// a revision adds a new record, a withdrawal adds a one-time withdrawal record, nothing is edited or deleted.
import { newRequestKey, unwrapItem, unwrapRows } from './siteStudioApi.mjs';

export const THEME_NAME_MAX = 80;
export const THEME_SUMMARY_MIN = 20;
export const THEME_SUMMARY_MAX = 1000;
export const THEME_HOLDER_MAX = 120;
export const THEME_SOURCE_MAX = 300;
export const THEME_CATEGORIES = Object.freeze(['CREATOR', 'RETAIL', 'SERVICES', 'EDUCATION', 'STARTUP', 'FARM', 'HOSPITALITY', 'COMMUNITY']);
export const LICENCE_LABELS = Object.freeze({ original: 'My own original work', licensed: 'Licensed from someone else' });
export const THEME_CODE = /^THM-[A-F0-9]{20}$/;

export const THEME_PATHS = Object.freeze({
  list: '/api/v8/org/web/studio/theme-submissions',            // GET own submissions, POST create
  revise: '/api/v8/org/web/studio/theme-submissions/revise',
  withdraw: '/api/v8/org/web/studio/theme-submissions/withdraw',
  versions: (code) => `/api/v8/org/web/studio/theme-submission/versions?code=${encodeURIComponent(code)}`,
});

const SPACE = (space) => ({ 'X-HOWDI-Space': String(space) });
// Same rule as the backend studioText(): NFC, trimmed, no < > or control characters.
const clean = (v) => (typeof v === 'string' ? v.normalize('NFC').trim() : '');
const BAD_CHARS = /[\u0000-\u001f\u007f<>]/u;

export const emptyThemeForm = () => ({ name: '', category: '', summary: '', licenseBasis: '', rightsHolder: '', sourceReference: '', rightsDeclaration: false });

// A source reference the backend will accept: HTTPS, a host that is not localhost, no embedded credentials.
export function isHttpsReference(value) {
  let u; try { u = new URL(value); } catch { return false; }
  return u.protocol === 'https:' && !u.username && !u.password && Boolean(u.hostname) && u.hostname !== 'localhost' && !u.hostname.endsWith('.localhost');
}

// Field-level problems, in the words shown to the person. Mirrors validateThemeSubmission() so an avoidable refusal is caught before sending;
// the server stays the authority and validates again. Returns {} when the form can be sent.
export function validateThemeForm(form) {
  const f = form || {}; const e = {};
  const name = clean(f.name), summary = clean(f.summary), holder = clean(f.rightsHolder), source = clean(f.sourceReference);
  if (!name) e.name = 'Give the theme a name.';
  else if (name.length > THEME_NAME_MAX) e.name = `Use up to ${THEME_NAME_MAX} characters.`;
  else if (BAD_CHARS.test(name)) e.name = 'Use plain text without < or >.';
  if (!THEME_CATEGORIES.includes(f.category)) e.category = 'Choose a category.';
  if (summary.length < THEME_SUMMARY_MIN) e.summary = `Describe the theme in at least ${THEME_SUMMARY_MIN} characters.`;
  else if (summary.length > THEME_SUMMARY_MAX) e.summary = `Use up to ${THEME_SUMMARY_MAX} characters.`;
  else if (BAD_CHARS.test(summary)) e.summary = 'Use plain text on one line, without < or >.';
  if (!Object.hasOwn(LICENCE_LABELS, f.licenseBasis)) e.licenseBasis = 'Say whose work this is.';
  if (holder.length > THEME_HOLDER_MAX) e.rightsHolder = `Use up to ${THEME_HOLDER_MAX} characters.`;
  else if (holder && BAD_CHARS.test(holder)) e.rightsHolder = 'Use plain text without < or >.';
  else if (f.licenseBasis === 'licensed' && !holder) e.rightsHolder = 'Name who holds the rights.';
  if (source.length > THEME_SOURCE_MAX) e.sourceReference = `Use up to ${THEME_SOURCE_MAX} characters.`;
  else if (source && !isHttpsReference(source)) e.sourceReference = 'Use a full https:// address.';
  else if (f.licenseBasis === 'licensed' && !source) e.sourceReference = 'Add the https:// address of the licence or source.';
  if (f.rightsDeclaration !== true) e.rightsDeclaration = 'Confirm that you have the rights to submit these design materials.';
  return e;
}

// The wire body. Only the seven fields the backend allows are sent (it refuses any other key), plus the request key and, for a revision, the code.
export function toWireSubmission(form, { requestKey, code } = {}) {
  const f = form || {}; const holder = clean(f.rightsHolder), source = clean(f.sourceReference);
  return {
    ...(code ? { code } : {}),
    name: clean(f.name), category: f.category, summary: clean(f.summary), licenseBasis: f.licenseBasis,
    ...(holder ? { rightsHolder: holder } : {}), ...(source ? { sourceReference: source } : {}),
    rightsDeclaration: f.rightsDeclaration === true, requestKey,
  };
}

// Stable text of what would be sent, used to decide whether a retry is the same request (same key) or a changed one (new key).
// The backend answers 409 IDEMPOTENCY_KEY_REUSED when a key is reused with different details.
export function submissionFingerprint(form, code = '') {
  const { requestKey: _k, ...rest } = toWireSubmission(form, { code: code || undefined });
  return JSON.stringify(rest);
}
// pending = { fingerprint, key } of the last attempt that was not confirmed, or null. Returns the pending record to use for this attempt.
export function requestKeyFor(pending, fingerprint, makeKey = newRequestKey) {
  return pending && pending.fingerprint === fingerprint ? pending : { fingerprint, key: makeKey() };
}

// One submission record from the server, or null when the shape is not the documented one (it is then not shown).
export function parseSubmission(row) {
  if (!row || typeof row !== 'object') return null;
  const revision = Number(row.revision);
  if (typeof row.code !== 'string' || !THEME_CODE.test(row.code) || typeof row.series !== 'string' || !Number.isSafeInteger(revision) || revision < 1) return null;
  if (typeof row.name !== 'string' || !THEME_CATEGORIES.includes(row.category)) return null;
  const r = row.rights && typeof row.rights === 'object' ? row.rights : {};
  return {
    code: row.code, series: row.series, revision, name: row.name, category: row.category, summary: typeof row.summary === 'string' ? row.summary : '',
    basis: Object.hasOwn(LICENCE_LABELS, r.basis) ? r.basis : '', holder: typeof r.holder === 'string' ? r.holder : '', source: typeof r.source_reference === 'string' ? r.source_reference : '',
    verified: r.verified_by_howdi === true, reviewState: typeof row.review_state === 'string' ? row.review_state : '',
    free: Number(row.price_paise || 0) === 0 && row.payment === 'not_available', withdrawn: row.withdrawn === true, createdAt: row.created_at || null,
  };
}

// The list arrives as every revision the caller made, newest first. Group it into one entry per series: the latest revision plus how many exist.
export function groupSeries(rows) {
  const bySeries = new Map();
  for (const raw of Array.isArray(rows) ? rows : []) {
    const s = parseSubmission(raw); if (!s) continue;
    const g = bySeries.get(s.series);
    if (!g) bySeries.set(s.series, { series: s.series, latest: s, revisions: 1, withdrawn: s.withdrawn });
    else { g.revisions += 1; if (s.revision > g.latest.revision) g.latest = s; if (s.withdrawn) g.withdrawn = true; }
  }
  return [...bySeries.values()].sort((a, b) => String(b.latest.createdAt || '').localeCompare(String(a.latest.createdAt || '')) || b.latest.code.localeCompare(a.latest.code));
}

// What the person is told about a record's state. Review and approval are a separate staff process that this app does not show.
export function stateLabel(group) {
  if (group.withdrawn) return 'Withdrawn';
  return group.latest.reviewState === 'pending_review' ? 'Waiting for review' : 'Recorded';
}

// A form pre-filled from a record, for "Revise". The rights declaration is never carried over: it must be confirmed again each time.
export function formFromSubmission(s) {
  return { name: s.name, category: s.category, summary: s.summary, licenseBasis: s.basis, rightsHolder: s.holder, sourceReference: s.source, rightsDeclaration: false };
}

const MESSAGES = Object.freeze({
  NOT_ALLOWED: 'Your role in this organisation cannot submit or change themes.',
  NOT_A_MEMBER: 'You are not a member of this organisation.',
  RIGHTS_DECLARATION_REQUIRED: 'Confirm that you have the rights to submit these design materials.',
  RIGHTS_DETAILS_REQUIRED: 'A licensed theme needs the rights holder and an https:// source address.',
  INVALID_DRAFT: 'Check the name, description and rights holder: plain text without < or >, within the length limits.',
  INVALID_INPUT: 'Check the category, the description length, the ownership choice and the https:// source address.',
  IDEMPOTENCY_KEY_REUSED: 'These details changed after the first attempt. Press submit again to send them as a new request.',
  IDEMPOTENCY_KEY_REQUIRED: 'Something went wrong starting the request. Try again.',
  INVALID_IDEMPOTENCY_KEY: 'Something went wrong starting the request. Try again.',
  REVISION_CONFLICT: 'A newer revision of this theme exists. Reload your submissions and revise the latest one.',
  SUBMISSION_WITHDRAWN: 'This theme was withdrawn, so it cannot be revised. Start a new submission instead.',
  ALREADY_WITHDRAWN: 'This theme has already been withdrawn.',
  NOT_FOUND: 'That submission was not found for your account in this organisation.',
});

// 404 with no recognised code on the list read means the theme-submission routes are not on this server (the backend commit is not integrated).
export const notInstalled = (err) => Boolean(err) && err.status === 404 && err.code !== 'NOT_FOUND';

export function themeMessageFor(err) {
  if (!err) return '';
  if (err.offlineBeforeSend) return "You're offline, so nothing was sent. What you typed is still on this screen.";
  if (err.timedOut) return 'The server took too long to answer. Nothing is confirmed. Try again: the same request is sent, so it cannot be recorded twice.';
  if (err.sent && !err.status) return 'The connection dropped after the request was sent, so we cannot confirm it. Try again: the same request is sent, so it cannot be recorded twice.';
  if (err.status === 401) return 'Your session has ended. Sign in again to continue.';
  if (err.code && MESSAGES[err.code]) return MESSAGES[err.code];
  if (err.status === 403) return MESSAGES.NOT_ALLOWED;
  if (err.status === 404) return 'Theme submission is not available on this server yet. Nothing was sent or saved.';
  if (err.status >= 500) return "The website service isn't responding right now. What you typed is still on this screen.";
  if (err.status === 400) return 'Check what you entered and try again.';
  return "That didn't work. Please try again.";
}

// ---- transport (ctx.api(path, opts) from ZenHost) -----------------------------------------------------------------------------------
export const apiListSubmissions = (api, space) => api(THEME_PATHS.list, { headers: SPACE(space) }).then(unwrapRows);
export const apiListSubmissionVersions = (api, space, code) => api(THEME_PATHS.versions(code), { headers: SPACE(space) }).then(unwrapRows);
const result = (body) => { const item = unwrapItem(body) || {}; return { submission: parseSubmission(item.submission), idempotent: item.idempotent === true }; };
export const apiCreateSubmission = (api, space, form, requestKey) =>
  api(THEME_PATHS.list, { method: 'POST', headers: SPACE(space), body: toWireSubmission(form, { requestKey }) }).then(result);
export const apiReviseSubmission = (api, space, code, form, requestKey) =>
  api(THEME_PATHS.revise, { method: 'POST', headers: SPACE(space), body: toWireSubmission(form, { requestKey, code }) }).then(result);
export const apiWithdrawSubmission = (api, space, code) =>
  api(THEME_PATHS.withdraw, { method: 'POST', headers: SPACE(space), body: { code } }).then(unwrapItem);
