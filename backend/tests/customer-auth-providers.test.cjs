"use strict";
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const a = require("../customer-auth-providers.cjs");

async function main() {
  // 1. PKCE
  const p = a.createPkce();
  assert.equal(p.verifier.length > 20, true);
  assert.notEqual(p.verifier, p.challenge);

  // 2. Email token primitives
  const t = a.issueEmailToken(1000);
  assert.equal(t.code.length, 4);
  assert.equal(/^\d{4}$/.test(t.code), true);
  const row = { tokenHash: t.hash, codeHash: t.codeHash, expiresAt: t.expiresAt, usedAt: null };
  assert.equal(a.verifyEmailToken(row, t.token, 1000), true);
  assert.equal(a.verifyEmailToken(row, t.code, 1000), true);
  assert.equal(a.verifyEmailToken({ ...row, usedAt: new Date(1001).toISOString() }, t.token, 1000), false);
  assert.equal(a.verifyEmailToken(row, t.token, Date.parse(t.expiresAt) + 1), false);
  assert.equal(a.verifyEmailToken(row, "wrong-code", 1000), false);

  // 3. Google Config
  const c = a.googleConfig({});
  assert.equal(c.clientId, "");
  assert.equal(c.clientSecretTarget, "HOWDI-BETA-GOOGLE-OAUTH-CLIENT-SECRET");
  assert.equal(c.redirectUri, "https://beta.howdi.in/api/auth/google/callback");

  // 4. Email validation & domain checks
  assert.equal(a.isValidEmail("user@gmail.com"), true);
  assert.equal(a.isValidEmail("user@outlook.com"), true);
  assert.equal(a.isValidEmail("user@yahoo.com"), true);
  assert.equal(a.isValidEmail("user@zoho.com"), true);
  assert.equal(a.isValidEmail("user@titan.email"), true);
  assert.equal(a.isValidEmail("user@customcompany.in"), true);
  assert.equal(a.isValidEmail("bad-email"), false);
  assert.equal(a.isValidEmail("@missing-local.com"), false);
  assert.equal(a.isValidEmail("missing-domain@"), false);
  assert.equal(a.isAllowedEmailDomain("user@gmail.com"), true);

  // 5. In-memory Token Store
  const store = new a.CustomerEmailTokenStore();
  const r1 = store.requestVerification("customer@example.test", 10000);
  assert.equal(r1.rateLimited, false);
  assert.equal(r1.code.length, 4);
  assert.equal(typeof r1.token, "string");

  // Cooldown within 60s
  const r2 = store.requestVerification("customer@example.test", 20000);
  assert.equal(r2.rateLimited, true);
  assert.equal(r2.retryAfterSeconds, 50);

  // Wrong code attempt counting
  const vWrong = store.verifyCode("customer@example.test", "0000", 25000);
  assert.equal(vWrong.ok, false);
  assert.equal(vWrong.error, "INVALID_CODE");
  assert.equal(vWrong.remainingAttempts, 4);

  // Correct code verification
  const vOk = store.verifyCode("customer@example.test", r1.code, 26000);
  assert.equal(vOk.ok, true);

  // Replay prevention: consumed code cannot be used again
  const vReplay = store.verifyCode("customer@example.test", r1.code, 27000);
  assert.equal(vReplay.ok, false);

  // 6. Cryptographic RS256 Google ID Token verification
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const testJwk = publicKey.export({ format: "jwk" });
  testJwk.kid = "test-google-kid-1";
  testJwk.alg = "RS256";
  testJwk.use = "sig";
  const testJwks = { keys: [testJwk] };

  function createSignedJwt(payloadObj, { kid = "test-google-kid-1", key = privateKey, alg = "RS256" } = {}) {
    const headerB64 = a.base64url(JSON.stringify({ alg, kid, typ: "JWT" }));
    const payloadB64 = a.base64url(JSON.stringify(payloadObj));
    const signingInput = `${headerB64}.${payloadB64}`;
    const signer = crypto.createSign("RSA-SHA256");
    signer.update(signingInput);
    const sig = signer.sign(key).toString("base64url");
    return `${signingInput}.${sig}`;
  }

  const validPayload = {
    iss: "https://accounts.google.com",
    aud: "test-client-id",
    sub: "google-sub-12345",
    email: "customer@gmail.com",
    email_verified: true,
    name: "Customer Beta",
    nonce: "secure-nonce-123",
    exp: Math.floor(Date.now() / 1000) + 3600,
  };

  // Valid signature and claims -> PASS
  const validJwt = createSignedJwt(validPayload);
  const verified = await a.verifyGoogleIdToken(validJwt, "test-client-id", {
    jwks: testJwks,
    expectedNonce: "secure-nonce-123",
  });
  assert.equal(verified.ok, true);
  assert.equal(verified.user.email, "customer@gmail.com");
  assert.equal(verified.user.name, "Customer Beta");

  // Signature tampering -> FAIL
  const tamperedJwt = validJwt.slice(0, -6) + "XXXXXX";
  const vTampered = await a.verifyGoogleIdToken(tamperedJwt, "test-client-id", { jwks: testJwks });
  assert.equal(vTampered.ok, false);
  assert.equal(vTampered.error, "INVALID_SIGNATURE");

  // Nonce mismatch -> FAIL
  const vNonce = await a.verifyGoogleIdToken(validJwt, "test-client-id", {
    jwks: testJwks,
    expectedNonce: "different-nonce",
  });
  assert.equal(vNonce.ok, false);
  assert.equal(vNonce.error, "NONCE_MISMATCH");

  // Unknown key ID (kid) -> FAIL
  const unknownKidJwt = createSignedJwt(validPayload, { kid: "non-existent-kid" });
  const vUnknownKid = await a.verifyGoogleIdToken(unknownKidJwt, "test-client-id", { jwks: testJwks });
  assert.equal(vUnknownKid.ok, false);
  assert.equal(vUnknownKid.error, "KEY_NOT_FOUND");

  // Expired token -> FAIL
  const expiredJwt = createSignedJwt({ ...validPayload, exp: Math.floor(Date.now() / 1000) - 10 });
  const vExpired = await a.verifyGoogleIdToken(expiredJwt, "test-client-id", { jwks: testJwks });
  assert.equal(vExpired.ok, false);
  assert.equal(vExpired.error, "TOKEN_EXPIRED");

  // Audience mismatch -> FAIL
  const audMismatchJwt = createSignedJwt({ ...validPayload, aud: "other-client-id" });
  const vAudMismatch = await a.verifyGoogleIdToken(audMismatchJwt, "test-client-id", { jwks: testJwks });
  assert.equal(vAudMismatch.ok, false);
  assert.equal(vAudMismatch.error, "AUDIENCE_MISMATCH");

  // Issuer mismatch -> FAIL
  const issMismatchJwt = createSignedJwt({ ...validPayload, iss: "https://evil.com" });
  const vIssMismatch = await a.verifyGoogleIdToken(issMismatchJwt, "test-client-id", { jwks: testJwks });
  assert.equal(vIssMismatch.ok, false);
  assert.equal(vIssMismatch.error, "INVALID_ISSUER");

  // Email not verified -> FAIL
  const unverifiedEmailJwt = createSignedJwt({ ...validPayload, email_verified: false });
  const vUnverifiedEmail = await a.verifyGoogleIdToken(unverifiedEmailJwt, "test-client-id", { jwks: testJwks });
  assert.equal(vUnverifiedEmail.ok, false);
  assert.equal(vUnverifiedEmail.error, "EMAIL_NOT_VERIFIED");

  // Invalid email claim -> FAIL
  const badEmailJwt = createSignedJwt({ ...validPayload, email: "invalid-email-format" });
  const vBadEmail = await a.verifyGoogleIdToken(badEmailJwt, "test-client-id", { jwks: testJwks });
  assert.equal(vBadEmail.ok, false);
  assert.equal(vBadEmail.error, "INVALID_EMAIL_CLAIM");

  // 7. Live Google JWKS Endpoint Fetch Test
  const liveGoogleJwks = await a.fetchGoogleJwks();
  assert.equal(Boolean(liveGoogleJwks && Array.isArray(liveGoogleJwks.keys)), true);
  assert.equal(liveGoogleJwks.keys.length > 0, true);
  assert.equal(liveGoogleJwks.keys.every((k) => k.kty === "RSA" && k.alg === "RS256"), true);

  console.log("customer-auth-providers: ALL CRYPTOGRAPHIC & EXTENDED PRIMITIVE TESTS PASS (19/19)");
}

main().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
