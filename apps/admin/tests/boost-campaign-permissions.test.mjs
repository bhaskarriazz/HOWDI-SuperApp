import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import policy from "../../../backend/admin-route-policy.cjs";
import { holds } from "../src/live.js";

const cases = [
  { screen: "BoostApprovals", path: "/api/admin/boosts/BST-42/decide", permission: "boost.review", gate: "canReview" },
  { screen: "Campaigns", path: "/api/admin/boosts/BST-42/state", permission: "boost.manage", gate: "canManage" },
];

for (const { screen, path, permission, gate } of cases) {
  test(`${screen} reads under the queue grant and gates changes under its distinct platform grant`, () => {
    assert.equal(policy.classify("GET", "/api/admin/boosts").action, "boost.read");
    const action = policy.classify("POST", path);
    assert.equal(action.action, permission);
    assert.equal(action.staffOnly, true);
    assert.equal(action.platformOnly, true);
    assert.equal(policy.classify("GET", "/api/admin/boosts").platformOnly, true);
    assert.equal(holds([{ action: "boost.read", scope: "global" }], permission), false);
    assert.equal(holds([{ action: permission, scope: "org:7" }], permission), false);
    assert.equal(holds([{ action: permission, scope: "global" }], permission), true);

    const source = readFileSync(new URL(`../src/screens/${screen}.jsx`, import.meta.url), "utf8");
    assert.ok(source.includes(`const ${gate} = holds(grants, "${permission}")`));
    assert.ok(source.includes(`if (!${gate} || act.busy`));
    const writeButtons = source.split("\n").filter((line) => /onClick=\{\(\) => (decide|go)\(/.test(line));
    assert.ok(writeButtons.length > 0);
    for (const button of writeButtons) assert.ok(button.includes(`disabled={!${gate} || act.busy`));
    assert.match(source, /draft\?\.code === sel\?\.code/);
    assert.match(source, /data\.item\?\.code === code && data\.item\.status ===/);
  });
}
