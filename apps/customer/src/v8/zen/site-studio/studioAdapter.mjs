/**
 * Q-012A Studio renderer adapter (pure, standalone).
 * Turns a schema-v1 Studio draft into a view model a preview renderer can draw. It does not render, route, store or send anything.
 * Rules (docs/handoffs/Q012A-STUDIO-RENDERER-ADAPTER-CONTRACT.md):
 *  - Canonical template IDs only (ST-FREE-001..015 from the Studio catalogue). Presentation IDs (tmpl-*) are refused.
 *  - The draft is validated strictly. Any unknown field, type or value fails closed with a StudioAdapterError.
 *  - Section order, headings and visibility are kept exactly. Text over 80 characters is refused, never shortened.
 *  - Only the two saved Zen looks exist, and they map to the existing Zen CSS tokens by name.
 *  - All sample content is demonstration material and says so. There are no actions: nothing can be sent, bought or booked.
 * Not registered in any route. Does not import or bind the legacy storefront renderer.
 */
import { FREE_TEMPLATE_CATALOG } from './studio-model.mjs';

export const ADAPTER_VERSION = 1;
export const TEXT_MAX = 80;
export const SECTION_MAX = 24;
export const SECTION_TYPES = Object.freeze(['hero', 'text', 'gallery', 'productGrid', 'faq', 'contact', 'footer']);
const DRAFT_KEYS = Object.freeze(['schemaVersion', 'templateId', 'title', 'theme', 'sections', 'nextSectionId']);
const SECTION_KEYS = Object.freeze(['id', 'type', 'heading', 'visible']);
const CANONICAL_ID = /^ST-FREE-[0-9]{3}$/u;
const SECTION_ID = /^sec-[0-9]{1,4}$/u;
const RESERVED = /[\u0000-\u001f\u007f<>]/u;

// The two saved looks. Colours come from the existing Zen tokens in zen-kit.css; no colour value is defined here.
export const ZEN_THEMES = Object.freeze({
  'zen-blue-light': Object.freeze({ token: 'zen-blue-light', colorScheme: 'light', dataTheme: 'light' }),
  'zen-blue-dark': Object.freeze({ token: 'zen-blue-dark', colorScheme: 'dark', dataTheme: 'dark' }),
});
export const ZEN_TOKENS = Object.freeze({
  page: '--z-page', card: '--z-card', accent: '--z-cobalt', ink: '--z-ink', muted: '--z-muted', soft: '--z-soft', line: '--z-line',
});

export const DEMO_LABEL = 'Demonstration content. Replace it before publishing.';
export const NOT_AVAILABLE = 'Not available yet. Nothing is sent from this preview.';

export class StudioAdapterError extends Error {
  constructor(code, message) { super(message); this.name = 'StudioAdapterError'; this.code = code; }
}
const fail = (code, message) => { throw new StudioAdapterError(code, message); };

const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
// Exactly these keys: none missing, none extra (string or symbol keys, including "__proto__" as an own key).
function exactKeys(value, allowed, code, what) {
  const keys = Reflect.ownKeys(value);
  if (keys.length !== allowed.length || keys.some((k) => typeof k !== 'string' || !allowed.includes(k))) fail(code, `Unsupported or missing ${what} field`);
}
function text(value, what) {
  if (typeof value !== 'string') fail('INVALID_TEXT', `${what} must be text`);
  const t = value.normalize('NFC').trim();
  if (!t || t.length > TEXT_MAX || RESERVED.test(t)) fail('INVALID_TEXT', `${what} must be 1 to ${TEXT_MAX} characters without reserved characters`);
  return t;
}

/** Validates a schema-v1 draft and returns its template. Throws StudioAdapterError on anything unexpected. */
export function validateDraft(draft) {
  if (!plain(draft)) fail('INVALID_DRAFT', 'A draft must be a plain object');
  exactKeys(draft, DRAFT_KEYS, 'UNSUPPORTED_FIELD', 'draft');
  if (draft.schemaVersion !== 1) fail('INVALID_DRAFT', 'Only schema version 1 is supported');
  if (typeof draft.templateId !== 'string' || !CANONICAL_ID.test(draft.templateId)) fail('UNKNOWN_TEMPLATE', 'Unknown template');
  const template = FREE_TEMPLATE_CATALOG.find((t) => t.id === draft.templateId);
  if (!template) fail('UNKNOWN_TEMPLATE', 'Unknown template');
  text(draft.title, 'The title');
  if (typeof draft.theme !== 'string' || !Object.hasOwn(ZEN_THEMES, draft.theme)) fail('INVALID_THEME', 'Unknown look');
  if (!Array.isArray(draft.sections) || draft.sections.length < 1 || draft.sections.length > SECTION_MAX) fail('INVALID_SECTIONS', 'Invalid number of sections');
  const ids = new Set();
  for (const s of draft.sections) {
    if (!plain(s)) fail('INVALID_SECTION', 'A section must be a plain object');
    exactKeys(s, SECTION_KEYS, 'UNSUPPORTED_FIELD', 'section');
    if (typeof s.id !== 'string' || !SECTION_ID.test(s.id) || ids.has(s.id)) fail('INVALID_SECTION', 'Invalid or repeated section id');
    ids.add(s.id);
    if (typeof s.type !== 'string' || !SECTION_TYPES.includes(s.type)) fail('INVALID_SECTION', 'Unknown section type');
    text(s.heading, 'A section heading');
    if (typeof s.visible !== 'boolean') fail('INVALID_SECTION', 'Section visibility must be true or false');
  }
  if (!Number.isSafeInteger(draft.nextSectionId) || draft.nextSectionId < 1 || draft.nextSectionId > 10000) fail('INVALID_COUNTER', 'Invalid section counter');
  return template;
}

// Demonstration material for each section type. Every block says it is a demonstration, holds no price, link, address,
// date or claim, and any action is disabled.
function demoFor(type, template) {
  const base = { demonstration: true, label: DEMO_LABEL };
  switch (type) {
    case 'hero': return { ...base, lines: [`Demonstration headline for a ${template.name} site`] };
    case 'text': return { ...base, lines: ['Demonstration paragraph. Replace it with your own words.'] };
    case 'gallery': return { ...base, items: [1, 2, 3].map((n) => ({ caption: `Demonstration picture ${n}` })) };
    case 'productGrid': return { ...base, items: [1, 2, 3].map((n) => ({ name: `Demonstration item ${n}`, price: null, available: false })) };
    case 'faq': return { ...base, items: [1, 2].map((n) => ({ question: `Demonstration question ${n}?`, answer: 'Demonstration answer.' })) };
    case 'contact': return { ...base, fields: ['Name', 'Message'].map((label) => ({ label, disabled: true })), action: { label: 'Send', enabled: false, reason: NOT_AVAILABLE } };
    case 'footer': return { ...base, lines: ['Demonstration footer text.'] };
    default: return fail('INVALID_SECTION', 'Unknown section type');
  }
}

function deepFreeze(v) {
  if (v && typeof v === 'object' && !Object.isFrozen(v)) { Object.freeze(v); for (const k of Object.keys(v)) deepFreeze(v[k]); }
  return v;
}

/** Builds the frozen view model for a draft. The input is not changed. */
export function adaptDraft(draft) {
  const template = validateDraft(draft);
  const sections = draft.sections.map((s, order) => ({
    id: s.id, type: s.type, heading: s.heading.normalize('NFC').trim(), visible: s.visible, order, demo: demoFor(s.type, template),
  }));
  return deepFreeze({
    adapterVersion: ADAPTER_VERSION,
    templateId: template.id,
    templateName: template.name,
    category: template.category,
    title: draft.title.normalize('NFC').trim(),
    theme: { ...ZEN_THEMES[draft.theme], tokens: { ...ZEN_TOKENS } },
    sections,
    visibleSectionIds: sections.filter((s) => s.visible).map((s) => s.id),
    demonstration: { label: DEMO_LABEL, notice: 'Every sample on this page is demonstration material. Nothing can be sent, bought or booked from this preview.' },
    actions: [],
  });
}
