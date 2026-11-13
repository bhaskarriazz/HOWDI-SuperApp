// Automated Test Suite: Theme Studio Engine Lifecycle, Modes, CSS Variables & DOM
import test from "node:test";
import assert from "node:assert/strict";

import {
  detectSystemTheme,
  detectSystemReducedMotion,
  resolveEffectiveMode,
  resolveThemeTokens,
  generateCssVariables,
  getCssVariablesInline,
  applyThemeToDom,
  resetDomTheme,
} from "../../src/v8/zen/theme-studio/themeEngineCore.js";
import {
  ZEN_V2_LIGHT_TOKENS,
  ZEN_V2_DARK_TOKENS,
  HIGH_CONTRAST_TOKENS,
  MOTION_PRESETS,
} from "../../src/v8/zen/theme-studio/themeTokens.js";

test("Theme Engine: detectSystemTheme and detectSystemReducedMotion default gracefully in node", () => {
  assert.equal(detectSystemTheme(), "light");
  assert.equal(detectSystemReducedMotion(), false);
});

test("Theme Engine: resolveEffectiveMode respects user preference explicitly", () => {
  assert.equal(resolveEffectiveMode("light"), "light");
  assert.equal(resolveEffectiveMode("dark"), "dark");
  assert.equal(resolveEffectiveMode("highContrast"), "highContrast");
  assert.equal(resolveEffectiveMode("system"), "light");
});

test("Theme Engine: resolveThemeTokens falls back safely to Zen V2 baselines", () => {
  // Light mode fallback
  const lightTokens = resolveThemeTokens(null, "light");
  assert.equal(lightTokens.brand, ZEN_V2_LIGHT_TOKENS.brand);
  assert.equal(lightTokens.pageBg, ZEN_V2_LIGHT_TOKENS.pageBg);

  // Dark mode fallback
  const darkTokens = resolveThemeTokens(null, "dark");
  assert.equal(darkTokens.brand, ZEN_V2_DARK_TOKENS.brand);
  assert.equal(darkTokens.pageBg, ZEN_V2_DARK_TOKENS.pageBg);

  // High contrast mode fallback
  const hcTokens = resolveThemeTokens(null, "highContrast");
  assert.equal(hcTokens.brand, HIGH_CONTRAST_TOKENS.brand);
  assert.equal(hcTokens.cardBorder, HIGH_CONTRAST_TOKENS.cardBorder);
  assert.equal(hcTokens.motionPreset, "MOT-07");
});

test("Theme Engine: resolveThemeTokens merges valid themeConfig overrides with sanitization", () => {
  const customConfig = {
    id: "my-emerald",
    tokens: {
      brand: "#10B981",
      cardRadius: 24,
    },
    darkTokens: {
      brand: "#34D399",
      cardRadius: 24,
    },
  };

  const resolvedLight = resolveThemeTokens(customConfig, "light");
  assert.equal(resolvedLight.brand, "#10B981");
  assert.equal(resolvedLight.cardRadius, 24);
  assert.equal(resolvedLight.pageBg, ZEN_V2_LIGHT_TOKENS.pageBg);

  const resolvedDark = resolveThemeTokens(customConfig, "dark");
  assert.equal(resolvedDark.brand, "#34D399");
  assert.equal(resolvedDark.cardRadius, 24);
  assert.equal(resolvedDark.pageBg, ZEN_V2_DARK_TOKENS.pageBg);
});

test("Theme Engine: generateCssVariables maps tokens to Zen V2 CSS custom properties", () => {
  const vars = generateCssVariables(ZEN_V2_LIGHT_TOKENS);
  assert.equal(vars["--z-cobalt"], "#1F5AF6");
  assert.equal(vars["--z-page"], "#F3F6FC");
  assert.equal(vars["--z-card"], "#FFFFFF");
  assert.equal(vars["--zk-radius"], "18px");
  assert.equal(vars["--zk-spacing"], "14px");
  assert.equal(vars["--zk-text-scale"], "1");
  assert.equal(vars["--zk-motion-dur"], MOTION_PRESETS["MOT-01"].duration);
  assert.equal(vars["--zk-icon-contract"], "standard");
});

test("Theme Engine: getCssVariablesInline produces semicolon-separated CSS property string", () => {
  const inline = getCssVariablesInline(ZEN_V2_LIGHT_TOKENS);
  assert.match(inline, /--z-cobalt:#1F5AF6;/);
  assert.match(inline, /--zk-radius:18px;/);
  assert.match(inline, /--z-page:#F3F6FC;/);
});

test("Theme Engine: Reduced motion forces MOT-07 duration 0s", () => {
  const varsReduced = generateCssVariables(ZEN_V2_LIGHT_TOKENS, { forceReducedMotion: true });
  assert.equal(varsReduced["--zk-motion-dur"], "0s");
  assert.equal(varsReduced["--zk-motion-timing"], "step-end");
});

test("Theme Engine: applyThemeToDom and resetDomTheme safely mutate and clean DOM attributes", () => {
  const styles = new Map();
  const attributes = new Map();

  const mockElement = {
    style: {
      setProperty: (prop, val) => styles.set(prop, val),
      removeProperty: (prop) => styles.delete(prop),
    },
    setAttribute: (name, val) => attributes.set(name, val),
    removeAttribute: (name) => attributes.delete(name),
  };

  const customTheme = {
    id: "test-theme-01",
    tokens: {
      brand: "#7C3AED",
      cardRadius: 20,
    },
  };

  // Apply theme
  applyThemeToDom(mockElement, customTheme, { mode: "dark" });

  assert.equal(attributes.get("data-theme"), "dark");
  assert.equal(attributes.get("data-contrast"), "normal");
  assert.equal(attributes.get("data-howdi-theme"), "test-theme-01");
  assert.equal(styles.get("--z-cobalt"), "#7C3AED");
  assert.equal(styles.get("--zk-radius"), "20px");

  // Reset theme
  resetDomTheme(mockElement);

  assert.equal(attributes.get("data-theme"), "light");
  assert.equal(attributes.get("data-contrast"), "normal");
  assert.equal(attributes.has("data-howdi-theme"), false);
  assert.equal(styles.has("--z-cobalt"), false);
  assert.equal(styles.has("--zk-radius"), false);
});
