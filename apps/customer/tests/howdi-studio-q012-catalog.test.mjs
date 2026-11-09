import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  FIFTEEN_FREE_TEMPLATES,
  STARTER_ARCHETYPES
} from '../src/v8/studio/studio-template-catalog-data.js';

import {
  CANONICAL_THEME_MAP,
  PRESENTATION_THEME_MAP,
  resolveCanonicalId,
  resolvePresentationId
} from '../src/v8/studio/theme-mapping.js';

test('Q-012 — 15 Free Themes Starter Catalog Schema & Integrity', () => {
  assert.equal(FIFTEEN_FREE_TEMPLATES.length, 15, 'Must contain exactly 15 starter templates');

  const ids = new Set();
  const canonicalIds = new Set();
  let officialCount = 0;
  let communityCount = 0;

  for (const tmpl of FIFTEEN_FREE_TEMPLATES) {
    // Unique ID
    assert.ok(tmpl.id && tmpl.id.startsWith('tmpl-'), `Template ID must start with tmpl-: ${tmpl.id}`);
    assert.ok(!ids.has(tmpl.id), `Duplicate template ID found: ${tmpl.id}`);
    ids.add(tmpl.id);

    // Canonical ID
    assert.ok(tmpl.canonicalId && tmpl.canonicalId.startsWith('ST-FREE-'), `Template ${tmpl.id} missing canonicalId`);
    assert.ok(!canonicalIds.has(tmpl.canonicalId), `Duplicate canonicalId found: ${tmpl.canonicalId}`);
    canonicalIds.add(tmpl.canonicalId);

    // Required schema fields
    assert.ok(tmpl.title, `Template ${tmpl.id} missing title`);
    assert.ok(tmpl.creator && tmpl.creator.startsWith('@'), `Template ${tmpl.id} creator must start with @`);
    assert.ok(tmpl.archetype, `Template ${tmpl.id} missing archetype`);
    assert.ok(tmpl.desc, `Template ${tmpl.id} missing description`);
    assert.ok(tmpl.rating, `Template ${tmpl.id} missing rating`);
    assert.ok(tmpl.installs, `Template ${tmpl.id} missing installs string`);
    assert.ok(typeof tmpl.installsCount === 'number' && tmpl.installsCount > 0, `Template ${tmpl.id} invalid installsCount`);
    assert.ok(tmpl.gradient, `Template ${tmpl.id} missing gradient`);
    assert.ok(tmpl.paletteName, `Template ${tmpl.id} missing paletteName`);
    assert.ok(tmpl.paletteTokens?.primary && tmpl.paletteTokens?.surface, `Template ${tmpl.id} missing paletteTokens`);
    assert.ok(Array.isArray(tmpl.defaultSections) && tmpl.defaultSections.length >= 3, `Template ${tmpl.id} defaultSections must have at least 3 blocks`);
    assert.ok(Array.isArray(tmpl.tags) && tmpl.tags.length >= 2, `Template ${tmpl.id} tags must have at least 2 entries`);

    // Type classification
    if (tmpl.type === 'Official Free') {
      officialCount++;
      assert.equal(tmpl.typeChip, 'chip-ok');
    } else if (tmpl.type === 'Community Free (SCTA)') {
      communityCount++;
      assert.equal(tmpl.typeChip, 'chip-cobalt');
    } else {
      assert.fail(`Invalid template type for ${tmpl.id}: ${tmpl.type}`);
    }

    // AST block structure
    for (const sec of tmpl.defaultSections) {
      assert.ok(typeof sec.id === 'number', `Section id must be number in ${tmpl.id}`);
      assert.ok(typeof sec.name === 'string', `Section name must be string in ${tmpl.id}`);
      assert.equal(typeof sec.on, 'boolean', `Section on flag must be boolean in ${tmpl.id}`);
    }
  }

  assert.equal(officialCount, 8, 'Must have exactly 8 Official Free templates');
  assert.equal(communityCount, 7, 'Must have exactly 7 Community Free (SCTA) templates');
  assert.equal(canonicalIds.size, 15, 'Must have all 15 distinct canonical IDs');
});

test('Q-012 — Canonical 15-Template ID Mapping Bijection (ST-FREE-001..015 <-> tmpl-*)', () => {
  const canonicalKeys = Object.keys(CANONICAL_THEME_MAP);
  assert.equal(canonicalKeys.length, 15, 'Canonical map must have 15 entries');

  for (let i = 1; i <= 15; i++) {
    const numStr = String(i).padStart(3, '0');
    const expectedCanonical = `ST-FREE-${numStr}`;
    assert.ok(CANONICAL_THEME_MAP[expectedCanonical], `Missing canonical mapping for ${expectedCanonical}`);
    const presentationId = CANONICAL_THEME_MAP[expectedCanonical];
    assert.equal(PRESENTATION_THEME_MAP[presentationId], expectedCanonical, `Reverse mapping failed for ${presentationId}`);
    assert.equal(resolveCanonicalId(presentationId), expectedCanonical);
    assert.equal(resolvePresentationId(expectedCanonical), presentationId);
  }
});

test('Q-012 — Archetype Categories Directory Coverage', () => {
  assert.equal(STARTER_ARCHETYPES[0], 'All Archetypes (15)');
  assert.equal(STARTER_ARCHETYPES.length, 15, 'Must have All + 14 distinct industry archetypes');

  const coveredArchetypes = new Set(FIFTEEN_FREE_TEMPLATES.map((t) => t.archetype));
  for (let i = 1; i < STARTER_ARCHETYPES.length; i++) {
    const arch = STARTER_ARCHETYPES[i];
    assert.ok(coveredArchetypes.has(arch), `Starter catalog missing template for archetype: ${arch}`);
  }
});

test('Q-012 — CSS Gradient Definitions Integrity in studio.css', () => {
  const cssPath = path.resolve('apps/customer/src/v8/studio/studio.css');
  const css = fs.readFileSync(cssPath, 'utf8');

  // Verify all 15 gradient classes exist in studio.css
  const expectedClasses = [
    '.from-indigo-100.to-blue-50',
    '.from-emerald-100.to-teal-50',
    '.from-amber-100.to-orange-50',
    '.from-rose-100.to-pink-50',
    '.from-sky-100.to-cyan-50',
    '.from-lime-100.to-emerald-50',
    '.from-violet-100.to-purple-50',
    '.from-fuchsia-100.to-rose-50',
    '.from-yellow-100.to-amber-50',
    '.from-teal-100.to-emerald-50',
    '.from-pink-100.to-purple-50',
    '.from-slate-100.to-stone-50',
    '.from-blue-100.to-indigo-50',
    '.from-green-100.to-emerald-50',
    '.from-orange-100.to-amber-50'
  ];

  for (const cls of expectedClasses) {
    assert.ok(css.includes(cls), `studio.css must define gradient class: ${cls}`);
  }
});

test('Q-012 — Backwards Compatibility with PS-VIS Visual Baseline', () => {
  // First 3 templates must remain identical to founder approved PS-VIS-01 baseline
  const [t1, t2, t3] = FIFTEEN_FREE_TEMPLATES;

  assert.equal(t1.id, 'tmpl-pottery');
  assert.equal(t1.canonicalId, 'ST-FREE-003');
  assert.equal(t1.title, 'Artisan Pottery Pro');
  assert.ok(t1.gradient.includes('from-indigo-100 to-blue-50'));

  assert.equal(t2.id, 'tmpl-wellness');
  assert.equal(t2.canonicalId, 'ST-FREE-015');
  assert.equal(t2.title, 'Holistic Wellness Clinic');
  assert.ok(t2.gradient.includes('from-emerald-100 to-teal-50'));

  assert.equal(t3.id, 'tmpl-harvest');
  assert.equal(t3.canonicalId, 'ST-FREE-008');
  assert.equal(t3.title, 'Organic Harvest Direct');
  assert.ok(t3.gradient.includes('from-amber-100 to-orange-50'));
});
