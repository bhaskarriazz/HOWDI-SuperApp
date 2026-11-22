import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const screen = await readFile(new URL("../src/screens/LearningIncidents.jsx", import.meta.url), "utf8");
const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");

test("Learning incidents UI uses the read-only API and exposes no mutation action", () => {
  assert.match(screen, /useLive\("\/api\/admin\/learn-earn\/incidents"\)/);
  assert.match(screen, /support\.case\.read/);
  assert.match(screen, /does not change incident status/);
  assert.doesNotMatch(screen, /useAct|\.run\(|method:\s*["'](POST|PUT|PATCH|DELETE)/i);
});

test("incident screen is mounted behind the matching staff capability", () => {
  assert.match(app, /"x\/learning-incidents":\s*\{ label: "Learning incidents", need: "support\.case\.read", C: LearningIncidents/);
  assert.match(app, /nav\("x\/learning-incidents", "Learning incidents"\)/);
});
