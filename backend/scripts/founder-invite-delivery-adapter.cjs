"use strict";

// Isolated delivery boundary for ADM-SEC-002. This module does not issue an
// invitation, change recovery-request state, or connect to a provider itself.
// Production use requires a trusted resolver and durable ledger implementing
// the contracts below; request/HTTP data must never be passed as authority.
const crypto = require("node:crypto");

const MAX_INVITE_TTL_MS = 24 * 60 * 60 * 1000;
const TOKEN_RE = /^inv-[a-f0-9]{48}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SAFE_CODE_RE = /^[A-Z0-9_]{1,40}$/;

function safeCode(value, fallback = "PROVIDER_ERROR") {
  const candidate = String(value || "").toUpperCase();
  return SAFE_CODE_RE.test(candidate) ? candidate : fallback;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>\"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;",
  })[c]);
}

function makeActivationUrl(origin, token) {
  if (!TOKEN_RE.test(token || "")) throw new Error("INVALID_ACTIVATION_TOKEN");
  const base = new URL(origin);
  if (base.origin !== "https://admin.howdi.in" || base.pathname !== "/" || base.username || base.password || base.search || base.hash) {
    throw new Error("INVALID_ACTIVATION_ORIGIN");
  }
  // Existing Admin hash router reads /activate?token=... . Keeping the token
  // in the fragment prevents it being sent in HTTP requests or Referer headers.
  base.hash = `/activate?token=${encodeURIComponent(token)}`;
  return base.toString();
}

function createFounderInviteDeliveryAdapter({ resolveContext, ledger, provider, activationOrigin, now = () => Date.now() }) {
  if (typeof resolveContext !== "function") throw new TypeError("resolveContext dependency required");
  if (!ledger || typeof ledger.begin !== "function" || typeof ledger.finish !== "function") {
    throw new TypeError("durable audited delivery ledger required");
  }
  if (!provider || typeof provider.send !== "function") throw new TypeError("approved mail provider adapter required");
  // Validate once. The calling code cannot choose an arbitrary recipient or URL.
  makeActivationUrl(activationOrigin, "inv-" + "0".repeat(48));

  return Object.freeze({
    async deliver({ requestId, activationToken, authorizationRef, operatorRef }) {
      if (!Number.isSafeInteger(requestId) || requestId <= 0 || !TOKEN_RE.test(activationToken || "") ||
          !authorizationRef || !operatorRef) return { status: "blocked", code: "INVALID_INPUT" };

      const tokenHash = crypto.createHash("sha256").update(activationToken, "utf8").digest("hex");
      let context;
      try {
        // Must be a trusted database-backed resolver, not caller-provided facts.
        context = await resolveContext({ requestId, tokenHash, authorizationRef });
      } catch {
        return { status: "blocked", code: "RECOVERY_CONTEXT_UNAVAILABLE" };
      }
      const expiresAtMs = context && Date.parse(context.expiresAt);
      const remaining = expiresAtMs - now();
      if (!context || context.requestId !== requestId || context.requestKind !== "reissue_invite" ||
          context.requestStatus !== "executed" || context.staffRole !== "founder" ||
          context.staffStatus !== "invited" || context.tokenHashMatches !== true ||
          context.independentIdentityVerified !== true || context.verifiedMailboxMatch !== true ||
          context.authorizationValid !== true || context.auditIntegrityValid !== true ||
          !EMAIL_RE.test(String(context.canonicalEmail || "")) ||
          !Number.isFinite(expiresAtMs) || remaining <= 0 || remaining > MAX_INVITE_TTL_MS) {
        return { status: "blocked", code: "RECOVERY_CONTEXT_NOT_ELIGIBLE" };
      }

      const link = makeActivationUrl(activationOrigin, activationToken);
      const idempotencyKey = `founder-recovery-${requestId}-${tokenHash.slice(0, 24)}`;
      let claim;
      try {
        // begin must atomically append a tamper-evident audit event and claim the
        // request in durable storage before any email can be sent. `sending`,
        // `accepted`, and `uncertain` claims are never automatically resent.
        claim = await ledger.begin({
          requestId, tokenHash, expiresAt: new Date(expiresAtMs).toISOString(),
          authorizationRef, operatorRef, idempotencyKey,
        });
      } catch {
        return { status: "blocked", code: "DELIVERY_LEDGER_UNAVAILABLE" };
      }
      if (!claim || claim.status !== "claimed" || !claim.deliveryId) {
        return { status: "not_sent", code: safeCode(claim && claim.code, "DELIVERY_ALREADY_CLAIMED") };
      }

      let result;
      try {
        result = await provider.send({
          to: context.canonicalEmail,
          subject: "HOWDI Admin account activation",
          text: `Use this single-use link to set your Admin password and enroll MFA: ${link}\n\nThis link expires within 24 hours. If you did not request this, do not use it and contact the authorized HOWDI operator.`,
          html: `<p>Use this single-use link to set your Admin password and enroll MFA:</p><p><a href="${escapeHtml(link)}">Activate HOWDI Admin</a></p><p>This link expires within 24 hours. If you did not request this, do not use it and contact the authorized HOWDI operator.</p>`,
          idempotencyKey,
        });
      } catch {
        // A thrown transport error is ambiguous: the provider might have
        // accepted the message before the connection failed. Never retry it
        // automatically and never surface provider diagnostics containing URL.
        await ledger.finish({ deliveryId: claim.deliveryId, outcome: "uncertain", code: "TRANSPORT_OUTCOME_UNKNOWN" }).catch(() => {});
        return { status: "uncertain", code: "DELIVERY_RECONCILIATION_REQUIRED" };
      }

      if (!result || result.accepted !== true) {
        const code = safeCode(result && result.code, "PROVIDER_REJECTED");
        try {
          await ledger.finish({ deliveryId: claim.deliveryId, outcome: "rejected", code });
        } catch {
          return { status: "uncertain", code: "DELIVERY_RECONCILIATION_REQUIRED" };
        }
        return { status: "not_sent", code };
      }

      // Never return provider response bodies, destination, message content,
      // token, or activation URL. A reference is optional and must be opaque.
      try {
        await ledger.finish({ deliveryId: claim.deliveryId, outcome: "accepted", code: "PROVIDER_ACCEPTED" });
      } catch {
        // Do not retry: provider acceptance already happened. The pre-send
        // durable claim prevents replay while an operator reconciles the audit.
        return { status: "accepted_audit_pending", code: "AUDIT_RECONCILIATION_REQUIRED" };
      }
      return { status: "accepted", code: "PROVIDER_ACCEPTED" };
    },
  });
}

module.exports = { createFounderInviteDeliveryAdapter, makeActivationUrl, MAX_INVITE_TTL_MS };
