import test from "node:test";
import assert from "node:assert/strict";
import { FREE_TEMPLATE_CATALOG } from "./studio-model.mjs";
import { CANONICAL_THEME_MAP } from "../../studio/theme-mapping.js";
import { FIFTEEN_FREE_TEMPLATES } from "../../studio/studio-template-catalog-data.js";
import { resolveGalleryPreviewSource, resolveProductStudioTemplate } from "./siteStudioGalleryVisuals.mjs";

test("Product Studio gallery art is used only when both the corrected map and catalog canonical ID agree", () => {
  assert.equal(FREE_TEMPLATE_CATALOG.length, 15);
  const matched = FREE_TEMPLATE_CATALOG.filter((starter) => resolveProductStudioTemplate(starter.id));
  assert.deepEqual(matched.map((starter) => starter.id), [
    "ST-FREE-001", "ST-FREE-002", "ST-FREE-004", "ST-FREE-005", "ST-FREE-007",
    "ST-FREE-008", "ST-FREE-009", "ST-FREE-011", "ST-FREE-015",
  ]);
  for (const starter of matched) {
    const asset = resolveProductStudioTemplate(starter.id);
    assert.equal(CANONICAL_THEME_MAP[starter.id], asset.id);
    assert.equal(asset.canonicalId, starter.id);
  }
});

test("five dedicated canonical renderers stay preferred; unmatched data uses an explicit generic fallback", () => {
  for (const id of ["ST-FREE-006", "ST-FREE-010", "ST-FREE-012", "ST-FREE-013", "ST-FREE-014"]) {
    assert.equal(resolveProductStudioTemplate(id), null);
    assert.deepEqual(resolveGalleryPreviewSource(id, true), { kind: "canonical", templateId: id });
  }
  assert.equal(resolveProductStudioTemplate("ST-FREE-003"), null);
  assert.deepEqual(resolveGalleryPreviewSource("ST-FREE-003", false), { kind: "generic", templateId: "ST-FREE-003" });
  assert.equal(FIFTEEN_FREE_TEMPLATES.length, 15);
});
