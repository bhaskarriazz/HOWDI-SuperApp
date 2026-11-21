import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const screen = await readFile(new URL("../src/screens/SupportQueue.jsx", import.meta.url), "utf8");
const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");

test("support queue UI uses the read-only API and makes its scope clear", () => {
  assert.match(screen, /useLive\("\/api\/admin\/v165c\/support"\)/);
  assert.match(screen, /support\.case\.read/);
  assert.match(screen, /not a customer message inbox/);
  assert.doesNotMatch(screen, /useAct|\.run\(|method:\s*["'](POST|PUT|PATCH|DELETE)/i);
});

test("support queue screen is mounted under its existing Admin navigation item", () => {
  assert.match(app, /"x\/support":\s*\{ label: "Support queue", need: "support\.case\.read", C: SupportQueue/);
  assert.match(app, /nav\("x\/support", "Support"\)/);
});
