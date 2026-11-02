/**
 * HOWDI Q-012 Site Studio starter core.
 * Structured-only drafts; no JS/HTML/CSS execution, payments, publication or DNS.
 * Does not persist or authorize documents. Consumers must enforce server-side auth.
 */
const TEMPLATE_ROWS = [
  ['ST-FREE-001', 'Creator Portfolio', 'CREATOR', ['hero', 'gallery', 'text', 'contact', 'footer']],
  ['ST-FREE-002', 'Local Shop', 'RETAIL', ['hero', 'productGrid', 'text', 'contact', 'footer']],
  ['ST-FREE-003', 'Handmade Boutique', 'RETAIL', ['hero', 'gallery', 'productGrid', 'footer']],
  ['ST-FREE-004', 'Service Professional', 'SERVICES', ['hero', 'text', 'faq', 'contact', 'footer']],
  ['ST-FREE-005', 'School Noticeboard', 'EDUCATION', ['hero', 'text', 'faq', 'footer']],
  ['ST-FREE-006', 'Independent Teacher', 'EDUCATION', ['hero', 'gallery', 'text', 'contact']],
  ['ST-FREE-007', 'Startup Landing', 'STARTUP', ['hero', 'text', 'gallery', 'faq', 'contact']],
  ['ST-FREE-008', 'Farm Produce', 'FARM', ['hero', 'productGrid', 'faq', 'footer']],
  ['ST-FREE-009', 'Restaurant Menu', 'HOSPITALITY', ['hero', 'productGrid', 'text', 'contact']],
  ['ST-FREE-010', 'Stay & Travel', 'HOSPITALITY', ['hero', 'gallery', 'faq', 'contact']],
  ['ST-FREE-011', 'Community Group', 'COMMUNITY', ['hero', 'text', 'gallery', 'contact']],
  ['ST-FREE-012', 'Freelancer Profile', 'CREATOR', ['hero', 'gallery', 'faq', 'contact']],
  ['ST-FREE-013', 'Showroom', 'RETAIL', ['hero', 'gallery', 'productGrid', 'contact']],
  ['ST-FREE-014', 'Event Showcase', 'COMMUNITY', ['hero', 'text', 'gallery', 'faq']],
  ['ST-FREE-015', 'Clinic Information', 'SERVICES', ['hero', 'text', 'faq', 'contact']],
];
export const FREE_TEMPLATE_CATALOG = Object.freeze(TEMPLATE_ROWS.map(([id, name, category, layout]) => Object.freeze({
  id, name, category, pricePaise: 0, licence: 'HOWDI-STARTER-DRAFT',
  layout: Object.freeze([...layout]),
})));
const sectionTypes = new Set(['hero', 'text', 'gallery', 'productGrid', 'faq', 'contact', 'footer']);
const themes = new Set(['zen-blue-light', 'zen-blue-dark']);
const headings = Object.freeze({
  hero: 'Welcome', text: 'About us', gallery: 'Gallery', productGrid: 'Explore products',
  faq: 'Frequently asked questions', contact: 'Contact', footer: 'More information',
});
function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}
function plain(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype;
}
function clean(value, limit = 100, allowEmpty = false) {
  if (typeof value !== 'string') fail('INVALID_TEXT', 'Text must be a string');
  const result = value.normalize('NFC').trim();
  if (!result && allowEmpty) return '';
  if (!result || result.length > limit || /[\u0000-\u001f\u007f<>]/u.test(result)) {
    fail('INVALID_TEXT', 'Text contains reserved characters or has an invalid length');
  }
  return result;
}
function freezeDraft(draft) {
  return Object.freeze({ ...draft,
    sections: Object.freeze(draft.sections.map(s => Object.freeze({...s}))),
  });
}
function validate(draft, { strict = false } = {}) {
  if (!plain(draft) || draft.schemaVersion !== 1 || typeof draft.templateId !== 'string') {
    fail('INVALID_DRAFT', 'Invalid structured site draft');
  }
  const template = FREE_TEMPLATE_CATALOG.find(t => t.id === draft.templateId);
  if (!template) fail('UNKNOWN_TEMPLATE', 'Unknown template');
  clean(draft.title, 100, !strict);
  if (!themes.has(draft.theme)) fail('INVALID_THEME', 'Unknown approved theme token family');
  if (!Array.isArray(draft.sections) || !draft.sections.length || draft.sections.length > 24) {
    fail('INVALID_SECTIONS', 'Invalid section count');
  }
  const ids = new Set();
  for (const section of draft.sections) {
    if (!plain(section) || !/^sec-[0-9]{1,4}$/u.test(section.id) || ids.has(section.id) ||
      !sectionTypes.has(section.type) || typeof section.visible !== 'boolean') {
      fail('INVALID_SECTION', 'Invalid section data or identifier');
    }
    ids.add(section.id);
    clean(section.heading, 100, !strict);
    if (Reflect.ownKeys(section).some(k => !['id','type','heading','visible'].includes(k))) {
      fail('UNSAFE_FIELD', 'Unsupported section field');
    }
  }
  if (!Number.isSafeInteger(draft.nextSectionId) || draft.nextSectionId < 1 || draft.nextSectionId > 10000) {
    fail('INVALID_COUNTER', 'Invalid section counter');
  }
  if (Reflect.ownKeys(draft).some(k => !['schemaVersion','templateId','title','theme','sections','nextSectionId'].includes(k))) {
    fail('UNSAFE_FIELD', 'Unsupported document field');
  }
  return template;
}
export function createStarterDraft(templateId, { title, theme = 'zen-blue-light' } = {}) {
  const template = FREE_TEMPLATE_CATALOG.find(t => t.id === templateId);
  if (!template) fail('UNKNOWN_TEMPLATE', 'Unknown starter template');
  if (!themes.has(theme)) fail('INVALID_THEME', 'Unknown theme');
  const sections = template.layout.map((type, i) => ({
    id: `sec-${i+1}`, type, heading: headings[type], visible:true,
  }));
  const draft = {schemaVersion:1, templateId, title:clean(title ?? template.name, 100, false), theme,
    sections, nextSectionId:sections.length+1};
  validate(draft, { strict: true });
  return freezeDraft(draft);
}
export function applyStudioAction(draft, command) {
  validate(draft);
  if (!plain(command) || typeof command.type !== 'string') fail('INVALID_ACTION','Invalid action');
  const next = {...draft, sections:draft.sections.map(s => ({...s}))};
  const index = next.sections.findIndex(s => s.id === command.sectionId);
  switch (command.type) {
    case 'SET_TITLE':
      if (Reflect.ownKeys(command).some(k => !['type','value'].includes(k))) fail('INVALID_ACTION','Extra fields');
      next.title = clean(command.value, 100, true); break;
    case 'SET_THEME':
      if (Reflect.ownKeys(command).some(k => !['type','value'].includes(k)) || !themes.has(command.value)) fail('INVALID_THEME','Unknown theme');
      next.theme = command.value; break;
    case 'SET_SECTION_HEADING':
      if (Reflect.ownKeys(command).some(k => !['type','sectionId','value'].includes(k)) || index < 0) fail('INVALID_ACTION','Unknown section');
      next.sections[index].heading = clean(command.value, 100, true); break;
    case 'SET_SECTION_VISIBILITY':
      if (Reflect.ownKeys(command).some(k => !['type','sectionId','visible'].includes(k)) || index < 0 || typeof command.visible !== 'boolean') fail('INVALID_ACTION','Invalid visibility');
      next.sections[index].visible = command.visible; break;
    case 'ADD_SECTION':
      if (Reflect.ownKeys(command).some(k => !['type','sectionType'].includes(k)) || !sectionTypes.has(command.sectionType)) fail('INVALID_ACTION','Invalid section type');
      if (next.sections.length >= 24 || next.nextSectionId > 9999) fail('SECTION_LIMIT','Section limit reached');
      next.sections.push({id:`sec-${next.nextSectionId++}`,type:command.sectionType,heading:headings[command.sectionType],visible:true});
      break;
    case 'REMOVE_SECTION':
      if (Reflect.ownKeys(command).some(k => !['type','sectionId'].includes(k)) || index < 0 || next.sections.length === 1) fail('INVALID_ACTION','Cannot remove section');
      next.sections.splice(index,1); break;
    case 'MOVE_SECTION': {
      if (Reflect.ownKeys(command).some(k => !['type','sectionId','toIndex'].includes(k)) ||
        index < 0 || !Number.isInteger(command.toIndex) || command.toIndex < 0 || command.toIndex >= next.sections.length) {
        fail('INVALID_ACTION','Invalid move');
      }
      const [section] = next.sections.splice(index,1);
      next.sections.splice(command.toIndex,0,section);
      break;
    }
    default: fail('UNSUPPORTED_ACTION','No arbitrary code or unsupported actions');
  }
  validate(next);
  return freezeDraft(next);
}
export function getPreviewModel(draft) {
  validate(draft);
  return Object.freeze({title:draft.title || '(Untitled)',theme:draft.theme,
    sections:Object.freeze(draft.sections.filter(s=>s.visible).map(s=>Object.freeze({
      id:s.id,type:s.type,heading:s.heading,
    })))});
}
export function serializeStudioDraft(draft, { strict = false } = {}) {
  validate(draft, { strict });
  return JSON.stringify(draft);
}
