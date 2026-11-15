"use strict";

// Trusted, read-only context resolver for the invitation delivery boundary.
// The caller must provide an owner-authorized query function and an independent
// identity/approval verifier. No request-body identity or mailbox is trusted.

const crypto = require("node:crypto");

function hashToken(token) {
  return crypto.createHash("sha256").update(String(token), "utf8").digest("hex");
}

function createTrustedRecoveryResolver({ query, verifyAuthorization, now = () => new Date() }) {
  if (typeof query !== "function") throw new TypeError("owner-authorized query required");
  if (typeof verifyAuthorization !== "function") throw new TypeError("independent authorization verifier required");

  return async function resolveContext({ requestId, tokenHash, authorizationRef }) {
    if (!Number.isSafeInteger(requestId) || requestId <= 0 || !/^[a-f0-9]{64}$/.test(String(tokenHash || ""))) return null;
    const row = await query({ requestId, tokenHash });
    if (!row) return null;
    const nowMs = now().getTime();
    const expiryMs = Date.parse(row.inviteExpiresAt || "");
    const authorizationValid = await verifyAuthorization({ authorizationRef, requestId, staffId: row.staffId });
    return {
      requestId,
      requestKind: row.requestKind,
      requestStatus: row.requestStatus,
      staffRole: row.staffRole,
      staffStatus: row.staffStatus,
      tokenHashMatches: row.tokenHashMatches === true,
      independentIdentityVerified: row.independentIdentityVerified === true,
      verifiedMailboxMatch: row.verifiedMailboxMatch === true,
      authorizationValid: authorizationValid === true,
      auditIntegrityValid: row.auditIntegrityValid === true,
      canonicalEmail: row.canonicalEmail,
      expiresAt: row.inviteExpiresAt,
      // Do not expose identifiers beyond the adapter's internal request key.
      eligibleNow: Number.isFinite(expiryMs) && expiryMs > nowMs,
    };
  };
}

module.exports = { createTrustedRecoveryResolver, hashToken };
