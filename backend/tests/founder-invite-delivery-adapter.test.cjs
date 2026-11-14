"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { createFounderInviteDeliveryAdapter, makeActivationUrl } = require("../scripts/founder-invite-delivery-adapter.cjs");

const token = "inv-" + crypto.randomBytes(24).toString("hex");
const future = "2026-11-14T12:00:00.000Z";
function setup({ context = {}, providerResult = { accepted: true }, providerError = null, ledgerBegin = { status: "claimed", deliveryId: "opaque-delivery-ref" }, finishError = null } = {}) {
  const sent = []; const events = []; const finishes = [];
  const deps = {
    resolveContext: async (args) => { events.push({ kind: "resolve", args }); return {
      requestId: 3, requestKind: "reissue_invite", requestStatus: "executed", staffRole: "founder", staffStatus: "invited",
      canonicalEmail: "founder@example.test", verifiedMailboxMatch: true, independentIdentityVerified: true,
      authorizationValid: true, auditIntegrityValid: true, tokenHashMatches: true, expiresAt: future, ...context,
    }; },
    ledger: {
      begin: async (entry) => { events.push({ kind: "begin", entry }); return ledgerBegin; },
      finish: async (entry) => { finishes.push(entry); if (finishError) throw new Error(finishError); },
    },
    provider: { send: async (message) => { sent.push(message); if (providerError) throw new Error(providerError); return providerResult; } },
  };
  return { adapter: createFounderInviteDeliveryAdapter({ ...deps, activationOrigin: "https://admin.howdi.in", now: () => Date.parse("2026-11-14T11:00:00Z") }), sent, events, finishes };
}

test("activation token is carried only in the HTTPS fragment and not server query", () => {
  const url = new URL(makeActivationUrl("https://admin.howdi.in", token));
  assert.equal(url.origin, "https://admin.howdi.in");
  assert.equal(url.search, "");
  assert.equal(url.hash, `#/activate?token=${token}`);
  assert.throws(() => makeActivationUrl("http://admin.howdi.in", token), /INVALID_ACTIVATION_ORIGIN/);
  assert.throws(() => makeActivationUrl("https://evil.example", token), /INVALID_ACTIVATION_ORIGIN/);
});

test("delivery requires trusted recovery, independent identity, mailbox match, authorization and audit context", async () => {
  for (const bad of [
    { requestStatus: "pending" }, { staffRole: "support" }, { verifiedMailboxMatch: false },
    { independentIdentityVerified: false }, { authorizationValid: false }, { auditIntegrityValid: false },
    { tokenHashMatches: false }, { expiresAt: "2026-11-14T10:59:59Z" },
    { expiresAt: "2026-11-15T12:00:01Z" }, { verifiedMailboxMatch: false },
  ]) {
    const fixture = setup({ context: bad });
    const result = await fixture.adapter.deliver({ requestId: 3, activationToken: token, authorizationRef: "approval-ref", operatorRef: "operator-ref" });
    assert.equal(result.code, "RECOVERY_CONTEXT_NOT_ELIGIBLE", `unexpected acceptance for ${JSON.stringify(bad)}`);
    assert.equal(fixture.sent.length, 0);
    assert.equal(fixture.events.some((e) => e.kind === "begin"), false);
  }
});

test("provider acceptance returns sanitized receipt and audit ledger never receives token or email", async () => {
  const fixture = setup();
  const result = await fixture.adapter.deliver({ requestId: 3, activationToken: token, authorizationRef: "approval-ref", operatorRef: "operator-ref" });
  assert.deepEqual(result, { status: "accepted", code: "PROVIDER_ACCEPTED" });
  assert.equal(fixture.sent.length, 1);
  assert.equal(fixture.sent[0].to, "founder@example.test");
  assert.match(fixture.sent[0].text, /https:\/\/admin\.howdi\.in\/#\/activate\?token=/);
  assert.equal(fixture.events.some((e) => JSON.stringify(e).includes(token)), false);
  assert.equal(fixture.events.some((e) => JSON.stringify(e).includes("founder@example.test")), false);
  assert.equal(fixture.finishes[0].outcome, "accepted");
  assert.equal(JSON.stringify(result).includes(token), false);
});

test("existing sending/delivered/uncertain ledger claims are never resent", async () => {
  for (const status of ["sending", "accepted", "uncertain"]) {
    const fixture = setup({ ledgerBegin: { status, code: "DELIVERY_ALREADY_CLAIMED" } });
    const result = await fixture.adapter.deliver({ requestId: 3, activationToken: token, authorizationRef: "approval-ref", operatorRef: "operator-ref" });
    assert.equal(result.status, "not_sent");
    assert.equal(fixture.sent.length, 0);
  }
});

test("ambiguous provider failure is marked uncertain and never exposes provider error text", async () => {
  const fixture = setup({ providerError: `connection dropped ${token}` });
  const result = await fixture.adapter.deliver({ requestId: 3, activationToken: token, authorizationRef: "approval-ref", operatorRef: "operator-ref" });
  assert.deepEqual(result, { status: "uncertain", code: "DELIVERY_RECONCILIATION_REQUIRED" });
  assert.equal(fixture.finishes[0].outcome, "uncertain");
  assert.equal(JSON.stringify(result).includes(token), false);
});

test("definite provider rejection is audited with a sanitized code; audit failure after acceptance cannot resend", async () => {
  const rejected = setup({ providerResult: { accepted: false, code: "RATE_LIMIT" } });
  assert.deepEqual(await rejected.adapter.deliver({ requestId: 3, activationToken: token, authorizationRef: "approval-ref", operatorRef: "operator-ref" }), { status: "not_sent", code: "RATE_LIMIT" });
  assert.equal(rejected.finishes[0].outcome, "rejected");

  const auditFail = setup({ finishError: "opaque failure" });
  assert.deepEqual(await auditFail.adapter.deliver({ requestId: 3, activationToken: token, authorizationRef: "approval-ref", operatorRef: "operator-ref" }), { status: "accepted_audit_pending", code: "AUDIT_RECONCILIATION_REQUIRED" });
  assert.equal(auditFail.sent.length, 1);
});

test("invalid invocation and missing durable components fail before sending", async () => {
  const fixture = setup();
  assert.equal((await fixture.adapter.deliver({ requestId: 3, activationToken: "bad", authorizationRef: "a", operatorRef: "o" })).code, "INVALID_INPUT");
  assert.equal(fixture.sent.length, 0);
  assert.throws(() => createFounderInviteDeliveryAdapter({ activationOrigin: "https://admin.howdi.in", provider: { send() {} }, ledger: {}, resolveContext() {} }), /durable audited delivery ledger required/);
});
