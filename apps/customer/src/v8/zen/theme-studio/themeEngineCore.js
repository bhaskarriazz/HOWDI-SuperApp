// HOWDI Theme Studio — Theme Engine Core
// Evaluates active mode, generates scoped CSS custom properties, and manages DOM application.

import {
  ZEN_V2_LIGHT_TOKENS,
  ZEN_V2_DARK_TOKENS,
  HIGH_CONTRAST_TOKENS,
  MOTION_PRESETS,
  validateThemeTokens,
} from "./themeTokens.js";

// Detect system color scheme preference
export function detectSystemTheme() {
  if (typeof window === "undefined" || !window.matchMedia) return "light";
  try {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  } catch {
    return "light";
  }
}

// Detect system reduced motion preference
export function detectSystemReducedMotion() {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

// Resolve effective mode from theme mode setting ("light" | "dark" | "system" | "highContrast")
export function resolveEffectiveMode(modePreference) {
  if (modePreference === "highContrast") return "highContrast";
  if (modePreference === "dark") return "dark";
  if (modePreference === "light") return "light";
  return detectSystemTheme();
}

// Resolve effective token set for given mode and custom overrides
export function resolveThemeTokens(themeConfig, modePreference = "system") {
  const effectiveMode = resolveEffectiveMode(modePreference);

  // Baseline selection
  let baseTokens = ZEN_V2_LIGHT_TOKENS;
  if (effectiveMode === "highContrast") {
    baseTokens = HIGH_CONTRAST_TOKENS;
  } else if (effectiveMode === "dark") {
    baseTokens = ZEN_V2_DARK_TOKENS;
  }

  if (!themeConfig || typeof themeConfig !== "object") {
    return { ...baseTokens };
  }

  // Choose mode-specific overrides if available
  const modeSpecific =
    effectiveMode === "dark"
      ? themeConfig.darkTokens || themeConfig.tokens
      : themeConfig.lightTokens || themeConfig.tokens;

  const merged = { ...baseTokens, ...(modeSpecific || {}) };
  const { sanitized } = validateThemeTokens(merged);
  return sanitized;
}

// Generate CSS Custom Properties object corresponding to Zen V2 variables
export function generateCssVariables(tokens, options = {}) {
  const { motionPreset = "MOT-01", forceReducedMotion = false } = options;
  const motion = forceReducedMotion
    ? MOTION_PRESETS["MOT-07"]
    : MOTION_PRESETS[tokens.motionPreset || motionPreset] || MOTION_PRESETS["MOT-01"];

  return {
    "--z-cobalt": tokens.brand,
    "--z-brand-hover": tokens.brandHover,
    "--z-ctext": tokens.brandText,
    "--z-page": tokens.pageBg,
    "--z-card": tokens.cardBg,
    "--z-line": tokens.cardBorder,
    "--z-line2": tokens.cardBorderSubtle,
    "--z-ink": tokens.textPrimary,
    "--z-ink2": tokens.textSecondary,
    "--z-muted": tokens.textMuted,
    "--z-soft": tokens.accentSoft,
    "--z-tile": tokens.accentTile,
    "--z-ok": tokens.ok,
    "--z-oksoft": tokens.okSoft,
    "--z-red": tokens.danger,
    "--z-redsoft": tokens.dangerSoft,
    "--z-gl": tokens.glowBase,
    "--z-glr": tokens.glowRing,
    "--zk-radius": `${tokens.cardRadius}px`,
    "--zk-spacing": `${tokens.cardSpacing}px`,
    "--zk-text-scale": `${(tokens.textScale || 100) / 100}`,
    "--zk-motion-dur": motion.duration,
    "--zk-motion-timing": motion.timing,
    "--zk-icon-contract": tokens.iconContract || "standard",
    "--v8-bg": tokens.pageBg,
    "--v8-surface": tokens.cardBg,
    "--v8-line": tokens.cardBorder,
    "--v8-text": tokens.textPrimary,
    "--v8-muted": tokens.textMuted,
    "--v8-primary": tokens.brand,
    "--v-page": tokens.pageBg,
    "--v-card": tokens.cardBg,
    "--v-line": tokens.cardBorder,
    "--v-ink": tokens.textPrimary,
    "--v-muted": tokens.textMuted,
    "--v-cobalt": tokens.brand,
  };
}

// Convert CSS variables dictionary to inline style string or object
export function getCssVariablesInline(tokens, options = {}) {
  const vars = generateCssVariables(tokens, options);
  return Object.entries(vars)
    .map(([k, v]) => `${k}:${v}`)
    .join(";");
}

// Apply theme custom properties and data attributes to a DOM element (root or scoped container)
export function applyThemeToDom(element, themeConfig, options = {}) {
  if (!element || typeof element.setAttribute !== "function") return;

  const { mode = "system", forceReducedMotion = false, isHighContrast = false } = options;
  const baseMode = resolveEffectiveMode(mode);
  const highContrastActive = Boolean(isHighContrast || mode === "highContrast");
  const effectiveMode = highContrastActive ? "highContrast" : baseMode;
  const tokens = resolveThemeTokens(themeConfig, effectiveMode);
  const vars = generateCssVariables(tokens, {
    motionPreset: tokens.motionPreset,
    forceReducedMotion: forceReducedMotion || detectSystemReducedMotion(),
  });

  // Set style properties safely
  for (const [prop, val] of Object.entries(vars)) {
    element.style.setProperty(prop, val);
  }

  // Set DOM data attributes
  // Preserve base light/dark mode on data-theme attribute so high contrast does NOT reset light/dark theme!
  const themeMode = baseMode === "dark" ? "dark" : "light";
  element.setAttribute("data-theme", themeMode);
  element.setAttribute("data-contrast", highContrastActive ? "high" : "normal");
  element.setAttribute(
    "data-motion",
    forceReducedMotion || detectSystemReducedMotion() || tokens.motionPreset === "MOT-07"
      ? "reduced"
      : "full"
  );
  if (themeConfig?.id) {
    element.setAttribute("data-howdi-theme", themeConfig.id);
  }
}

// Reset DOM element back to default canonical Zen V2 tokens
export function resetDomTheme(element) {
  if (!element || typeof element.removeAttribute !== "function") return;

  const defaultVars = generateCssVariables(ZEN_V2_LIGHT_TOKENS);
  for (const prop of Object.keys(defaultVars)) {
    element.style.removeProperty(prop);
  }
  element.removeAttribute("data-howdi-theme");
  element.setAttribute("data-theme", "light");
  element.setAttribute("data-contrast", "normal");
  element.setAttribute("data-motion", "full");
}
