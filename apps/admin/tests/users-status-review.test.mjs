import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("Users & Identity mounts the masked account status review queue", () => {
  const screen = fs.readFileSync(path.join(root, "src/screens/UsersAccounts.jsx"), "utf8");
  assert.match(screen, /useLive\("\/api\/admin\/users\/status-review"\)/);
  assert.match(screen, /Contact details are always masked here/);
  assert.match(screen, /internal account or identity-link IDs/i);
  assert.match(screen, /aria-label="Account status review records"/);
  assert.doesNotMatch(screen, /method\s*:\s*["'](?:PATCH|POST|DELETE)["']/i);
  assert.doesNotMatch(screen, /user_id|howdi_id|identity_uuid|account_reference/);
});

test("account detail uses an opaque reference and exposes only reasoned suspend/reactivate actions", () => {
  const screen = fs.readFileSync(path.join(root, "src/screens/UsersAccounts.jsx"), "utf8");
  assert.match(screen, /\/api\/admin\/users\/ref\/\$\{encodeURIComponent\(accountRef\)\}/);
  assert.match(screen, /\/api\/admin\/users\/ref\/\$\{encodeURIComponent\(accountRef\)\}\/status/);
  assert.match(screen, /holds\(grants, "users\.manage"\)/);
  assert.match(screen, /reason\.trim\(\)\.length < 5/);
  assert.match(screen, /SUSPENDED/);
  assert.match(screen, /Restore account/);
  assert.deepEqual([...screen.matchAll(/method\s*:\s*["']([A-Z]+)["']/g)].map((match) => match[1]), ["PUT"]);
  assert.doesNotMatch(screen, /user_id|howdi_id|identity_uuid|account_reference/);
});

test("the account directory keeps its seven-column table readable on phones with a keyboard-scrollable region", () => {
  const screen = fs.readFileSync(path.join(root, "src/screens/UsersAccounts.jsx"), "utf8");
  assert.match(screen, /role="region" aria-label="Scrollable users and accounts table" tabIndex=\{0\}/);
  assert.match(screen, /<table className="tbl" style=\{\{ minWidth: 760 \}\} aria-label="Users and accounts">/);
});
