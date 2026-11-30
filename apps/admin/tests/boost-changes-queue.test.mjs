import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import policy from "../../../backend/admin-route-policy.cjs";

const source = readFileSync(new URL("../src/screens/BoostApprovals.jsx", import.meta.url), "utf8");

test("Changes asked loads the real platform queue and validates resubmitted statuses separately", () => {
  assert.equal(policy.classify("GET", "/api/admin/boosts").platformOnly, true);
  assert.match(source, /useLive\(filter === "changes" \? "\/api\/admin\/boosts\?view=changes" : "\/api\/admin\/boosts"\)/);
  assert.match(source, /filter === "changes" \? "changes_requested" : "pending"/);
  assert.match(source, /Reviewer reason:/);
  assert.match(source, /Waiting for the applicant to resubmit/);
  assert.match(source, /if \(!canReview \|\| act\.busy \|\| !sel \|\| filter === "changes"/);
});
