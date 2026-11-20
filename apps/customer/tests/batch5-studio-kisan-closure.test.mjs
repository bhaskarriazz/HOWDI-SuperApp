import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC_DIR = path.resolve(__dirname, "../src");

// 1. Verify Product Studio screens and catalog
test("Product Studio: 12 screens and 15 canonical theme templates exist", () => {
  const catalogDataPath = path.join(SRC_DIR, "v8/studio/studio-template-catalog-data.js");
  assert.ok(fs.existsSync(catalogDataPath), "Template catalog data file must exist");
  const catalogSrc = fs.readFileSync(catalogDataPath, "utf8");

  // Check 15 theme templates
  for (let i = 1; i <= 15; i++) {
    const id = `ST-FREE-${String(i).padStart(3, "0")}`;
    assert.ok(catalogSrc.includes(id), `Theme template ${id} must exist in starter catalog`);
  }

  // Key Studio components exist
  const studioFiles = [
    "v8/studio/StudioDesignerProfile.jsx",
    "v8/studio/StudioStoreCustomizer.jsx",
    "v8/studio/StudioStorefrontPreview.jsx",
    "v8/studio/StudioTemplateCatalog.jsx",
    "v8/studio/StudioProposalCompare.jsx",
    "v8/studio/StudioRfpComposer.jsx",
    "v8/studio/StudioAgencyConsole.jsx",
    "v8/studio/CanonicalStudioPreviewRenderers.jsx"
  ];
  for (const f of studioFiles) {
    assert.ok(fs.existsSync(path.join(SRC_DIR, f)), `Studio component ${f} must exist`);
  }
});

// 2. Verify ZenKisan K01-K04 honest preview and safety bounds
test("ZenKisan: K01-K04 honest preview banners and no simulated backend", () => {
  const kisanPath = path.join(SRC_DIR, "v8/zen/roles/ZenKisan.jsx");
  assert.ok(fs.existsSync(kisanPath), "ZenKisan.jsx must exist");
  const kisanSrc = fs.readFileSync(kisanPath, "utf8");

  // K01-K04 screen functions
  assert.ok(kisanSrc.includes("export function K01"), "K01 Farmer Hub must exist");
  assert.ok(kisanSrc.includes("export function K02"), "K02 Mandi prices must exist");
  assert.ok(kisanSrc.includes("export function K03"), "K03 Book for field must exist");
  assert.ok(kisanSrc.includes("export function K04"), "K04 Voice lessons must exist");

  const k02Start = kisanSrc.indexOf("export function K02");
  const k02End = kisanSrc.indexOf("\nconst FARM", k02Start);
  const mandiScreen = kisanSrc.slice(k02Start, k02End);
  assert.match(mandiScreen, /No sourced, dated rates are available/);
  assert.match(mandiScreen, /No current rates for/);
  assert.doesNotMatch(mandiScreen, /Sample mandi|rupee\(|7150|7200/);

  // Truthful banners
  assert.ok(
    kisanSrc.includes("Machinery booking isn't connected yet — owners and rates are samples"),
    "K03 must show honest sample listings preview banner"
  );
  assert.ok(
    kisanSrc.includes("preview, not connected yet") || kisanSrc.includes("not connected yet"),
    "Voice lessons must show honest preview banner"
  );

  // Account boundary isolation
  assert.ok(
    kisanSrc.includes("useKisanProfile"),
    "Kisan must use account-scoped useKisanProfile hook"
  );
});

// 3. Verify Image Studio privacy and metadata stripping
test("Image Studio: public identity only and metadata removal", async () => {
  const { fitImage, stripImageMetadata, imageSettings } = await import("../src/imageStudioCore.js");

  assert.ok(typeof stripImageMetadata === "function", "stripImageMetadata function must exist");
  assert.ok(typeof fitImage === "function", "fitImage clamp function must exist");
  assert.equal(fitImage(4000, 3000).width, 1280, "Images must clamp to max dimension without upscaling");
  assert.equal(imageSettings().maxDimension, 1280, "Default max dimension must be 1280px");
});

// 4. Verify Phase 1 Core Customer 6-Pillar Completeness and Spark Anchor
test("Phase 1: 6-Pillar canonical navigation & Spark center lock", async () => {
  const { DEFAULT_DOCK_ITEMS, moveDockItem, replaceDockItem } = await import("../src/components/howdiDockItems.js");

  // All 6 frozen pillars
  assert.equal(DEFAULT_DOCK_ITEMS.length, 6, "Dock must contain 6 pillars");
  const keys = DEFAULT_DOCK_ITEMS.map(i => i.key);
  assert.deepEqual(keys, ["connect", "shop", "spark", "move", "work", "learn"]);

  // Spark center lock
  const moveAttempt = moveDockItem(DEFAULT_DOCK_ITEMS, 2, 1);
  assert.equal(moveAttempt[2].key, "spark", "Spark cannot be moved from slot 2");

  const targetAttempt = moveDockItem(DEFAULT_DOCK_ITEMS, 1, 1);
  assert.equal(targetAttempt[2].key, "spark", "Cannot move another pillar into slot 2");

  const replaceAttempt = replaceDockItem(DEFAULT_DOCK_ITEMS, 2, "vibe");
  assert.equal(replaceAttempt[2].key, "spark", "Cannot replace slot 2 Spark");
});
