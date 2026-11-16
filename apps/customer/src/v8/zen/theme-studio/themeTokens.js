// HOWDI Theme Studio — Token Schema, Color Mathematics & WCAG Contrast Validator
// Architecture: Strict validated token schema, safe fallbacks, zero unapproved CSS injection.

export const TOKEN_VERSION = "1.0.0";

// Approved primary swatches for HOWDI design system
export const APPROVED_PRIMARY_SWATCHES = Object.freeze([
  { id: "cobalt", name: "HOWDI Cobalt", hex: "#1F5AF6", isDefault: true },
  { id: "indigo", name: "Royal Indigo", hex: "#4F46E5" },
  { id: "teal", name: "Forest Teal", hex: "#0E7C86" },
  { id: "emerald", name: "Vibrant Emerald", hex: "#12805C" },
  { id: "saffron", name: "Warm Saffron", hex: "#B45309" },
  { id: "rose", name: "Deep Rose", hex: "#BE185D" },
  { id: "slate", name: "Slate Charcoal", hex: "#334155" },
  { id: "violet", name: "Velvet Violet", hex: "#6D28D9" },
]);

// Six approved icon contracts (Contracts A to F)
export const ICON_CONTRACTS = Object.freeze({
  A: { id: "standard", name: "Contract A: Standard Geometric", strokeWidth: 1.75, style: "stroke", rx: 3 },
  B: { id: "duotone", name: "Contract B: Duotone Tint", strokeWidth: 1.75, style: "duotone", rx: 3 },
  C: { id: "minimal", name: "Contract C: Minimal Hairline", strokeWidth: 1.25, style: "hairline", rx: 2 },
  D: { id: "bold", name: "Contract D: High Weight Bold", strokeWidth: 2.4, style: "heavy", rx: 4 },
  E: { id: "playful", name: "Contract E: Soft Playful", strokeWidth: 2.0, style: "rounded", rx: 6 },
  F: { id: "accessible", name: "Contract F: Accessible High-Contrast", strokeWidth: 2.2, style: "enclosed", rx: 2 },
});

// Approved Motion Presets (MOT-01 through MOT-07)
export const MOTION_PRESETS = Object.freeze({
  "MOT-01": { id: "MOT-01", name: "Standard Zen", duration: "0.2s", timing: "cubic-bezier(0.16, 1, 0.3, 1)", physics: false, reduced: false },
  "MOT-02": { id: "MOT-02", name: "Fluid Morphing", duration: "0.32s", timing: "cubic-bezier(0.34, 1.56, 0.64, 1)", physics: true, reduced: false },
  "MOT-03": { id: "MOT-03", name: "Micro-Interaction Glow", duration: "0.15s", timing: "ease-out", physics: false, reduced: false },
  "MOT-04": { id: "MOT-04", name: "Tab & Chip Sliding Bar", duration: "0.24s", timing: "cubic-bezier(0.2, 0.8, 0.2, 1)", physics: false, reduced: false },
  "MOT-05": { id: "MOT-05", name: "Page Transition Slide", duration: "0.28s", timing: "cubic-bezier(0.1, 0.9, 0.2, 1)", physics: false, reduced: false },
  "MOT-06": { id: "MOT-06", name: "Low-Power Battery-Saver", duration: "0.1s", timing: "linear", physics: false, reduced: false, loopOff: true },
  "MOT-07": { id: "MOT-07", name: "Reduced Motion (A11y)", duration: "0s", timing: "step-end", physics: false, reduced: true, loopOff: true },
});

// Canonical Zen V2 Classic Token Set (Light Mode Baseline)
export const ZEN_V2_LIGHT_TOKENS = Object.freeze({
  brand: "#1F5AF6",
  brandHover: "#1749D6",
  brandText: "#1A55E8",
  pageBg: "#F3F6FC",
  cardBg: "#FFFFFF",
  cardBorder: "#E1E8F4",
  cardBorderSubtle: "#D3DDEF",
  textPrimary: "#0D1A3A",
  textSecondary: "#22304F",
  textMuted: "#5A6784",
  accentSoft: "#E8EFFF",
  accentTile: "#DBE6FF",
  ok: "#12805C",
  okSoft: "#E3F6EE",
  danger: "#C62828",
  dangerSoft: "#FDECEC",
  glowBase: "rgba(31, 90, 246, 0.38)",
  glowRing: "rgba(31, 90, 246, 0.12)",
  cardRadius: 18,
  cardSpacing: 14,
  textScale: 100,
  iconContract: "standard",
  motionPreset: "MOT-01",
});

// Canonical Zen V2 Classic Token Set (Dark Mode Baseline)
export const ZEN_V2_DARK_TOKENS = Object.freeze({
  brand: "#3C82FF",
  brandHover: "#5594FF",
  brandText: "#8FB0FF",
  pageBg: "#0B1430",
  cardBg: "#121D3D",
  cardBorder: "#24345E",
  cardBorderSubtle: "#2D4070",
  textPrimary: "#EAF0FF",
  textSecondary: "#C9D5F0",
  textMuted: "#93A3C8",
  accentSoft: "#16254B",
  accentTile: "#1C2B52",
  ok: "#10B981",
  okSoft: "#10332A",
  danger: "#EF4444",
  dangerSoft: "#3A1A24",
  glowBase: "rgba(60, 130, 255, 0.62)",
  glowRing: "rgba(77, 139, 255, 0.18)",
  cardRadius: 18,
  cardSpacing: 14,
  textScale: 100,
  iconContract: "standard",
  motionPreset: "MOT-01",
});

// Canonical High-Contrast Token Set (WCAG AAA 7:1 Guard)
export const HIGH_CONTRAST_TOKENS = Object.freeze({
  brand: "#0036C7",
  brandHover: "#002AA1",
  brandText: "#002AA1",
  pageBg: "#FFFFFF",
  cardBg: "#FFFFFF",
  cardBorder: "#000000",
  cardBorderSubtle: "#222222",
  textPrimary: "#000000",
  textSecondary: "#111111",
  textMuted: "#2B2B2B",
  accentSoft: "#E0EBFF",
  accentTile: "#C7DCFF",
  ok: "#065F46",
  okSoft: "#D1FAE5",
  danger: "#991B1B",
  dangerSoft: "#FEE2E2",
  glowBase: "rgba(0, 54, 199, 0.5)",
  glowRing: "rgba(0, 0, 0, 0.3)",
  cardRadius: 4,
  cardSpacing: 14,
  textScale: 100,
  iconContract: "accessible",
  motionPreset: "MOT-07",
});

// Hex color validation pattern (#RGB, #RRGGBB, #RRGGBBAA)
const HEX_COLOR_REGEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const RGBA_COLOR_REGEX = /^rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+(\s*,\s*[\d.]+\s*)?\)$/i;

// Color Sanitization and Parsing
export function sanitizeColor(color, fallback = "#1F5AF6") {
  if (typeof color !== "string") return fallback;
  const trimmed = color.trim();
  if (HEX_COLOR_REGEX.test(trimmed)) return trimmed;
  if (RGBA_COLOR_REGEX.test(trimmed)) return trimmed;
  return fallback;
}

// Convert Hex to RGB object
export function hexToRgb(hex) {
  let cleanHex = hex.replace(/^#/, "");
  if (cleanHex.length === 3) {
    cleanHex = cleanHex.split("").map((c) => c + c).join("");
  }
  const num = parseInt(cleanHex.slice(0, 6), 16);
  if (Number.isNaN(num)) return { r: 31, g: 90, b: 246 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

// Calculate relative luminance in accordance with WCAG 2.1 specs
export function getRelativeLuminance(r, g, b) {
  const [rs, gs, bs] = [r, g, b].map((v) => {
    const val = v / 255;
    return val <= 0.03928 ? val / 12.92 : Math.pow((val + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

// Calculate contrast ratio between two hex colors (returns ratio e.g. 4.54)
export function getContrastRatio(hexForeground, hexBackground) {
  const fg = hexToRgb(sanitizeColor(hexForeground, "#000000"));
  const bg = hexToRgb(sanitizeColor(hexBackground, "#FFFFFF"));
  const lum1 = getRelativeLuminance(fg.r, fg.g, fg.b);
  const lum2 = getRelativeLuminance(bg.r, bg.g, bg.b);
  const brightest = Math.max(lum1, lum2);
  const darkest = Math.min(lum1, lum2);
  return Number(((brightest + 0.05) / (darkest + 0.05)).toFixed(2));
}

// Contrast Compliance Level Checker
export function evaluateWcagCompliance(contrastRatio, isLargeText = false) {
  const thresholdAA = isLargeText ? 3.0 : 4.5;
  const thresholdAAA = isLargeText ? 4.5 : 7.0;
  return {
    ratio: contrastRatio,
    passAA: contrastRatio >= thresholdAA,
    passAAA: contrastRatio >= thresholdAAA,
    rating: contrastRatio >= thresholdAAA ? "AAA" : contrastRatio >= thresholdAA ? "AA" : "FAIL",
  };
}

// Validate complete token payload against schema
export function validateThemeTokens(tokens) {
  if (!tokens || typeof tokens !== "object") {
    return { valid: false, errors: ["Tokens must be an object"], sanitized: { ...ZEN_V2_LIGHT_TOKENS } };
  }
  const errors = [];
  const sanitized = {};

  // Validate color keys
  const colorKeys = [
    "brand", "brandHover", "brandText", "pageBg", "cardBg", "cardBorder",
    "cardBorderSubtle", "textPrimary", "textSecondary", "textMuted",
    "accentSoft", "accentTile", "ok", "okSoft", "danger", "dangerSoft"
  ];

  for (const key of colorKeys) {
    if (tokens[key] !== undefined) {
      const rawVal = String(tokens[key]).trim();
      if (!HEX_COLOR_REGEX.test(rawVal) && !RGBA_COLOR_REGEX.test(rawVal)) {
        errors.push(`Invalid color for token ${key}: ${tokens[key]}`);
        sanitized[key] = ZEN_V2_LIGHT_TOKENS[key];
      } else {
        sanitized[key] = rawVal;
      }
    } else {
      sanitized[key] = ZEN_V2_LIGHT_TOKENS[key];
    }
  }

  // Validate cardRadius (0..32)
  const rad = Number(tokens.cardRadius);
  sanitized.cardRadius = Number.isFinite(rad) ? Math.min(32, Math.max(0, Math.round(rad))) : 18;

  // Validate cardSpacing (8..24)
  const spc = Number(tokens.cardSpacing);
  sanitized.cardSpacing = Number.isFinite(spc) ? Math.min(24, Math.max(8, Math.round(spc))) : 14;

  // Validate textScale (90, 100, 115)
  const scale = Number(tokens.textScale);
  sanitized.textScale = [90, 100, 115].includes(scale) ? scale : 100;

  // Validate iconContract (A-F keys or names)
  const validContracts = ["standard", "duotone", "minimal", "bold", "playful", "accessible"];
  sanitized.iconContract = validContracts.includes(tokens.iconContract) ? tokens.iconContract : "standard";

  // Validate motionPreset (MOT-01..MOT-07)
  sanitized.motionPreset = MOTION_PRESETS[tokens.motionPreset] ? tokens.motionPreset : "MOT-01";

  // Validate glow values
  sanitized.glowBase = typeof tokens.glowBase === "string" && tokens.glowBase.startsWith("rgba(") ? tokens.glowBase : ZEN_V2_LIGHT_TOKENS.glowBase;
  sanitized.glowRing = typeof tokens.glowRing === "string" && tokens.glowRing.startsWith("rgba(") ? tokens.glowRing : ZEN_V2_LIGHT_TOKENS.glowRing;

  return {
    valid: errors.length === 0,
    errors,
    sanitized,
  };
}
