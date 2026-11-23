"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { createCustomerAuthRoutes } = require("../customer-auth-routes.cjs");
const { base64url } = require("../customer-auth-providers.cjs");

async function runTests() {
  const responses = [];
  const sendJSON = (res, statusCode, body) => {
    responses.push({ statusCode, body });
    return true;
  };
  let currentBody = {};
  const getBody = async () => currentBody;
  const createUserSession = async (userId) => ({ token: `mock_session_for_${userId}` });
  const logSecurityEvent = async () => {};

  // Setup RSA keypair for cryptographic testing
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const testJwk = publicKey.export({ format: "jwk" });
  testJwk.kid = "route-test-kid-1";
  testJwk.alg = "RS256";
  testJwk.use = "sig";
  const testJwks = { keys: [testJwk] };

  function signJwt(payloadObj, { kid = "route-test-kid-1", key = privateKey } = {}) {
    const headerB64 = base64url(JSON.stringify({ alg: "RS256", kid, typ: "JWT" }));
    const payloadB64 = base64url(JSON.stringify(payloadObj));
    const signingInput = `${headerB64}.${payloadB64}`;
    const signer = crypto.createSign("RSA-SHA256");
    signer.update(signingInput);
    const sig = signer.sign(key).toString("base64url");
    return `${signingInput}.${sig}`;
  }

  // ------------------------------------------------------------------
  // Test 1: Google Start - unconfigured
  // ------------------------------------------------------------------
  {
    const handler = createCustomerAuthRoutes({
      pool: null,
      sendJSON,
      getBody,
      createUserSession,
      logSecurityEvent,
      config: {},
    });

    const handled = await handler(
      { method: "GET", url: "/api/auth/google/start", headers: { accept: "application/json" } },
      {},
      "/api/auth/google/start"
    );
    assert.equal(handled, true);
    assert.equal(responses.at(-1).statusCode, 503);
    assert.equal(responses.at(-1).body.code, "GOOGLE_OAUTH_UNAVAILABLE");
  }

  // ------------------------------------------------------------------
  // Test 2: Google Start - configured
  // ------------------------------------------------------------------
  let capturedState = null;
  {
    const writtenHeaders = {};
    const mockRes = {
      writeHead: (status, headers) => {
        writtenHeaders.status = status;
        writtenHeaders.headers = headers;
      },
      end: () => {},
    };

    const handler = createCustomerAuthRoutes({
      pool: null,
      sendJSON,
      getBody,
      createUserSession,
      logSecurityEvent,
      config: {
        HOWDI_GOOGLE_OAUTH_CLIENT_ID: "client-id-12345.apps.googleusercontent.com",
        HOWDI_GOOGLE_OAUTH_REDIRECT_URI: "https://beta.howdi.in/api/auth/google/callback",
      },
    });

    const handled = await handler(
      { method: "GET", url: "/api/auth/google/start", headers: {} },
      mockRes,
      "/api/auth/google/start"
    );
    assert.equal(handled, true);
    assert.equal(writtenHeaders.status, 302);
    const loc = new URL(writtenHeaders.headers.Location);
    assert.equal(loc.hostname, "accounts.google.com");
    assert.equal(loc.searchParams.get("client_id"), "client-id-12345.apps.googleusercontent.com");
    assert.equal(loc.searchParams.get("code_challenge_method"), "S256");
    assert.equal(Boolean(loc.searchParams.get("code_challenge")), true);
    assert.equal(Boolean(loc.searchParams.get("nonce")), true);
    capturedState = loc.searchParams.get("state");
    assert.equal(Boolean(capturedState), true);
    assert.match(writtenHeaders.headers["Set-Cookie"], /HttpOnly/);
    assert.match(writtenHeaders.headers["Set-Cookie"], /SameSite=Lax/);
  }

  // ------------------------------------------------------------------
  // Test 3: Google Callback - Invalid State
  // ------------------------------------------------------------------
  {
    const handler = createCustomerAuthRoutes({
      pool: null,
      sendJSON,
      getBody,
      createUserSession,
      logSecurityEvent,
      config: {
        HOWDI_GOOGLE_OAUTH_CLIENT_ID: "client-id-12345.apps.googleusercontent.com",
      },
    });

    const handled = await handler(
      { method: "GET", url: "/api/auth/google/callback?state=invalid-state&code=test-code", headers: {} },
      {},
      "/api/auth/google/callback"
    );
    assert.equal(handled, true);
    assert.equal(responses.at(-1).statusCode, 400);
    assert.equal(responses.at(-1).body.code, "GOOGLE_OAUTH_INVALID");
  }

  // A valid state must also be bound to the same browser that started OAuth.
  {
    const clientId = "client-id-12345.apps.googleusercontent.com";
    let stateToken = null;
    const mockRes = { writeHead: (_status, headers) => { stateToken = new URL(headers.Location).searchParams.get("state"); }, end: () => {} };
    const handler = createCustomerAuthRoutes({
      pool: null, sendJSON, getBody, createUserSession, logSecurityEvent,
      config: { NODE_ENV: "test", HOWDI_GOOGLE_OAUTH_CLIENT_ID: clientId, HOWDI_GOOGLE_OAUTH_CLIENT_SECRET: "secret-abc" },
    });
    await handler({ method: "GET", url: "/api/auth/google/start", headers: {} }, mockRes, "/api/auth/google/start");
    await handler({ method: "GET", url: `/api/auth/google/callback?state=${stateToken}&code=test`, headers: { cookie: "howdi_google_txn=wrong" } }, {}, "/api/auth/google/callback");
    assert.equal(responses.at(-1).statusCode, 400);
    assert.equal(responses.at(-1).body.code, "GOOGLE_OAUTH_INVALID");
  }

  // ------------------------------------------------------------------
  // Test 4: Google Callback - Cryptographically Verified Exchange
  // ------------------------------------------------------------------
  {
    const clientId = "client-id-12345.apps.googleusercontent.com";
    let stateToken = null;
    let expectedNonce = null;
    let transactionCookie = null;

    const mockRes = {
      writeHead: (status, headers) => {
        const loc = new URL(headers.Location);
        stateToken = loc.searchParams.get("state");
        expectedNonce = loc.searchParams.get("nonce");
        transactionCookie = headers["Set-Cookie"].split(";")[0];
      },
      end: () => {},
    };

    let tokenResponsePayload = null;
    const tokenExchangeAdapter = async () => tokenResponsePayload;

    const handler = createCustomerAuthRoutes({
      pool: null,
      sendJSON,
      getBody,
      createUserSession,
      logSecurityEvent,
      config: {
        NODE_ENV: "test",
        HOWDI_GOOGLE_OAUTH_CLIENT_ID: clientId,
        HOWDI_GOOGLE_OAUTH_CLIENT_SECRET: "secret-abc",
      },
      jwks: testJwks,
      tokenExchangeAdapter,
    });

    // 4a: Start to register state and nonce
    await handler({ method: "GET", url: "/api/auth/google/start", headers: {} }, mockRes, "/api/auth/google/start");

    // Create valid signed ID token matching nonce
    const validIdToken = signJwt({
      iss: "https://accounts.google.com",
      aud: clientId,
      sub: "google-uid-7788",
      email: "googleuser@gmail.com",
      name: "Google Customer",
      email_verified: true,
      nonce: expectedNonce,
      exp: Math.floor(Date.now() / 1000) + 3600,
    });

    tokenResponsePayload = {
      access_token: "mock-access-token",
      id_token: validIdToken,
    };

    // Callback with valid signature -> 200
    const handled = await handler(
      {
        method: "GET",
        url: `/api/auth/google/callback?state=${stateToken}&code=valid-auth-code`,
        headers: { accept: "application/json", cookie: transactionCookie },
      },
      {},
      "/api/auth/google/callback"
    );
    assert.equal(handled, true);
    assert.equal(responses.at(-1).statusCode, 200);
    assert.equal(responses.at(-1).body.status, "success");
    assert.equal(responses.at(-1).body.user.email, "googleuser@gmail.com");
    assert.equal(Boolean(responses.at(-1).body.token), true);
  }

  // ------------------------------------------------------------------
  // Test 5: Google Callback - Signature Tampering Rejection
  // ------------------------------------------------------------------
  {
    const clientId = "client-id-12345.apps.googleusercontent.com";
    let stateToken = null;
    let expectedNonce = null;
    let transactionCookie = null;

    const mockRes = {
      writeHead: (status, headers) => {
        const loc = new URL(headers.Location);
        stateToken = loc.searchParams.get("state");
        expectedNonce = loc.searchParams.get("nonce");
        transactionCookie = headers["Set-Cookie"].split(";")[0];
      },
      end: () => {},
    };

    const handler = createCustomerAuthRoutes({
      pool: null,
      sendJSON,
      getBody,
      createUserSession,
      logSecurityEvent,
      config: {
        NODE_ENV: "test",
        HOWDI_GOOGLE_OAUTH_CLIENT_ID: clientId,
        HOWDI_GOOGLE_OAUTH_CLIENT_SECRET: "secret-abc",
      },
      jwks: testJwks,
      tokenExchangeAdapter: async () => {
        const validIdToken = signJwt({
          iss: "https://accounts.google.com",
          aud: clientId,
          sub: "google-uid-7788",
          email: "googleuser@gmail.com",
          name: "Google Customer",
          email_verified: true,
          nonce: expectedNonce,
          exp: Math.floor(Date.now() / 1000) + 3600,
        });
        // Tamper signature
        return {
          access_token: "mock-access-token",
          id_token: validIdToken.slice(0, -6) + "BADSIG",
        };
      },
    });

    await handler({ method: "GET", url: "/api/auth/google/start", headers: {} }, mockRes, "/api/auth/google/start");

    const handled = await handler(
      {
        method: "GET",
        url: `/api/auth/google/callback?state=${stateToken}&code=valid-auth-code`,
        headers: { accept: "application/json", cookie: transactionCookie },
      },
      {},
      "/api/auth/google/callback"
    );
    assert.equal(handled, true);
    assert.equal(responses.at(-1).statusCode, 401);
    assert.equal(responses.at(-1).body.code, "GOOGLE_TOKEN_INVALID");
  }

  // ------------------------------------------------------------------
  // Test 6: Email Verify Request - Invalid Email
  // ------------------------------------------------------------------
  {
    const handler = createCustomerAuthRoutes({
      pool: null,
      sendJSON,
      getBody,
      createUserSession,
      logSecurityEvent,
      config: { NODE_ENV: "test" },
    });

    currentBody = { email: "not-an-email" };
    const handled = await handler(
      { method: "POST", url: "/api/auth/email/verify-request" },
      {},
      "/api/auth/email/verify-request"
    );
    assert.equal(handled, true);
    assert.equal(responses.at(-1).statusCode, 400);
    assert.equal(responses.at(-1).body.code, "INVALID_EMAIL");
  }

  // ------------------------------------------------------------------
  // Test 7: Email Verify Request - Valid Email & Rate Limiting
  // ------------------------------------------------------------------
  let testCode = null;
  {
    const handler = createCustomerAuthRoutes({
      pool: null,
      sendJSON,
      getBody,
      createUserSession,
      logSecurityEvent,
      config: { NODE_ENV: "test" },
    });

    currentBody = { email: "beta.tester@gmail.com" };
    const handled1 = await handler(
      { method: "POST", url: "/api/auth/email/verify-request" },
      {},
      "/api/auth/email/verify-request"
    );
    assert.equal(handled1, true);
    assert.equal(responses.at(-1).statusCode, 200);
    assert.equal(responses.at(-1).body.status, "success");
    testCode = responses.at(-1).body.dev_code;
    assert.equal(testCode.length, 4);

    // Immediate second request -> 429
    const handled2 = await handler(
      { method: "POST", url: "/api/auth/email/verify-request" },
      {},
      "/api/auth/email/verify-request"
    );
    assert.equal(handled2, true);
    assert.equal(responses.at(-1).statusCode, 429);
    assert.equal(responses.at(-1).body.code, "RATE_LIMITED");
  }

  // ------------------------------------------------------------------
  // Test 8: Email Verify - Invalid Code & Attempts
  // ------------------------------------------------------------------
  {
    const handler = createCustomerAuthRoutes({
      pool: null,
      sendJSON,
      getBody,
      createUserSession,
      logSecurityEvent,
      config: { NODE_ENV: "test" },
    });

    currentBody = { email: "beta.tester@gmail.com", code: "0000" };
    const handled = await handler(
      { method: "POST", url: "/api/auth/email/verify" },
      {},
      "/api/auth/email/verify"
    );
    assert.equal(handled, true);
    assert.equal(responses.at(-1).statusCode, 400);
    assert.equal(responses.at(-1).body.code, "INVALID_CODE");
    assert.equal(responses.at(-1).body.remaining_attempts, 4);
  }

  // ------------------------------------------------------------------
  // Test 9: Email Verify - Success & Replay Prevention
  // ------------------------------------------------------------------
  {
    const handler = createCustomerAuthRoutes({
      pool: null,
      sendJSON,
      getBody,
      createUserSession,
      logSecurityEvent,
      config: { NODE_ENV: "test" },
    });

    currentBody = { email: "beta.tester@gmail.com", code: testCode, name: "Beta Tester" };
    const handled = await handler(
      { method: "POST", url: "/api/auth/email/verify" },
      {},
      "/api/auth/email/verify"
    );
    assert.equal(handled, true);
    assert.equal(responses.at(-1).statusCode, 200);
    assert.equal(responses.at(-1).body.status, "success");
    assert.equal(responses.at(-1).body.user.email, "beta.tester@gmail.com");
    assert.equal(Boolean(responses.at(-1).body.token), true);

    // Replay check: consumed code cannot be used again
    const handledReplay = await handler(
      { method: "POST", url: "/api/auth/email/verify" },
      {},
      "/api/auth/email/verify"
    );
    assert.equal(handledReplay, true);
    assert.equal(responses.at(-1).statusCode, 400);
  }

  // ------------------------------------------------------------------
  // Test 10: Production mode requires durable DB storage (fails closed)
  // ------------------------------------------------------------------
  {
    const fakePool = { query: async () => ({ rows: [{ tbl: null }] }) };
    const handler = createCustomerAuthRoutes({
      pool: fakePool,
      sendJSON,
      getBody,
      createUserSession,
      logSecurityEvent,
      config: { NODE_ENV: "production" },
    });

    currentBody = { email: "live.user@gmail.com" };
    const handled = await handler(
      { method: "POST", url: "/api/auth/email/verify-request" },
      {},
      "/api/auth/email/verify-request"
    );
    assert.equal(handled, true);
    assert.equal(responses.at(-1).statusCode, 503);
    assert.equal(responses.at(-1).body.code, "STORAGE_UNAVAILABLE");
  }

  // ------------------------------------------------------------------
  // Test 11: Production SMTP fails closed if unconfigured or mock requested
  // ------------------------------------------------------------------
  {
    const { createCustomerSmtpSender } = require("../customer-smtp-transport.cjs");
    const prodSender = createCustomerSmtpSender({ pass: "" });
    const oldEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      const res1 = await prodSender({ to: "live@howdi.in", code: "1234", token: "tok" });
      assert.equal(res1.accepted, false);
      assert.equal(res1.error, "SMTP_UNCONFIGURED_IN_PRODUCTION");

      const devSender = createCustomerSmtpSender({ pass: "realpass" });
      const res2 = await devSender({ to: "live@howdi.in", code: "1234", token: "tok", dev: true });
      assert.equal(res2.accepted, false);
      assert.equal(res2.error, "MOCK_DELIVERY_FORBIDDEN_IN_PRODUCTION");
    } finally {
      process.env.NODE_ENV = oldEnv;
    }
  }

  // ------------------------------------------------------------------
  // Test 12: Development mode never claims unconfigured email delivery
  // ------------------------------------------------------------------
  {
    const handler = createCustomerAuthRoutes({
      pool: null, sendJSON, getBody, createUserSession, logSecurityEvent,
      config: { NODE_ENV: "development", HOWDI_SMTP_PASS: "" },
    });
    currentBody = { email: `dev.${Date.now()}@example.test` };
    await handler({ method: "POST", url: "/api/auth/email/verify-request", headers: {} }, {}, "/api/auth/email/verify-request");
    assert.equal(responses.at(-1).statusCode, 500);
    assert.equal(responses.at(-1).body.code, "EMAIL_DELIVERY_FAILED");
    assert.equal(Object.hasOwn(responses.at(-1).body, "dev_code"), false);
  }

  console.log("customer-auth-routes: ALL 12 HARDENED ROUTE TESTS PASS (12/12)");
}

runTests().catch((e) => {
  console.error("Test error:", e);
  process.exit(1);
});
