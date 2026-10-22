import test from "node:test";
import assert from "node:assert/strict";
import { fromServer, bannerText } from "../src/v8/zen/home/verifiedSkills.mjs";
test("only the two authoritative kinds are shown, with distinct labels and honest sublines", () => {
  const out = fromServer({ verified: [
    { skill: "Crochet basics", kind: "credential", basis: "HOWDI Learn certificate", issued_by: "HOWDI Learn & Earn", verified_at: "2026-10-05T10:00:00Z" },
    { skill: "Wiring", kind: "teacher", basis: "Practice reviewed by a teacher", level: "PROFICIENT", count: 2, verified_at: "2026-10-06T10:00:00Z" },
    { skill: "Peer endorsed", kind: "peer" }, { skill: "Employer claim", kind: "external" }, { skill: "", kind: "credential" }, { kind: "teacher" }, null,
  ] });
  assert.deepEqual(out.map((v) => [v.name, v.chip]), [["Crochet basics", "Verified credential"], ["Wiring", "Teacher-verified"]]);
  assert.equal(out[0].sub, "HOWDI Learn certificate · issued by HOWDI Learn & Earn · 5 Oct");
  assert.equal(out[1].sub, "Practice reviewed by a teacher · PROFICIENT · 2 reviewed · 6 Oct");
});
test("bad responses are errors (null), empty is a genuine empty list", () => {
  assert.equal(fromServer(null), null); assert.equal(fromServer({}), null); assert.equal(fromServer({ verified: "x" }), null);
  assert.deepEqual(fromServer({ verified: [] }), []);
});
test("a verified record never merges with a self-added skill of the same name (separate rows, separate keys)", () => {
  const out = fromServer({ verified: [{ skill: "Cooking", kind: "credential", verified_at: "2026-10-01T00:00:00Z" }] });
  assert.equal(out.length, 1); assert.match(out[0].key, /^credential:Cooking/);
});
test("no expiry is ever claimed; banner differs only by whether verified data loaded", () => {
  const out = fromServer({ verified: [{ skill: "A", kind: "credential", verified_at: "2026-10-01T00:00:00Z" }] });
  assert.doesNotMatch(JSON.stringify(out), /expir|valid until/i);
  assert.match(bannerText(true), /come from HOWDI Learn records/); assert.match(bannerText(false), /Verification isn't connected yet/);
});
