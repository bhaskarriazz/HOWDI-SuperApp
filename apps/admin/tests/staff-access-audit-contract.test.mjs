import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL("../src/screens/StaffRoles.jsx", import.meta.url));
const moreAdmin = fileURLToPath(new URL("../src/screens/MoreAdmin.jsx", import.meta.url));

test("Staff Roles loads access history only with both global staff and audit grants", () => {
  const source = fs.readFileSync(here, "utf8");
  assert.match(source, /\["staff\.read", "audit\.read"\]\.every/);
  assert.match(source, /\/api\/admin\/staff\/access-audit\?days=30/);
  assert.match(fs.readFileSync(moreAdmin, "utf8"), /<StaffRoles \/>/);
});

test("Staff access history renders allowlisted fields without raw audit metadata or identifiers", () => {
  const source = fs.readFileSync(here, "utf8");
  assert.match(source, /event\.actor_staff_code/);
  assert.match(source, /event\.target_staff_code/);
  assert.match(source, /event\.permission/);
  assert.match(source, /At most 100 events are returned/);
  assert.doesNotMatch(source, /event\.(metadata|session_id|ip_address|actor_staff_id|target_staff_id)/);
});
