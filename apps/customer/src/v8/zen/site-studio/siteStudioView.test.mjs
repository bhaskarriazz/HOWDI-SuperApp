import test from 'node:test';
import assert from 'node:assert/strict';
import { createStarterDraft } from './studio-model.mjs';
import { filterTemplates, categoryChips, editorRows, tryAction, reasonFor, readStoredDraft, writeStoredDraft, DRAFT_KEY, addSectionOptions } from './siteStudioView.mjs';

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

test('add-section options come only from the approved section types', () => {
  const keys = addSectionOptions().map(([k]) => k);
  assert.deepEqual(keys.sort(), ['contact', 'faq', 'footer', 'gallery', 'hero', 'productGrid', 'text']);
});
