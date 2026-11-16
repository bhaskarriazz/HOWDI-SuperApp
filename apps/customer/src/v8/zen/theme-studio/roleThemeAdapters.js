// HOWDI Theme Studio — Role & Identity Appearance Adapters
// Applies role-specific styling nuances while strictly preserving authentication and RBAC invariants.

import { ZEN_V2_LIGHT_TOKENS } from "./themeTokens.js";

// Role-specific theme tuning presets
export const ROLE_THEME_PROFILES = Object.freeze({
  CUSTOMER: {
    roleId: "CUSTOMER",
    displayName: "Customer Base",
    signatureAccent: "#1F5AF6",
    surfaceElevation: "flat",
    cardRadius: 18,
    iconContract: "standard",
    description: "Balanced, friendly, everyday multi-service experience",
  },
  CREATOR: {
    roleId: "CREATOR",
    displayName: "Creator Studio",
    signatureAccent: "#7C3AED",
    surfaceElevation: "elevated",
    cardRadius: 20,
    iconContract: "duotone",
    description: "Vibrant accents, media showcase depth, and creative cards",
  },
  VENDOR: {
    roleId: "VENDOR",
    displayName: "Shop Vendor",
    signatureAccent: "#0D9488",
    surfaceElevation: "bordered",
    cardRadius: 16,
    iconContract: "bold",
    description: "Clear product pricing badges, stock clarity, and storefront emphasis",
  },
  WORKER: {
    roleId: "WORKER",
    displayName: "Service Professional",
    signatureAccent: "#EA580C",
    surfaceElevation: "high-contrast",
    cardRadius: 14,
    iconContract: "bold",
    description: "High outdoor legibility, quick job actions, and verified badge support",
  },
  RIDER: {
    roleId: "RIDER",
    displayName: "Move Rider / Driver",
    signatureAccent: "#0284C7",
    surfaceElevation: "high-contrast",
    cardRadius: 12,
    iconContract: "accessible",
    description: "Sunlight-readable maps, trip status alerts, and high-visibility dials",
  },
  KISAN: {
    roleId: "KISAN",
    displayName: "Kisan Agriculture",
    signatureAccent: "#16A34A",
    surfaceElevation: "flat",
    cardRadius: 16,
    iconContract: "standard",
    description: "Earthy harvest greens, clear mandi commodity prices, and weather cards",
  },
  TEACHER: {
    roleId: "TEACHER",
    displayName: "Educator & Instructor",
    signatureAccent: "#2563EB",
    surfaceElevation: "editorial",
    cardRadius: 14,
    iconContract: "minimal",
    description: "Distraction-free attendance tables, homework tracking, and student rosters",
  },
  LEARNER: {
    roleId: "LEARNER",
    displayName: "Student & Learner",
    signatureAccent: "#0891B2",
    surfaceElevation: "editorial",
    cardRadius: 14,
    iconContract: "standard",
    description: "Clean study view, progress cards, and focused reading layouts",
  },
  SCHOOL: {
    roleId: "SCHOOL",
    displayName: "School & Institution",
    signatureAccent: "#1E3A8A",
    surfaceElevation: "formal",
    cardRadius: 10,
    iconContract: "accessible",
    description: "Institutional letterhead borders, circular notice headers, and crest styling",
  },
  BUSINESS: {
    roleId: "BUSINESS",
    displayName: "Startup & Enterprise",
    signatureAccent: "#334155",
    surfaceElevation: "minimal",
    cardRadius: 10,
    iconContract: "minimal",
    description: "Structured corporate lines, invoice tables, and administrative overview",
  },
});

// Adapt a base theme to a specific active user role
export function adaptThemeForRole(baseTheme, roleKey) {
  const normalizedRole = String(roleKey || "CUSTOMER").toUpperCase();
  const profile = ROLE_THEME_PROFILES[normalizedRole] || ROLE_THEME_PROFILES.CUSTOMER;
  const tokens = baseTheme?.tokens || baseTheme?.lightTokens || ZEN_V2_LIGHT_TOKENS;

  // Clone tokens and apply role-specific tuning without breaking contrast
  const roleAdaptedTokens = {
    ...tokens,
    cardRadius: profile.cardRadius !== undefined ? profile.cardRadius : tokens.cardRadius,
    iconContract: profile.iconContract || tokens.iconContract || "standard",
  };

  return {
    ...baseTheme,
    roleContext: normalizedRole,
    roleProfile: profile,
    tokens: roleAdaptedTokens,
    // INVARIANT: RBAC and authentication capabilities are untouched
    _securityInvariant: "Appearance only. No RBAC mutation allowed.",
  };
}

// Check whether a role appearance allows custom accent override
export function isRoleCustomizationPermitted(roleKey) {
  // All non-internal roles permit appearance customization
  const forbiddenInternalRoles = ["ADMIN", "SUPPORT_STAFF", "AUDITOR", "SYSTEM_SUPERUSER"];
  return !forbiddenInternalRoles.includes(String(roleKey || "").toUpperCase());
}
