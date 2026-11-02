'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { validateStudioDraft, GET, POST } = require('../org/org-website.cjs');

const valid = () => ({ schemaVersion: 1, templateId: 'ST-FREE-001', title: 'Creator Portfolio', theme: 'zen-blue-light',
  sections: [{ id: 'sec-1', type: 'hero', heading: 'Welcome', visible: true }], nextSectionId: 2 });

test('accepts the versioned structured draft contract and returns only approved fields', () => {
  assert.deepEqual(validateStudioDraft(valid()), valid());
});

test('existing Organisation website dispatcher exposes only the intended Studio draft operations', () => {
  assert.equal(GET['studio/catalogue'], 'studioCatalogue');
  assert.equal(GET['studio/drafts'], 'listStudioDrafts');
  assert.equal(GET['studio/draft'], 'getStudioDraft');
  assert.equal(GET['studio/versions'], 'listStudioVersions');
  assert.equal(POST['studio/drafts'], 'createStudioDraft');
  assert.equal(POST['studio/drafts/save'], 'saveStudioDraft');
  assert.equal(POST['studio/versions'], 'saveStudioVersion');
  assert.equal(POST['studio/versions/restore'], 'restoreStudioVersion');
  assert.equal(POST.publish, undefined);
});

test('rejects non-catalog, inactive-shape and cross-template identifiers', () => {
  assert.throws(() => validateStudioDraft({ ...valid(), templateId: 'ST-FREE-016' }), { code: 'INVALID_TEMPLATE' });
  assert.throws(() => validateStudioDraft(valid(), 'ST-FREE-002'), { code: 'INVALID_TEMPLATE' });
});

test('rejects executable markup and extra document or section fields', () => {
  assert.throws(() => validateStudioDraft({ ...valid(), title: '<script>x</script>' }), { code: 'INVALID_DRAFT' });
  assert.throws(() => validateStudioDraft({ ...valid(), ownerId: 'forged' }), { code: 'INVALID_DRAFT' });
  assert.throws(() => validateStudioDraft({ ...valid(), sections: [{ ...valid().sections[0], html: '<b>' }] }), { code: 'INVALID_DRAFT' });
});

test('rejects duplicate IDs, unknown section types, invalid visibility and oversized section arrays', () => {
  const section = valid().sections[0];
  assert.throws(() => validateStudioDraft({ ...valid(), sections: [section, section] }), { code: 'INVALID_DRAFT' });
  assert.throws(() => validateStudioDraft({ ...valid(), sections: [{ ...section, type: 'script' }] }), { code: 'INVALID_DRAFT' });
  assert.throws(() => validateStudioDraft({ ...valid(), sections: [{ ...section, visible: 'true' }] }), { code: 'INVALID_DRAFT' });
  assert.throws(() => validateStudioDraft({ ...valid(), sections: Array.from({ length: 25 }, (_, i) => ({ ...section, id: `sec-${i + 1}` })) }), { code: 'INVALID_DRAFT' });
});

test('keeps only approved Zen V2 theme tokens and bounded identifiers', () => {
  assert.throws(() => validateStudioDraft({ ...valid(), theme: 'url(javascript:alert(1))' }), { code: 'INVALID_THEME' });
  assert.throws(() => validateStudioDraft({ ...valid(), nextSectionId: 10001 }), { code: 'INVALID_DRAFT' });
  assert.throws(() => validateStudioDraft({ ...valid(), nextSectionId: 1 }), { code: 'INVALID_DRAFT' });
  assert.equal(validateStudioDraft({ ...valid(), sections: [{ ...valid().sections[0], id: 'sec-7' }], nextSectionId: 8 }).nextSectionId, 8);
});
