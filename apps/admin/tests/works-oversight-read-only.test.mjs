import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const screen = await readFile(new URL("../src/screens/WorksOversight.jsx", import.meta.url), "utf8");
const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");

test("Works screen renders only the read-only aggregate endpoint", () => {
  assert.match(screen, /useLive\("\/api\/admin\/v8\/works\/oversight"\)/);
  assert.match(screen, /works\.read/);
  assert.match(screen, /disposable preview database/);
  assert.match(screen, /budgets or payment data/);
  assert.doesNotMatch(screen, /useAct|\.run\(|method:\s*["'](POST|PUT|PATCH|DELETE)/i);
  assert.doesNotMatch(screen, /(?:data|row)\.(?:customer|worker|address|budget|payment|workCode|booking)/i);
});

test("Works screen occupies its existing Admin navigation route", () => {
  assert.match(app, /"x\/works":\s*\{ label: "Works oversight", need: "works\.read", C: WorksOversight/);
  assert.match(app, /nav\("x\/works", "Works"\)/);
});
