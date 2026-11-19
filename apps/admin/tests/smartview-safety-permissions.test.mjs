import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import policy from "../../../backend/admin-route-policy.cjs";
import { holds } from "../src/live.js";

const source = readFileSync(new URL("../src/screens/SmartViewSafety.jsx", import.meta.url), "utf8");
const base = "/api/admin/smartview";

test("SmartView reads and actions use the backend's distinct staff-only grants", () => {
  const read = policy.classify("GET", base);
  assert.equal(read.action, "safety.read");
  assert.equal(read.staffOnly, true);

  for (const [method, suffix] of [
    ["POST", "/test"],
    ["POST", "/blocklist"],
    ["POST", "/blocklist/sample.example/unblock"],
    ["PUT", "/rules/private"],
    ["PUT", "/settings/downloads"],
    ["POST", "/reports/RPT-1/resolve"],
    ["POST", "/prompts/PRM-1/review"],
  ]) {
    const action = policy.classify(method, base + suffix);
    assert.equal(action.action, "safety.manage", `${method} ${suffix}`);
    assert.equal(action.staffOnly, true, `${method} ${suffix}`);
  }

  assert.equal(holds([{ action: read.action, scope: "global" }], "safety.manage"), false);
  assert.equal(holds([{ action: "safety.manage", scope: "org:1" }], "safety.manage"), false);
  assert.equal(holds([{ action: "safety.manage", scope: "global" }], "safety.manage"), true);
});

test("SmartView keeps its read request and requires platform manage on the tester and action dispatch", () => {
  assert.match(source, /useLive\("\/api\/admin\/smartview"\)/);
  assert.match(source, /const canManage = holds\(grants, "safety\.manage"\)/);
  assert.match(source, /const actionsDisabled = !canManage \|\| act\.busy/);
  assert.match(source, /if \(!canManage \|\| tester\.busy \|\| !url\.trim\(\)\) return;\s*const r = await tester\.run\(/);
  assert.match(source, /if \(actionsDisabled\) return null;\s*return act\.run\(/);
});

test("SmartView controls reflect the authorization and still retain their existing actions", () => {
  assert.match(source, /disabled=\{!canManage \|\| tester\.busy \|\| !url\.trim\(\)\} onClick=\{test\}/);
  for (const [control, endpoint] of [
    ["input", "/rules/"],
    ["select", "/settings/downloads"],
    ["button", "/blocklist/${b.domain}/unblock"],
    ["button", "/blocklist"],
    ["button", "/reports/${r.code}/resolve"],
    ["button", "/prompts/${p.code}/review"],
  ]) {
    const lines = source.split("\n").filter((line) =>
      line.includes(`<${control} `) && line.includes(`${base}${endpoint}`));
    assert.ok(lines.length > 0, endpoint);
    for (const line of lines) assert.match(line, /disabled=\{actionsDisabled(?:\s|\})/);
  }
});
