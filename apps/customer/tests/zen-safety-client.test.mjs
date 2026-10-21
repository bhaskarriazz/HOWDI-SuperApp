import test from "node:test";
import assert from "node:assert/strict";
import { safetyApi, reasonCode, cleanHandle, validHandle, REPORT_REASONS } from "../src/v8/zen/home/safetyClient.mjs";
const rec = () => { const calls = []; const api = async (p, o) => { calls.push([p, o]); return { status: "success" }; }; return { api, calls }; };
test("handles are cleaned and validated; reasons map to server codes", () => {
  assert.equal(cleanHandle(" @Asha_1 "), "Asha_1"); assert.ok(validHandle("@a_b")); assert.ok(!validHandle("a b")); assert.ok(!validHandle("x"));
  assert.equal(reasonCode("Scam or fake"), "SCAM"); assert.equal(reasonCode("nope"), null); assert.equal(REPORT_REASONS.length, 5);
});
test("requests carry only a username, never a user id", async () => {
  const { api, calls } = rec(); const s = safetyApi(api);
  await s.block("@bala_b"); await s.unblock("@bala_b"); await s.blocks(); await s.report({ username: "@bala_b", reasonLabel: "Harassment or hate", details: "x".repeat(900), alsoBlock: true });
  assert.deepEqual(calls[0], ["/api/v8/safety/blocks", { method: "POST", body: { username: "bala_b" } }]);
  assert.deepEqual(calls[1], ["/api/v8/safety/blocks/bala_b", { method: "DELETE" }]);
  assert.equal(calls[2][0], "/api/v8/safety/blocks");
  assert.equal(calls[3][1].body.reason, "HARASSMENT"); assert.equal(calls[3][1].body.details.length, 500); assert.equal(calls[3][1].body.also_block, true);
  assert.ok(!JSON.stringify(calls).match(/user_?id|reporter/i));
});
test("bad input is refused before any request", async () => {
  const { api, calls } = rec(); const s = safetyApi(api);
  await assert.rejects(s.report({ username: "bala_b", reasonLabel: "?" })); await assert.rejects(s.report({ username: "a b", reasonLabel: "Scam or fake" }));
  assert.equal(calls.length, 0);
});
