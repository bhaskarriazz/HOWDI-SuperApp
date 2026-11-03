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

test('Q-012D — Priority 1: 80-character Accepted, 81-character Refused', () => {
  // 80 characters exact string: accepted
  const text80 = 'A'.repeat(80);
  assert.equal(cleanText(text80, 80), text80, '80 characters must be accepted cleanly');

  // 81 characters exact string: refused with INVALID_TEXT error
  const text81 = 'A'.repeat(81);
  assert.throws(() => {
    cleanText(text81, 80);
  }, (err) => {
    return err.code === 'INVALID_TEXT' && err.message.includes('exceeds maximum length of 80');
  }, '81 characters must be refused, not silently truncated');
});

test('Q-012D — Priority 1: Control Characters and Reserved Characters Refused', () => {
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

test('Q-012D — Priority 1: Unsupported Document Fields Refused (UNSAFE_FIELD)', () => {
  const invalidDraft = {
    schemaVersion: 1,
    templateId: 'ST-FREE-006',
    title: 'Valid Title',
    theme: 'zen-blue-light',
    sections: [
      { id: 'sec-1', type: 'hero', heading: 'Welcome', visible: true }
    ],
    nextSectionId: 2,
    unsupportedExtraField: 'malicious payload'
  };

  assert.throws(() => {
    validateDraftForPreview(invalidDraft);
  }, (err) => {
    return err.code === 'UNSAFE_FIELD' && err.message.includes('unsupported document fields');
  }, 'Draft with extra document fields must be refused');
});

test('Q-012D — Priority 1: Unsupported Section Fields Refused (UNSAFE_FIELD)', () => {
  const invalidSectionDraft = {
    schemaVersion: 1,
    templateId: 'ST-FREE-006',
    title: 'Valid Title',
    theme: 'zen-blue-light',
    sections: [
      {
        id: 'sec-1',
        type: 'hero',
        heading: 'Welcome',
        visible: true,
        extraSubField: 'unsupported'
      }
    ],
    nextSectionId: 2
  };

  assert.throws(() => {
    validateDraftForPreview(invalidSectionDraft);
  }, (err) => {
    return err.code === 'UNSAFE_FIELD' && err.message.includes('unsupported fields');
  }, 'Section with extra fields must be refused');
});

test('Q-012D — Priority 1: Unknown Template ID and Unknown Theme Refused', () => {
  // Unknown template ID
  assert.throws(() => {
    validateDraftForPreview({
      schemaVersion: 1,
      templateId: 'ST-UNKNOWN-999',
      title: 'Test',
      theme: 'zen-blue-light',
      sections: [{ id: 'sec-1', type: 'hero', heading: 'Welcome', visible: true }],
      nextSectionId: 2
    });
  }, (err) => err.code === 'UNKNOWN_TEMPLATE');

  // Unknown theme
  assert.throws(() => {
    validateDraftForPreview({
      schemaVersion: 1,
      templateId: 'ST-FREE-006',
      title: 'Test',
      theme: 'unapproved-pink-theme',
      sections: [{ id: 'sec-1', type: 'hero', heading: 'Welcome', visible: true }],
      nextSectionId: 2
    });
  }, (err) => err.code === 'INVALID_THEME');
});

test('Q-012D — Priority 2: Mapping Safety & Component Resolution', () => {
  const canonicalIds = ['ST-FREE-006', 'ST-FREE-010', 'ST-FREE-012', 'ST-FREE-013', 'ST-FREE-014'];

  for (const id of canonicalIds) {
    const Component = resolveCanonicalRenderer(id);
    assert.ok(Component, `Canonical template ${id} must resolve to an actual component`);
    assert.equal(typeof Component, 'function', `Canonical renderer for ${id} must be a React component function`);
    assert.equal(CANONICAL_RENDERER_COMPONENTS[id], Component);
  }

  // Divergent themes and unknown IDs must resolve to null
  const nonCanonical = ['tmpl-advisory', 'tmpl-fitness', 'tmpl-kisan', 'tmpl-salon', 'tmpl-mobility', 'UNKNOWN'];
  for (const nonId of nonCanonical) {
    assert.equal(resolveCanonicalRenderer(nonId), null, `${nonId} must resolve to null component`);
  }
});

test('Q-012D — Priority 2: Divergent Presentation Themes Decoupling & Isolation', () => {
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
  const draft = {
    schemaVersion: 1,
    templateId: 'ST-FREE-006',
    title: 'Dr. Rao Math Studio',
    theme: 'zen-blue-light',
    sections: [
      { id: 'sec-1', type: 'hero', heading: 'Welcome to Mentorship', visible: true },
      { id: 'sec-2', type: 'gallery', heading: 'Our Curriculum Modules', visible: true },
      { id: 'sec-3', type: 'text', heading: 'Our Pedagogy and Methodology', visible: true },
      { id: 'sec-4', type: 'contact', heading: 'Request Discovery Session', visible: true }
    ],
    nextSectionId: 5
  };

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
