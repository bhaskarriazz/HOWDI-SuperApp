/**
 * HOWDI Q-012D — Isolated Differential Contract Test
 * 
 * Directly executes both Claude Code's standalone Studio validator (`validateDraft` from `studioAdapter.mjs`)
 * and Gemini's preview validator (`validateDraftForPreview` from `CanonicalStudioPreviewRenderers.jsx`)
 * against identical schema-v1 draft objects without modifying either validator or canonical model files.
 * 
 * Verifies:
 * 1. Matching Accept / Reject outcomes for valid and invalid inputs.
 * 2. Exact error code alignment and transparent recording of terminology differences.
 * 3. Rigorous coverage: missing keys, counters, unknown fields, duplicate IDs, text boundaries, themes, templates.
 * 4. Zero artificial weakening of either validator.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { loadModule } from './lib/load-jsx.mjs';
import { validateDraft, StudioAdapterError } from '../src/v8/zen/site-studio/studioAdapter.mjs';

const renderers = await loadModule('./src/v8/studio/CanonicalStudioPreviewRenderers.jsx');
const { validateDraftForPreview } = renderers;

const clone = (obj) => JSON.parse(JSON.stringify(obj));

const createBaselineDraft = (templateId = 'ST-FREE-006') => ({
  schemaVersion: 1,
  templateId,
  title: 'Valid Studio Draft Title',
  theme: 'zen-blue-light',
  sections: [
    { id: 'sec-1', type: 'hero', heading: 'Hero Section Heading', visible: true },
    { id: 'sec-2', type: 'text', heading: 'Text Section Heading', visible: true },
    { id: 'sec-3', type: 'gallery', heading: 'Gallery Section Heading', visible: true }
  ],
  nextSectionId: 4
});

/**
 * Runner helper that executes both validators on a test draft.
 * Returns comparative outcome record.
 */
function compareValidators(draft) {
  let claudeResult = { status: 'ACCEPTED', error: null, code: null };
  let geminiResult = { status: 'ACCEPTED', error: null, code: null };

  try {
    validateDraft(draft);
  } catch (err) {
    claudeResult = {
      status: 'REJECTED',
      error: err.message,
      code: err.code || (err instanceof StudioAdapterError ? err.code : 'UNKNOWN')
    };
  }

  try {
    validateDraftForPreview(draft);
  } catch (err) {
    geminiResult = {
      status: 'REJECTED',
      error: err.message,
      code: err.code || 'UNKNOWN'
    };
  }

  return { claude: claudeResult, gemini: geminiResult };
}

// =============================================================================
// Test Suite 1: Valid Schema-v1 Drafts (The Five Canonical Templates)
// =============================================================================

test('Differential 1: Both validators accept valid drafts for all 5 canonical templates', () => {
  const templates = ['ST-FREE-006', 'ST-FREE-010', 'ST-FREE-012', 'ST-FREE-013', 'ST-FREE-014'];

  for (const tid of templates) {
    const draft = createBaselineDraft(tid);
    const comparison = compareValidators(draft);

    assert.equal(comparison.claude.status, 'ACCEPTED', `Claude validator must accept valid ${tid}`);
    assert.equal(comparison.gemini.status, 'ACCEPTED', `Gemini validator must accept valid ${tid}`);
  }
});

// =============================================================================
// Test Suite 2: Missing Keys (Refusal & Code Parity)
// =============================================================================

test('Differential 2: Missing document-level keys trigger matching refusal', () => {
  const requiredKeys = ['schemaVersion', 'templateId', 'title', 'theme', 'sections', 'nextSectionId'];

  for (const key of requiredKeys) {
    const draft = createBaselineDraft();
    delete draft[key];

    const comparison = compareValidators(draft);

    assert.equal(comparison.claude.status, 'REJECTED', `Claude must reject missing ${key}`);
    assert.equal(comparison.gemini.status, 'REJECTED', `Gemini must reject missing ${key}`);
    assert.equal(comparison.claude.code, 'UNSUPPORTED_FIELD', `Claude error code for missing ${key}`);
    assert.equal(comparison.gemini.code, 'UNSUPPORTED_FIELD', `Gemini error code for missing ${key}`);
    assert.equal(comparison.claude.code, comparison.gemini.code, `Error codes must match exactly for missing ${key}`);
  }
});

test('Differential 3: Missing section-level keys trigger matching refusal', () => {
  const sectionKeys = ['id', 'type', 'heading', 'visible'];

  for (const key of sectionKeys) {
    const draft = createBaselineDraft();
    delete draft.sections[0][key];

    const comparison = compareValidators(draft);

    assert.equal(comparison.claude.status, 'REJECTED', `Claude must reject missing section.${key}`);
    assert.equal(comparison.gemini.status, 'REJECTED', `Gemini must reject missing section.${key}`);
    assert.equal(comparison.claude.code, 'UNSUPPORTED_FIELD', `Claude error code for missing section.${key}`);
    assert.equal(comparison.gemini.code, 'UNSUPPORTED_FIELD', `Gemini error code for missing section.${key}`);
    assert.equal(comparison.claude.code, comparison.gemini.code, `Error codes must match exactly for missing section.${key}`);
  }
});

// =============================================================================
// Test Suite 3: Counter Boundary (nextSectionId 1..10000)
// =============================================================================

test('Differential 4: Out-of-range, non-integer, and invalid nextSectionId trigger INVALID_COUNTER', () => {
  const badCounters = [
    0,
    -1,
    10001,
    2.5,
    NaN,
    Infinity,
    '4',
    null
  ];

  for (const bad of badCounters) {
    const draft = createBaselineDraft();
    draft.nextSectionId = bad;

    const comparison = compareValidators(draft);

    assert.equal(comparison.claude.status, 'REJECTED', `Claude must reject bad counter: ${bad}`);
    assert.equal(comparison.gemini.status, 'REJECTED', `Gemini must reject bad counter: ${bad}`);
    assert.equal(comparison.claude.code, 'INVALID_COUNTER', `Claude code for counter: ${bad}`);
    assert.equal(comparison.gemini.code, 'INVALID_COUNTER', `Gemini code for counter: ${bad}`);
    assert.equal(comparison.claude.code, comparison.gemini.code, `Error codes must match for counter: ${bad}`);
  }
});

// =============================================================================
// Test Suite 4: Unknown and Disallowed Fields (Fail-Closed)
// =============================================================================

test('Differential 5: Unsupported document and section fields trigger UNSUPPORTED_FIELD', () => {
  // Extra top-level field
  const extraDraft = createBaselineDraft();
  extraDraft.unexpectedProp = 'unauthorized';
  const cmpTop = compareValidators(extraDraft);
  assert.equal(cmpTop.claude.status, 'REJECTED');
  assert.equal(cmpTop.gemini.status, 'REJECTED');
  assert.equal(cmpTop.claude.code, 'UNSUPPORTED_FIELD');
  assert.equal(cmpTop.gemini.code, 'UNSUPPORTED_FIELD');

  // Extra section field
  const extraSecDraft = createBaselineDraft();
  extraSecDraft.sections[0].maliciousField = true;
  const cmpSec = compareValidators(extraSecDraft);
  assert.equal(cmpSec.claude.status, 'REJECTED');
  assert.equal(cmpSec.gemini.status, 'REJECTED');
  assert.equal(cmpSec.claude.code, 'UNSUPPORTED_FIELD');
  assert.equal(cmpSec.gemini.code, 'UNSUPPORTED_FIELD');

  // Own __proto__ property
  const protoDraft = JSON.parse(JSON.stringify(createBaselineDraft()).replace('{', '{"__proto__":{"polluted":true},'));
  const cmpProto = compareValidators(protoDraft);
  assert.equal(cmpProto.claude.status, 'REJECTED');
  assert.equal(cmpProto.gemini.status, 'REJECTED');
  assert.equal(cmpProto.claude.code, 'UNSUPPORTED_FIELD');
  assert.equal(cmpProto.gemini.code, 'UNSUPPORTED_FIELD');

  // Symbol key
  const symDraft = createBaselineDraft();
  symDraft[Symbol('disallowed')] = 1;
  const cmpSym = compareValidators(symDraft);
  assert.equal(cmpSym.claude.status, 'REJECTED');
  assert.equal(cmpSym.gemini.status, 'REJECTED');
  assert.equal(cmpSym.claude.code, 'UNSUPPORTED_FIELD');
  assert.equal(cmpSym.gemini.code, 'UNSUPPORTED_FIELD');
});

// =============================================================================
// Test Suite 5: Duplicate and Malformed Section IDs
// =============================================================================

test('Differential 6: Duplicate and malformed section IDs trigger INVALID_SECTION', () => {
  // Duplicate section ID
  const dupDraft = createBaselineDraft();
  dupDraft.sections[1].id = dupDraft.sections[0].id;
  const cmpDup = compareValidators(dupDraft);
  assert.equal(cmpDup.claude.status, 'REJECTED');
  assert.equal(cmpDup.gemini.status, 'REJECTED');
  assert.equal(cmpDup.claude.code, 'INVALID_SECTION');
  assert.equal(cmpDup.gemini.code, 'INVALID_SECTION');

  // Non-matching pattern section ID
  const badIdDraft = createBaselineDraft();
  badIdDraft.sections[0].id = 'section-01'; // Not sec-[0-9]{1,4}
  const cmpBadId = compareValidators(badIdDraft);
  assert.equal(cmpBadId.claude.status, 'REJECTED');
  assert.equal(cmpBadId.gemini.status, 'REJECTED');
  assert.equal(cmpBadId.claude.code, 'INVALID_SECTION');
  assert.equal(cmpBadId.gemini.code, 'INVALID_SECTION');
});

// =============================================================================
// Test Suite 6: Text Validation Boundaries (Length & Reserved Characters)
// =============================================================================

test('Differential 7: Exactly 80-char headings accepted; 81-char headings trigger INVALID_TEXT', () => {
  // 80 characters accepted
  const valid80 = createBaselineDraft();
  valid80.sections[0].heading = 'H'.repeat(80);
  const cmp80 = compareValidators(valid80);
  assert.equal(cmp80.claude.status, 'ACCEPTED');
  assert.equal(cmp80.gemini.status, 'ACCEPTED');

  // 81 characters rejected
  const invalid81 = createBaselineDraft();
  invalid81.sections[0].heading = 'H'.repeat(81);
  const cmp81 = compareValidators(invalid81);
  assert.equal(cmp81.claude.status, 'REJECTED');
  assert.equal(cmp81.gemini.status, 'REJECTED');
  assert.equal(cmp81.claude.code, 'INVALID_TEXT');
  assert.equal(cmp81.gemini.code, 'INVALID_TEXT');

  // 81 characters title rejected
  const invalidTitle = createBaselineDraft();
  invalidTitle.title = 'T'.repeat(81);
  const cmpTitle = compareValidators(invalidTitle);
  assert.equal(cmpTitle.claude.status, 'REJECTED');
  assert.equal(cmpTitle.gemini.status, 'REJECTED');
  assert.equal(cmpTitle.claude.code, 'INVALID_TEXT');
  assert.equal(cmpTitle.gemini.code, 'INVALID_TEXT');
});

test('Differential 8: Control characters and HTML brackets trigger INVALID_TEXT; valid punctuation accepted', () => {
  const badTexts = ['<script>', '<img src=x onerror=alert(1)>', 'hello\u0000world', '   ', ''];

  for (const textVal of badTexts) {
    const draft = createBaselineDraft();
    draft.sections[0].heading = textVal;

    const cmp = compareValidators(draft);
    assert.equal(cmp.claude.status, 'REJECTED', `Claude rejects: ${textVal}`);
    assert.equal(cmp.gemini.status, 'REJECTED', `Gemini rejects: ${textVal}`);
    assert.equal(cmp.claude.code, 'INVALID_TEXT');
    assert.equal(cmp.gemini.code, 'INVALID_TEXT');
  }

  // Plain punctuation (quotes, ampersands, parens) without reserved angle brackets or control chars are accepted
  const validPunctuationTexts = ['Our Mentorship & Methodology', 'Dr. Rao "Math Studio"', 'Discovery (1-on-1)'];
  for (const textVal of validPunctuationTexts) {
    const draft = createBaselineDraft();
    draft.sections[0].heading = textVal;

    const cmp = compareValidators(draft);
    assert.equal(cmp.claude.status, 'ACCEPTED', `Claude accepts punctuation: ${textVal}`);
    assert.equal(cmp.gemini.status, 'ACCEPTED', `Gemini accepts punctuation: ${textVal}`);
  }
});

// =============================================================================
// Test Suite 7: Theme Validation
// =============================================================================

test('Differential 9: Valid Zen themes accepted; unapproved themes trigger INVALID_THEME', () => {
  // Valid dark theme
  const darkDraft = createBaselineDraft();
  darkDraft.theme = 'zen-blue-dark';
  const cmpDark = compareValidators(darkDraft);
  assert.equal(cmpDark.claude.status, 'ACCEPTED');
  assert.equal(cmpDark.gemini.status, 'ACCEPTED');

  // Invalid / unapproved theme
  const badThemes = ['unapproved-pink', 'zen-green', '#2563eb', 'tmpl-pottery'];
  for (const th of badThemes) {
    const draft = createBaselineDraft();
    draft.theme = th;
    const cmp = compareValidators(draft);
    assert.equal(cmp.claude.status, 'REJECTED', `Claude rejects theme: ${th}`);
    assert.equal(cmp.gemini.status, 'REJECTED', `Gemini rejects theme: ${th}`);
    assert.equal(cmp.claude.code, 'INVALID_THEME');
    assert.equal(cmp.gemini.code, 'INVALID_THEME');
  }
});

// =============================================================================
// Test Suite 8: Template ID Validation & Scoped Boundary Record
// =============================================================================

test('Differential 10: Presentation IDs, non-canonical strings, and out-of-range IDs trigger UNKNOWN_TEMPLATE', () => {
  const badIds = ['tmpl-pottery', 'tmpl-creator', 'ST-FREE-000', 'ST-FREE-999', 'st-free-006', 'invalid'];

  for (const id of badIds) {
    const draft = createBaselineDraft();
    draft.templateId = id;

    const cmp = compareValidators(draft);
    assert.equal(cmp.claude.status, 'REJECTED', `Claude rejects ID: ${id}`);
    assert.equal(cmp.gemini.status, 'REJECTED', `Gemini rejects ID: ${id}`);
    assert.equal(cmp.claude.code, 'UNKNOWN_TEMPLATE');
    assert.equal(cmp.gemini.code, 'UNKNOWN_TEMPLATE');
  }
});

test('Differential 11: Scope Boundary Record — Other 10 Canonical Templates', () => {
  // Claude Code's adapter covers all 15 canonical templates (ST-FREE-001..015).
  // Gemini's preview validator is deliberately scoped to the 5 implemented preview renderers
  // (ST-FREE-006, ST-FREE-010, ST-FREE-012, ST-FREE-013, ST-FREE-014).
  const otherTen = [
    'ST-FREE-001', 'ST-FREE-002', 'ST-FREE-003', 'ST-FREE-004', 'ST-FREE-005',
    'ST-FREE-007', 'ST-FREE-008', 'ST-FREE-009', 'ST-FREE-011', 'ST-FREE-015'
  ];

  for (const id of otherTen) {
    const draft = createBaselineDraft(id);
    const cmp = compareValidators(draft);

    assert.equal(cmp.claude.status, 'ACCEPTED', `Claude accepts canonical catalogue ID ${id}`);
    assert.equal(cmp.gemini.status, 'REJECTED', `Gemini preview validator refuses unmapped renderer ${id}`);
    assert.equal(cmp.gemini.code, 'UNKNOWN_TEMPLATE', `Gemini returns UNKNOWN_TEMPLATE for unmounted renderer ${id}`);
  }
});
