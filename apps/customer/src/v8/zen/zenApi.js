// Shared transport for every Zen module (extracted from ZenHost so it can be tested with a real HTTP server).
//  - GET: ONE 8 s deadline covers the response AND the full JSON body. On expiry the request is aborted and the error has `timedOut = true`.
//  - Anything else (write): no timeout of our own, never retried. A network failure after sending is tagged `sent = true`
//    (the server may have executed it -> callers say "unconfirmed"). If the browser is already offline the request is NOT attempted at all:
//    the error is tagged `requestAttempted = false` / `sent = false` / `offlineBeforeSend = true` (the only definitive "not saved").
//  - A READ refused with 401 starts the one-time session check in sessionEnded.js (Q-012B); the error is still returned to the caller.
import { reportRequest } from "../lifecycle/connection.js";
import { TIMING } from "../lifecycle/messages.js";
import { endSessionIfRefused } from "./sessionEnded.js";

export async function zenApi({ apiBase, getAuthHeaders, fetchImpl }, path, opts = {}) {
  const f = fetchImpl || ((...a) => fetch(...a));
  const method = String(opts.method || "GET").toUpperCase();
  const isRead = method === "GET";
  const gh = getAuthHeaders;
  const init = { ...opts, headers: { "Content-Type": "application/json", ...(gh ? gh() : {}), ...(opts.headers || {}) }, body: opts.body && typeof opts.body !== "string" ? JSON.stringify(opts.body) : opts.body };
  const offlineBeforeSend = typeof navigator !== "undefined" && navigator.onLine === false;
  let ctl = null, timer = null, timedOut = false;
  if (!isRead && offlineBeforeSend) {
    reportRequest(false);
    throw Object.assign(new TypeError("Offline: the request was not sent"), { requestAttempted: false, sent: false, offlineBeforeSend: true });
  }
  if (isRead) {
    ctl = new AbortController(); const caller = opts.signal;
    if (caller) { if (caller.aborted) ctl.abort(); else caller.addEventListener("abort", () => ctl.abort(), { once: true }); }
    timer = setTimeout(() => { timedOut = true; ctl.abort(); }, TIMING.readTimeoutMs);
    init.signal = ctl.signal;
  }
  try {
    let r;
    try { r = await f(`${apiBase}${path}`, init); } catch (err) { reportRequest(false); throw tag(err, { isRead, timedOut, offlineBeforeSend }); }
    reportRequest(true);
    let j = null;
    try { j = await r.json(); } catch (err) {
      // An aborted/failed body on a read is a timeout/network error, not "empty". (An empty/non-JSON body stays null as before.)
      if (isRead && (timedOut || (err && err.name === "AbortError"))) throw tag(err, { isRead, timedOut: true, offlineBeforeSend });
      if (!isRead && err && err.name === "TypeError" && !/JSON|Unexpected|end of/i.test(String(err.message))) throw tag(err, { isRead, timedOut: false, offlineBeforeSend });
    }
    if (!r.ok) {
      const e = new Error(j?.error || j?.message || `Request failed (${r.status})`); e.status = r.status; e.code = j?.code;
      // Q-012B: a refused READ may mean the session ended on the server while the app was open. sessionEnded.js asks the server once;
      // only if the session itself is refused does the app sign out (token, member and account caches removed, reload to sign-in).
      // Writes never trigger it: a refused write keeps its form and message on screen so nothing typed disappears without notice.
      if (isRead && r.status === 401) endSessionIfRefused(e, { apiBase, env: fetchImpl ? { fetch: fetchImpl } : undefined }).catch(() => {});
      throw e;
    }
    return j;
  } finally { if (timer) clearTimeout(timer); }
}

function tag(err, { isRead, timedOut, offlineBeforeSend }) {
  const e = err instanceof Error ? err : new Error(String(err));
  if (timedOut) e.timedOut = true;
  if (!isRead) { e.requestAttempted = true; e.sent = true; e.offlineBeforeSend = false; } // we reached fetch(): the server may have executed it
  return e;
}
