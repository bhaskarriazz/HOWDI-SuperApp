import { writeFailureKey } from "../v8/lifecycle/machine.js";
// Thin glue between the auth/onboarding screens and the SHARED lifecycle (v8/lifecycle). No second lifecycle lives here.
//   jsonWrite(url, opts, signal) -> { ok, status, json }   the fn passed to useLifecycle().run
//   lifecycleView(life)          -> props for <LifecycleStatus> (state key + optional server wording)
// Writes are never replayed automatically (the shared hook only auto-retries safe reads). Retry is a user action.

export async function jsonWrite(url, { method = "POST", body, headers = {} } = {}, signal) {
  try {
    const r = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json", ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
    const json = await r.json().catch(() => ({}));
    return { ok: r.ok && json.status !== "error", status: r.status, json };
  } catch (e) {
    return { ok: false, status: 0, json: {}, aborted: e?.name === "AbortError" };
  }
}

export function lifecycleView(life) {
  if (life.phase === "loading") return { state: "loading" };
  if (life.phase !== "failed") return { state: null };
  const res = life.result || {};
  // A person-readable 4xx reason from the server is shown as the server wrote it; everything else uses the catalog.
  // The server's own wording (e.g. "That code didn't work", "Choose a password…") is shown as written, on the shared server-error state.
  const serverMsg = res.status >= 400 && res.status < 500 && res.json?.message ? res.json.message : null;
  if (serverMsg) return { state: "serverError", text: serverMsg };
  return { state: life.key || "serverError", text: undefined };
}

// Status for any WRITE on the shared lifecycle: the server's own 4xx wording as written; otherwise the shared catalog with the
// write rules applied (a network loss or timeout after sending is "unconfirmed", never "failed", and nothing is replayed).
export function writeStatusView(life) {
  if (life.phase === "loading") return { state: "loading" };
  if (life.phase !== "failed") return { state: null };
  const res = life.result || {};
  const st = Number(res.status) || 0;
  if (st >= 400 && st < 500 && res.json?.message) return { state: "serverError", text: res.json.message };
  return { state: writeFailureKey(life.key || "serverError", { sent: !res.offlineBeforeSend }) || "serverError" };
}
