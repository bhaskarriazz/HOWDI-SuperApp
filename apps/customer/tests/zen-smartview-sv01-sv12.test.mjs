// Focused tests for SmartView SV01–SV12 (on-device logic + render + scope guards).
//   ZEN_TEST_NODE_MODULES=/a/node_modules:/b/node_modules node --test apps/customer/tests/zen-smartview-sv01-sv12.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";

const here = path.dirname(fileURLToPath(import.meta.url));
const sv = path.join(here, "../src/v8/zen/spark/smartview");
const L = await import(pathToFileURL(path.join(sv, "svLogic.mjs")).href);
const roots = [...String(process.env.ZEN_TEST_NODE_MODULES || "").split(path.delimiter), path.join(here, "../node_modules"), path.join(here, "../../../node_modules")].filter(Boolean);
const find = (n) => roots.find((r) => fs.existsSync(path.join(r, n)));
const missing = ["react", "react-dom", "esbuild"].filter((n) => !find(n));
const skip = missing.length ? `missing ${missing.join(", ")} (set ZEN_TEST_NODE_MODULES)` : false;

test("classify: safe, unsafe, blocked, unsupported, search", () => {
  assert.equal(L.classify("telanganatourism.gov.in").verdict, "ok");
  assert.equal(L.classify("https://thehindu.com/news").host, "thehindu.com");
  assert.equal(L.classify("hpay-refund-help.xyz").verdict, "unsafe");
  assert.equal(L.classify("hpay.howdi.in").verdict, "ok", "real HOWDI domain is not a lookalike");
  assert.equal(L.classify("evil-howdi.in.attacker.com").verdict, "unsafe");
  for (const b of ["192.168.1.1", "10.0.0.5", "172.20.1.1", "169.254.169.254", "localhost:3000", "http://[::1]/", "router.local"]) assert.equal(L.classify(b).verdict, "blocked", b);
  for (const b of ["javascript:alert(1)", "data:text/html,x", "file:///etc/passwd"]) assert.equal(L.classify(b).verdict, "blocked", b);
  assert.equal(L.classify("http://example.com").verdict, "unsafe");
  assert.equal(L.classify("https://user:pw@example.com").verdict, "unsafe");
  assert.equal(L.classify("https://example.com/app.apk").verdict, "unsupported");
  assert.equal(L.classify("how to knit a coaster").kind, "search");
  assert.equal(L.classify("").kind, "empty");
});
test("isPrivateHost edges", () => { assert.equal(L.isPrivateHost("172.32.0.1"), false); assert.equal(L.isPrivateHost("172.31.0.1"), true); assert.equal(L.isPrivateHost("8.8.8.8"), false); });
test("state: history respects Save history; private tabs never enter history; collections de-dupe", () => {
  const c = L.classify("thehindu.com"); let s = L.EMPTY();
  s = L.addHistory(s, c, 1); assert.equal(s.history.length, 1);
  s = L.addHistory({ ...s, saveHistory: false }, L.classify("a.com"), 2); assert.equal(s.history.length, 1);
  s = L.addHistory(s, c, 3); assert.equal(s.history.length, 1, "re-visit moves, not duplicates");
  s = L.openTab(s, { url: "", host: "" }, true, "p1"); assert.equal(s.tabs[0].priv, true); assert.equal(s.history.length, 1);
  s = L.closeTab(s, "p1"); assert.equal(s.tabs.length, 0);
  s = L.saveLink(s, "Saved links", { url: c.url, title: "x" }); s = L.saveLink(s, "Saved links", { url: c.url, title: "x" }); assert.equal(s.collections[0].links.length, 1);
  s = L.newCollection(s, " Trip "); s = L.newCollection(s, "Trip"); assert.equal(s.collections.length, 2);
  assert.deepEqual(L.sanitise("garbage").collections.map((x) => x.name), ["Saved links"]);
});
test("scope guard: no network, no Shop/payment/cancellation code; registry wired", () => {
  const code = ["SmartView.jsx", "svLogic.mjs"].map((f) => fs.readFileSync(path.join(sv, f), "utf8").replace(/^\/\/.*$/gm, "")).join("\n");
  assert.ok(!/fetch\(|XMLHttpRequest|ctx\.api\(|WebSocket/.test(code), "SmartView makes no network calls");
  for (const bad of ["/api/", "checkout", "cancel-order", "refund", "razorpay", "/hpay"]) assert.ok(!code.toLowerCase().includes(bad), bad);
  assert.match(fs.readFileSync(path.join(sv, "SmartView.jsx"), "utf8"), /export const SCREENS = \{ SV01, SV02, SV03, SV04, SV05, SV06, SV07, SV08, SV09, SV10, SV11, SV12 \}/);
  assert.match(fs.readFileSync(path.join(sv, "index.js"), "utf8"), /from "\.\/SmartView\.jsx"/);
});
test("render SV01–SV12", { skip }, async () => {
  const esbuild = createRequire(path.join(find("esbuild"), "x.js"))("esbuild");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "zen-sv-")); const out = path.join(dir, "b.cjs"); const entry = path.join(dir, "e.jsx");
  fs.writeFileSync(entry, `import React from "react"; import { renderToStaticMarkup } from "react-dom/server"; export * from ${JSON.stringify(path.join(sv, "SmartView.jsx"))}; export { React, renderToStaticMarkup };`);
  await esbuild.build({ entryPoints: [entry], bundle: true, format: "cjs", platform: "node", outfile: out, jsx: "automatic", loader: { ".css": "empty" }, nodePaths: roots, logLevel: "silent" });
  const store = {}; globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
  const m = createRequire(out)(out); const { React, renderToStaticMarkup } = m;
  const mk = (id, params = {}) => renderToStaticMarkup(React.createElement(m[id], { go() {}, back() {}, say() {}, params, ctx: { openZen() {} } }));
  const has = (id, html, list) => list.forEach((t) => assert.ok(html.includes(t), `${id} missing ${t}`));
  has("SV01", mk("SV01", { q: "telanganatourism.gov.in" }), ["SmartView", "Preview", "Looks like a website — checking first", "Search the web instead", "Ask Spark", "Private tab", "Recent", "History", "Collections", "Open tabs", "Addresses are checked on this device"]);
  has("SV01", mk("SV01", { q: "192.168.1.1" }), ["SmartView won&#x27;t open this safely"]);
  const u = { url: "https://telanganatourism.gov.in/a" };
  has("SV02", mk("SV02", u), ["telanganatourism.gov.in", "Reader", "Ask Spark", "Translate", "Save", "Copy link", "Open in browser", "Leaves HOWDI", "not a full security scan"]);
  for (const id of ["SV03", "SV04", "SV05", "SV06"]) has(id, mk(id, u), ["isn&#x27;t available yet", "Preview", "Back"]);
  has("SV05", mk("SV05", u), ["Read it your way", "Simple language"]); has("SV04", mk("SV04", u), ["Source Lens", "Show differences"]);
  has("SV07", mk("SV07"), ["Tabs", "0 open", "No tabs open", "New tab", "Private tab", "Restore session"]);
  has("SV08", mk("SV08"), ["Collections", "Saved links · 0", "Delete all", "Kept on this device until you delete"]);
  has("SV09", mk("SV09", { url: "https://hpay-refund-help.xyz" }), ["This page may not be safe", "hpay-refund-help.xyz", "Looks like HOWDI or a payment app", "HOWDI never asks for your HPay PIN", "Go back to safety", "Report this link"]);
  has("SV09", mk("SV09", { url: "http://192.168.1.1" }), ["BLOCKED BY SMARTVIEW", "Private-network address"]);
  has("SV10", mk("SV10", { url: "https://x.com/app.apk" }), ["needs features SmartView doesn&#x27;t support yet", "Open in your browser", "Copy link", "Ask Spark about it"]);
  has("SV11", mk("SV11"), ["History", "No history", "Save history", "Clear on exit", "Site permissions", "Clear history", "Private tabs leave no history"]);
  const a = mk("SV12", u); has("SV12", a, ["FROM THIS PAGE", "Add materials to Bag", "Save course idea", "Share to Connect", "Ask a worker", "Nothing leaves SmartView until you allow it", "Continue"]);
  assert.equal((a.match(/data-soon="1"/g) || []).length, 4, "all four sends are inactive");
  assert.ok(!/aria-checked="true"/.test(a), "no consent is pre-granted");
  store["howdi.zen.smartview"] = JSON.stringify({ history: [{ url: "https://thehindu.com/", title: "thehindu.com", at: Date.now() }], tabs: [], collections: [{ name: "Trip", links: [{ url: "https://a.com/", title: "a.com" }] }] });
  has("SV01", mk("SV01"), ["thehindu.com"]); has("SV11", mk("SV11"), ["TODAY", "thehindu.com"]); has("SV08", mk("SV08"), ["Trip · 1", "a.com"]);
});
