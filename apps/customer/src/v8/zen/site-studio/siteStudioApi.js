// Q-012-A Site Studio backend API client.
// Connects frontend Site Studio to Organisation OS Website builder drafts (backend/org/org-website.cjs).
// Read-only/draft only: no DNS, no publishing, no domain purchases, no payments.

export async function fetchWebsiteCatalogue(ctx, orgId) {
  if (!ctx?.api) throw new Error("API client not available");
  return ctx.api(`/api/v8/org/${encodeURIComponent(orgId)}/website/catalogue`, { method: "GET" });
}

export async function listOrgSites(ctx, orgId) {
  if (!ctx?.api) throw new Error("API client not available");
  return ctx.api(`/api/v8/org/${encodeURIComponent(orgId)}/website/sites`, { method: "GET" });
}

export async function createOrgSite(ctx, orgId, { name, kind, template }) {
  if (!ctx?.api) throw new Error("API client not available");
  return ctx.api(`/api/v8/org/${encodeURIComponent(orgId)}/website/sites`, {
    method: "POST",
    body: JSON.stringify({ name, kind, template }),
  });
}

export async function getSitePreview(ctx, orgId, code) {
  if (!ctx?.api) throw new Error("API client not available");
  return ctx.api(`/api/v8/org/${encodeURIComponent(orgId)}/website/preview?code=${encodeURIComponent(code)}`, {
    method: "GET",
  });
}

export async function setSiteLook(ctx, orgId, { code, template, theme }) {
  if (!ctx?.api) throw new Error("API client not available");
  return ctx.api(`/api/v8/org/${encodeURIComponent(orgId)}/website/look`, {
    method: "POST",
    body: JSON.stringify({ code, template, theme }),
  });
}

export async function setSiteSeo(ctx, orgId, { code, seo_title, seo_description }) {
  if (!ctx?.api) throw new Error("API client not available");
  return ctx.api(`/api/v8/org/${encodeURIComponent(orgId)}/website/seo`, {
    method: "POST",
    body: JSON.stringify({ code, seo_title, seo_description }),
  });
}

export async function saveSiteVersion(ctx, orgId, { code, note }) {
  if (!ctx?.api) throw new Error("API client not available");
  return ctx.api(`/api/v8/org/${encodeURIComponent(orgId)}/website/versions`, {
    method: "POST",
    body: JSON.stringify({ code, note }),
  });
}

export async function listSiteVersions(ctx, orgId, code) {
  if (!ctx?.api) throw new Error("API client not available");
  return ctx.api(`/api/v8/org/${encodeURIComponent(orgId)}/website/versions?code=${encodeURIComponent(code)}`, {
    method: "GET",
  });
}

export async function restoreSiteVersion(ctx, orgId, { code, number }) {
  if (!ctx?.api) throw new Error("API client not available");
  return ctx.api(`/api/v8/org/${encodeURIComponent(orgId)}/website/versions/restore`, {
    method: "POST",
    body: JSON.stringify({ code, number }),
  });
}
