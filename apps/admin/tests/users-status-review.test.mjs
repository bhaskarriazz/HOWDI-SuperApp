import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("Users & Identity mounts the masked, read-only account status review queue", () => {
  const screen = fs.readFileSync(path.join(root, "src/screens/UsersAccounts.jsx"), "utf8");
  assert.match(screen, /useLive\("\/api\/admin\/users\/status-review"\)/);
  assert.match(screen, /Contact details are always masked here/);
  assert.match(screen, /internal account or identity-link IDs/i);
  assert.match(screen, /aria-label="Account status review records"/);
  assert.doesNotMatch(screen, /method\s*:\s*["'](?:PUT|PATCH|POST|DELETE)["']/i);
  assert.doesNotMatch(screen, /user_id|howdi_id|identity_uuid|account_reference/);
});
