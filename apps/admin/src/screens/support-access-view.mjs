export function supportConsentDeadline(item, now = Date.now()) {
  const deadline = Date.parse(item?.expires_at);
  return item?.state === "granted" && deadline > now ? deadline : null;
}

export function supportViewCurrent(selected, request, liveBoundary) {
  return selected === request && request?.boundary != null && request.boundary === liveBoundary;
}

export function supportViewDeadline(view, item, liveBoundary, now = Date.now()) {
  if (!view || view.boundary == null || view.boundary !== liveBoundary || view.code !== item?.code) return null;
  if (view.view_as?.customer_authorised !== true || view.view_as.read_only !== true || !Array.isArray(view.view_as.scopes)) return null;
  if (!view.data || typeof view.data !== "object" || Array.isArray(view.data)) return null;

  const listDeadline = supportConsentDeadline(item, now);
  const viewDeadline = Date.parse(view.view_as.expires_at);
  return listDeadline && viewDeadline > now ? Math.min(listDeadline, viewDeadline) : null;
}
