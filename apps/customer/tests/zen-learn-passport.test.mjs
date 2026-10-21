// node --test apps/customer/tests/zen-learn-passport.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { passportView } from "../src/v8/zen/learn/passport.mjs";
const c = (n, course, status = "valid") => ({ number: n, course, issued_at: "2026-10-01T00:00:00Z", status });
test("empty account: nothing invented", () => { const v = passportView({ active: [], completed: [] }, { certificates: [] }); assert.equal(v.empty, true); assert.deepEqual([v.skills, v.certificates, v.inProgress], [[], [], []]); });
test("missing/garbage responses are safe", () => { for (const [a, b] of [[null, null], [undefined, {}], [{}, { certificates: "x" }], [{ active: null }, { certificates: [null, {}, { number: "N" }] }]]) { const v = passportView(a, b); assert.deepEqual(v.certificates, []); assert.equal(v.empty, true); } });
test("valid certificates are skills; revoked are listed but never skills", () => { const v = passportView({ active: [] }, { certificates: [c("A", "Crochet"), c("B", "Cooking", "revoked")] }); assert.deepEqual(v.skills.map((x) => x.number), ["A"]); assert.deepEqual(v.certificates.map((x) => x.number), ["A", "B"]); assert.equal(v.revokedCount, 1); });
test("valid come before revoked in the list", () => { const v = passportView({}, { certificates: [c("R", "X", "revoked"), c("V", "Y")] }); assert.deepEqual(v.certificates.map((x) => x.number), ["V", "R"]); });
test("in-progress excludes courses already certified", () => { const v = passportView({ active: [{ public_key: "k1", title: "Crochet", progress: 100 }, { public_key: "k2", title: "Tailoring", progress: 40 }] }, { certificates: [c("A", "Crochet")] }); assert.deepEqual(v.inProgress.map((x) => x.title), ["Tailoring"]); assert.equal(v.empty, false); });
test("only in-progress courses is not empty", () => { const v = passportView({ active: [{ public_key: "k", title: "T", progress: 10 }] }, { certificates: [] }); assert.equal(v.empty, false); });
