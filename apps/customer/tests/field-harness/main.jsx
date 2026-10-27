// Test-only harness: mounts the REAL ZenField module (no shell, no dock). window.__calls records every fetch/XHR so tests can prove these screens make none.
import { createRoot } from "react-dom/client";
import ZenField from "../../src/v8/zen/work/field/ZenField.jsx";
window.__calls = [];
const f = window.fetch; window.fetch = (...a) => { window.__calls.push(String(a[0])); return f(...a); };
const x = XMLHttpRequest.prototype.open; XMLHttpRequest.prototype.open = function (m, u, ...r) { window.__calls.push(`${m} ${u}`); return x.call(this, m, u, ...r); };
createRoot(document.getElementById("root")).render(<ZenField ctx={{ user: null, hasExit: false }} seed={(() => { try { return JSON.parse(new URLSearchParams(location.search).get("seed") || "null"); } catch { return null; } })()} />);
