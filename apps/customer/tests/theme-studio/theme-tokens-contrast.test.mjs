// Automated Test Suite: Theme Studio Tokens, Validation & Contrast Mathematics
import test from "node:test";
import assert from "node:assert/strict";

import {
  ZEN_V2_LIGHT_TOKENS,
  ZEN_V2_DARK_TOKENS,
  HIGH_CONTRAST_TOKENS,
  APPROVED_PRIMARY_SWATCHES,
  ICON_CONTRACTS,
  MOTION_PRESETS,
  sanitizeColor,
  hexToRgb,
  getRelativeLuminance,
  getContrastRatio,
  evaluateWcagCompliance,
  validateThemeTokens,
} from "../../src/v8/zen/theme-studio/themeTokens.js";

test("Theme Studio Tokens: Default token sets are intact and frozen", () => {
  assert.equal(ZEN_V2_LIGHT_TOKENS.brand, "#1F5AF6");
  assert.equal(ZEN_V2_LIGHT_TOKENS.cardRadius, 18);
  assert.equal(ZEN_V2_DARK_TOKENS.brand, "#3C82FF");
  assert.equal(HIGH_CONTRAST_TOKENS.brand, "#0036C7");
  assert.equal(HIGH_CONTRAST_TOKENS.iconContract, "accessible");
  assert.equal(HIGH_CONTRAST_TOKENS.motionPreset, "MOT-07");
});

test("Theme Studio Tokens: Approved primary swatches contain 8 valid hex colors", () => {
  assert.equal(APPROVED_PRIMARY_SWATCHES.length, 8);
  for (const sw of APPROVED_PRIMARY_SWATCHES) {
    assert.match(sw.hex, /^#[0-9A-Fa-f]{6}$/);
  }
  const defaultSwatch = APPROVED_PRIMARY_SWATCHES.find((s) => s.isDefault);
  assert.equal(defaultSwatch.hex, "#1F5AF6");
});

test("Theme Studio Tokens: 6 approved icon contracts exist", () => {
  const keys = Object.keys(ICON_CONTRACTS);
  assert.deepEqual(keys, ["A", "B", "C", "D", "E", "F"]);
  assert.equal(ICON_CONTRACTS.A.id, "standard");
  assert.equal(ICON_CONTRACTS.F.id, "accessible");
});

test("Theme Studio Tokens: MOT-01 through MOT-07 motion presets are defined", () => {
  const motKeys = Object.keys(MOTION_PRESETS);
  assert.equal(motKeys.length, 7);
  assert.equal(MOTION_PRESETS["MOT-01"].name, "Standard Zen");
  assert.equal(MOTION_PRESETS["MOT-07"].reduced, true);
  assert.equal(MOTION_PRESETS["MOT-07"].duration, "0s");
});

test("Color Sanitization: cleans valid hex and rgba, rejects dangerous strings", () => {
  assert.equal(sanitizeColor("#1F5AF6"), "#1F5AF6");
  assert.equal(sanitizeColor("  #fff  "), "#fff");
  assert.equal(sanitizeColor("rgba(31, 90, 246, 0.5)"), "rgba(31, 90, 246, 0.5)");
  assert.equal(sanitizeColor("javascript:alert(1)", "#1F5AF6"), "#1F5AF6");
  assert.equal(sanitizeColor("red; background: black", "#1F5AF6"), "#1F5AF6");
  assert.equal(sanitizeColor(null, "#1F5AF6"), "#1F5AF6");
});

test("Contrast Mathematics: Hex to RGB and relative luminance compute accurately", () => {
  const white = hexToRgb("#ffffff");
  assert.deepEqual(white, { r: 255, g: 255, b: 255 });
  assert.equal(getRelativeLuminance(255, 255, 255), 1);

  const black = hexToRgb("#000000");
  assert.deepEqual(black, { r: 0, g: 0, b: 0 });
  assert.equal(getRelativeLuminance(0, 0, 0), 0);

  // Pure black on pure white must equal 21:1
  const maxRatio = getContrastRatio("#000000", "#FFFFFF");
  assert.equal(maxRatio, 21);

  // Pure white on pure white must equal 1:1
  const minRatio = getContrastRatio("#FFFFFF", "#FFFFFF");
  assert.equal(minRatio, 1);
});

test("WCAG Contrast Evaluation: Correctly evaluates AA, AAA and Fail states", () => {
  const normalText = evaluateWcagCompliance(4.8, false);
  assert.equal(normalText.passAA, true);
  assert.equal(normalText.passAAA, false);
  assert.equal(normalText.rating, "AA");

  const highContrast = evaluateWcagCompliance(8.2, false);
  assert.equal(highContrast.passAA, true);
  assert.equal(highContrast.passAAA, true);
  assert.equal(highContrast.rating, "AAA");

  const failContrast = evaluateWcagCompliance(2.4, false);
  assert.equal(failContrast.passAA, false);
  assert.equal(failContrast.rating, "FAIL");

  // Large text requires lower 3:1 threshold for AA
  const largeText = evaluateWcagCompliance(3.2, true);
  assert.equal(largeText.passAA, true);
  assert.equal(largeText.rating, "AA");
});

test("Token Validator: Enforces sanitization and range limits", () => {
  const dirty = {
    brand: "not-a-color",
    cardRadius: 999, // Should clamp to 32
    cardSpacing: 2,  // Should clamp to 8
    textScale: 150,  // Should fallback to 100
  };
  const { valid, errors, sanitized } = validateThemeTokens(dirty);
  assert.equal(valid, false);
  assert.ok(errors.length > 0);
  assert.equal(sanitized.brand, ZEN_V2_LIGHT_TOKENS.brand);
  assert.equal(sanitized.cardRadius, 32);
  assert.equal(sanitized.cardSpacing, 8);
  assert.equal(sanitized.textScale, 100);
});
