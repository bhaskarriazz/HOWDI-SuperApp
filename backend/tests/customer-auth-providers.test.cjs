"use strict";
const assert = require("node:assert/strict");
const a = require("../customer-auth-providers.cjs");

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

// 6. Google ID Token parsing & validation
const fakeHeader = a.base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
const validPayload = a.base64url(
  JSON.stringify({
    iss: "https://accounts.google.com",
    aud: "test-client-id",
    sub: "google-sub-12345",
    email: "customer@gmail.com",
    email_verified: true,
    name: "Customer Beta",
    exp: Math.floor(Date.now() / 1000) + 3600,
  })
);
const fakeJwt = `${fakeHeader}.${validPayload}.fakesig`;
const verified = a.verifyGoogleIdToken(fakeJwt, "test-client-id");
assert.equal(verified.ok, true);
assert.equal(verified.user.email, "customer@gmail.com");
assert.equal(verified.user.name, "Customer Beta");

// ID Token failure cases
const expiredPayload = a.base64url(
  JSON.stringify({
    iss: "https://accounts.google.com",
    aud: "test-client-id",
    email: "customer@gmail.com",
    email_verified: true,
    exp: Math.floor(Date.now() / 1000) - 10,
  })
);
assert.equal(a.verifyGoogleIdToken(`${fakeHeader}.${expiredPayload}.sig`, "test-client-id").ok, false);

const audMismatch = a.base64url(
  JSON.stringify({
    iss: "https://accounts.google.com",
    aud: "wrong-client",
    email: "customer@gmail.com",
    email_verified: true,
    exp: Math.floor(Date.now() / 1000) + 3600,
  })
);
assert.equal(a.verifyGoogleIdToken(`${fakeHeader}.${audMismatch}.sig`, "test-client-id").ok, false);

console.log("customer-auth-providers: ALL EXTENDED PRIMITIVE TESTS PASS (14/14)");
