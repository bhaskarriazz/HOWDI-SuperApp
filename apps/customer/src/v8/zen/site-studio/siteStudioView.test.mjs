import test from 'node:test';
import assert from 'node:assert/strict';
import { createStarterDraft, applyStudioAction } from './studio-model.mjs';
import {
  filterTemplates, categoryChips, editorRows, tryAction, reasonFor,
  readStoredDraft, writeStoredDraft, clearStoredDraft, getDraftKey,
  resolveSiteStudioOwnerRef, DRAFT_KEY, addSectionOptions
} from './siteStudioView.mjs';
import {
  TEMPLATE_ID_MAP, REVERSE_TEMPLATE_ID_MAP, resolveStarterId, resolvePresentationId
} from './theme-adapter.mjs';

test('gallery: category chip and search narrow the 15 free templates, and an empty match is an empty list', () => {
  assert.equal(filterTemplates().length, 15);
  const farm = filterTemplates({ category: 'FARM' });
  assert.ok(farm.length >= 1 && farm.every((t) => t.category === 'FARM'));
  assert.equal(filterTemplates({ query: 'zzz-no-such-template' }).length, 0);
  assert.ok(filterTemplates({ query: '  portfolio ' }).some((t) => t.id === 'ST-FREE-001'));
  assert.equal(categoryChips()[0][0], 'ALL');
});

test('editor rows: position-aware controls never offer an invalid move, and removal is refused for the last section', () => {
  const draft = createStarterDraft('ST-FREE-001');
  const rows = editorRows(draft);
  assert.equal(rows[0].canUp, false);
  assert.equal(rows.at(-1).canDown, false);
  assert.ok(rows.slice(1, -1).every((r) => r.canUp && r.canDown));
  assert.ok(rows.every((r) => r.canRemove));
  const one = tryAction(draft, { type: 'REMOVE_SECTION', sectionId: 'sec-1' });
  assert.ok(one.ok);
  let single = one.draft;
  while (single.sections.length > 1) single = tryAction(single, { type: 'REMOVE_SECTION', sectionId: single.sections[0].id }).draft;
  assert.equal(editorRows(single)[0].canRemove, false);
});

test('tryAction returns user-readable reasons and never mutates the draft it was given', () => {
  const draft = createStarterDraft('ST-FREE-002');
  const before = JSON.stringify(draft);
  const bad = tryAction(draft, { type: 'SET_TITLE', value: '<script>' });
  assert.equal(bad.ok, false);
  assert.match(bad.message, /plain text/);
  assert.equal(JSON.stringify(draft), before);
  const good = tryAction(draft, { type: 'SET_TITLE', value: 'Khammam Fresh' });
  assert.equal(good.ok, true);
  assert.equal(good.draft.title, 'Khammam Fresh');
  assert.equal(draft.title, 'Local Shop');
});

test('transient empty text editing: typing or deleting text does not throw, while malicious scripts are refused', () => {
  const draft = createStarterDraft('ST-FREE-001');
  // Clearing title while typing
  const emptyTitle = tryAction(draft, { type: 'SET_TITLE', value: '' });
  assert.equal(emptyTitle.ok, true);
  assert.equal(emptyTitle.draft.title, '');

  // Clearing section heading while typing
  const emptyHeading = tryAction(draft, { type: 'SET_SECTION_HEADING', sectionId: 'sec-1', value: '' });
  assert.equal(emptyHeading.ok, true);
  assert.equal(emptyHeading.draft.sections[0].heading, '');

  // Typing invalid/executable content is still refused
  const malicious = tryAction(draft, { type: 'SET_TITLE', value: '<svg onload=alert(1)>' });
  assert.equal(malicious.ok, false);
  assert.match(malicious.message, /plain text/);
});

test('refusal reasons are fixed sentences: no stack, code path or raw error text reaches the user', () => {
  const e = Object.assign(new Error('internal /home/secret detail'), { code: 'INVALID_ACTION' });
  assert.equal(reasonFor(e).includes('/home'), false);
  assert.equal(reasonFor(new Error('boom')), 'That change could not be saved on this device.');
});

test('device draft store: round-trips a valid draft, discards a tampered value, tolerates blocked storage', () => {
  const memory = new Map();
  const storage = { getItem: (k) => (memory.has(k) ? memory.get(k) : null), setItem: (k, v) => memory.set(k, String(v)) };
  const draft = createStarterDraft('ST-FREE-004');
  assert.equal(writeStoredDraft(storage, draft), true);
  const validate = (v) => (v && v.templateId ? v : null);
  assert.deepEqual(readStoredDraft(storage, validate), JSON.parse(JSON.stringify(draft)));
  memory.set(DRAFT_KEY, '{not json');
  assert.equal(readStoredDraft(storage, validate), null);
  const blocked = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  assert.equal(writeStoredDraft(blocked, draft), false);
  assert.equal(readStoredDraft(blocked, validate), null);
});

test('account-scoped draft store: immutable account IDs isolate drafts even when handles match', () => {
  const memory = new Map();
  const storage = {
    getItem: (k) => (memory.has(k) ? memory.get(k) : null),
    setItem: (k, v) => memory.set(k, String(v)),
    removeItem: (k) => memory.delete(k),
  };
  const validate = (v) => (v && v.templateId ? v : null);

  const draftUserA = createStarterDraft('ST-FREE-001', { title: "User A's Portfolio" });
  const draftUserB = createStarterDraft('ST-FREE-002', { title: "User B's Shop" });
  const draftGuest = createStarterDraft('ST-FREE-003', { title: "Guest Boutique" });

  // Public handles may match across accounts; only current immutable IDs own drafts.
  const ownerA = resolveSiteStudioOwnerRef({ accountId: 'user-id-a', publicHandle: 'same-public-handle', sessionReady: true });
  const ownerB = resolveSiteStudioOwnerRef({ accountId: 'user-id-b', publicHandle: 'same-public-handle', sessionReady: true });
  const guest = resolveSiteStudioOwnerRef({ sessionReady: true, guest: true });
  assert.equal(resolveSiteStudioOwnerRef({ accountId: 'user-id-a', sessionReady: false }), null);
  assert.equal(resolveSiteStudioOwnerRef({ sessionReady: false, guest: true }), null);
  assert.notEqual(ownerA, ownerB);
  assert.equal(writeStoredDraft(storage, draftUserA, ownerA), true);
  assert.equal(writeStoredDraft(storage, draftUserB, ownerB), true);
  assert.equal(writeStoredDraft(storage, draftGuest, guest), true);

  // Read-back verification
  assert.equal(readStoredDraft(storage, validate, ownerA)?.title, "User A's Portfolio");
  assert.equal(readStoredDraft(storage, validate, ownerB)?.title, "User B's Shop");
  assert.equal(readStoredDraft(storage, validate, guest)?.title, "Guest Boutique");

  // User A cannot read User B's draft, even when the public handle is the same.
  assert.notEqual(readStoredDraft(storage, validate, ownerA)?.title, readStoredDraft(storage, validate, ownerB)?.title);

  // Clearing User A's draft leaves User B's and Guest's draft intact
  assert.equal(clearStoredDraft(storage, ownerA), true);
  assert.equal(readStoredDraft(storage, validate, ownerA), null);
  assert.equal(readStoredDraft(storage, validate, ownerB)?.title, "User B's Shop");
  assert.equal(readStoredDraft(storage, validate, guest)?.title, "Guest Boutique");
});

test('add-section options come only from the approved section types', () => {
  const keys = addSectionOptions().map(([k]) => k);
  assert.deepEqual(keys.sort(), ['contact', 'faq', 'footer', 'gallery', 'hero', 'productGrid', 'text']);
});

test('theme adapter: maintains 1-to-1 bijection between 15 starter templates and presentation templates', () => {
  const starterKeys = Object.keys(TEMPLATE_ID_MAP);
  assert.equal(starterKeys.length, 15);

  const presentationVals = Object.values(TEMPLATE_ID_MAP);
  assert.equal(new Set(presentationVals).size, 15);

  for (const starterId of starterKeys) {
    const presId = TEMPLATE_ID_MAP[starterId];
    assert.equal(REVERSE_TEMPLATE_ID_MAP[presId], starterId);
    assert.equal(resolveStarterId(presId), starterId);
    assert.equal(resolvePresentationId(starterId), presId);
  }
});
