// HOWDI Admin — live API layer. Every call goes to the real backend with the signed-in staff session token.
// No fixtures, no simulated success: a call either returns server data or a typed failure the UI must show.
const KEY = "howdi-admin-session-v1";
let token = null;
let sessionEpoch = 0;
try { token = sessionStorage.getItem(KEY) || null; } catch { /* storage unavailable: session lives in memory only */ }
let onExpired = () => {};
let onStepUpRequired = () => {};
export const setOnExpired = (fn) => { onExpired = fn; };
export const setOnStepUpRequired = (fn) => { onStepUpRequired = fn; };
export const STAFF_STEP_UP_PATH = "/api/admin/staff/me/step-up";
export const hasToken = () => Boolean(token);
export function setToken(t) { sessionEpoch++; token = t || null; try { if (t) sessionStorage.setItem(KEY, t); else sessionStorage.removeItem(KEY); } catch { /* ignore */ } }

const staleSession = () => ({ ok: false, status: 0, kind: "expired", code: "STALE_ADMIN_SESSION", message: "Staff session changed." });
const isRedirect = (res) => res.type === "opaqueredirect" || res.redirected || (res.status >= 300 && res.status < 400);
const unavailableResponse = (status, code, message) => ({ ok: false, status, kind: "unavailable", code, message });
const redirectFailure = (res) => unavailableResponse(res.status, "ADMIN_API_REDIRECT", "Reopen the protected Admin page and check your access.");

// -> { ok, status, kind, data, code, message }
//   kind: ok | denied (403 FORBIDDEN/UNCLASSIFIED) | money (403 MONEY_DISABLED) | expired (401) | unavailable (5xx/network) | invalid (400/404/409/422) | error
export async function call(path, { method = "GET", body, auth = true, headers: extra } = {}) {
  const requestEpoch = sessionEpoch;
  const requestRoute = globalThis.location?.hash;
  const headers = { "content-type": "application/json", ...(extra || {}) };
  if (auth && token) headers["x-howdi-admin-token"] = token;
  let res;
  try { res = await fetch(path, { method, headers, redirect: "manual", cache: "no-store", body: method === "GET" ? undefined : JSON.stringify(body || {}) }); }
  catch {
    if (auth && requestEpoch !== sessionEpoch) return staleSession();
    return { ok: false, status: 0, kind: "unavailable", message: "The server could not be reached." };
  }
  if (auth && requestEpoch !== sessionEpoch) return staleSession();
  if (isRedirect(res)) return redirectFailure(res);
  let data = null; try { data = await res.json(); } catch { /* non-JSON */ }
  if (auth && requestEpoch !== sessionEpoch) return staleSession();
  const code = data && data.code; const message = (data && (data.message || data.error)) || "";
  if (res.ok) {
    if (data === null || typeof data !== "object" || Array.isArray(data)) {
      return unavailableResponse(res.status, "ADMIN_API_INVALID_RESPONSE", method === "GET"
        ? "The Admin service returned an unexpected response."
        : "This action could not be confirmed. Refresh the record before trying again.");
    }
    return { ok: true, status: res.status, kind: "ok", data };
  }
  if (res.status === 401 && auth) {
    if (path === STAFF_STEP_UP_PATH && code === "STAFF_AUTH_FAILED") {
      return { ok: false, status: 401, kind: "invalid", code, message };
    }
    onExpired();
    return { ok: false, status: 401, kind: "expired", code, message };
  }
  if (res.status === 403) {
    // Connect Safety has its own inline verification. Leave the original action
    // in its caller for every screen. Verification never replays a write.
    if (auth && method !== "GET" && code === "STEP_UP_REQUIRED" &&
        requestRoute === globalThis.location?.hash && !path.startsWith("/api/admin/moderation/")) {
      onStepUpRequired();
    }
    return { ok: false, status: 403, kind: code === "MONEY_DISABLED" ? "money" : "denied", code, message };
  }
  if (res.status >= 500) {
    // A reverse proxy can return an HTML 502/504 when the backend is down. Never
    // turn that infrastructure failure into the sign-in form's bad-password copy.
    // Only the application's explicit 503 response carries a user-facing detail.
    return unavailableResponse(res.status, res.status === 503 ? code : "ADMIN_SERVICE_UNAVAILABLE",
      res.status === 503 && message ? message : "The Admin service is temporarily unavailable. Try again shortly.");
  }
  if ([400, 404, 409, 422].includes(res.status)) return { ok: false, status: res.status, kind: "invalid", code, message };
  return { ok: false, status: res.status, kind: "error", code, message };
}

// Grants from /api/admin/authz/whoami: [{action, scope:'global'|'org:N'}]
export const holds = (grants, action) => (grants || []).some((g) => g.action === action && g.scope === "global");
export const holdsAny = (grants, action) => (grants || []).some((g) => g.action === action);

// Fetches a protected file (for example an evidence document) with the staff session and returns a Blob, or a typed failure.
// The file never gets a public URL: the caller shows it from a short-lived object URL and revokes it when closed.
export async function callBlob(path) {
  const requestEpoch = sessionEpoch;
  const headers = {}; if (token) headers["x-howdi-admin-token"] = token;
  let res; try { res = await fetch(path, { headers, cache: "no-store", redirect: "manual" }); } catch { return { ok: false, kind: "unavailable", message: "The server could not be reached." }; }
  if (requestEpoch !== sessionEpoch) return staleSession();
  if (isRedirect(res)) return redirectFailure(res);
  if (res.ok) {
    const type = res.headers.get("content-type") || "application/octet-stream";
    if (/^(?:text\/html|application\/(?:xhtml\+xml|json|problem\+json))\b/i.test(type)) {
      return unavailableResponse(res.status, "ADMIN_API_INVALID_RESPONSE", "The Admin service did not return an evidence file.");
    }
    let blob;
    try { blob = await res.blob(); } catch { return unavailableResponse(res.status, "ADMIN_API_INVALID_RESPONSE", "The evidence file could not be loaded."); }
    if (requestEpoch !== sessionEpoch) return staleSession();
    return { ok: true, blob, type };
  }
  let data = null; try { data = await res.json(); } catch { /* binary or empty */ }
  if (requestEpoch !== sessionEpoch) return staleSession();
  if (res.status === 401) { onExpired(); return { ok: false, kind: "expired" }; }
  if (res.status >= 500) return unavailableResponse(res.status, res.status === 503 ? data?.code : "ADMIN_SERVICE_UNAVAILABLE",
    res.status === 503 && data?.message ? data.message : "The Admin service is temporarily unavailable. Try again shortly.");
  return { ok: false, kind: res.status === 403 ? "denied" : "invalid", message: (data && data.message) || "" };
}

// Bound clients retain only an epoch. Credentials remain exclusively in this transport.
export const adminSessionBoundary = () => token ? sessionEpoch : null;
export function signOutStaff() {
  const request = call('/api/admin/staff/logout', {method:'POST'});
  setToken(null); // Fence synchronously, even while the logout request is pending.
  return request;
}
