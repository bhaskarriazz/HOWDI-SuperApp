// Q-012-A2 unit tests: the server adapter, scope keys, wire shape, error wording and the 80-character limit.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as api from './siteStudioApi.mjs';
import { createStarterDraft, applyStudioAction } from './studio-model.mjs';
import { CATEGORY_LABELS } from './siteStudioView.mjs';
const { filterGallery } = api;

const KEY_RE = /^[A-Za-z0-9._:-]{8,80}$/;

test('unwraps the organisation envelope: { item } for objects, { rows } for lists', () => {
  assert.deepEqual(api.unwrapItem({ space: 'S1', item: { code: 'S9', revision: 1 } }), { code: 'S9', revision: 1 });
  assert.deepEqual(api.unwrapItem({ code: 'S9' }), { code: 'S9' });
  assert.deepEqual(api.unwrapRows({ space: 'S1', rows: [{ number: 1 }] }), [{ number: 1 }]);
  assert.deepEqual(api.unwrapRows({}), []);
});

test('request keys always satisfy the backend pattern and length', () => {
  for (let i = 0; i < 200; i += 1) {
    const k = api.newRequestKey(Date.now() + i, () => Math.random());
    assert.match(k, KEY_RE);
  }
  assert.match(api.newRequestKey(0, () => 0), KEY_RE);
});

test('scope keys are null for guests or missing organisation/draft, and differ across account, organisation and draft', () => {
  assert.equal(api.studioScopeKey(null, 'S-A', 'S1'), null);
  assert.equal(api.studioScopeKey({ id: 101 }, '', 'S1'), null);
  assert.equal(api.studioScopeKey({ id: 101 }, 'S-A', ''), null);
  const a = api.studioScopeKey({ id: 101 }, 'S-A', 'S1');
  assert.notEqual(a, api.studioScopeKey({ id: 202 }, 'S-A', 'S1'));
  assert.notEqual(a, api.studioScopeKey({ id: 101 }, 'S-B', 'S1'));
  assert.notEqual(a, api.studioScopeKey({ id: 101 }, 'S-A', 'S2'));
});

test('wire draft carries only the six approved keys', () => {
  const draft = { ...createStarterDraft('ST-FREE-001', { title: 'Studio' }), ownerId: 'forged', extra: true };
  draft.sections = draft.sections.map((s) => ({ ...s, html: '<b>' }));
  const wire = api.toWireDraft(draft);
  assert.deepEqual(Object.keys(wire).sort(), ['nextSectionId', 'schemaVersion', 'sections', 'templateId', 'theme', 'title']);
  for (const s of wire.sections) assert.deepEqual(Object.keys(s).sort(), ['heading', 'id', 'type', 'visible']);
});

test('draft items must have a valid revision, code and schema before they are shown', () => {
  const good = { code: 'S1', revision: 3, draft: createStarterDraft('ST-FREE-002') };
  assert.equal(api.parseDraftItem(good).revision, 3);
  assert.equal(api.parseDraftItem({ ...good, revision: 0 }), null);
  assert.equal(api.parseDraftItem({ ...good, draft: { ...good.draft, schemaVersion: 2 } }), null);
  assert.equal(api.parseDraftItem({ ...good, code: undefined }), null);
  assert.equal(api.parseDraftItem(null), null);
});

test('gallery keeps only free starter entries and filters by name or category label', () => {
  const rows = [
    { template_id: 'ST-FREE-001', name: 'Creator Portfolio', category: 'CREATOR', layout: ['hero'], price_paise: 0 },
    { template_id: 'ST-FREE-002', name: 'Local Shop', category: 'RETAIL', layout: ['hero'], price_paise: 0 },
    { template_id: 'ST-PAID-009', name: 'Paid', category: 'RETAIL', layout: ['hero'], price_paise: 100 },
  ];
  const entries = api.galleryEntries(rows);
  assert.deepEqual(entries.map((e) => e.id), ['ST-FREE-001', 'ST-FREE-002']);
  assert.deepEqual(filterGallery(entries, { query: 'shop' }).map((e) => e.id), ['ST-FREE-002']);
  assert.deepEqual(filterGallery(entries, { query: 'creator' }).map((e) => e.id), ['ST-FREE-001']);
  assert.deepEqual(filterGallery(entries, { category: 'RETAIL', labels: CATEGORY_LABELS }).map((e) => e.id), ['ST-FREE-002']);
});

test('error wording is plain and never shows internal detail', () => {
  assert.match(api.messageFor({ offlineBeforeSend: true }), /offline, so nothing was sent/);
  assert.match(api.messageFor({ timedOut: true }), /too long/);
  assert.match(api.messageFor({ sent: true, requestAttempted: true }), /cannot confirm/);
  assert.match(api.messageFor({ status: 401 }), /Sign in again/);
  assert.match(api.messageFor({ status: 403, code: 'NOT_ALLOWED' }), /cannot change website drafts/);
  assert.match(api.messageFor({ status: 409, code: 'DRAFT_CONFLICT' }), /changed somewhere else/);
  assert.match(api.messageFor({ status: 400, code: 'INVALID_DRAFT' }), /80 characters/);
  assert.match(api.messageFor({ status: 409, code: 'LIMIT' }), /5 site drafts/);
  assert.match(api.messageFor({ status: 500 }), /isn't responding/);
  assert.equal(api.messageFor({ status: 418 }), "That didn't work. Please try again.");
  for (const e of [{ status: 409, code: 'DRAFT_CONFLICT' }, { status: 500, message: 'SELECT * FROM howdi_org' }]) {
    assert.doesNotMatch(api.messageFor(e), /howdi_org|SELECT|stack|[0-9]{3,}/);
  }
});

test('the editor and backend share the 80-character text limit', () => {
  const draft = createStarterDraft('ST-FREE-001', { title: 'x' });
  assert.equal(applyStudioAction(draft, { type: 'SET_TITLE', value: 'a'.repeat(80) }).title.length, 80);
  assert.throws(() => applyStudioAction(draft, { type: 'SET_TITLE', value: 'a'.repeat(81) }), { code: 'INVALID_TEXT' });
  assert.throws(() => applyStudioAction(draft, { type: 'SET_SECTION_HEADING', sectionId: draft.sections[0].id, value: 'b'.repeat(81) }), { code: 'INVALID_TEXT' });
});

test('transport: every call sends the organisation header and no client user id', async () => {
  const calls = [];
  const fake = async (path, opts = {}) => { calls.push({ path, opts }); return { space: 'S-A', item: { code: 'S7', revision: 2, draft: {} } }; };
  await api.apiCreateDraft(fake, 'S-A', { templateId: 'ST-FREE-003', requestKey: 'studio-abc-12345678' });
  await api.apiSaveDraft(fake, 'S-A', { code: 'S7', expectedRevision: 1, draft: createStarterDraft('ST-FREE-003') });
  await api.apiRestore(fake, 'S-A', { code: 'S7', number: 2, expectedRevision: 2 });
  await api.apiCheckpoint(fake, 'S-A', { code: 'S7' });
  assert.equal(calls[0].path, '/api/v8/org/web/studio/drafts');
  assert.deepEqual(calls[0].opts.body, { templateId: 'ST-FREE-003', requestKey: 'studio-abc-12345678' });
  assert.equal(calls[1].path, '/api/v8/org/web/studio/drafts/save');
  assert.equal(calls[1].opts.body.expectedRevision, 1);
  assert.equal(calls[2].path, '/api/v8/org/web/studio/versions/restore');
  assert.deepEqual(calls[2].opts.body, { code: 'S7', number: 2, expectedRevision: 2 });
  assert.deepEqual(calls[3].opts.body, { code: 'S7' });
  for (const c of calls) {
    assert.equal(c.opts.headers['X-HOWDI-Space'], 'S-A');
    assert.doesNotMatch(JSON.stringify(c.opts.body || {}), /userId|user_id|ownerId/);
  }
});

test('no browser storage is used by the Studio adapter or screens (drafts exist only in memory and on the server)', async () => {
  const { readFileSync } = await import('node:fs');
  for (const f of ['./siteStudioApi.mjs', './SiteStudio.jsx']) {
    const src = readFileSync(new URL(f, import.meta.url), 'utf8');
    assert.equal(/localStorage|sessionStorage|indexedDB|document\.cookie/.test(src), false, f);
  }
});

test('hub helpers: categories with counts, lookup, preview sections and draft capacity', () => {
  const entries = [
    { id: 'ST-FREE-002', name: 'Local Shop', category: 'RETAIL', layout: ['hero', 'productGrid'] },
    { id: 'ST-FREE-001', name: 'Creator Portfolio', category: 'CREATOR', layout: ['hero', 'gallery', 'footer'] },
    { id: 'ST-FREE-003', name: 'Handmade Boutique', category: 'RETAIL', layout: ['hero'] },
  ];
  assert.deepEqual(api.categoriesFromEntries(entries), [{ id: 'CREATOR', count: 1 }, { id: 'RETAIL', count: 2 }]);
  assert.equal(api.findEntry(entries, 'ST-FREE-003').name, 'Handmade Boutique');
  assert.equal(api.findEntry(entries, 'ST-FREE-099'), null);
  assert.deepEqual(api.previewSections(entries[1]).map((s) => [s.type, s.heading]), [['hero', 'Welcome'], ['gallery', 'Gallery'], ['footer', 'More information']]);
  assert.deepEqual(api.previewSections(null), []);
  assert.deepEqual(api.draftCapacity(4), { used: 4, limit: 5, full: false, left: 1 });
  assert.equal(api.draftCapacity(5).full, true);
  assert.equal(api.draftCapacity(-3).used, 0);
});

test('checkpoint note follows the backend rule: optional, trimmed, up to 120 characters, no < or >', () => {
  assert.deepEqual(api.checkpointNote(''), { note: undefined });
  assert.deepEqual(api.checkpointNote('   '), { note: undefined });
  assert.deepEqual(api.checkpointNote(undefined), { note: undefined });
  assert.deepEqual(api.checkpointNote('  New opening hours  '), { note: 'New opening hours' });
  assert.deepEqual(api.checkpointNote('x'.repeat(120)), { note: 'x'.repeat(120) });
  assert.match(api.checkpointNote('x'.repeat(121)).error, /120 characters/);
  assert.match(api.checkpointNote('before <b>sale</b>').error, /without < or >/);
  assert.equal(api.checkpointNote('x'.repeat(121)).note, undefined, 'an over-long note is refused, never cut');
});

test('apiCheckpoint sends the note only when there is one', async () => {
  const calls = []; const fake = async (path, opts) => { calls.push(opts.body); return { item: { code: 'S1', number: 1 } }; };
  await api.apiCheckpoint(fake, 'S-A', { code: 'S1', note: api.checkpointNote('  Before the sale ').note });
  await api.apiCheckpoint(fake, 'S-A', { code: 'S1', note: api.checkpointNote('').note });
  assert.deepEqual(calls, [{ code: 'S1', note: 'Before the sale' }, { code: 'S1' }]);
});

const LABELS = { 'zen-blue-light': 'Light (Zen blue)', 'zen-blue-dark': 'Dark (Zen blue)' };
test('catalogue looks: only tokens the app can draw are listed; others are counted, never invented', () => {
  assert.deepEqual(api.catalogueLooks({ themes: ['zen-blue-dark', 'zen-green', 'zen-blue-dark', 7, ''] }, LABELS), { looks: [{ token: 'zen-blue-dark', label: 'Dark (Zen blue)' }], unsupported: 1 });
  assert.deepEqual(api.catalogueLooks({ themes: ['constructor', 'toString'] }, LABELS), { looks: [], unsupported: 2 }, 'prototype names are not looks');
  assert.deepEqual(api.catalogueLooks(null, LABELS), { looks: [], unsupported: 0 });
  assert.deepEqual(api.catalogueLooks({ themes: 'zen-blue-light' }, LABELS), { looks: [], unsupported: 0 });
});
test('premium and publishing are available only on the exact server word', () => {
  assert.equal(api.premiumAvailable({ premium: 'available' }), true);
  for (const v of [{ premium: 'not_available' }, { premium: true }, {}, null]) assert.equal(api.premiumAvailable(v), false);
  assert.equal(api.publishingAvailable({ publishing: 'not_available' }), false);
});
test('drafts are split by the look they use; malformed rows are ignored', () => {
  const rows = [{ code: 'S1', title: 'Shop', theme: 'zen-blue-dark' }, { code: 'S2', title: '', theme: 'zen-blue-light' }, { title: 'no code', theme: 'zen-blue-dark' }, null];
  assert.deepEqual(api.draftsUsingLook(rows, 'zen-blue-dark'), [{ code: 'S1', title: 'Shop' }]);
  assert.deepEqual(api.draftsNotUsingLook(rows, 'zen-blue-dark'), [{ code: 'S2', title: 'Untitled site' }]);
  assert.deepEqual(api.draftsUsingLook(undefined, 'zen-blue-dark'), []);
});
test('a failed catalogue read is described honestly', () => {
  assert.equal(api.catalogueFailure({ status: 404 }).kind, 'unavailable');
  assert.equal(api.catalogueFailure({ status: 404, code: 'NOT_FOUND' }).kind, 'error', 'a recognised not-found is not "routes missing"');
  assert.equal(api.catalogueFailure({ status: 403, code: 'NOT_ALLOWED' }).kind, 'denied');
  assert.match(api.catalogueFailure({ status: 403, code: 'NOT_A_MEMBER' }).text, /not a member/);
  assert.equal(api.catalogueFailure({ status: 503 }).kind, 'error');
  assert.doesNotMatch(api.catalogueFailure({ status: 500, message: 'pg: relation missing' }).text, /pg:|relation/);
});

test('a draft row states its starter, its look and when it was saved; an unknown look is said, not defaulted', () => {
  assert.equal(api.draftSummaryLine({ template_id: 'retail-01', theme: 'zen-blue-dark' }, LABELS, '9 Nov, 9:51 pm'), 'Starter retail-01 · Dark (Zen blue) · last saved 9 Nov, 9:51 pm');
  assert.equal(api.draftSummaryLine({ template_id: 'retail-01', theme: 'zen-green' }, LABELS, ''), 'Starter retail-01 · look not recognised by this app · last saved recently');
  assert.match(api.draftSummaryLine({ theme: 'constructor' }, LABELS), /Starter not recorded · look not recognised/);
  assert.match(api.draftSummaryLine(null, LABELS), /look not recognised/);
});
