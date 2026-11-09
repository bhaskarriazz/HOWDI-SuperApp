import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { loadModule } from './lib/load-jsx.mjs';

import {
  CANONICAL_THEME_MAP,
  DIVERGENT_PRESENTATION_THEMES,
  resolveCanonicalId,
  isDivergentTheme
} from '../src/v8/studio/theme-mapping.js';

const renderers = await loadModule('./src/v8/studio/CanonicalStudioPreviewRenderers.jsx');
const {
  validateDraftForPreview,
  cleanText,
  resolveCanonicalRenderer,
  CANONICAL_RENDERER_COMPONENTS,
  CanonicalTeacherRenderer,
  CanonicalStayRenderer,
  CanonicalFreelancerRenderer,
  CanonicalShowroomRenderer,
  CanonicalEventsRenderer,
  CanonicalStudioRenderer
} = renderers;

const validDraft = (templateId = 'ST-FREE-006') => ({
  schemaVersion: 1,
  templateId,
  title: 'Dr. Rao Math Studio',
  theme: 'zen-blue-light',
  sections: [
    { id: 'sec-1', type: 'hero', heading: 'Welcome to Mentorship', visible: true },
    { id: 'sec-2', type: 'gallery', heading: 'Our Curriculum Modules', visible: true },
    { id: 'sec-3', type: 'text', heading: 'Our Pedagogy and Methodology', visible: true },
    { id: 'sec-4', type: 'contact', heading: 'Request Discovery Session', visible: true }
  ],
  nextSectionId: 5
});

// =============================================================================
// CROSS-VALIDATOR TEST SUITE: Exact Schema-v1 Alignment with studioAdapter
// =============================================================================

test('Q-012D — Cross-Validator: Missing nextSectionId Refused (UNSUPPORTED_FIELD)', () => {
  const d = validDraft();
  delete d.nextSectionId;
  assert.throws(() => {
    validateDraftForPreview(d);
  }, (err) => {
    return err.code === 'UNSUPPORTED_FIELD' && err.message.includes('missing draft field');
  }, 'Draft missing nextSectionId must be refused with UNSUPPORTED_FIELD');
});

test('Q-012D — Cross-Validator: Invalid or Out-of-Range nextSectionId Refused (INVALID_COUNTER)', () => {
  const invalidCounters = [0, -1, 10001, 50000, '5', 1.5, NaN, Infinity, null];

  for (const counter of invalidCounters) {
    const d = validDraft();
    d.nextSectionId = counter;
    assert.throws(() => {
      validateDraftForPreview(d);
    }, (err) => {
      return err.code === 'INVALID_COUNTER' && err.message.includes('section counter');
    }, `Counter ${counter} must be refused with INVALID_COUNTER`);
  }

  // Valid counter boundary values (1 and 10000)
  const d1 = validDraft();
  d1.nextSectionId = 1;
  assert.doesNotThrow(() => validateDraftForPreview(d1), 'nextSectionId = 1 must be accepted');

  const d10000 = validDraft();
  d10000.nextSectionId = 10000;
  assert.doesNotThrow(() => validateDraftForPreview(d10000), 'nextSectionId = 10000 must be accepted');
});

test('Q-012D — Cross-Validator: Missing Required Document Fields Refused (UNSUPPORTED_FIELD)', () => {
  const requiredKeys = ['schemaVersion', 'templateId', 'title', 'theme', 'sections', 'nextSectionId'];

  for (const key of requiredKeys) {
    const d = validDraft();
    delete d[key];
    assert.throws(() => {
      validateDraftForPreview(d);
    }, (err) => {
      return err.code === 'UNSUPPORTED_FIELD' && err.message.includes('missing draft field');
    }, `Draft missing required field '${key}' must be refused with UNSUPPORTED_FIELD`);
  }
});

test('Q-012D — Cross-Validator: Valid Schema-v1 Drafts Accepted', () => {
  const canonicalIds = ['ST-FREE-006', 'ST-FREE-010', 'ST-FREE-012', 'ST-FREE-013', 'ST-FREE-014'];

  for (const id of canonicalIds) {
    const d = validDraft(id);
    assert.doesNotThrow(() => {
      validateDraftForPreview(d);
    }, `Valid Schema-v1 draft for ${id} must pass validation`);
  }
});

test('Q-012D — Cross-Validator: Unknown Fields and Malformed Section Objects Refused', () => {
  // Extra field on draft
  const extraDraft = validDraft();
  extraDraft.extraDocField = 'unsupported';
  assert.throws(() => validateDraftForPreview(extraDraft), (e) => e.code === 'UNSUPPORTED_FIELD');

  // Extra field on section
  const extraSec = validDraft();
  extraSec.sections[0].extraStyle = 'unsupported';
  assert.throws(() => validateDraftForPreview(extraSec), (e) => e.code === 'UNSUPPORTED_FIELD');

  // Missing field on section (e.g. missing heading)
  const missingHeading = validDraft();
  delete missingHeading.sections[0].heading;
  assert.throws(() => validateDraftForPreview(missingHeading), (e) => e.code === 'UNSUPPORTED_FIELD');

  // Malformed section (null or array)
  const nullSec = validDraft();
  nullSec.sections[0] = null;
  assert.throws(() => validateDraftForPreview(nullSec), (e) => e.code === 'INVALID_SECTION');

  // Invalid section ID format (must match /^sec-[0-9]{1,4}$/)
  const badId = validDraft();
  badId.sections[0].id = 'section-1';
  assert.throws(() => validateDraftForPreview(badId), (e) => e.code === 'INVALID_SECTION');

  // Duplicate section ID
  const dupId = validDraft();
  dupId.sections[1].id = dupId.sections[0].id;
  assert.throws(() => validateDraftForPreview(dupId), (e) => e.code === 'INVALID_SECTION');

  // Unknown section type
  const badType = validDraft();
  badType.sections[0].type = 'unapprovedType';
  assert.throws(() => validateDraftForPreview(badType), (e) => e.code === 'INVALID_SECTION');

  // Visibility not boolean
  const badVis = validDraft();
  badVis.sections[0].visible = 'true';
  assert.throws(() => validateDraftForPreview(badVis), (e) => e.code === 'INVALID_SECTION');
});

test('Q-012D — 80-character Accepted, 81-character Refused', () => {
  const text80 = 'A'.repeat(80);
  assert.equal(cleanText(text80, 80), text80, '80 characters must be accepted cleanly');

  const text81 = 'A'.repeat(81);
  assert.throws(() => {
    cleanText(text81, 80);
  }, (err) => {
    return err.code === 'INVALID_TEXT' && err.message.includes('1 to 80 characters');
  }, '81 characters must be refused');
});

test('Q-012D — Control Characters and Reserved Characters Refused', () => {
  const invalidInputs = [
    'Hello\u0000World',
    'Heading with <script>',
    'Heading with > angle',
    'Tab \t and \n newline'
  ];

  for (const input of invalidInputs) {
    assert.throws(() => {
      cleanText(input, 80);
    }, (err) => {
      return err.code === 'INVALID_TEXT' && err.message.includes('reserved characters');
    }, `Input containing reserved characters must be refused: ${JSON.stringify(input)}`);
  }
});

test('Q-012D — Unknown Template ID and Unknown Theme Refused', () => {
  // Unknown template ID
  const badTmpl = validDraft('ST-FREE-006');
  badTmpl.templateId = 'ST-FREE-999';
  assert.throws(() => validateDraftForPreview(badTmpl), (e) => e.code === 'UNKNOWN_TEMPLATE');

  // Unknown theme
  const badTh = validDraft();
  badTh.theme = 'unapproved-look';
  assert.throws(() => validateDraftForPreview(badTh), (e) => e.code === 'INVALID_THEME');
});

test('Q-012D — Mapping Safety: Component Resolution', () => {
  const canonicalIds = ['ST-FREE-006', 'ST-FREE-010', 'ST-FREE-012', 'ST-FREE-013', 'ST-FREE-014'];

  for (const id of canonicalIds) {
    const Component = resolveCanonicalRenderer(id);
    assert.ok(Component, `Canonical template ${id} must resolve to an actual component`);
    assert.equal(typeof Component, 'function');
    assert.equal(CANONICAL_RENDERER_COMPONENTS[id], Component);
  }

  const nonCanonical = ['tmpl-advisory', 'tmpl-fitness', 'tmpl-kisan', 'tmpl-salon', 'tmpl-mobility', 'UNKNOWN'];
  for (const nonId of nonCanonical) {
    assert.equal(resolveCanonicalRenderer(nonId), null);
  }
});

test('Q-012D — Divergent Presentation Themes Decoupling & Isolation', () => {
  const divergentKeys = ['tmpl-advisory', 'tmpl-fitness', 'tmpl-kisan', 'tmpl-salon', 'tmpl-mobility'];
  for (const key of divergentKeys) {
    assert.ok(isDivergentTheme(key), `${key} must be registered as divergent`);
    assert.ok(DIVERGENT_PRESENTATION_THEMES[key], `${key} must be preserved in DIVERGENT_PRESENTATION_THEMES`);
    assert.equal(resolveCanonicalId(key), null, `${key} must not resolve to any canonical ID`);
  }

  assert.equal(CANONICAL_THEME_MAP['ST-FREE-006'], 'tmpl-teacher');
  assert.equal(CANONICAL_THEME_MAP['ST-FREE-010'], 'tmpl-stay');
  assert.equal(CANONICAL_THEME_MAP['ST-FREE-012'], 'tmpl-freelancer');
  assert.equal(CANONICAL_THEME_MAP['ST-FREE-013'], 'tmpl-showroom');
  assert.equal(CANONICAL_THEME_MAP['ST-FREE-014'], 'tmpl-events');
});

test('Q-012D — ST-FREE-006 Independent Teacher Renderer (Schema v1)', () => {
  const draft = validDraft('ST-FREE-006');
  const html = renderToStaticMarkup(React.createElement(CanonicalTeacherRenderer, { draft }));

  assert.ok(html.includes('Dr. Rao Math Studio'), 'Must render draft title');
  assert.ok(html.includes('Welcome to Mentorship'), 'Must render custom hero heading');
  assert.ok(html.includes('Our Curriculum Modules'), 'Must render custom gallery heading');
  assert.ok(html.includes('Our Pedagogy and Methodology'), 'Must render custom text heading');
  assert.ok(html.includes('Request Discovery Session'), 'Must render custom contact heading');
  assert.ok(html.includes('disabled=""'), 'Action buttons must be disabled');
  assert.ok(html.includes('Not available yet. Nothing is sent.'), 'Must render disabled notice');
  assert.ok(html.includes('data-theme="zen-blue-light"'), 'Must set Zen theme attribute');
});

test('Q-012D — Section Reordering Fidelity (Schema v1)', () => {
  const reorderedDraft = {
    schemaVersion: 1,
    templateId: 'ST-FREE-006',
    title: 'Reordered Educator',
    theme: 'zen-blue-dark',
    sections: [
      { id: 'sec-3', type: 'text', heading: 'First Philosophy', visible: true },
      { id: 'sec-1', type: 'hero', heading: 'Second Hero', visible: true },
      { id: 'sec-2', type: 'gallery', heading: 'Third Gallery', visible: true }
    ],
    nextSectionId: 4
  };

  const html = renderToStaticMarkup(React.createElement(CanonicalStudioRenderer, { draft: reorderedDraft }));
  const posText = html.indexOf('First Philosophy');
  const posHero = html.indexOf('Second Hero');
  const posGallery = html.indexOf('Third Gallery');

  assert.ok(posText > -1 && posHero > -1 && posGallery > -1, 'All sections rendered');
  assert.ok(posText < posHero, 'Text section must precede hero section according to draft order');
  assert.ok(posHero < posGallery, 'Hero section must precede gallery section according to draft order');
  assert.ok(html.includes('data-theme="zen-blue-dark"'), 'Theme zen-blue-dark respected');
});

test('Q-012D — Section Visibility Suppression (visible: false)', () => {
  const hiddenDraft = {
    schemaVersion: 1,
    templateId: 'ST-FREE-010',
    title: 'Araku Eco Stay',
    theme: 'zen-blue-light',
    sections: [
      { id: 'sec-1', type: 'hero', heading: 'Mountain Retreat', visible: true },
      { id: 'sec-2', type: 'gallery', heading: 'Cottages', visible: true },
      { id: 'sec-3', type: 'faq', heading: 'Hidden FAQ Section', visible: false },
      { id: 'sec-4', type: 'contact', heading: 'Inquire', visible: true }
    ],
    nextSectionId: 5
  };

  const html = renderToStaticMarkup(React.createElement(CanonicalStayRenderer, { draft: hiddenDraft }));

  assert.ok(html.includes('Mountain Retreat'), 'Hero must be visible');
  assert.ok(html.includes('Cottages'), 'Gallery must be visible');
  assert.ok(!html.includes('Hidden FAQ Section'), 'Hidden FAQ must NOT be rendered in HTML');
  assert.ok(html.includes('Inquire'), 'Contact must be visible');
});

test('Q-012D — ST-FREE-012 Freelancer Profile Renderer', () => {
  const draft = {
    schemaVersion: 1,
    templateId: 'ST-FREE-012',
    title: 'Priya Sharma Design',
    theme: 'zen-blue-light',
    sections: [
      { id: 'sec-1', type: 'hero', heading: 'Design Architect', visible: true },
      { id: 'sec-2', type: 'gallery', heading: 'Case Studies', visible: true },
      { id: 'sec-3', type: 'faq', heading: 'Working Process', visible: true },
      { id: 'sec-4', type: 'contact', heading: 'Scope Project', visible: true }
    ],
    nextSectionId: 5
  };

  const html = renderToStaticMarkup(React.createElement(CanonicalFreelancerRenderer, { draft }));
  assert.ok(html.includes('Priya Sharma Design'), 'Title present');
  assert.ok(html.includes('Design Architect'), 'Heading present');
  assert.ok(html.includes('Case Studies'), 'Gallery heading present');
  assert.ok(html.includes('Working Process'), 'FAQ heading present');
  assert.ok(html.includes('Scope Project'), 'Contact heading present');
  assert.ok(html.includes('Not available yet. Nothing is sent.'), 'Disabled notice present');
});

test('Q-012D — Founder Approved Canonical Copy Restorations (Rows 1–7)', () => {
  // Row 1: Teacher Philosophy statement
  const teacherDraft = validDraft('ST-FREE-006');
  const teacherHtml = renderToStaticMarkup(React.createElement(CanonicalTeacherRenderer, { draft: teacherDraft }));
  assert.ok(
    teacherHtml.includes('Student-centric guidance emphasizing first principles, rigorous inquiry, and continuous self-paced improvement.'),
    'Row 1: Teacher philosophy canonical wording restored'
  );

  // Row 2: Stay & Travel Amenity labels
  const stayDraft = {
    schemaVersion: 1,
    templateId: 'ST-FREE-010',
    title: 'Araku Eco Stay',
    theme: 'zen-blue-light',
    sections: [
      { id: 'sec-1', type: 'hero', heading: 'Mountain Retreat', visible: true },
      { id: 'sec-2', type: 'gallery', heading: 'Cottages', visible: true },
      { id: 'sec-3', type: 'faq', heading: 'Guest Information', visible: true },
      { id: 'sec-4', type: 'contact', heading: 'Reserve', visible: true }
    ],
    nextSectionId: 5
  };
  const stayHtml = renderToStaticMarkup(React.createElement(CanonicalStayRenderer, { draft: stayDraft }));
  assert.ok(stayHtml.includes('Quiet Surroundings'), 'Row 2: Quiet Surroundings amenity restored');
  assert.ok(stayHtml.includes('Scenic Views'), 'Row 2: Scenic Views amenity restored');
  assert.ok(stayHtml.includes('Home-Style Dining'), 'Row 2: Home-Style Dining amenity restored');

  // Rows 3, 4, 5, 6: Freelancer Case Studies and FAQ
  const freeDraft = {
    schemaVersion: 1,
    templateId: 'ST-FREE-012',
    title: 'Priya Sharma Design',
    theme: 'zen-blue-light',
    sections: [
      { id: 'sec-1', type: 'hero', heading: 'Design Architect', visible: true },
      { id: 'sec-2', type: 'gallery', heading: 'Case Studies', visible: true },
      { id: 'sec-3', type: 'faq', heading: 'Working Process', visible: true },
      { id: 'sec-4', type: 'contact', heading: 'Scope Project', visible: true }
    ],
    nextSectionId: 5
  };
  const freeHtml = renderToStaticMarkup(React.createElement(CanonicalFreelancerRenderer, { draft: freeDraft }));
  assert.ok(freeHtml.includes('Enterprise Workflow Redesign'), 'Row 3: Case study 02 title restored');
  assert.ok(freeHtml.includes('Usability Audit'), 'Row 4: Case study 03 title restored');
  assert.ok(freeHtml.includes('Accessibility conformance and heuristic analysis.'), 'Row 4: Case study 03 description restored');
  assert.ok(freeHtml.includes('Sprint-based engagements and advisory retainers.'), 'Row 5: Engagement models answer restored');
  assert.ok(freeHtml.includes('Complete IP assignment upon project completion.'), 'Row 6: IP transfer answer restored');

  // Row 7: Event Showcase Manifesto
  const eventDraft = {
    schemaVersion: 1,
    templateId: 'ST-FREE-014',
    title: 'Deccan Craft Summit 2026',
    theme: 'zen-blue-light',
    sections: [
      { id: 'sec-1', type: 'hero', heading: 'Annual Gathering', visible: true },
      { id: 'sec-2', type: 'text', heading: 'Summit Manifesto', visible: true },
      { id: 'sec-3', type: 'gallery', heading: 'Featured Speakers', visible: true },
      { id: 'sec-4', type: 'faq', heading: 'Transit & Details', visible: true }
    ],
    nextSectionId: 5
  };
  const eventHtml = renderToStaticMarkup(React.createElement(CanonicalEventsRenderer, { draft: eventDraft }));
  assert.ok(
    eventHtml.includes('Bringing together local builders, craftspeople, and educators for three days of open exchanges, skill-sharing, and collaboration.'),
    'Row 7: Event manifesto canonical wording restored'
  );
});

test('Q-012D — ST-FREE-013 Showroom Renderer with Product Grid', () => {
  const draft = {
    schemaVersion: 1,
    templateId: 'ST-FREE-013',
    title: 'Heritage Teak Showroom',
    theme: 'zen-blue-light',
    sections: [
      { id: 'sec-1', type: 'hero', heading: 'Flagship Studio', visible: true },
      { id: 'sec-2', type: 'gallery', heading: 'Interior Suites', visible: true },
      { id: 'sec-3', type: 'productGrid', heading: 'Featured Furniture', visible: true },
      { id: 'sec-4', type: 'contact', heading: 'Viewing Visit', visible: true }
    ],
    nextSectionId: 5
  };

  const html = renderToStaticMarkup(React.createElement(CanonicalShowroomRenderer, { draft }));
  assert.ok(html.includes('Heritage Teak Showroom'), 'Title present');
  assert.ok(html.includes('Featured Furniture'), 'ProductGrid heading present');
  assert.ok(html.includes('Demonstration Piece'), 'Demonstration product tag present');
  assert.ok(html.includes('Viewing Visit'), 'Contact heading present');
});

test('Q-012D — ST-FREE-014 Event Showcase Renderer', () => {
  const draft = {
    schemaVersion: 1,
    templateId: 'ST-FREE-014',
    title: 'Open Source Summit 2026',
    theme: 'zen-blue-light',
    sections: [
      { id: 'sec-1', type: 'hero', heading: 'Welcome Builders', visible: true },
      { id: 'sec-2', type: 'text', heading: 'Summit Overview', visible: true },
      { id: 'sec-3', type: 'gallery', heading: 'Featured Mentors', visible: true },
      { id: 'sec-4', type: 'faq', heading: 'Event FAQs', visible: true }
    ],
    nextSectionId: 5
  };

  const html = renderToStaticMarkup(React.createElement(CanonicalEventsRenderer, { draft }));
  assert.ok(html.includes('Open Source Summit 2026'), 'Title present');
  assert.ok(html.includes('Welcome Builders'), 'Hero heading present');
  assert.ok(html.includes('Summit Overview'), 'Text heading present');
  assert.ok(html.includes('Featured Mentors'), 'Gallery heading present');
  assert.ok(html.includes('Event FAQs'), 'FAQ heading present');
  assert.ok(!html.includes('contact'), 'Event showcase has no contact section');
});

test('Q-012D — Non-Execution & Zero Network Calls Invariant', () => {
  let fetchCalled = false;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => {
    fetchCalled = true;
    return Promise.reject(new Error('Network access forbidden in preview renderers'));
  };

  try {
    const templates = ['ST-FREE-006', 'ST-FREE-010', 'ST-FREE-012', 'ST-FREE-013', 'ST-FREE-014'];
    for (const tId of templates) {
      const draft = {
        schemaVersion: 1,
        templateId: tId,
        title: 'Network Test',
        theme: 'zen-blue-light',
        sections: [
          { id: 'sec-1', type: 'hero', heading: 'Hero', visible: true },
          { id: 'sec-2', type: 'gallery', heading: 'Gallery', visible: true }
        ],
        nextSectionId: 3
      };
      renderToStaticMarkup(React.createElement(CanonicalStudioRenderer, { draft }));
    }
    assert.equal(fetchCalled, false, 'Rendering preview renderers must trigger zero network calls');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
