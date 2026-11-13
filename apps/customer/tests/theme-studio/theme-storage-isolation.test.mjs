// Automated Test Suite: Theme Studio Storage Isolation, Drafts, Revisions & Security
import test from "node:test";
import assert from "node:assert/strict";

import {
  getAccountThemeKey,
  getAccountDraftKey,
  getNextRevisionId,
  loadDeviceThemePrefs,
  saveDeviceThemePrefs,
  loadAccountTheme,
  saveAccountTheme,
  saveThemeDraft,
  loadThemeDraft,
  clearThemeDraft,
  handleAccountSwitch,
  exportThemeToJson,
  importThemeFromJson,
} from "../../src/v8/zen/theme-studio/themeStorageAdapter.js";

// Helper to set up mock localStorage in globalThis.window
function setupMockLocalStorage() {
  const store = new Map();
  const mockStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };

  globalThis.window = {
    localStorage: mockStorage,
  };
  return store;
}

test("Theme Storage: Key generator sanitizes account identifiers and prevents collisions", () => {
  assert.equal(getAccountThemeKey("user_alice"), "howdi.theme.v1:user_alice");
  assert.equal(getAccountThemeKey("@Bob.Smith!"), "howdi.theme.v1:_bob.smith_");
  assert.equal(getAccountDraftKey("user_alice"), "howdi.theme.draft.v1:user_alice");
});

test("Theme Storage: Account A and Account B are strictly isolated in storage", () => {
  setupMockLocalStorage();

  const themeA = {
    id: "alice-theme",
    name: "Alice Theme",
    tokens: { brand: "#7C3AED", cardRadius: 22 },
  };

  const themeB = {
    id: "bob-theme",
    name: "Bob Theme",
    tokens: { brand: "#059669", cardRadius: 10 },
  };

  // Save for Alice
  const savedA = saveAccountTheme("alice_user", themeA);
  assert.equal(savedA.name, "Alice Theme");
  assert.equal(savedA.tokens.brand, "#7C3AED");

  // Load for Bob - should receive default Zen V2 Classic (NOT Alice's theme!)
  const loadedB = loadAccountTheme("bob_user");
  assert.equal(loadedB.id, "zen-classic");
  assert.equal(loadedB.tokens.brand, "#1F5AF6");

  // Save for Bob
  saveAccountTheme("bob_user", themeB);

  // Both accounts retain their respective themes independently
  const finalA = loadAccountTheme("alice_user");
  const finalB = loadAccountTheme("bob_user");

  assert.equal(finalA.id, "alice-theme");
  assert.equal(finalA.tokens.brand, "#7C3AED");
  assert.equal(finalB.id, "bob-theme");
  assert.equal(finalB.tokens.brand, "#059669");
});

test("Theme Storage: Account switch returns clean target theme without leakage", () => {
  setupMockLocalStorage();

  saveAccountTheme("user_x", { id: "theme-x", tokens: { brand: "#DC2626" } });

  const switchResult = handleAccountSwitch("user_x", "user_new");
  assert.equal(switchResult.previousAccountId, "user_x");
  assert.equal(switchResult.nextAccountId, "user_new");
  assert.equal(switchResult.isResetToDefault, true);
  assert.equal(switchResult.activeTheme.id, "zen-classic");
});

test("Theme Storage: Draft lifecycle operates per account and supports clear", () => {
  setupMockLocalStorage();

  const draftAlice = { name: "Alice In Progress", tokens: { brand: "#B45309" } };
  saveThemeDraft("alice", draftAlice);

  // Bob draft is empty
  assert.equal(loadThemeDraft("bob"), null);

  // Alice draft is present
  const restoredAlice = loadThemeDraft("alice");
  assert.equal(restoredAlice.name, "Alice In Progress");
  assert.equal(restoredAlice.tokens.brand, "#B45309");

  // Clear Alice draft
  clearThemeDraft("alice");
  assert.equal(loadThemeDraft("alice"), null);
});

test("Theme Storage: Monotonic revision ID increments on successive calls", () => {
  const rev1 = getNextRevisionId();
  const rev2 = getNextRevisionId();
  const rev3 = getNextRevisionId();

  assert.notEqual(rev1, rev2);
  assert.notEqual(rev2, rev3);

  const num1 = parseInt(rev1.split("-")[1], 10);
  const num2 = parseInt(rev2.split("-")[1], 10);
  const num3 = parseInt(rev3.split("-")[1], 10);

  assert.equal(num2, num1 + 1);
  assert.equal(num3, num2 + 1);
});

test("Theme Storage: Device-scoped preferences persist independently", () => {
  setupMockLocalStorage();

  saveDeviceThemePrefs({ textScale: 115, reducedMotion: true, lowPower: false });
  const prefs = loadDeviceThemePrefs();
  assert.equal(prefs.textScale, 115);
  assert.equal(prefs.reducedMotion, true);
  assert.equal(prefs.lowPower, false);

  // Invalid scale clamps to 100
  saveDeviceThemePrefs({ textScale: 150 });
  assert.equal(loadDeviceThemePrefs().textScale, 100);
});

test("Theme Storage: JSON Export & Import Security", () => {
  const sourceTheme = {
    id: "export-test",
    name: "Export Test Theme",
    modePreference: "dark",
    tokens: {
      brand: "#6D28D9",
      cardRadius: 16,
    },
  };

  // Valid export
  const jsonStr = exportThemeToJson(sourceTheme);
  assert.match(jsonStr, /howdi\.theme\.schema\.v1/);
  assert.match(jsonStr, /Export Test Theme/);

  // Valid import round-trip
  const importResult = importThemeFromJson(jsonStr);
  assert.equal(importResult.success, true);
  assert.equal(importResult.theme.name, "Export Test Theme");
  assert.equal(importResult.theme.tokens.brand, "#6D28D9");

  // Reject XSS / Script injection
  const xssPayload = JSON.stringify({
    theme: {
      name: "<script>alert(1)</script>",
      tokens: { brand: "#1F5AF6" },
    },
  });
  const xssResult = importThemeFromJson(xssPayload);
  assert.equal(xssResult.success, false);
  assert.match(xssResult.error, /Security violation/);

  // Reject javascript: URI
  const jsUriPayload = JSON.stringify({
    theme: {
      name: "javascript:evil()",
      tokens: { brand: "#1F5AF6" },
    },
  });
  const jsUriResult = importThemeFromJson(jsUriPayload);
  assert.equal(jsUriResult.success, false);
  assert.match(jsUriResult.error, /Security violation/);

  // Reject malformed JSON
  const malformedResult = importThemeFromJson("NOT_JSON_DATA");
  assert.equal(malformedResult.success, false);
  assert.match(malformedResult.error, /Malformed JSON/);
});
