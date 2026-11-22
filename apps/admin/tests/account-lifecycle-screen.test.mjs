import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("Account Lifecycle is mounted in More Admin and uses the existing authorized user API", () => {
  const more = fs.readFileSync(path.join(root, "src/screens/MoreAdmin.jsx"), "utf8");
  const screen = fs.readFileSync(path.join(root, "src/screens/AccountLifecycle.jsx"), "utf8");
  assert.match(more, /\["lifecycle", "Account lifecycle", "LAD-001"\]/);
  assert.match(more, /if \(m\[0\] === "lifecycle"\).*AccountLifecycle/s);
  assert.match(screen, /\/api\/admin\/users\/lifecycle\?status=/);
  assert.match(screen, /EmptyState/);
  assert.match(screen, /stateView/);
  assert.match(screen, /permanent deletion stays blocked/);
  assert.match(screen, /aria-label="Account lifecycle records"/);
  assert.doesNotMatch(screen, /user_id|howdi_id|identity_uuid|master_id/);
  assert.doesNotMatch(screen, /method\s*:\s*["'](?:POST|PUT|PATCH|DELETE)["']/i);
});
