/**
 * HOWDI Q-012-D — Official Canonical 15-Template ID Mapping
 * Handoff contract bridging Claude Code Site Studio canonical IDs (ST-FREE-001..015)
 * and Product Studio Presentation Theme IDs (tmpl-*).
 * 
 * Strict 1-to-1 Bidirectional Bijection without array-index dependency.
 */

export const CANONICAL_THEME_MAP = Object.freeze({
  'ST-FREE-001': 'tmpl-creator',    // Creator Portfolio & Print Shop
  'ST-FREE-002': 'tmpl-boutique',   // Minimal Boutique Retail
  'ST-FREE-003': 'tmpl-pottery',    // Artisan Pottery Pro
  'ST-FREE-004': 'tmpl-services',   // Urban Home Services & Fix
  'ST-FREE-005': 'tmpl-academy',    // Kala & Gurukul Academy
  'ST-FREE-006': 'tmpl-advisory',   // Legal & Chartered Advisory
  'ST-FREE-007': 'tmpl-tech',       // NextGen Tech & SaaS Showcase
  'ST-FREE-008': 'tmpl-harvest',    // Organic Harvest Direct
  'ST-FREE-009': 'tmpl-bakery',     // Artisan Sourdough & Cafe
  'ST-FREE-010': 'tmpl-fitness',    // Apex Athletics & Yoga Studio
  'ST-FREE-011': 'tmpl-community',  // Community NGO & Rural Uplift
  'ST-FREE-012': 'tmpl-kisan',      // Kisan Direct Agri Hub
  'ST-FREE-013': 'tmpl-salon',      // Glow Beauty & Organic Salon
  'ST-FREE-014': 'tmpl-mobility',   // City Bike & EV Mobility Hub
  'ST-FREE-015': 'tmpl-wellness',   // Holistic Wellness Clinic
});

export const PRESENTATION_THEME_MAP = Object.freeze(
  Object.fromEntries(Object.entries(CANONICAL_THEME_MAP).map(([canonical, pres]) => [pres, canonical]))
);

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
