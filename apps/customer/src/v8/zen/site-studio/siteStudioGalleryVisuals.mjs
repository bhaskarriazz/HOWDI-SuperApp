// Resolve Product Studio V1.1 artwork only through its corrected canonical mapping.
// A matching canonicalId check deliberately fails closed where catalog data is stale.
import { FIFTEEN_FREE_TEMPLATES } from "../../studio/studio-template-catalog-data.js";
import { CANONICAL_THEME_MAP } from "../../studio/theme-mapping.js";

const PRODUCT_STUDIO_BY_ID = new Map(FIFTEEN_FREE_TEMPLATES.map((template) => [template.id, template]));

export function resolveProductStudioTemplate(starterId) {
  const presentationId = CANONICAL_THEME_MAP[starterId];
  if (!presentationId) return null;
  const template = PRODUCT_STUDIO_BY_ID.get(presentationId);
  return template?.canonicalId === starterId ? template : null;
}

export function resolveGalleryPreviewSource(starterId, hasCanonicalRenderer = false) {
  const productStudioTemplate = resolveProductStudioTemplate(starterId);
  if (productStudioTemplate) return { kind: "product-studio", template: productStudioTemplate };
  if (hasCanonicalRenderer) return { kind: "canonical", templateId: starterId };
  return { kind: "generic", templateId: starterId };
}
