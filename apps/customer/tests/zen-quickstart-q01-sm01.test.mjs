// Focused tests for Zen Home Q01–Q04 (Quick Start / Role contextual) and SM01 (Share a Moment).
//   ZEN_TEST_NODE_MODULES=/a/node_modules:/b/node_modules node --test apps/customer/tests/zen-quickstart-q01-sm01.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";

const here = path.dirname(fileURLToPath(import.meta.url));
const roots = [...String(process.env.ZEN_TEST_NODE_MODULES || "").split(path.delimiter), path.join(here, "../node_modules"), path.join(here, "../../../node_modules")].filter(Boolean);
const find = (n) => roots.find((r) => fs.existsSync(path.join(r, n)));
const missing = ["react", "react-dom", "esbuild"].filter((n) => !find(n));
const skip = missing.length ? `missing ${missing.join(", ")} (set ZEN_TEST_NODE_MODULES)` : false;
const src = fs.readFileSync(path.join(here, "../src/v8/zen/home/extra/quick.jsx"), "utf8");

test("registry hook: quick.jsx exports Q01-Q04 + SM01 and index registers it", () => {
  assert.match(src, /export const SCREENS = \{ Q01, Q02, Q03, Q04, SM01 \}/);
  assert.match(fs.readFileSync(path.join(here, "../src/v8/zen/home/extra/index.js"), "utf8"), /from "\.\/quick\.jsx"/);
});

test("scope guard: no network calls, no Shop/checkout/payment/cancellation code", () => {
  const code = src.replace(/^\/\/.*$/gm, "");
  assert.ok(!/ctx\.api\(|fetch\(/.test(code), "Quick Start / SM01 are device-local");
  for (const bad of ["/api/", "checkout", "cancel-order", "refund"]) assert.ok(!code.toLowerCase().includes(bad), bad);
  assert.match(code, /ctx\.openZen\?\.\("roles", "BZ01"\)/, "Q04 only opens the existing seller application");
});

test("render: Q01–Q03, Q04, SM01 + draft round-trip", { skip }, async () => {
  const esbuild = createRequire(path.join(find("esbuild"), "x.js"))("esbuild");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "zen-q-")); const out = path.join(dir, "b.cjs"); const entry = path.join(dir, "e.jsx");
  fs.writeFileSync(entry, `import React from "react"; import { renderToStaticMarkup } from "react-dom/server"; export * from ${JSON.stringify(path.join(here, "../src/v8/zen/home/extra/quick.jsx"))}; export { React, renderToStaticMarkup };`);
  await esbuild.build({ entryPoints: [entry], bundle: true, format: "cjs", platform: "node", outfile: out, jsx: "automatic", loader: { ".css": "empty", ".svg": "dataurl", ".png": "dataurl" }, nodePaths: roots, logLevel: "silent" });
  const store = {}; globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  const m = createRequire(out)(out); const { React, renderToStaticMarkup } = m;
  const mk = (C, extra = {}) => renderToStaticMarkup(React.createElement(C, { go() {}, back() {}, say() {}, params: {}, ctx: { user: { full_name: "Asha Rao" }, openZen() {} }, ...extra }));

  const q1 = mk(m.Q01);
  for (const t of ["QUICK START · 1 OF 3", "What would you like to do first?", "Optional — pick any, or none at all.", "Learn a skill", "Buy handmade", "Get help at home", "Book a ride", "Earn from my skill", "Just look around", "You can change this anytime", "Continue", "Skip"]) assert.ok(q1.includes(t), `Q01 missing ${t}`);
  const q2 = mk(m.Q02);
  for (const t of ["Language &amp; accessibility", "English", "తెలుగు", "हिन्दी", "More…", "Text size", "High contrast", "Read aloud", "Reduce motion", "Always free."]) assert.ok(q2.includes(t), `Q02 missing ${t}`);
  assert.equal((q2.match(/data-soon="1"/g) || []).length, 1, "Read aloud is the only inactive row");
  const q3 = mk(m.Q03);
  for (const t of ["You&#x27;re set, Asha", "One identity. Many opportunities.", "First up", "Personal space", "Go to HOWDI", "Roles like Seller, Teacher or Kisan"]) assert.ok(q3.includes(t), `Q03 missing ${t}`);
  const q4 = src; // Q04 renders through a DOM portal (ZSheet) that needs a browser; its copy is asserted from source
  for (const t of ["To sell on HOWDI, add the Seller role", "Business OS", "Payouts to HPay", "Preview — payments not live", "Stays private", "Not now", "Add Seller role", "Takes about 3 minutes"]) assert.ok(q4.includes(t), `Q04 missing ${t}`);
  const sm = mk(m.SM01);
  for (const t of ["Share a Moment", "Draft", "Mood", "Reflective", "Grateful", "Joyful", "Calm", "Proud", "Only me", "Choose who sees it", "Save draft", "HOWDI never guesses how you feel."]) assert.ok(sm.includes(t), `SM01 missing ${t}`);
  assert.equal((sm.match(/data-soon="1"/g) || []).length, 2, "photo + choose-audience are inactive");

  store["howdi.zen.momentDraft"] = JSON.stringify({ text: "Sunday at the river", mood: "Calm" });
  const sm2 = mk(m.SM01); assert.ok(sm2.includes("Sunday at the river") && sm2.includes("Update draft"), "saved draft is restored");
  store["howdi.zen.quickstart"] = JSON.stringify({ goals: ["learn", "ride"] });
  assert.ok(mk(m.Q03).includes("Learn a skill · Book a ride"), "Q03 reflects Q01 choices");
});
