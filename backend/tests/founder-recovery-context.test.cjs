"use strict";
const assert = require("node:assert/strict");
const { createTrustedRecoveryResolver, hashToken } = require("../scripts/founder-recovery-context.cjs");

const token = "inv-" + "a".repeat(48);
const digest = hashToken(token);
let seen;
const resolve = createTrustedRecoveryResolver({
  query: async (input) => { seen = input; return {
    requestKind: "reissue_invite", requestStatus: "executed", staffId: 7,
    staffRole: "founder", staffStatus: "invited", tokenHashMatches: true,
    independentIdentityVerified: true, verifiedMailboxMatch: true,
    auditIntegrityValid: true, canonicalEmail: "founder@example.test",
    inviteExpiresAt: "2030-01-01T00:00:00.000Z",
  }; },
  verifyAuthorization: async ({ authorizationRef, requestId, staffId }) => authorizationRef === "auth-1" && requestId === 3 && staffId === 7,
  now: () => new Date("2029-01-01T00:00:00.000Z"),
});

(async () => {
  const context = await resolve({ requestId: 3, tokenHash: digest, authorizationRef: "auth-1" });
  assert.deepEqual(seen, { requestId: 3, tokenHash: digest });
  assert.equal(context.authorizationValid, true);
  assert.equal(context.eligibleNow, true);
  assert.equal(await resolve({ requestId: 3, tokenHash: "bad", authorizationRef: "auth-1" }), null);
  assert.equal((await resolve({ requestId: 3, tokenHash: digest, authorizationRef: "wrong" })).authorizationValid, false);
  console.log("founder-recovery-context: 3/3 PASS");
})().catch((error) => { console.error(error.message); process.exitCode = 1; });
