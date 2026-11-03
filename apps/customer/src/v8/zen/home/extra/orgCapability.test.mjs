// Q-012A unit tests: caller capabilities are granted only by an explicit server `true`; nothing is inferred from a role.
//   node --test apps/customer/src/v8/zen/home/extra/orgCapability.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { capabilityFor, canManageBranches } from "./orgCapability.mjs";

test("an explicit server true grants; false, missing or other values do not", () => {
  assert.equal(capabilityFor({ code: "S-A", capabilities: { "crm.manage": true } }, "crm.manage"), true);
  assert.equal(capabilityFor({ code: "S-A", capabilities: { "crm.manage": false } }, "crm.manage"), false);
  assert.equal(capabilityFor({ code: "S-A", capabilities: {} }, "crm.manage"), false);
  assert.equal(capabilityFor({ code: "S-A" }, "crm.manage"), false);
  for (const v of ["true", 1, "yes", null, {}, [true]]) assert.equal(capabilityFor({ capabilities: { "crm.manage": v } }, "crm.manage"), false);
});

test("a role or role label never grants a capability", () => {
  for (const role of ["owner", "manager", "admin"]) {
    assert.equal(capabilityFor({ code: "S-A", role, role_label: role, capabilities: undefined }, "structure.manage"), false);
    assert.equal(canManageBranches({ branches: [], role }), false);
  }
});

test("malformed shapes, arrays and inherited properties are refused", () => {
  assert.equal(capabilityFor({ capabilities: ["crm.manage"] }, "crm.manage"), false);
  assert.equal(capabilityFor({ capabilities: Object.create({ "crm.manage": true }) }, "crm.manage"), false);
  assert.equal(capabilityFor(JSON.parse('{"capabilities":{"__proto__":{"crm.manage":true}}}'), "crm.manage"), false);
  for (const s of [null, undefined, "S-A", [], new (class S {})()]) assert.equal(capabilityFor(s, "crm.manage"), false);
  assert.equal(capabilityFor({ capabilities: { "": true } }, ""), false);
});

test("STR-001 can_manage: only an explicit true shows branch management", () => {
  assert.equal(canManageBranches({ branches: [], can_manage: true }), true);
  for (const v of [false, "true", 1, null, undefined]) assert.equal(canManageBranches({ branches: [], can_manage: v }), false);
  assert.equal(canManageBranches({ branches: [] }), false);
  assert.equal(canManageBranches(Object.assign(Object.create({ can_manage: true }), { branches: [] })), false);
  assert.equal(canManageBranches(null), false);
});

test("the reader does not look at roles at all", () => {
  const code = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "orgCapability.mjs"), "utf8").replace(/^\s*\/\/.*$/gmu, "");
  assert.equal(/\brole\b|role_label|owner|manager/.test(code), false);
});
