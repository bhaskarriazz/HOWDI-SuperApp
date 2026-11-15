"use strict";
const crypto = require("node:crypto");

function base64url(buf) {
  return Buffer.from(buf)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function createPkce() {
  const verifier = base64url(crypto.randomBytes(32));
  const challenge = base64url(crypto.createHash("sha256").update(verifier).digest());
  return { verifier, challenge };
}

function createGoogleState() {
  return base64url(crypto.randomBytes(32));
}

function createGoogleNonce() {
  return base64url(crypto.randomBytes(32));
}

function hashEmailToken(token) {
  return crypto.createHash("sha256").update(String(token || ""), "utf8").digest("hex");
}

function generateNumericCode(length = 4) {
  if (crypto.randomInt) {
    const min = Math.pow(10, length - 1);
    const max = Math.pow(10, length);
    return String(crypto.randomInt(min, max));
  }
  let out = "";
  for (let i = 0; i < length; i++) {
    out += String(Math.floor(Math.random() * 10));
  }
  return out.padStart(length, "0");
}

function issueEmailToken(now = Date.now()) {
  const token = base64url(crypto.randomBytes(32));
  const code = generateNumericCode(4);
  const hash = hashEmailToken(token);
  const codeHash = hashEmailToken(code);
  const expiresAt = new Date(now + 15 * 60 * 1000).toISOString();
  return {
    token,
    hash,
    code,
    codeHash,
    expiresAt,
  };
}

function timingSafeMatch(hashA, hashB) {
  if (typeof hashA !== "string" || typeof hashB !== "string") return false;
  const bufA = Buffer.from(hashA, "hex");
  const bufB = Buffer.from(hashB, "hex");
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyEmailToken(row, tokenOrCode, now = Date.now()) {
  if (!row || row.usedAt != null) return false;
  if (Date.parse(row.expiresAt) <= now) return false;
  if (Number(row.attemptCount || 0) >= 5) return false;

  const candidateHash = hashEmailToken(tokenOrCode);
  if (row.tokenHash && timingSafeMatch(row.tokenHash, candidateHash)) return true;
  if (row.codeHash && timingSafeMatch(row.codeHash, candidateHash)) return true;
  return false;
}

const EMAIL_RE = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

function isValidEmail(address) {
  const s = String(address || "").trim().toLowerCase();
  if (!s || s.length > 254) return false;
  return EMAIL_RE.test(s);
}

function isAllowedEmailDomain(address) {
  if (!isValidEmail(address)) return false;
  const parts = address.trim().toLowerCase().split("@");
  if (parts.length !== 2) return false;
  const domain = parts[1];
  if (!domain || !domain.includes(".")) return false;
  // Disallow disposable / malicious domain patterns if needed, but allow all legitimate mail providers:
  // Gmail, Outlook, Hotmail, Live, Yahoo, Zoho, Titan, iCloud, Proton, business domains.
  return true;
}

function parseJwt(token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    return { header, payload, signature: parts[2] };
  } catch {
    return null;
  }
}

function verifyGoogleIdToken(idToken, expectedClientId, nowSec = Math.floor(Date.now() / 1000)) {
  const parsed = parseJwt(idToken);
  if (!parsed || !parsed.payload) {
    return { ok: false, error: "INVALID_JWT_FORMAT" };
  }
  const p = parsed.payload;
  const validIssuers = ["https://accounts.google.com", "accounts.google.com"];
  if (!validIssuers.includes(p.iss)) {
    return { ok: false, error: "INVALID_ISSUER" };
  }
  if (expectedClientId && p.aud !== expectedClientId) {
    return { ok: false, error: "AUDIENCE_MISMATCH" };
  }
  if (Number(p.exp) <= nowSec) {
    return { ok: false, error: "TOKEN_EXPIRED" };
  }
  if (p.email_verified !== true && p.email_verified !== "true") {
    return { ok: false, error: "EMAIL_NOT_VERIFIED" };
  }
  if (!isValidEmail(p.email)) {
    return { ok: false, error: "INVALID_EMAIL_CLAIM" };
  }
  return {
    ok: true,
    user: {
      sub: String(p.sub),
      email: String(p.email).toLowerCase(),
      name: String(p.name || p.email.split("@")[0]).trim(),
      picture: String(p.picture || ""),
    },
  };
}

class CustomerEmailTokenStore {
  constructor() {
    this._tokens = new Map(); // tokenHash -> record
    this._byEmail = new Map(); // email -> [tokenHash]
    this._seq = 1;
  }

  _cleanup(now = Date.now()) {
    for (const [hash, rec] of this._tokens.entries()) {
      if (Date.parse(rec.expiresAt) + 3600 * 1000 < now || (rec.usedAt && Date.parse(rec.usedAt) + 3600 * 1000 < now)) {
        this._tokens.delete(hash);
      }
    }
  }

  requestVerification(rawEmail, now = Date.now()) {
    this._cleanup(now);
    const email = String(rawEmail || "").trim().toLowerCase();
    const existingHashes = this._byEmail.get(email) || [];
    const active = existingHashes
      .map((h) => this._tokens.get(h))
      .filter((r) => r && r.usedAt == null && Date.parse(r.expiresAt) > now);

    if (active.length > 0) {
      const latest = active[active.length - 1];
      const elapsed = Math.floor((now - latest.lastSentAt) / 1000);
      if (elapsed < 60) {
        return {
          rateLimited: true,
          retryAfterSeconds: 60 - elapsed,
          token: latest.token,
          code: latest.code,
          expiresAt: latest.expiresAt,
        };
      }
    }

    const issued = issueEmailToken(now);
    const record = {
      id: this._seq++,
      email,
      token: issued.token,
      code: issued.code,
      tokenHash: issued.hash,
      codeHash: issued.codeHash,
      expiresAt: issued.expiresAt,
      usedAt: null,
      attemptCount: 0,
      lastSentAt: now,
      createdAt: new Date(now).toISOString(),
    };

    this._tokens.set(issued.hash, record);
    this._tokens.set(issued.codeHash, record);
    if (!this._byEmail.has(email)) this._byEmail.set(email, []);
    this._byEmail.get(email).push(issued.hash);

    return {
      rateLimited: false,
      record,
      token: issued.token,
      code: issued.code,
      expiresAt: issued.expiresAt,
      resendAfterSeconds: 60,
    };
  }

  verifyCode(rawEmail, tokenOrCode, now = Date.now()) {
    this._cleanup(now);
    const email = String(rawEmail || "").trim().toLowerCase();
    const cleanInput = String(tokenOrCode || "").trim();
    const hashes = this._byEmail.get(email) || [];
    const active = hashes
      .map((h) => this._tokens.get(h))
      .filter((r) => r && r.usedAt == null && Date.parse(r.expiresAt) > now);

    if (active.length === 0) {
      return { ok: false, error: "EXPIRED_OR_NOT_FOUND", message: "Verification code expired or not found. Please request a new code." };
    }

    const target = active[active.length - 1];
    if (target.attemptCount >= 5) {
      return { ok: false, error: "TOO_MANY_ATTEMPTS", message: "Too many failed attempts. Please request a new code." };
    }

    const inputHash = hashEmailToken(cleanInput);
    const isCodeMatch = timingSafeMatch(target.codeHash, inputHash);
    const isTokenMatch = timingSafeMatch(target.tokenHash, inputHash);

    if (!isCodeMatch && !isTokenMatch) {
      target.attemptCount += 1;
      const remaining = Math.max(0, 5 - target.attemptCount);
      return {
        ok: false,
        error: "INVALID_CODE",
        remainingAttempts: remaining,
        message: remaining > 0 ? `Incorrect verification code. ${remaining} attempt(s) remaining.` : "Incorrect verification code. Maximum attempts reached.",
      };
    }

    target.usedAt = new Date(now).toISOString();
    return { ok: true, record: target };
  }
}

function googleConfig(env = process.env) {
  return {
    clientId: env.HOWDI_GOOGLE_OAUTH_CLIENT_ID || "",
    clientSecret: env.HOWDI_GOOGLE_OAUTH_CLIENT_SECRET || "",
    clientSecretTarget: env.HOWDI_GOOGLE_OAUTH_CLIENT_SECRET_TARGET || "HOWDI-BETA-GOOGLE-OAUTH-CLIENT-SECRET",
    redirectUri: env.HOWDI_GOOGLE_OAUTH_REDIRECT_URI || "https://beta.howdi.in/api/auth/google/callback",
  };
}

module.exports = {
  base64url,
  createPkce,
  createGoogleState,
  createGoogleNonce,
  issueEmailToken,
  verifyEmailToken,
  hashEmailToken,
  isValidEmail,
  isAllowedEmailDomain,
  parseJwt,
  verifyGoogleIdToken,
  CustomerEmailTokenStore,
  googleConfig,
  generateNumericCode,
  timingSafeMatch,
};
