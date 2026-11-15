"use strict";

// R2-R4 orchestration boundary. Concrete Gmail transport and durable ledger
// implementations are injected by the approved runtime; absent dependencies
// fail closed and cannot mutate recovery state.
const crypto = require("node:crypto");
const { makeActivationUrl } = require("./founder-invite-delivery-adapter.cjs");

function tokenHash(token) {
  return crypto.createHash("sha256").update(String(token), "utf8").digest("hex");
}

function createGmailProvider({ send }) {
  if (typeof send !== "function") return Object.freeze({
    async send() { return { accepted: false, code: "GMAIL_PROVIDER_UNAVAILABLE" }; },
  });
  return Object.freeze({
    async send({ to, subject, text, html, idempotencyKey }) {
      if (!to || !subject || !text || !html || !idempotencyKey) return { accepted: false, code: "INVALID_PROVIDER_INPUT" };
      try {
        const result = await send({ to, subject, text, html, idempotencyKey });
        if (result && result.accepted === true) return { accepted: true, receiptRef: String(result.receiptRef || "").slice(0, 120) };
        if (result && (result.uncertain === true || result.status === "unknown")) return { accepted: false, uncertain: true, code: "TRANSPORT_OUTCOME_UNKNOWN" };
        return { accepted: false, code: String(result && result.code || "GMAIL_NOT_ACCEPTED").slice(0, 40) };
      } catch { return { accepted: false, code: "GMAIL_PROVIDER_UNAVAILABLE" }; }
    },
  });
}

function createRecoveryDelivery({ resolveContext, ledger, provider, now = () => Date.now() }) {
  if (typeof resolveContext !== "function") throw new TypeError("trusted resolver required");
  if (!ledger || typeof ledger.claim !== "function" || typeof ledger.finish !== "function") throw new TypeError("durable ledger required");
  if (!provider || typeof provider.send !== "function") throw new TypeError("provider required");
  return Object.freeze({
    async deliver({ requestId, activationToken, authorizationRef, operatorRef }) {
      if (!Number.isSafeInteger(requestId) || requestId <= 0 || !/^inv-[a-f0-9]{48}$/.test(String(activationToken || ""))) return { status: "blocked", code: "INVALID_INPUT" };
      const digest = tokenHash(activationToken);
      const context = await resolveContext({ requestId, tokenHash: digest, authorizationRef }).catch(() => null);
      if (!context || context.requestStatus !== "executed" || context.requestKind !== "reissue_invite" || context.authorizationValid !== true || context.verifiedMailboxMatch !== true || context.tokenHashMatches !== true || context.auditIntegrityValid !== true || !context.canonicalEmail) return { status: "blocked", code: "RECOVERY_CONTEXT_NOT_ELIGIBLE" };
      const expires = Date.parse(context.expiresAt || "");
      if (!Number.isFinite(expires) || expires <= now()) return { status: "blocked", code: "INVITATION_EXPIRED" };
      const key = `founder-recovery-${requestId}-${digest.slice(0, 24)}`;
      const claim = await ledger.claim({ requestId, tokenHash: digest, operatorRef, authorizationRef, idempotencyKey: key }).catch(() => null);
      if (!claim || claim.status !== "claimed") return { status: "not_sent", code: "DELIVERY_ALREADY_CLAIMED" };
      const link = makeActivationUrl("https://admin.howdi.in", activationToken);
      let result;
      try {
        result = await provider.send({ to: context.canonicalEmail, subject: "HOWDI Admin account activation", text: `Use this single-use link to set your Admin password and enroll MFA: ${link}`, html: `<p><a href="${link}">Activate HOWDI Admin</a></p>`, idempotencyKey: key });
      } catch {
        await ledger.finish({ deliveryId: claim.deliveryId, outcome: "uncertain", code: "TRANSPORT_OUTCOME_UNKNOWN" }).catch(() => {});
        return { status: "uncertain", code: "DELIVERY_RECONCILIATION_REQUIRED" };
      }
      if (!result || result.uncertain) { await ledger.finish({ deliveryId: claim.deliveryId, outcome: "uncertain", code: "TRANSPORT_OUTCOME_UNKNOWN" }).catch(() => {}); return { status: "uncertain", code: "DELIVERY_RECONCILIATION_REQUIRED" }; }
      if (!result.accepted) { try { await ledger.finish({ deliveryId: claim.deliveryId, outcome: "rejected", code: result.code || "PROVIDER_REJECTED" }); } catch { return { status: "uncertain", code: "AUDIT_RECONCILIATION_REQUIRED" }; } return { status: "not_sent", code: result.code || "PROVIDER_REJECTED" }; }
      try { await ledger.finish({ deliveryId: claim.deliveryId, outcome: "accepted", code: "PROVIDER_ACCEPTED", receiptRef: result.receiptRef || null }); } catch { return { status: "accepted_audit_pending", code: "AUDIT_RECONCILIATION_REQUIRED" }; }
      return { status: "accepted", code: "PROVIDER_ACCEPTED" };
    },
  });
}

module.exports = { createGmailProvider, createRecoveryDelivery, tokenHash };
