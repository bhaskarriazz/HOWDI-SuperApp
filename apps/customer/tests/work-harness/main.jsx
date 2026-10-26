// Test-only harness: mounts the REAL ZenWork module (no shell, no dock, no App.jsx) against whatever /api answers.
// ?as=<display name>&token=<session token> picks who is signed in (omit = signed out). Deep-link a screen with #zen=<ID>,
// or open one with a booking code via ?entry=<ID>&code=BKG-….
import { createRoot } from "react-dom/client";
import ZenWork from "../../src/v8/zen/work/ZenWork.jsx";

const qs = new URLSearchParams(location.search); const as = qs.get("as"); const token = qs.get("token");
window.__calls = [];
const api = async (path, opts = {}) => {
  const method = opts.method || "GET";
  window.__calls.push(`${method} ${path}`);
  const res = await fetch(path, { method, headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) }, body: method === "GET" || method === "HEAD" ? undefined : JSON.stringify(opts.body ?? {}) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(json.message || `Request failed (${res.status})`), { status: res.status, code: json.code });
  return json;
};
const ctx = { user: as ? { name: as, username: as } : null, api, requireLogin: () => { window.__loginRequested = true; }, openAccount: () => { window.__openAccount = true; }, openArea: () => {}, hasExit: false,
  // ?entry=W04&code=BKG-… opens a screen WITH params (the same ctx.entry/entryParams the real shell uses when a notice or a list row is tapped).
  entry: qs.get("entry") || undefined, entryParams: qs.get("code") ? { code: qs.get("code") } : {} };
createRoot(document.getElementById("root")).render(<ZenWork ctx={ctx} />);
