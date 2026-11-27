import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("platform controls UI is read-only and uses the bounded registry endpoints", () => {
  const screen = fs.readFileSync(path.join(root, "src/screens/PlatformControls.jsx"), "utf8");
  assert.match(screen, /useLive\("\/api\/admin\/v165c\/module-controls"\)/);
  assert.match(screen, /useLive\("\/api\/admin\/v165c\/feature-flags"\)/);
  assert.match(screen, /Registry view only/);
  assert.match(screen, /Changes are disabled until independent approval and verified runtime bindings are available/);
  assert.match(screen, /Runtime routes have not been verified to consume this registry/);
  assert.doesNotMatch(screen, /method\s*:\s*["'](?:POST|PUT|PATCH|DELETE)["']/i);
  assert.doesNotMatch(screen, /updated_by|config\s*\}/);
});

test("feature controls are only mounted behind platform.config.read", () => {
  const app = fs.readFileSync(path.join(root, "src/App.jsx"), "utf8");
  assert.match(app, /"feature-controls": \{ label: "Feature controls", need: "platform\.config\.read", C: MoreAdmin \}/);
  const more = fs.readFileSync(path.join(root, "src/screens/MoreAdmin.jsx"), "utf8");
  assert.match(more, /\["feature-controls", "Feature controls", "ADM-OPS"\]/);
  assert.match(more, /holds\(grants, "platform\.config\.read"\)/);
  assert.match(more, /<Denied need="platform\.config\.read" \/>/);
});
