// Automated Test Suite: Theme Studio Catalogue, 30 Themes, Categories, Collections & Role Adapters
import test from "node:test";
import assert from "node:assert/strict";

import {
  TECHNICAL_CATEGORIES,
  LIFESTYLE_COLLECTIONS,
  NAMED_THEMES,
  queryThemeCatalogue,
  getThemeById,
} from "../../src/v8/zen/theme-studio/themeCatalogue.js";
import {
  ROLE_THEME_PROFILES,
  adaptThemeForRole,
  isRoleCustomizationPermitted,
} from "../../src/v8/zen/theme-studio/roleThemeAdapters.js";
import { validateThemeTokens } from "../../src/v8/zen/theme-studio/themeTokens.js";

test("Theme Catalogue: Authoritative 16 technical categories and 17 lifestyle collections are present", () => {
  assert.equal(TECHNICAL_CATEGORIES.length, 16);
  assert.equal(LIFESTYLE_COLLECTIONS.length, 17);

  // Check required technical categories
  const catIds = TECHNICAL_CATEGORIES.map((c) => c.id);
  assert.ok(catIds.includes("zen-classic"));
  assert.ok(catIds.includes("high-contrast"));
  assert.ok(catIds.includes("amoled-pure"));
  assert.ok(catIds.includes("liquid-glass"));
  assert.ok(catIds.includes("editorial"));
  assert.ok(catIds.includes("vibrant-cobalt"));
  assert.ok(catIds.includes("pastel-warm"));
  assert.ok(catIds.includes("midnight-slate"));
  assert.ok(catIds.includes("forest-teal"));
  assert.ok(catIds.includes("solar-saffron"));
  assert.ok(catIds.includes("crimson-deep"));
  assert.ok(catIds.includes("steel-zinc"));
  assert.ok(catIds.includes("velvet-indigo"));
  assert.ok(catIds.includes("neon-cyber"));
  assert.ok(catIds.includes("monochromatic"));
  assert.ok(catIds.includes("nature-sage"));

  // Check required lifestyle collections
  const colIds = LIFESTYLE_COLLECTIONS.map((c) => c.id);
  assert.ok(colIds.includes("everyday"));
  assert.ok(colIds.includes("student-focus"));
  assert.ok(colIds.includes("creative-spark"));
  assert.ok(colIds.includes("artisan-craft"));
  assert.ok(colIds.includes("farm-harvest"));
  assert.ok(colIds.includes("local-bazaar"));
  assert.ok(colIds.includes("evening-chill"));
  assert.ok(colIds.includes("corporate-clean"));
  assert.ok(colIds.includes("medical-care"));
  assert.ok(colIds.includes("family-love"));
  assert.ok(colIds.includes("travel-horizon"));
  assert.ok(colIds.includes("sports-energy"));
  assert.ok(colIds.includes("filmy-star"));
  assert.ok(colIds.includes("tech-horizon"));
  assert.ok(colIds.includes("wellness-calm"));
  assert.ok(colIds.includes("monsoon-rain"));
  assert.ok(colIds.includes("anniversary-glow"));
});

test("Theme Catalogue: All 30 named themes exist and have valid sanitized tokens", () => {
  assert.equal(NAMED_THEMES.length, 30);

  const defaultTheme = NAMED_THEMES[0];
  assert.equal(defaultTheme.id, "zen-classic");
  assert.equal(defaultTheme.isDefault, true);

  for (const theme of NAMED_THEMES) {
    assert.ok(theme.id, `Theme missing id: ${JSON.stringify(theme)}`);
    assert.ok(theme.name, `Theme missing name: ${theme.id}`);
    assert.ok(theme.category, `Theme missing category: ${theme.id}`);
    assert.ok(theme.collection, `Theme missing collection: ${theme.id}`);
    assert.ok(theme.lightTokens, `Theme missing lightTokens: ${theme.id}`);

    // Verify token validity
    const { valid, errors } = validateThemeTokens(theme.lightTokens);
    assert.ok(valid, `Theme ${theme.id} has invalid lightTokens: ${errors.join(", ")}`);
    if (theme.darkTokens) {
      const darkValidation = validateThemeTokens(theme.darkTokens);
      assert.ok(darkValidation.valid, `Theme ${theme.id} has invalid darkTokens: ${darkValidation.errors.join(", ")}`);
    }
  }
});

test("Theme Catalogue: queryThemeCatalogue performs case-insensitive search and filtering", () => {
  // Search query
  const searchClassic = queryThemeCatalogue({ query: "classic" });
  assert.ok(searchClassic.length >= 1);
  assert.equal(searchClassic[0].id, "zen-classic");

  // Category filter
  const amoledList = queryThemeCatalogue({ category: "amoled-pure" });
  assert.ok(amoledList.length >= 1);
  assert.equal(amoledList[0].category, "amoled-pure");

  // Collection filter
  const studentList = queryThemeCatalogue({ collection: "student-focus" });
  assert.ok(studentList.length >= 1);
  for (const t of studentList) {
    assert.equal(t.collection, "student-focus");
  }

  // Combined search
  const combined = queryThemeCatalogue({ category: "nature-sage", query: "kisan" });
  assert.ok(combined.length >= 1);
  assert.equal(combined[0].id, "farm-harvest");
});

test("Theme Catalogue: getThemeById returns target theme or safe fallback", () => {
  const match = getThemeById("liquid-glass");
  assert.equal(match.id, "liquid-glass");

  const fallback = getThemeById("non-existent-theme-xyz");
  assert.equal(fallback.id, "zen-classic");
});

test("Role Theme Adapters: 10 role profiles are defined with appearance nuances", () => {
  const requiredRoles = [
    "CUSTOMER", "CREATOR", "VENDOR", "WORKER", "RIDER",
    "KISAN", "TEACHER", "LEARNER", "SCHOOL", "BUSINESS"
  ];

  for (const role of requiredRoles) {
    const profile = ROLE_THEME_PROFILES[role];
    assert.ok(profile, `Missing role profile for: ${role}`);
    assert.equal(profile.roleId, role);
    assert.match(profile.signatureAccent, /^#[0-9A-Fa-f]{6}$/);
    assert.ok(Number.isFinite(profile.cardRadius));
  }
});

test("Role Theme Adapters: adaptThemeForRole adjusts cardRadius and iconContract without mutating RBAC", () => {
  const baseTheme = NAMED_THEMES[0];

  // Adapt for Kisan
  const kisanTheme = adaptThemeForRole(baseTheme, "KISAN");
  assert.equal(kisanTheme.roleContext, "KISAN");
  assert.equal(kisanTheme.roleProfile.displayName, "Kisan Agriculture");
  assert.equal(kisanTheme.tokens.cardRadius, 16);
  assert.equal(kisanTheme._securityInvariant, "Appearance only. No RBAC mutation allowed.");

  // Adapt for Creator
  const creatorTheme = adaptThemeForRole(baseTheme, "CREATOR");
  assert.equal(creatorTheme.roleContext, "CREATOR");
  assert.equal(creatorTheme.tokens.cardRadius, 20);
  assert.equal(creatorTheme.tokens.iconContract, "duotone");

  // Adapt for School
  const schoolTheme = adaptThemeForRole(baseTheme, "SCHOOL");
  assert.equal(schoolTheme.roleContext, "SCHOOL");
  assert.equal(schoolTheme.tokens.cardRadius, 10);
  assert.equal(schoolTheme.tokens.iconContract, "accessible");
});

test("Role Theme Adapters: Internal administrative roles strictly forbid custom appearance alteration", () => {
  assert.equal(isRoleCustomizationPermitted("CUSTOMER"), true);
  assert.equal(isRoleCustomizationPermitted("CREATOR"), true);
  assert.equal(isRoleCustomizationPermitted("VENDOR"), true);
  assert.equal(isRoleCustomizationPermitted("WORKER"), true);
  assert.equal(isRoleCustomizationPermitted("KISAN"), true);

  // Administrative / security internal roles are forbidden
  assert.equal(isRoleCustomizationPermitted("ADMIN"), false);
  assert.equal(isRoleCustomizationPermitted("SUPPORT_STAFF"), false);
  assert.equal(isRoleCustomizationPermitted("AUDITOR"), false);
  assert.equal(isRoleCustomizationPermitted("SYSTEM_SUPERUSER"), false);
});
