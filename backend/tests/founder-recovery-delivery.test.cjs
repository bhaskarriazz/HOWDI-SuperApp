"use strict";
const assert = require("node:assert/strict");
const { createGmailProvider, createRecoveryDelivery, tokenHash } = require("../scripts/founder-recovery-delivery.cjs");
const token = "inv-" + "b".repeat(48);
let claims = 0; let finished = 0;
const ledger = { async claim() { claims++; return claims === 1 ? { status: "claimed", deliveryId: "opaque-1" } : { status: "duplicate" }; }, async finish() { finished++; } };
const resolveContext = async ({ tokenHash: digest }) => ({ requestStatus: "executed", requestKind: "reissue_invite", authorizationValid: true, verifiedMailboxMatch: true, tokenHashMatches: digest === tokenHash(token), auditIntegrityValid: true, canonicalEmail: "founder@example.test", expiresAt: "2030-01-01T00:00:00Z" });
(async () => {
  const sent = [];
  const provider = createGmailProvider({ send: async (m) => { sent.push(m.to); return { accepted: true, receiptRef: "opaque" }; } });
  const flow = createRecoveryDelivery({ resolveContext, ledger, provider, now: () => Date.parse("2029-01-01T00:00:00Z") });
  assert.equal((await flow.deliver({ requestId: 3, activationToken: token, authorizationRef: "auth", operatorRef: "op" })).status, "accepted");
  assert.equal((await flow.deliver({ requestId: 3, activationToken: token, authorizationRef: "auth", operatorRef: "op" })).code, "DELIVERY_ALREADY_CLAIMED");
  assert.deepEqual(sent, ["founder@example.test"]); assert.equal(finished, 1);
  assert.equal((await createGmailProvider({}).send({ to: "x", subject: "x", text: "x", html: "x", idempotencyKey: "x" })).code, "GMAIL_PROVIDER_UNAVAILABLE");
  console.log("founder-recovery-delivery: 5/5 PASS");
})().catch((e) => { console.error(e.message); process.exitCode = 1; });
