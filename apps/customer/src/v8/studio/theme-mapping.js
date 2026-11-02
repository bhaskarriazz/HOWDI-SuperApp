/**
 * HOWDI Q-012-D — Official Canonical 15-Template ID Mapping (Corrected)
 * Handoff contract bridging Claude Code Site Studio canonical IDs (ST-FREE-001..015)
 * and canonical presentation renderers.
 * 
 * Strict 1-to-1 Bidirectional Bijection without array-index dependency.
 * 
 * NOTE: The 5 divergent presentation themes (tmpl-advisory, tmpl-fitness, tmpl-kisan,
 * tmpl-salon, tmpl-mobility) are preserved separately in DIVERGENT_PRESENTATION_THEMES
 * and are NOT mapped to canonical ST-FREE IDs.
 */

export const CANONICAL_THEME_MAP = Object.freeze({
  'ST-FREE-001': 'tmpl-creator',    // Creator Portfolio
  'ST-FREE-002': 'tmpl-boutique',   // Local Shop
  'ST-FREE-003': 'tmpl-handmade',   // Handmade Boutique (general handmade craft, pottery branch conditional)
  'ST-FREE-004': 'tmpl-services',   // Service Professional
  'ST-FREE-005': 'tmpl-academy',    // School Noticeboard
  'ST-FREE-006': 'tmpl-teacher',    // Independent Teacher (Canonical)
  'ST-FREE-007': 'tmpl-tech',       // Startup Landing
  'ST-FREE-008': 'tmpl-harvest',    // Farm Produce
  'ST-FREE-009': 'tmpl-bakery',     // Restaurant Menu
  'ST-FREE-010': 'tmpl-stay',       // Stay & Travel (Canonical)
  'ST-FREE-011': 'tmpl-community',  // Community Group
  'ST-FREE-012': 'tmpl-freelancer', // Freelancer Profile (Canonical)
  'ST-FREE-013': 'tmpl-showroom',   // Showroom (Canonical)
  'ST-FREE-014': 'tmpl-events',     // Event Showcase (Canonical)
  'ST-FREE-015': 'tmpl-wellness',   // Clinic Information
});

export const PRESENTATION_THEME_MAP = Object.freeze(
  Object.fromEntries(Object.entries(CANONICAL_THEME_MAP).map(([canonical, pres]) => [pres, canonical]))
);

/**
 * 5 Divergent Gemini presentation themes preserved as independent visual assets.
 * None of these are mapped to canonical ST-FREE-001..015 IDs.
 * No unapproved screen IDs are registered.
 */
export const DIVERGENT_PRESENTATION_THEMES = Object.freeze({
  'tmpl-advisory': Object.freeze({ archetype: 'Professional Advisory', title: 'Legal & Chartered Advisory' }),
  'tmpl-fitness':  Object.freeze({ archetype: 'Athletics Club',         title: 'Apex Athletics & Fitness' }),
  'tmpl-kisan':    Object.freeze({ archetype: 'Kisan Collective',       title: 'Kisan Direct Agri Hub' }),
  'tmpl-salon':    Object.freeze({ archetype: 'Ayurvedic Salon',        title: 'Glow Beauty & Organic Salon' }),
  'tmpl-mobility': Object.freeze({ archetype: 'EV Mobility',            title: 'City Bike & EV Mobility Hub' }),
});

export function resolveCanonicalId(id) {
  if (!id || typeof id !== 'string') return null;
  if (CANONICAL_THEME_MAP[id]) return id;
  if (PRESENTATION_THEME_MAP[id]) return PRESENTATION_THEME_MAP[id];
  return null;
}

export function resolvePresentationId(id) {
  if (!id || typeof id !== 'string') return null;
  if (PRESENTATION_THEME_MAP[id]) return id;
  if (CANONICAL_THEME_MAP[id]) return CANONICAL_THEME_MAP[id];
  return null;
}

export function isDivergentTheme(id) {
  return Boolean(id && typeof id === 'string' && DIVERGENT_PRESENTATION_THEMES[id]);
}
