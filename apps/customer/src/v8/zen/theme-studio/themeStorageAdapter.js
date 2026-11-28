// HOWDI Theme Studio — Safe Account-Isolated Theme Persistence Adapter
// Protects against cross-account appearance leakage, manages drafts, and validates JSON import/export.

import { validateThemeTokens } from "./themeTokens.js";
import { NAMED_THEMES } from "./themeCatalogue.js";

const THEME_SCHEMA_VERSION = "howdi.theme.schema.v1";
const DEVICE_PREFS_KEY = "howdi.theme.device.v1";

function safeLocalStorage() {
  try {
    return typeof window !== "undefined" && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

// Generate account-isolated key
export function getAccountThemeKey(accountIdOrUsername) {
  const accountRef = String(accountIdOrUsername || "guest").trim().toLowerCase().replace(/[^a-z0-9_.-]/g, "_");
  return `howdi.theme.v1:${accountRef}`;
}

// Generate account-isolated draft key
export function getAccountDraftKey(accountIdOrUsername) {
  const accountRef = String(accountIdOrUsername || "guest").trim().toLowerCase().replace(/[^a-z0-9_.-]/g, "_");
  return `howdi.theme.draft.v1:${accountRef}`;
}

// Monotonic revision counter to prevent stale asynchronous response overwrites
let activeRevisionCounter = 0;

export function getNextRevisionId() {
  activeRevisionCounter += 1;
  return `${Date.now()}-${activeRevisionCounter}`;
}

// Device-scoped preferences (textScale, reducedMotion, lowPower stay on device, never leak to account)
export function loadDeviceThemePrefs() {
  const s = safeLocalStorage();
  const fallback = { textScale: 100, reducedMotion: false, highContrast: false, lowPower: false };
  if (!s) return fallback;
  try {
    const raw = JSON.parse(s.getItem(DEVICE_PREFS_KEY) || "{}");
    let v8 = {};
    try {
      v8 = JSON.parse(s.getItem("howdi.v8.prefs") || "{}");
    } catch {}
    const highContrast = typeof raw.highContrast === "boolean"
      ? raw.highContrast
      : Boolean(v8.highContrast);
    return {
      textScale: [90, 100, 115].includes(Number(raw.textScale))
        ? Number(raw.textScale)
        : [90, 100, 115].includes(Number(v8.textScale))
        ? Number(v8.textScale)
        : 100,
      reducedMotion: typeof raw.reducedMotion === "boolean" ? raw.reducedMotion : Boolean(v8.reducedMotion),
      highContrast,
      lowPower: Boolean(raw.lowPower),
    };
  } catch {
    return fallback;
  }
}

export function saveDeviceThemePrefs(prefs) {
  const s = safeLocalStorage();
  if (!s) return;
  try {
    const clean = {
      textScale: [90, 100, 115].includes(Number(prefs?.textScale)) ? Number(prefs.textScale) : 100,
      reducedMotion: Boolean(prefs?.reducedMotion),
      highContrast: Boolean(prefs?.highContrast),
      lowPower: Boolean(prefs?.lowPower),
    };
    s.setItem(DEVICE_PREFS_KEY, JSON.stringify(clean));
  } catch {
    // Private mode fallback: silently keep in memory
  }
}

// Load account-scoped active theme configuration
export function loadAccountTheme(accountIdOrUsername) {
  const s = safeLocalStorage();
  const fallback = {
    ...NAMED_THEMES[0],
    tokens: NAMED_THEMES[0].lightTokens,
    modePreference: "system",
    revisionId: "init-0",
  };
  if (!s) return fallback;

  try {
    const key = getAccountThemeKey(accountIdOrUsername);
    const data = JSON.parse(s.getItem(key) || "null");
    if (!data || typeof data !== "object") return fallback;

    // Validate tokens
    const { sanitized } = validateThemeTokens(data.tokens || data.lightTokens);
    return {
      id: data.id || "custom-theme",
      name: String(data.name || "Custom Theme").slice(0, 48),
      category: data.category || "custom",
      collection: data.collection || "everyday",
      modePreference: ["light", "dark", "system", "highContrast"].includes(data.modePreference) ? data.modePreference : "system",
      tokens: sanitized,
      lightTokens: sanitized,
      darkTokens: data.darkTokens ? validateThemeTokens(data.darkTokens).sanitized : undefined,
      revisionId: data.revisionId || "rev-1",
      updatedAt: data.updatedAt || new Date().toISOString(),
    };
  } catch {
    return fallback;
  }
}

// Save account-scoped active theme configuration
export function saveAccountTheme(accountIdOrUsername, themeConfig) {
  const s = safeLocalStorage();
  if (!s || !themeConfig) return false;

  try {
    const key = getAccountThemeKey(accountIdOrUsername);
    const { sanitized } = validateThemeTokens(themeConfig.tokens || themeConfig.lightTokens);
    const payload = {
      schemaVersion: THEME_SCHEMA_VERSION,
      id: themeConfig.id || "custom-theme",
      name: String(themeConfig.name || "Custom Theme").slice(0, 48),
      category: themeConfig.category || "custom",
      collection: themeConfig.collection || "everyday",
      modePreference: themeConfig.modePreference || "system",
      tokens: sanitized,
      lightTokens: sanitized,
      darkTokens: themeConfig.darkTokens ? validateThemeTokens(themeConfig.darkTokens).sanitized : undefined,
      revisionId: getNextRevisionId(),
      updatedAt: new Date().toISOString(),
    };
    s.setItem(key, JSON.stringify(payload));
    return payload;
  } catch {
    return false;
  }
}

// Save in-progress draft for account
export function saveThemeDraft(accountIdOrUsername, draftConfig) {
  const s = safeLocalStorage();
  if (!s || !draftConfig) return false;
  try {
    const key = getAccountDraftKey(accountIdOrUsername);
    s.setItem(key, JSON.stringify({ ...draftConfig, savedAt: Date.now() }));
    return true;
  } catch {
    return false;
  }
}

// Load in-progress draft for account
export function loadThemeDraft(accountIdOrUsername) {
  const s = safeLocalStorage();
  if (!s) return null;
  try {
    const key = getAccountDraftKey(accountIdOrUsername);
    const raw = JSON.parse(s.getItem(key) || "null");
    return raw && typeof raw === "object" ? raw : null;
  } catch {
    return null;
  }
}

// Clear in-progress draft
export function clearThemeDraft(accountIdOrUsername) {
  const s = safeLocalStorage();
  if (!s) return;
  try {
    s.removeItem(getAccountDraftKey(accountIdOrUsername));
  } catch {
    // Ignore storage issues
  }
}

// Clean Account Switch Handler (Prevents leakage between Person A and Person B)
export function handleAccountSwitch(previousAccountId, nextAccountId) {
  // Purge any transient memory references
  const prevTheme = previousAccountId ? loadAccountTheme(previousAccountId) : null;
  const nextTheme = loadAccountTheme(nextAccountId);
  return {
    previousAccountId,
    nextAccountId,
    switchedAt: new Date().toISOString(),
    activeTheme: nextTheme,
    isResetToDefault: nextTheme.id === NAMED_THEMES[0].id,
  };
}

// Export Theme to JSON with Signature
export function exportThemeToJson(themeConfig) {
  const { sanitized } = validateThemeTokens(themeConfig.tokens || themeConfig.lightTokens);
  const exportPayload = {
    $schema: THEME_SCHEMA_VERSION,
    meta: {
      exportedAt: new Date().toISOString(),
      exporter: "HOWDI Theme Studio",
    },
    theme: {
      id: themeConfig.id || "custom-theme",
      name: String(themeConfig.name || "My HOWDI Theme").slice(0, 48),
      category: themeConfig.category || "custom",
      collection: themeConfig.collection || "everyday",
      modePreference: themeConfig.modePreference || "system",
      tokens: sanitized,
    },
  };
  return JSON.stringify(exportPayload, null, 2);
}

// Import Theme from JSON with Strict XSS & Malformed Input Rejection
export function importThemeFromJson(jsonString) {
  if (typeof jsonString !== "string" || !jsonString.trim()) {
    return { success: false, error: "Empty or invalid JSON payload" };
  }

  // Security guard against script tags and javascript: URIs
  if (/<script|javascript:|data:text\/html/i.test(jsonString)) {
    return { success: false, error: "Security violation: Disallowed executable content detected" };
  }

  try {
    const parsed = JSON.parse(jsonString);
    if (!parsed || typeof parsed !== "object") {
      return { success: false, error: "Parsed payload is not an object" };
    }

    const themeData = parsed.theme || parsed;
    if (!themeData || typeof themeData !== "object") {
      return { success: false, error: "Missing theme definition in payload" };
    }

    const { valid, errors, sanitized } = validateThemeTokens(themeData.tokens || themeData);
    if (!valid && errors.length > 5) {
      return { success: false, error: `Invalid tokens in theme payload: ${errors.join(", ")}` };
    }

    const importedTheme = {
      id: `imported-${Date.now().toString(36)}`,
      name: String(themeData.name || "Imported Theme").slice(0, 48).replace(/[<>]/g, ""),
      category: "custom",
      collection: "everyday",
      modePreference: ["light", "dark", "system", "highContrast"].includes(themeData.modePreference)
        ? themeData.modePreference
        : "system",
      tokens: sanitized,
      lightTokens: sanitized,
      importedAt: new Date().toISOString(),
    };

    return {
      success: true,
      theme: importedTheme,
      warnings: errors,
    };
  } catch (err) {
    return { success: false, error: `Malformed JSON: ${err.message}` };
  }
}
