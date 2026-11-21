import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/screens/Subscriptions.jsx");
const source = fs.readFileSync(root, "utf8");

test("Admin subscription screen is a read-only view of canonical plans", () => {
  assert.ok(source.includes('useLive("/api/admin/subscriptions")'));
  assert.match(source, /HOWDI membership/);
  assert.match(source, /catalog_status/);
  assert.match(source, /aggregate subscription counts only/i);
  assert.match(source, /do not grant organisation membership, roles, or capabilities/i);
  for (const forbidden of ["useAct", "/api/admin/subscriptions/changes", "onChange=", "<input"]) {
    assert.ok(!source.includes(forbidden), `read-only screen contains ${forbidden}`);
  }
  assert.match(source, /onClick=\{\(\) => setSelectedCode\(plan\.plan_code\)\}/);
});

test("Admin screen preserves the money and invoice holds", () => {
  assert.match(source, /Billing and purchases are disabled/);
  assert.match(source, /invoices\.state \|\| "HOLD"/);
});
