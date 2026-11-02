import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createStarterDraft } from './studio-model.mjs';
import { filterTemplates, categoryChips, editorRows, tryAction, reasonFor, addSectionOptions, draftScope, scopedState, applyToScope } from './siteStudioView.mjs';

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
  let single = tryAction(draft, { type: 'REMOVE_SECTION', sectionId: 'sec-1' }).draft;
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

test('transient editing: an empty title is refused on commit without losing the draft (the UI keeps the typed text until blur)', () => {
  const draft = createStarterDraft('ST-FREE-003');
  const r = tryAction(draft, { type: 'SET_TITLE', value: '   ' });
  assert.equal(r.ok, false);
  assert.equal(draft.title, 'Handmade Boutique');
  assert.equal(tryAction(draft, { type: 'SET_TITLE', value: 'Final name' }).draft.title, 'Final name');
});

test('refusal reasons are fixed sentences: no stack, code path or raw error text reaches the user', () => {
  const e = Object.assign(new Error('internal /home/secret detail'), { code: 'INVALID_ACTION' });
  assert.equal(reasonFor(e).includes('/home'), false);
  assert.equal(reasonFor(new Error('boom')), 'That change could not be saved.');
});

test('R1 privacy: the module never touches browser storage, so no device-wide key can carry one account draft to another', () => {
  const src = readFileSync(new URL('./siteStudioView.mjs', import.meta.url), 'utf8');
  assert.equal(/localStorage|sessionStorage|indexedDB|document\.cookie/.test(src), false);
});

test('R1 account scope: a draft is bound to one account; switching to another account shows a fresh draft, never the first', () => {
  const A = { id: 101 }, B = { id: 202 };
  const sa = draftScope(A), sb = draftScope(B);
  let state = scopedState(null, sa, () => createStarterDraft('ST-FREE-001'));
  const edit = applyToScope(state, sa, { type: 'SET_TITLE', value: 'Account A private name' });
  assert.equal(edit.ok, true);
  state = edit.state;
  const seenByB = scopedState(state, sb, () => createStarterDraft('ST-FREE-004'));
  assert.equal(seenByB.scope, sb);
  assert.equal(seenByB.draft.title, 'Service Professional');
  assert.equal(JSON.stringify(seenByB).includes('Account A private name'), false);
});

test('R1 pending-request race: an edit that belongs to a previous account is dropped after the switch', () => {
  const sa = draftScope({ id: 101 }), sb = draftScope({ id: 202 });
  const stateA = scopedState(null, sa, () => createStarterDraft('ST-FREE-001'));
  const stateB = scopedState(stateA, sb, () => createStarterDraft('ST-FREE-004'));
  const late = applyToScope(stateB, sa, { type: 'SET_TITLE', value: 'late write from A' });
  assert.equal(late.ok, false);
  assert.equal(late.state.draft.title, 'Service Professional');
  const guest = scopedState(stateB, null, () => createStarterDraft('ST-FREE-001'));
  assert.deepEqual(guest, { scope: null, draft: null });
  assert.equal(applyToScope(guest, sb, { type: 'SET_TITLE', value: 'x' }).ok, false);
});

test('account identifiers: scope keys are not built from usernames or public handles, and guests have no scope', () => {
  assert.equal(draftScope(null), null);
  assert.equal(draftScope({ public_username: 'asha' }), null);
  assert.equal(draftScope({ id: 7 }), '7');
});

test('add-section options come only from the approved section types', () => {
  const keys = addSectionOptions().map(([k]) => k);
  assert.deepEqual(keys.sort(), ['contact', 'faq', 'footer', 'gallery', 'hero', 'productGrid', 'text']);
});
