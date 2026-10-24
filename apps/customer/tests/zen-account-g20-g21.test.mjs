// Focused tests for Zen Home G20 Security & recovery and G21 Audiences & data.
//   ZEN_TEST_NODE_MODULES=/path/with/react+react-dom+esbuild node --test apps/customer/tests/zen-account-g20-g21.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";

const here = path.dirname(fileURLToPath(import.meta.url));
const roots = [...String(process.env.ZEN_TEST_NODE_MODULES || "").split(path.delimiter), path.join(here, "../node_modules"), path.join(here, "../../../node_modules")].filter(Boolean);
const find = (n) => roots.find((r) => fs.existsSync(path.join(r, n)));
const missing = ["react", "react-dom", "esbuild"].filter((n) => !find(n));
const skip = missing.length ? `missing ${missing.join(", ")} (set ZEN_TEST_NODE_MODULES)` : false;

const read = (p) => fs.readFileSync(path.join(here, p), "utf8");
const index = read("../src/v8/zen/home/extra/index.js");
const routes = read("../src/v8/zen/zenRoutes.js");

test("registry hook: account.jsx exports G20 and G21 and index registers it", () => {
  assert.match(index, /from "\.\/account\.jsx"/);
  assert.match(read("../src/v8/zen/home/extra/account.jsx"), /export const SCREENS = \{ G20, G21 \}/);
  assert.match(routes, /case "security": return Z\("home", "G20"\)/);
  assert.match(routes, /case "privacy": return Z\("home", "G21"\)/);
});

test("scope guard: no Shop/checkout/payment/cancellation endpoints are called", () => {
  const src = read("../src/v8/zen/home/extra/account.jsx").replace(/^\/\/.*$/gm, "");
  for (const bad of ["/shop", "checkout", "/hpay", "payment", "cancel-order", "refund"]) assert.ok(!src.toLowerCase().includes(bad), `references ${bad}`);
  assert.deepEqual([...src.matchAll(/ctx\.api\(\s*"([^"]+)"/g)].map((m) => m[1]).sort(), ["/api/auth/logout-all-devices", "/api/v8/me/export"]);
  // Account deletion now goes through the account lifecycle (accountClose.jsx); the old closed route is never called.
  assert.ok(!src.includes("/api/v8/me/deletion"), "the legacy deletion route is not called");
});

test("G20/G21 render: guest gate, signed-in sections, truthful unavailable states", { skip }, async () => {
  const req = createRequire(path.join(find("esbuild") || "", "x.js"));
  const esbuild = req("esbuild");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "zen-g20-"));
  const out = path.join(dir, "b.cjs"); const entry = path.join(dir, "entry.jsx");
  fs.writeFileSync(entry, `import React from "react"; import { renderToStaticMarkup } from "react-dom/server"; export * from ${JSON.stringify(path.join(here, "../src/v8/zen/home/extra/account.jsx"))}; export { React, renderToStaticMarkup };`);
  await esbuild.build({ entryPoints: [entry], bundle: true, format: "cjs", platform: "node", outfile: out, jsx: "automatic", loader: { ".css": "empty", ".svg": "dataurl", ".png": "dataurl" }, nodePaths: roots, logLevel: "silent" });
  const m = createRequire(out)(out);
  const { React, renderToStaticMarkup } = m;
  const mk = (C, ctx) => renderToStaticMarkup(React.createElement(C, { back() {}, say() {}, ctx: { api: async () => ({}), openAccount() {}, requireLogin() {}, ...ctx } }));

  const g20g = mk(m.G20, { user: null }); assert.match(g20g, /Sign in to see your security settings/); assert.ok(!g20g.includes("SIGN-IN METHODS"));
  const g20 = mk(m.G20, { user: { phone: "+91x", email: "asha@example.com" } });
  for (const t of ["Security &amp; recovery", "SIGN-IN METHODS", "Phone OTP", "Passkey", "ACTIVE SESSIONS", "PIN &amp; RECOVERY", "HPay PIN", "Recovery contacts", "Recovery email", "Lost your phone?"]) assert.ok(g20.includes(t), `G20 missing ${t}`);
  assert.equal((g20.match(/data-soon="1"/g) || []).length, 3, "Passkey, HPay PIN, Recovery contacts are inactive");
  assert.ok(!g20.includes("asha@example.com"), "email is masked");

  const g21g = mk(m.G21, { user: null }); assert.match(g21g, /Sign in to see your data settings/);
  const g21 = mk(m.G21, { user: { id: 1 } });
  for (const t of ["Audiences &amp; data", "DEFAULT AUDIENCE", "CUSTOM AUDIENCES", "YOUR DATA", "Download my data", "Correct my data", "Delete account", "Custom lists aren&#x27;t available yet"]) assert.ok(g21.includes(t), `G21 missing ${t}`);
  assert.equal((g21.match(/data-soon="1"/g) || []).length, 5, "4 audience rows + Correct my data are inactive");
});
