import test from "node:test";
import assert from "node:assert/strict";
import { accountScopedResult, membershipPath } from "../src/v8/connect/spacesContracts.mjs";

test("spaces results are not reused across account switches", () => {
  const accountA = { userKey: "account-a", rows: [{ id: 1 }] };
  assert.equal(accountScopedResult(accountA, "account-b"), null);
  assert.equal(accountScopedResult(accountA, "account-a"), accountA);
});

test("membership changes use the endpoint for the selected backing resource", () => {
  assert.equal(membershipPath({ sys: "social", id: 12 }, "leave"), "/api/connect/groups-channels/12/leave");
  assert.equal(membershipPath({ sys: "community", id: 12 }, "leave"), "/api/connect/communities/12/join");
  assert.equal(membershipPath({ sys: "community", id: 12 }, "join"), "/api/connect/communities/12/join");
  assert.throws(() => membershipPath({ sys: "audio", id: 12 }, "leave"), /doesn't support membership changes/);
});
