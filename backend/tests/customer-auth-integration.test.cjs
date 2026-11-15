"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { Pool } = require("pg");
const { execSync } = require("node:child_process");
const { createCustomerAuthRoutes } = require("../customer-auth-routes.cjs");
const { base64url } = require("../customer-auth-providers.cjs");

// Read secrets from Windows Credential Manager if available
function readSecret(target) {
  try {
    const ps = `
      $type = @"
      using System;
      using System.Runtime.InteropServices;
      public class CredReader {
          [DllImport("advapi32.dll", EntryPoint = "CredReadW", CharSet = CharSet.Unicode, SetLastError = true)]
          public static extern bool CredRead(string target, int type, int reservedFlag, out IntPtr credentialPtr);
          [DllImport("advapi32.dll", SetLastError = true)]
          public static extern void CredFree(IntPtr credential);
          [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
          public struct CREDENTIAL {
              public int Flags;
              public int Type;
              public string TargetName;
              public string Comment;
              public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
              public int CredentialBlobSize;
              public IntPtr CredentialBlob;
              public int Persist;
              public int AttributeCount;
              public IntPtr Attributes;
              public string TargetAlias;
              public string UserName;
          }
          public static string Read(string target) {
              IntPtr ptr;
              if (!CredRead(target, 1, 0, out ptr)) return null;
              try {
                  CREDENTIAL c = (CREDENTIAL)Marshal.PtrToStructure(ptr, typeof(CREDENTIAL));
                  if (c.CredentialBlobSize == 0 || c.CredentialBlob == IntPtr.Zero) return "";
                  byte[] blob = new byte[c.CredentialBlobSize];
                  Marshal.Copy(c.CredentialBlob, blob, 0, c.CredentialBlobSize);
                  if (blob.Length >= 2 && blob[1] == 0 && blob[0] != 0) {
                      return System.Text.Encoding.Unicode.GetString(blob);
                  }
                  return System.Text.Encoding.UTF8.GetString(blob);
              } finally {
                  CredFree(ptr);
              }
          }
      }
"@
      Add-Type -TypeDefinition $type -Language CSharp
      [CredReader]::Read('${target}')
    `;
    return execSync("powershell -NoProfile -NonInteractive -Command -", { input: ps, encoding: "utf8" }).trim();
  } catch {
    return "";
  }
}

async function runIntegrationTests() {
  console.log("=== HOWDI CUSTOMER BETA AUTH INTEGRATION SUITE ===");

  const dbUrl =
    readSecret("HOWDI-Q004-Recovery-Owner-DATABASE_URL") ||
    readSecret("HOWDI-Q004-Backend-DATABASE_URL") ||
    process.env.DATABASE_URL;

  let pool = null;
  if (dbUrl) {
    pool = new Pool({ connectionString: dbUrl });
  }

  const responses = [];
  const sendJSON = (res, statusCode, body) => {
    responses.push({ statusCode, body });
    return true;
  };
  let currentBody = {};
  const getBody = async () => currentBody;

  const createUserSession = async (userId, req) => {
    const token = "st_" + crypto.randomBytes(24).toString("hex");
    if (pool) {
      const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
      await pool.query(
        `INSERT INTO user_sessions (user_id, session_token, session_token_hash, device_name, browser_name, ip_address, expires_at)
         VALUES ($1, $2, $3, 'Integration Test Device', 'Node/Test', '127.0.0.1', NOW() + INTERVAL '30 days')`,
        [userId, token, tokenHash]
      ).catch(() => {});
    }
    return { token };
  };

  const logSecurityEvent = async ({ userId, eventType, eventMessage }) => {
    if (pool) {
      await pool.query(
        `INSERT INTO user_security_events (user_id, event_type, event_message, ip_address, created_at)
         VALUES ($1, $2, $3, '127.0.0.1', NOW())`,
        [userId, eventType, eventMessage]
      ).catch(() => {});
    }
  };

  const handler = createCustomerAuthRoutes({
    pool,
    sendJSON,
    getBody,
    createUserSession,
    logSecurityEvent,
    config: {
      NODE_ENV: "test",
      HOWDI_GOOGLE_OAUTH_CLIENT_ID: "beta-test-client-id.apps.googleusercontent.com",
      HOWDI_GOOGLE_OAUTH_CLIENT_SECRET: "beta-test-secret",
    },
  });

  const testEmail1 = `beta.synthetic.${Date.now()}@howdi-test.org`;
  const returningEmail = `beta.returning.${Date.now()}@howdi-test.org`;

  // -------------------------------------------------------------
  // Test 1: Email Verification Request (New Customer)
  // -------------------------------------------------------------
  console.log("-> Test 1: Email verify-request for new user...");
  currentBody = { email: testEmail1 };
  let handled = await handler(
    { method: "POST", url: "/api/auth/email/verify-request" },
    {},
    "/api/auth/email/verify-request"
  );
  assert.equal(handled, true);
  let lastResp = responses.at(-1);
  assert.equal(lastResp.statusCode, 200);
  assert.equal(lastResp.body.status, "success");
  const code1 = lastResp.body.dev_code;
  assert.equal(typeof code1, "string");
  assert.equal(code1.length, 4);
  console.log("   ✓ Code issued successfully:", code1);

  // -------------------------------------------------------------
  // Test 2: Invalid code attempt and attempt count decrement
  // -------------------------------------------------------------
  console.log("-> Test 2: Invalid verification code submission...");
  currentBody = { email: testEmail1, code: "9999" };
  handled = await handler(
    { method: "POST", url: "/api/auth/email/verify" },
    {},
    "/api/auth/email/verify"
  );
  assert.equal(handled, true);
  lastResp = responses.at(-1);
  assert.equal(lastResp.statusCode, 400);
  assert.equal(lastResp.body.code, "INVALID_CODE");
  assert.equal(lastResp.body.remaining_attempts, 4);
  console.log("   ✓ Invalid code rejected, 4 attempts remaining");

  // -------------------------------------------------------------
  // Test 3: Correct code verification -> New Customer Creation
  // -------------------------------------------------------------
  console.log("-> Test 3: Valid code submission -> Transactional onboarding...");
  currentBody = { email: testEmail1, code: code1, name: "Synthetic Customer Alpha" };
  handled = await handler(
    { method: "POST", url: "/api/auth/email/verify", headers: {} },
    {},
    "/api/auth/email/verify"
  );
  assert.equal(handled, true);
  lastResp = responses.at(-1);
  assert.equal(lastResp.statusCode, 200);
  assert.equal(lastResp.body.status, "success");
  assert.equal(lastResp.body.is_new_user, true);
  assert.equal(lastResp.body.user.email, testEmail1);
  assert.equal(lastResp.body.user.role, "customer");
  assert.equal(Boolean(lastResp.body.token), true);
  // Ensure NO internal database IDs leaked in customer payload
  assert.equal(lastResp.body.user.id, undefined);
  assert.equal(lastResp.body.user.master_id, undefined);
  assert.equal(lastResp.body.user.identity_uuid, undefined);
  assert.equal(lastResp.body.user.howdi_id, undefined);
  console.log("   ✓ New Customer created safely. Public handle:", lastResp.body.user.public_username);

  // -------------------------------------------------------------
  // Test 4: Replay Protection
  // -------------------------------------------------------------
  console.log("-> Test 4: Replay protection check...");
  handled = await handler(
    { method: "POST", url: "/api/auth/email/verify" },
    {},
    "/api/auth/email/verify"
  );
  assert.equal(handled, true);
  lastResp = responses.at(-1);
  assert.equal(lastResp.statusCode, 400);
  console.log("   ✓ Replayed code denied");

  // -------------------------------------------------------------
  // Test 5: Returning Customer Email Login
  // -------------------------------------------------------------
  console.log("-> Test 5: Returning customer email sign-in...");
  // Pre-insert an existing user into the database
  if (pool) {
    const existingHowdiId = `HOWDI-CUS-20261115-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const insertReturning = await pool.query(
      `INSERT INTO users (full_name, email, phone, password_hash, password_enabled, howdi_id, identity_uuid, account_type_id, account_status, role, is_active)
       VALUES ('Returning Customer', $1, NULL, NULL, FALSE, $2, gen_random_uuid(), 1, 'ACTIVE', 'customer', TRUE)
       RETURNING id, full_name, email`,
      [returningEmail, existingHowdiId]
    );
    await pool.query(
      `INSERT INTO howdi_connect_profiles (user_id, public_username, updated_at) VALUES ($1, 'returninguser123', NOW())`,
      [insertReturning.rows[0].id]
    );
  }

  // Request code for returning customer
  currentBody = { email: returningEmail };
  handled = await handler(
    { method: "POST", url: "/api/auth/email/verify-request" },
    {},
    "/api/auth/email/verify-request"
  );
  assert.equal(handled, true);
  lastResp = responses.at(-1);
  assert.equal(lastResp.statusCode, 200);
  const codeReturning = lastResp.body.dev_code;
  assert.equal(typeof codeReturning, "string");

  // Verify code for returning customer
  currentBody = { email: returningEmail, code: codeReturning };
  handled = await handler(
    { method: "POST", url: "/api/auth/email/verify" },
    {},
    "/api/auth/email/verify"
  );
  assert.equal(handled, true);
  lastResp = responses.at(-1);
  assert.equal(lastResp.statusCode, 200);
  assert.equal(lastResp.body.status, "success");
  assert.equal(lastResp.body.is_new_user, false);
  assert.equal(lastResp.body.user.email, returningEmail);
  assert.equal(Boolean(lastResp.body.token), true);
  console.log("   ✓ Returning customer authenticated without duplicate creation");

  // -------------------------------------------------------------
  // Test 6: Google OAuth End-to-End
  // -------------------------------------------------------------
  console.log("-> Test 6: Google OAuth start and callback...");
  let googleState = null;
  let googleNonce = null;
  const mockRes = {
    writeHead: (status, headers) => {
      const u = new URL(headers.Location);
      googleState = u.searchParams.get("state");
      googleNonce = u.searchParams.get("nonce");
    },
    end: () => {},
  };

  const clientId = "beta-test-client-id.apps.googleusercontent.com";
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const testJwk = publicKey.export({ format: "jwk" });
  testJwk.kid = "integration-kid-1";
  testJwk.alg = "RS256";
  testJwk.use = "sig";
  const testJwks = { keys: [testJwk] };

  const googleEmail = `google.synthetic.${Date.now()}@gmail.com`;

  const googleHandler = createCustomerAuthRoutes({
    pool,
    sendJSON,
    getBody,
    createUserSession,
    logSecurityEvent,
    config: {
      HOWDI_GOOGLE_OAUTH_CLIENT_ID: clientId,
      HOWDI_GOOGLE_OAUTH_CLIENT_SECRET: "beta-test-secret",
    },
    jwks: testJwks,
    tokenExchangeAdapter: async () => {
      const headerB64 = base64url(JSON.stringify({ alg: "RS256", kid: "integration-kid-1", typ: "JWT" }));
      const payloadB64 = base64url(
        JSON.stringify({
          iss: "https://accounts.google.com",
          aud: clientId,
          sub: "google-uid-9999",
          email: googleEmail,
          name: "Google Synthetic User",
          email_verified: true,
          nonce: googleNonce,
          exp: Math.floor(Date.now() / 1000) + 3600,
        })
      );
      const signingInput = `${headerB64}.${payloadB64}`;
      const signer = crypto.createSign("RSA-SHA256");
      signer.update(signingInput);
      const sig = signer.sign(privateKey).toString("base64url");
      return {
        access_token: "google-access-token-123",
        id_token: `${signingInput}.${sig}`,
      };
    },
  });

  await googleHandler(
    { method: "GET", url: "/api/auth/google/start", headers: {} },
    mockRes,
    "/api/auth/google/start"
  );
  assert.equal(Boolean(googleState), true);

  // Execute callback with state
  handled = await googleHandler(
    {
      method: "GET",
      url: `/api/auth/google/callback?state=${googleState}&code=valid-google-code`,
      headers: { accept: "application/json" },
    },
    {},
    "/api/auth/google/callback"
  );
  assert.equal(handled, true);
  lastResp = responses.at(-1);
  assert.equal(lastResp.statusCode, 200);
  assert.equal(lastResp.body.status, "success");
  assert.equal(lastResp.body.user.email, googleEmail);
  assert.equal(Boolean(lastResp.body.token), true);
  console.log("   ✓ Google OAuth onboarding verified. Public handle:", lastResp.body.user.public_username);

  // Clean up synthetic test rows if connected to DB
  if (pool) {
    console.log("-> Cleaning up synthetic test records...");
    await pool.query("DELETE FROM users WHERE email IN ($1, $2, $3)", [testEmail1, returningEmail, googleEmail]).catch(() => {});
    await pool.end();
  }

  console.log("\n=================================================");
  console.log("✅ ALL INTEGRATION TESTS PASSED CLEANLY (6/6)");
  console.log("=================================================");
}

runIntegrationTests().catch((e) => {
  console.error("❌ Integration test failure:", e);
  process.exit(1);
});
