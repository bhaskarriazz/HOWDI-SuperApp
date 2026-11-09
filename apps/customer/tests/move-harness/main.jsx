// Test-only harness: mounts the REAL ZenMove module (no shell, no dock, no App.jsx) against a mock rides API.
// ?as=<mock user key> picks who is signed in (omit = signed out). Deep-link a screen with #zen=<ID>, or open one with a ride code via ?entry=<ID>&code=HR-….
import { createRoot } from "react-dom/client";
import ZenMove from "../../src/v8/zen/move/ZenMove.jsx";

const qs = new URLSearchParams(location.search); const as = qs.get("as"); const token = qs.get("token");
const sessionToken = token || (as ? `mock-session-${as}-token-0000000000000000` : "");
window.__calls = []; window.__resp = []; // every JSON body the screens received (privacy sweeps read this)
const api = async (path, opts = {}) => {
  const method = opts.method || "GET";
  window.__calls.push(`${method} ${path}`);
  const res = await fetch(path, { method, headers: { "content-type": "application/json", ...(as ? { "x-mock-user": as } : {}), ...(token ? { authorization: "Bearer " + token } : {}) }, body: method === "GET" ? undefined : JSON.stringify(opts.body ?? {}) });
  const json = await res.json().catch(() => ({})); window.__resp.push({ path, status: res.status, json });
  if (!res.ok) throw Object.assign(new Error(json.message || `Request failed (${res.status})`), { status: res.status, code: json.code });
  return json;
};
const ctx = { user: as ? { name: as, username: as } : null, headers: () => (sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {}), api, requireLogin: () => { window.__loginRequested = true; }, openAccount: () => { window.__openAccount = true; }, openArea: () => {}, hasExit: false,
  // ?entry=M03&code=HR-… opens a screen WITH a ride code, as the shell does when a notice or list row is tapped.
  entry: qs.get("entry") || undefined, entryParams: qs.get("code") ? { code: qs.get("code") } : {} };
createRoot(document.getElementById("root")).render(<ZenMove ctx={ctx} />);
