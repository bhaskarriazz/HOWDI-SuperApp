// HOWDI Admin — live API layer. Every call goes to the real backend with the signed-in staff session token.
// No fixtures, no simulated success: a call either returns server data or a typed failure the UI must show.
const KEY = "howdi-admin-session-v1";
let token = null;
let sessionEpoch = 0;
try { token = sessionStorage.getItem(KEY) || null; } catch { /* storage unavailable: session lives in memory only */ }
let onExpired = () => {};
export const setOnExpired = (fn) => { onExpired = fn; };
export const hasToken = () => Boolean(token);
export function setToken(t) { sessionEpoch++; token = t || null; try { if (t) sessionStorage.setItem(KEY, t); else sessionStorage.removeItem(KEY); } catch { /* ignore */ } }

// -> { ok, status, kind, data, code, message }
//   kind: ok | denied (403 FORBIDDEN/UNCLASSIFIED) | money (403 MONEY_DISABLED) | expired (401) | unavailable (503/network) | invalid (400/404/409/422) | error
export async function call(path, { method = "GET", body, auth = true, headers: extra } = {}) {
  const requestEpoch = sessionEpoch;
  const headers = { "content-type": "application/json", ...(extra || {}) };
  if (auth && token) headers["x-howdi-admin-token"] = token;
  let res;
  try { res = await fetch(path, { method, headers, body: method === "GET" ? undefined : JSON.stringify(body || {}) }); }
  catch { return { ok: false, status: 0, kind: "unavailable", message: "The server could not be reached." }; }
  let data = null; try { data = await res.json(); } catch { /* non-JSON */ }
  if (auth && requestEpoch !== sessionEpoch) return {ok:false,status:0,kind:"expired",code:"STALE_ADMIN_SESSION",message:"Staff session changed."};
  const code = data && data.code; const message = (data && (data.message || data.error)) || "";
  if (res.ok) return { ok: true, status: res.status, kind: "ok", data };
  if (res.status === 401 && auth) { onExpired(); return { ok: false, status: 401, kind: "expired", code, message }; }
  if (res.status === 403) return { ok: false, status: 403, kind: code === "MONEY_DISABLED" ? "money" : "denied", code, message };
  if (res.status === 503) return { ok: false, status: 503, kind: "unavailable", code, message };
  if ([400, 404, 409, 422].includes(res.status)) return { ok: false, status: res.status, kind: "invalid", code, message };
  return { ok: false, status: res.status, kind: "error", code, message };
}

// Grants from /api/admin/authz/whoami: [{action, scope:'global'|'org:N'}]
export const holds = (grants, action) => (grants || []).some((g) => g.action === action && g.scope === "global");
export const holdsAny = (grants, action) => (grants || []).some((g) => g.action === action);

// Fetches a protected file (for example an evidence document) with the staff session and returns a Blob, or a typed failure.
// The file never gets a public URL: the caller shows it from a short-lived object URL and revokes it when closed.
export async function callBlob(path) {
  const headers = {}; if (token) headers["x-howdi-admin-token"] = token;
  let res; try { res = await fetch(path, { headers, cache: "no-store" }); } catch { return { ok: false, kind: "unavailable", message: "The server could not be reached." }; }
  if (res.ok) return { ok: true, blob: await res.blob(), type: res.headers.get("content-type") || "application/octet-stream" };
  let data = null; try { data = await res.json(); } catch { /* binary or empty */ }
  if (res.status === 401) { onExpired(); return { ok: false, kind: "expired" }; }
  return { ok: false, kind: res.status === 403 ? "denied" : res.status === 503 ? "unavailable" : "invalid", message: (data && data.message) || "" };
}

// Bound clients retain only an epoch. Credentials remain exclusively in this transport.
export const adminSessionBoundary = () => token ? sessionEpoch : null;
export function signOutStaff() {
  const request = call('/api/admin/staff/logout', {method:'POST'});
  setToken(null); // Fence synchronously, even while the logout request is pending.
  return request;
}
