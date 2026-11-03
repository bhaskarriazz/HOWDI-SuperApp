// Q-012A unit tests for the standalone Studio renderer adapter (pure; no DOM, network or storage).
//   node --test apps/customer/src/v8/zen/site-studio/studioAdapter.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { adaptDraft, validateDraft, StudioAdapterError, ZEN_TOKENS, ZEN_THEMES, DEMO_LABEL, NOT_AVAILABLE, TEXT_MAX } from './studioAdapter.mjs';
import { createStarterDraft, FREE_TEMPLATE_CATALOG } from './studio-model.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.resolve(here, '../../..'); // apps/customer/src
const clone = (v) => JSON.parse(JSON.stringify(v));
const starter = (id = 'ST-FREE-001') => clone(createStarterDraft(id));
const refused = (fn, code) => assert.throws(fn, (e) => e instanceof StudioAdapterError && e.code === code, `expected ${code}`);

test('adapts the starter draft of every canonical template, keeping layout order, headings and visibility', () => {
  assert.equal(FREE_TEMPLATE_CATALOG.length, 15);
  for (const t of FREE_TEMPLATE_CATALOG) {
    const d = starter(t.id); const v = adaptDraft(d);
    assert.equal(v.templateId, t.id);
    assert.equal(v.templateName, t.name);
    assert.deepEqual(v.sections.map((s) => s.type), [...t.layout]);
    assert.deepEqual(v.sections.map((s) => s.heading), d.sections.map((s) => s.heading));
    assert.deepEqual(v.sections.map((s) => s.order), d.sections.map((_, i) => i));
    assert.deepEqual(v.visibleSectionIds, d.sections.map((s) => s.id));
  }
});

test('keeps a reordered draft in its own order and leaves hidden sections out of the visible list', () => {
  const d = starter('ST-FREE-007'); // hero, text, gallery, faq, contact
  d.sections.reverse(); d.sections[1].visible = false; d.sections[0].heading = 'Write to us';
  const v = adaptDraft(d);
  assert.deepEqual(v.sections.map((s) => s.id), d.sections.map((s) => s.id));
  assert.equal(v.sections[0].heading, 'Write to us');
  assert.equal(v.sections[1].visible, false);
  assert.ok(!v.visibleSectionIds.includes(d.sections[1].id));
  assert.equal(v.visibleSectionIds.length, d.sections.length - 1);
});

test('accepts an 80-character heading unchanged and refuses 81 characters instead of shortening it', () => {
  const d = starter(); d.sections[0].heading = 'h'.repeat(TEXT_MAX);
  assert.equal(adaptDraft(d).sections[0].heading.length, 80);
  const e = starter(); e.sections[0].heading = 'h'.repeat(TEXT_MAX + 1);
  refused(() => adaptDraft(e), 'INVALID_TEXT');
  const t = starter(); t.title = 't'.repeat(81);
  refused(() => adaptDraft(t), 'INVALID_TEXT');
});

test('refuses reserved characters, empty text and non-text values', () => {
  for (const bad of ['<b>x</b>', 'a\u0000b', '   ', 42, null]) {
    const d = starter(); d.sections[0].heading = bad;
    refused(() => adaptDraft(d), 'INVALID_TEXT');
  }
});

test('accepts canonical ST-FREE IDs only; presentation and malformed IDs fail closed', () => {
  for (const id of ['tmpl-pottery', 'tmpl-creator', 'ST-FREE-016', 'ST-FREE-000', 'st-free-001', ' ST-FREE-001', 'ST-FREE-1', '', 7]) {
    const d = starter(); d.templateId = id;
    refused(() => adaptDraft(d), 'UNKNOWN_TEMPLATE');
  }
});

test('refuses unsupported draft and section fields, including symbol keys and an own "__proto__" key', () => {
  const extraTop = starter(); extraTop.html = '<script>';
  refused(() => adaptDraft(extraTop), 'UNSUPPORTED_FIELD');
  const extraSec = starter(); extraSec.sections[0].style = 'color:red';
  refused(() => adaptDraft(extraSec), 'UNSUPPORTED_FIELD');
  const sym = starter(); sym[Symbol('x')] = 1;
  refused(() => adaptDraft(sym), 'UNSUPPORTED_FIELD');
  const proto = JSON.parse(JSON.stringify(starter()).replace('{', '{"__proto__":{"polluted":true},'));
  refused(() => adaptDraft(proto), 'UNSUPPORTED_FIELD');
  assert.equal({}.polluted, undefined);
  const missing = starter(); delete missing.nextSectionId;
  refused(() => adaptDraft(missing), 'UNSUPPORTED_FIELD');
});

test('refuses anything that is not a schema-v1 plain-object draft', () => {
  for (const bad of [null, undefined, [], 'draft', 1, new (class Draft {})()]) refused(() => adaptDraft(bad), 'INVALID_DRAFT');
  const v2 = starter(); v2.schemaVersion = 2;
  refused(() => adaptDraft(v2), 'INVALID_DRAFT');
});

test('validates sections: ids, duplicates, types, visibility and count', () => {
  const cases = [
    (d) => { d.sections[0].id = 'section-1'; },
    (d) => { d.sections[1].id = d.sections[0].id; },
    (d) => { d.sections[0].type = 'script'; },
    (d) => { d.sections[0].visible = 'true'; },
    (d) => { d.sections = []; },
    (d) => { d.sections = Array.from({ length: 25 }, (_, i) => ({ id: `sec-${i + 1}`, type: 'text', heading: 'About us', visible: true })); d.nextSectionId = 26; },
    (d) => { d.sections[0] = ['sec-1', 'hero']; },
  ];
  for (const change of cases) {
    const d = starter(); change(d);
    assert.throws(() => adaptDraft(d), (e) => e instanceof StudioAdapterError && ['INVALID_SECTION', 'INVALID_SECTIONS'].includes(e.code));
  }
  const counter = starter(); counter.nextSectionId = 0;
  refused(() => adaptDraft(counter), 'INVALID_COUNTER');
});

test('maps only the two saved Zen looks to existing Zen tokens; any other look fails closed', () => {
  const light = adaptDraft(starter());
  assert.equal(light.theme.token, 'zen-blue-light'); assert.equal(light.theme.dataTheme, 'light');
  const dd = starter(); dd.theme = 'zen-blue-dark';
  const dark = adaptDraft(dd);
  assert.equal(dark.theme.dataTheme, 'dark'); assert.equal(dark.theme.colorScheme, 'dark');
  assert.deepEqual(Object.keys(ZEN_THEMES).sort(), ['zen-blue-dark', 'zen-blue-light']);
  for (const bad of ['tmpl-pottery', '#2563eb', 'zen-green', 'toString', '__proto__']) {
    const d = starter(); d.theme = bad;
    refused(() => adaptDraft(d), 'INVALID_THEME');
  }
  const css = fs.readFileSync(path.join(src, 'v8/zen/zen-kit.css'), 'utf8');
  for (const token of Object.values(ZEN_TOKENS)) assert.ok(css.includes(`${token}:`), `${token} is defined in zen-kit.css`);
  assert.ok(!JSON.stringify(light.theme).includes('#'), 'no colour values in the adapter output');
});

test('labels every sample as demonstration material, with no prices, links or enabled actions', () => {
  for (const t of FREE_TEMPLATE_CATALOG) {
    const v = adaptDraft(starter(t.id));
    assert.deepEqual(v.actions, []);
    assert.ok(v.demonstration.notice.includes('demonstration material'));
    for (const s of v.sections) {
      assert.equal(s.demo.demonstration, true);
      assert.equal(s.demo.label, DEMO_LABEL);
      const json = JSON.stringify(s.demo);
      assert.ok(!/https?:|www\.|₹|\$|@/.test(json), `${t.id} ${s.type} has no link, price or handle`);
      for (const item of s.demo.items || []) { if ('price' in item) assert.equal(item.price, null); if ('available' in item) assert.equal(item.available, false); }
      if (s.type === 'contact') { assert.equal(s.demo.action.enabled, false); assert.equal(s.demo.action.reason, NOT_AVAILABLE); assert.ok(s.demo.fields.every((f) => f.disabled === true)); }
    }
  }
});

test('returns a deeply frozen view model and does not change the input draft', () => {
  const d = starter('ST-FREE-013'); const before = JSON.stringify(d);
  const v = adaptDraft(d);
  assert.equal(JSON.stringify(d), before);
  const walk = (o) => { assert.ok(Object.isFrozen(o)); for (const k of Object.keys(o)) if (o[k] && typeof o[k] === 'object') walk(o[k]); };
  walk(v);
  assert.equal(validateDraft(d).id, 'ST-FREE-013');
});

test('the adapter source has no network, storage, navigation or dynamic-import calls, and does not bind the legacy renderer', () => {
  const code = fs.readFileSync(path.join(here, 'studioAdapter.mjs'), 'utf8');
  assert.equal(/\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|localStorage|sessionStorage|indexedDB|document\.cookie|window\.open|location\.|import\s*\(/.test(code), false);
  assert.equal(/ThemeStorefrontRenderer|theme-mapping|studio-shared/.test(code), false);
  const imports = [...code.matchAll(/^import .* from '([^']+)';$/gmu)].map((m) => m[1]);
  assert.deepEqual(imports, ['./studio-model.mjs']);
});

test('the adapter is not registered in routing: nothing in the app imports it', () => {
  const hits = [];
  const walk = (dir) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) walk(p); else if (/\.(m?js|jsx)$/.test(e.name) && !/studioAdapter(\.test)?\.mjs$/.test(e.name) && fs.readFileSync(p, 'utf8').includes('studioAdapter')) hits.push(path.relative(src, p)); } };
  walk(src);
  assert.deepEqual(hits, []);
});
