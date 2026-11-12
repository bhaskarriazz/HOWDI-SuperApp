import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appJsxPath = path.resolve(__dirname, "../src/App.jsx");
const appCssPath = path.resolve(__dirname, "../src/App.css");

test("Home Header Simplification: verify header controls in App.jsx", () => {
  const appJsx = fs.readFileSync(appJsxPath, "utf8");

  // Extract the main application header block with ref={headerRef}
  const headerMatch = appJsx.match(/<header[^>]*ref=\{headerRef\}[\s\S]*?<\/header>/);
  assert.ok(headerMatch, "Main application header with ref={headerRef} must be present in App.jsx");
  const headerContent = headerMatch[0];

  // 1. Verify removed duplicated controls from Home header
  assert.ok(!headerContent.includes("<GlobalSearchK5B"), "GlobalSearchK5B must not be rendered in the Home header");
  assert.ok(!headerContent.includes("howdi-mobile-search-toggle"), "howdi-mobile-search-toggle must not be rendered in the Home header");
  assert.ok(!headerContent.includes('className="location-button"'), "location-button must not be rendered in the Home header");
  assert.ok(!headerContent.includes("howdi-global-voice"), "howdi-global-voice must not be rendered in the Home header");

  // 2. Verify preserved balanced Home header controls
  assert.ok(headerContent.includes('className="brand"'), "HOWDI logo / Home trigger brand must be preserved");
  assert.ok(headerContent.includes('className="brand-name"'), "HOWDI brand name must be preserved");
  assert.ok(headerContent.includes('className="brand-mark"'), "H brand mark must be preserved");
  assert.ok(headerContent.includes('id="howdi-topnav-slot"'), "howdi-topnav-slot must be preserved for desktop dock");
  assert.ok(headerContent.includes("howdi-global-hpay"), "HPay preview badge button must be preserved");
  assert.ok(headerContent.includes("howdi-global-icon"), "Notifications bell button must be preserved");
  assert.ok(headerContent.includes("howdi-global-account"), "@username Profile button must be preserved");
  assert.ok(headerContent.includes("menu-button"), "Mobile menu button must be preserved");

  // 3. Verify public_username formatting in Profile button
  assert.ok(headerContent.includes("currentUser?.public_username ? `@${currentUser.public_username}`"), "@username formatting must be prioritized for Profile button");
});

test("Home Header Simplification: verify CSS rules and layout contracts in App.css", () => {
  const appCss = fs.readFileSync(appCssPath, "utf8").replace(/\r\n/g, "\n");

  // Verify flex layout and fail-safe hiding
  assert.ok(appCss.includes("HOWDI HOME HEADER SIMPLIFICATION (BOUNDED ADDENDUM)"), "Header simplification section header must be present");
  assert.ok(appCss.includes(".howdi-header-actions-minimal .howdi-global-hpay:not(.howdi-global-cart-context){\n  order: 10 !important;"), "HPay order must be 10");
  assert.ok(appCss.includes(".howdi-header-actions-minimal .howdi-global-icon{\n  order: 20 !important;"), "Notifications order must be 20");
  assert.ok(appCss.includes(".howdi-header-actions-minimal .howdi-global-account{\n  order: 30 !important;"), "Profile order must be 30");
  assert.ok(appCss.includes(".howdi-header-actions-minimal .menu-button{\n  order: 40 !important;"), "Menu button order must be 40");
  assert.ok(appCss.includes(".howdi-header-actions-minimal .location-button,\n.howdi-header-actions-minimal .howdi-global-voice,\n.howdi-ai-header-search,\n.howdi-mobile-search-toggle{\n  display: none !important;\n}"), "Legacy header controls must have display: none !important");
});

test("Home Header Simplification: verify underlying pillar search & location functionality preserved", () => {
  const appJsx = fs.readFileSync(appJsxPath, "utf8");

  // 1. Move pickup/drop-off & GPS preserved
  assert.ok(appJsx.includes("moveGateK9") || appJsx.includes("ZenMove"), "Move routing preserved");

  // 2. Shop catalogue dedicated search preserved
  const shopCataloguePath = path.resolve(__dirname, "../src/components/ShopCatalogue.jsx");
  const shopCatalogue = fs.readFileSync(shopCataloguePath, "utf8");
  assert.ok(shopCatalogue.includes('className="sc-search"'), "Shop catalogue dedicated search form preserved");

  // 3. Spark search entry in dock preserved
  assert.ok(appJsx.includes('openNavigationOSArea("spark"') || appJsx.includes('area === "spark"') || appJsx.includes('openZen("spark"'), "Spark search preserved in dock/navigation");
});
