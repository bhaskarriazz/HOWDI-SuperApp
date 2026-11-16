// Automated Test Suite: Theme Studio & Site Studio Compatibility (Q-012 / Q-013 Bridge)
import test from "node:test";
import assert from "node:assert/strict";

import {
  TEMPLATE_ID_MAP,
  REVERSE_TEMPLATE_ID_MAP,
  resolveStarterId,
  resolvePresentationId,
} from "../../src/v8/zen/site-studio/theme-adapter.mjs";
import { NAMED_THEMES } from "../../src/v8/zen/theme-studio/themeCatalogue.js";
import { generateCssVariables } from "../../src/v8/zen/theme-studio/themeEngineCore.js";

test("Site Studio Compatibility: 15 structured starter templates map to presentation templates", () => {
  const starterKeys = Object.keys(TEMPLATE_ID_MAP);
  assert.equal(starterKeys.length, 15);

  // Check all 15 IDs
  for (let i = 1; i <= 15; i++) {
    const id = `ST-FREE-${String(i).padStart(3, "0")}`;
    assert.ok(TEMPLATE_ID_MAP[id], `Missing mapping for ${id}`);
    assert.match(TEMPLATE_ID_MAP[id], /^tmpl-[a-z]+$/);
  }
});

test("Site Studio Compatibility: Bidirectional resolution functions resolve cleanly", () => {
  assert.equal(resolveStarterId("ST-FREE-001"), "ST-FREE-001");
  assert.equal(resolveStarterId("tmpl-creator"), "ST-FREE-001");
  assert.equal(resolveStarterId("invalid-id"), null);

  assert.equal(resolvePresentationId("ST-FREE-001"), "tmpl-creator");
  assert.equal(resolvePresentationId("tmpl-creator"), "tmpl-creator");
  assert.equal(resolvePresentationId("invalid-id"), null);
});

test("Site Studio Compatibility: Theme Studio tokens map cleanly to standard Zen V2 CSS variables", () => {
  const classicTheme = NAMED_THEMES[0];
  const cssVars = generateCssVariables(classicTheme.lightTokens);

  // Site Studio components consume standard Zen V2 variables: --z-cobalt, --z-card, --z-ink, --z-line
  assert.ok(cssVars["--z-cobalt"]);
  assert.ok(cssVars["--z-card"]);
  assert.ok(cssVars["--z-ink"]);
  assert.ok(cssVars["--z-line"]);
  assert.ok(cssVars["--zk-radius"]);
});
