// Test-only harness: mounts the REAL ZenMove module (no shell, no dock, no App.jsx) against a mock rides API.
// ?as=<mock user key> picks who is signed in (omit = signed out). Deep-link a screen with #zen=<ID>.
import { createRoot } from "react-dom/client";
import ZenMove from "../../src/v8/zen/move/ZenMove.jsx";

const qs = new URLSearchParams(location.search); const as = qs.get("as"); const token = qs.get("token");
window.__calls = [];
const api = async (path, opts = {}) => {
  const method = opts.method || "GET";
  window.__calls.push(`${method} ${path}`);
  const res = await fetch(path, { method, headers: { "content-type": "application/json", ...(as ? { "x-mock-user": as } : {}), ...(token ? { authorization: "Bearer " + token } : {}) }, body: method === "GET" ? undefined : JSON.stringify(opts.body ?? {}) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(json.message || `Request failed (${res.status})`), { status: res.status, code: json.code });
  return json;
};
const ctx = { user: as ? { name: as, username: as } : null, api, requireLogin: () => { window.__loginRequested = true; }, openAccount: () => { window.__openAccount = true; }, openArea: () => {}, hasExit: false };
createRoot(document.getElementById("root")).render(<ZenMove ctx={ctx} />);
