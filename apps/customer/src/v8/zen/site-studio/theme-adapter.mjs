// Q-012-A Theme Adapter: bridges Claude Code 15 structured starter templates (ST-FREE-001..015)
// and Product Studio 15 visually distinct starter themes (tmpl-*) without array-position dependency.

export const TEMPLATE_ID_MAP = Object.freeze({
  'ST-FREE-001': 'tmpl-creator',    // Creator Portfolio
  'ST-FREE-002': 'tmpl-boutique',   // Local Shop
  'ST-FREE-003': 'tmpl-pottery',    // Handmade Boutique
  'ST-FREE-004': 'tmpl-services',   // Service Professional
  'ST-FREE-005': 'tmpl-academy',    // School Noticeboard
  'ST-FREE-006': 'tmpl-advisory',   // Independent Teacher
  'ST-FREE-007': 'tmpl-tech',       // Startup Landing
  'ST-FREE-008': 'tmpl-harvest',    // Farm Produce
  'ST-FREE-009': 'tmpl-bakery',     // Restaurant Menu
  'ST-FREE-010': 'tmpl-fitness',    // Stay & Travel
  'ST-FREE-011': 'tmpl-community',  // Community Group
  'ST-FREE-012': 'tmpl-kisan',      // Freelancer Profile
  'ST-FREE-013': 'tmpl-salon',      // Showroom
  'ST-FREE-014': 'tmpl-mobility',   // Event Showcase
  'ST-FREE-015': 'tmpl-wellness',   // Clinic Information
});

export const REVERSE_TEMPLATE_ID_MAP = Object.freeze(
  Object.fromEntries(Object.entries(TEMPLATE_ID_MAP).map(([k, v]) => [v, k]))
);

export function resolveStarterId(id) {
  if (!id || typeof id !== 'string') return null;
  if (TEMPLATE_ID_MAP[id]) return id;
  if (REVERSE_TEMPLATE_ID_MAP[id]) return REVERSE_TEMPLATE_ID_MAP[id];
  return null;
}

export function resolvePresentationId(id) {
  if (!id || typeof id !== 'string') return null;
  if (REVERSE_TEMPLATE_ID_MAP[id]) return id;
  if (TEMPLATE_ID_MAP[id]) return TEMPLATE_ID_MAP[id];
  return null;
}
