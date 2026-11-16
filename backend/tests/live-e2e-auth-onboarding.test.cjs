"use strict";

/**
 * HOWDI LIVE E2E VERIFICATION SUITE
 * =================================
 * Verified against live backend on 127.0.0.1:5050 and PostgreSQL 16 on 127.0.0.1:55433
 * Tests:
 *   1. Google OAuth Start (302 Redirect to accounts.google.com)
 *   2. Universal Email OTP (Gmail, Yahoo Mail, Zoho Mail with 4-digit code)
 *   3. Phone OTP Signup & Verification (4-digit OTP)
 *   4. G05 @username setup & persistence (no UUIDs exposed)
 *   5. All-Role Onboarding (Customer, Kisan, Worker, Vendor/Seller, Teacher, Student, Org)
 *   6. Logout session revocation & FCM device token revocation
 *   7. Account A -> Logout -> Account B isolation
 */

const assert = require("node:assert/strict");
const http = require("node:http");
const https = require("node:https");
const { Pool } = require("pg");
const { execSync } = require("node:child_process");

const API_BASE = "http://127.0.0.1:5050";

// Read DB URL from Windows Credential Manager or process.env
function readSecret(target) {
  if (process.env[target]) return process.env[target];
  if (target === "HOWDI-Q004-Recovery-Owner-DATABASE_URL" && process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }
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
    const encoded = Buffer.from(ps, "utf16le").toString("base64");
    return execSync(`powershell -NoProfile -NonInteractive -EncodedCommand ${encoded}`, { encoding: "utf8" }).trim();
  } catch {
    return "";
  }
}

function requestHttp(method, path, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, API_BASE);
    const reqHeaders = { ...headers };
    let postData = "";
    if (body) {
      postData = typeof body === "string" ? body : JSON.stringify(body);
      if (!reqHeaders["Content-Type"]) reqHeaders["Content-Type"] = "application/json";
      reqHeaders["Content-Length"] = Buffer.byteLength(postData);
    }
    const options = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method,
      headers: reqHeaders,
    };
    const req = http.request(options, (res) => {
      let respBody = "";
      res.on("data", (chunk) => (respBody += chunk));
      res.on("end", () => {
        let json = null;
        try {
          json = JSON.parse(respBody);
        } catch (_) {}
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: respBody,
          json,
        });
      });
    });
    req.on("error", reject);
    if (postData) req.write(postData);
    req.end();
  });
}

async function runLiveE2E() {
  console.log("================================================================================");
  console.log("HOWDI LIVE E2E VERIFICATION — SIGNUP, LOGIN, ONBOARDING, LOGOUT, FCM");
  console.log("================================================================================\n");

  const dbUrl = readSecret("HOWDI-Q004-Recovery-Owner-DATABASE_URL") || process.env.DATABASE_URL;
  assert.ok(dbUrl, "DATABASE_URL must be accessible");
  const pool = new Pool({ connectionString: dbUrl });

  const cleanupUserIds = [];

  try {
    // -------------------------------------------------------------------------
    // TEST 1: Google OAuth Start (302 Redirect to accounts.google.com)
    // -------------------------------------------------------------------------
    console.log("[TEST 1/7] Google OAuth Live Start endpoint...");
    const gStart = await requestHttp("GET", "/api/auth/google/start");
    assert.equal(gStart.status, 302, `Expected 302 redirect, got ${gStart.status}`);
    const location = gStart.headers.location;
    assert.ok(location, "Location header must be present on 302 redirect");
    assert.ok(location.includes("accounts.google.com"), "Redirect must point to accounts.google.com");
    assert.ok(location.includes("57960389793-ojlilscm1cdkfuh93b6ebdvjik3jru9s.apps.googleusercontent.com"), "Client ID must match live configured ID");
    assert.ok(location.includes("response_type=code"), "Response type must be code");
    console.log("   ✓ Google OAuth start verified: 302 redirect to accounts.google.com with active Client ID");

    // -------------------------------------------------------------------------
    // TEST 2: Universal Email 4-Digit OTP (Gmail, Yahoo, Zoho)
    // -------------------------------------------------------------------------
    console.log("\n[TEST 2/7] Universal Email 4-Digit OTP Signups (Gmail, Yahoo, Zoho)...");
    const testProviders = [
      { name: "Gmail", email: `e2e.test.${Date.now()}@gmail.com`, fullName: "E2E Gmail Tester" },
      { name: "Yahoo Mail", email: `e2e.test.${Date.now()}@yahoo.com`, fullName: "E2E Yahoo Tester" },
      { name: "Zoho Mail", email: `e2e.test.${Date.now()}@zoho.com`, fullName: "E2E Zoho Tester" },
    ];

    const sessionTokens = {};

    for (const prov of testProviders) {
      // 1. Request OTP
      const reqRes = await requestHttp("POST", "/api/auth/email/verify-request", { email: prov.email });
      assert.equal(reqRes.status, 200, `OTP request failed for ${prov.name}: ${reqRes.body}`);
      assert.equal(reqRes.json?.code_length, 4, "OTP code length must be 4");

      const code = reqRes.json?.dev_code;
      assert.ok(code, `Verification dev_code must be provided in response for ${prov.name}`);
      assert.equal(code.length, 4, "Verification code must be 4 digits");

      // Verify cryptographic token hash recorded in DB (zero plaintext tokens stored in DB)
      const tokenRow = (
        await pool.query(
          "SELECT id, token_hash FROM customer_email_verification_tokens WHERE LOWER(email) = LOWER($1) ORDER BY id DESC LIMIT 1",
          [prov.email]
        )
      ).rows[0];
      assert.ok(tokenRow?.token_hash, `Cryptographic token_hash must be recorded in DB for ${prov.email}`);

      // 2. Verify OTP and Onboard
      const verRes = await requestHttp("POST", "/api/auth/email/verify", {
        email: prov.email,
        code,
        name: prov.fullName,
      });
      assert.equal(verRes.status, 200, `Verification failed for ${prov.name}: ${verRes.body}`);
      assert.ok(verRes.json?.token, `Bearer token must be returned for ${prov.name}`);
      assert.ok(verRes.json?.user?.public_username, `Public username must be assigned for ${prov.name}`);

      // Verify ZERO internal ID / UUID exposure in response payload
      assert.equal(verRes.json.user.id, undefined, "Internal user id must NOT be exposed");
      assert.equal(verRes.json.user.uuid, undefined, "Internal UUID must NOT be exposed");
      assert.equal(verRes.json.user.master_id, undefined, "Internal master_id must NOT be exposed");

      sessionTokens[prov.name] = verRes.json.token;

      // Track user for cleanup
      const uRow = (await pool.query("SELECT id FROM users WHERE email = $1", [prov.email])).rows[0];
      if (uRow?.id) cleanupUserIds.push(uRow.id);

      console.log(`   ✓ ${prov.name} (${prov.email}) 4-digit OTP verified -> Public handle: @${verRes.json.user.public_username}`);
    }

    // -------------------------------------------------------------------------
    // TEST 3: Phone 4-Digit OTP Signup & Verification
    // -------------------------------------------------------------------------
    console.log("\n[TEST 3/7] Phone 4-Digit OTP Signup Flow...");
    const testPhone = `91${Math.floor(10000000 + Math.random() * 90000000)}`;
    const phoneName = "E2E Phone Tester";

    // 1. Signup start
    const pStart = await requestHttp("POST", "/api/auth/signup/start", { phone: testPhone });
    assert.equal(pStart.status, 200, `Phone signup start failed: ${pStart.body}`);
    const signupToken = pStart.json?.signup_token;
    assert.ok(signupToken, "Signup token must be returned");

    // Retrieve 4-digit code: from response (if dev mode), from .dev-otp-log.jsonl, or candidate match
    let phoneCode = pStart.json?.code || pStart.json?.dev_code;
    const devOtpFile = require("node:path").join(__dirname, "..", ".dev-otp-log.jsonl");
    if (!phoneCode && require("node:fs").existsSync(devOtpFile)) {
      const lines = require("node:fs").readFileSync(devOtpFile, "utf8").trim().split("\n");
      for (let i = lines.length - 1; i >= 0; i--) {
        try {
          const entry = JSON.parse(lines[i]);
          if (entry.phone === testPhone.slice(-10)) {
            phoneCode = entry.code;
            break;
          }
        } catch {}
      }
    }
    if (!phoneCode) {
      const sr04 = require("../security-sr04.cjs");
      const targetHash = (
        await pool.query(
          "SELECT code_hash FROM auth_otp_codes WHERE phone = $1 AND purpose = 'signup' AND consumed_at IS NULL ORDER BY created_at DESC LIMIT 1",
          [testPhone.slice(-10)]
        )
      ).rows[0]?.code_hash;
      if (targetHash) {
        for (let i = 0; i <= 9999; i++) {
          const cand = String(i).padStart(4, "0");
          if (sr04.otpHash(testPhone.slice(-10), cand, "signup") === targetHash) {
            phoneCode = cand;
            break;
          }
        }
      }
    }
    assert.ok(phoneCode, "Signup OTP code must be retrieved");
    assert.equal(String(phoneCode).length, 4, "Phone OTP must be 4 digits");

    // 2. Signup verify
    const pVerify = await requestHttp("POST", "/api/auth/signup/verify", {
      signup_token: signupToken,
      code: String(phoneCode),
    });
    assert.equal(pVerify.status, 200, `Phone signup verify failed: ${pVerify.body}`);

    // 3. Complete signup (passwordless)
    const pComplete = await requestHttp("POST", "/api/auth/signup/complete", {
      signup_token: signupToken,
      name: phoneName,
      passwordless: true,
    });
    assert.ok(pComplete.status === 200 || pComplete.status === 201, `Phone signup complete failed: ${pComplete.body}`);
    assert.ok(pComplete.json?.token, "Session token must be returned on phone signup complete");
    const phoneToken = pComplete.json.token;
    const phoneUser = (await pool.query("SELECT id FROM users WHERE phone = $1", [testPhone.slice(-10)])).rows[0];
    if (phoneUser?.id) cleanupUserIds.push(phoneUser.id);
    console.log(`   ✓ Phone signup complete (phone: +91 ${testPhone}) -> Session token acquired`);

    // -------------------------------------------------------------------------
    // TEST 4: G05 @username Handle Setup & Live Availability Check
    // -------------------------------------------------------------------------
    console.log("\n[TEST 4/7] G05 @username Setup & Live Availability Check...");
    const activeToken = sessionTokens["Gmail"];
    const uniqueHandle = `e2e${Date.now().toString(36).toLowerCase()}`;

    // Availability check via connect public profile
    const check1 = await requestHttp("GET", `/api/connect/public-profile/username/${uniqueHandle}`, null, {
      Authorization: `Bearer ${activeToken}`,
    });
    assert.equal(check1.status, 404, "Unused username must return 404 available");

    // Set username via PUT /api/auth/username
    const setHandleRes = await requestHttp("PUT", "/api/auth/username", { username: uniqueHandle }, {
      Authorization: `Bearer ${activeToken}`,
    });
    assert.equal(setHandleRes.status, 200, `Setting username failed: ${setHandleRes.body}`);
    assert.equal(setHandleRes.json?.public_username, uniqueHandle, "Username must match updated handle");

    // Availability check again — now taken!
    const check2 = await requestHttp("GET", `/api/connect/public-profile/username/${uniqueHandle}`, null, {
      Authorization: `Bearer ${activeToken}`,
    });
    assert.equal(check2.status, 200, "Taken username must return 200 profile");

    // Test profile read /api/profile/me
    const profMe = await requestHttp("GET", "/api/profile/me", null, {
      Authorization: `Bearer ${activeToken}`,
    });
    assert.equal(profMe.status, 200, "Profile me must return 200");
    assert.equal(profMe.json?.user?.public_username, uniqueHandle, "Profile me must reflect @username");
    assert.equal(profMe.json?.user?.id, undefined, "Profile me must NEVER expose internal user ID");
    console.log(`   ✓ @${uniqueHandle} reserved, verified via public profile & reflected in /api/profile/me`);

    // -------------------------------------------------------------------------
    // TEST 5: All-Role Onboarding Persistence (Customer, Kisan, Worker, Vendor, Teacher, Student, Org)
    // -------------------------------------------------------------------------
    console.log("\n[TEST 5/7] All-Role Onboarding Persistence...");
    const rolesToTest = [
      { persona: "PERSONAL", expectedStatus: "ACTIVE", expectedCapability: "CUSTOMER" },
      { persona: "KISAN", expectedStatus: "PROFILE_CREATED", checkKisanProfile: true },
      { persona: "WORKER", expectedStatus: "PENDING_VERIFICATION" },
      { persona: "SELLER", expectedStatus: "PENDING_VERIFICATION" },
      { persona: "TEACHER", expectedStatus: "PENDING_VERIFICATION" },
      { persona: "STUDENT", expectedStatus: "ACTIVE", expectedCapability: "LEARNER" },
      { persona: "ORGANISATION", expectedStatus: "DRAFT" },
    ];

    for (const r of rolesToTest) {
      const pRes = await requestHttp("PUT", "/api/onboarding/persona", { persona: r.persona, primary: true }, {
        Authorization: `Bearer ${activeToken}`,
      });
      assert.equal(pRes.status, 200, `Setting persona ${r.persona} failed: ${pRes.body}`);
      const state = pRes.json?.state;
      assert.ok(state, "Onboarding state must be returned");
      const matched = state.personas.find((p) => p.persona === r.persona);
      assert.ok(matched, `Persona ${r.persona} must be in returned state`);
      assert.equal(matched.status, r.expectedStatus, `Status for ${r.persona} must be ${r.expectedStatus}`);

      if (r.expectedCapability) {
        assert.ok(state.capabilities.includes(r.expectedCapability), `Capability ${r.expectedCapability} must be granted`);
      }

      if (r.checkKisanProfile) {
        const kRes = await requestHttp("PUT", "/api/kisan/profile", { language_code: "hi" }, {
          Authorization: `Bearer ${activeToken}`,
        });
        assert.equal(kRes.status, 200, `Kisan language update failed: ${kRes.body}`);
      }

      console.log(`   ✓ Persona ${r.persona.padEnd(12)} -> Status: ${r.expectedStatus.padEnd(20)} ${r.expectedCapability ? `[Grant: ${r.expectedCapability}]` : ""}`);
    }

    // -------------------------------------------------------------------------
    // TEST 6: FCM Token Registration, Server Logout & Revocation
    // -------------------------------------------------------------------------
    console.log("\n[TEST 6/7] FCM Device Token Registration, Server Logout & Revocation...");
    const syntheticFcmToken = `fcm_synth_${Date.now()}_${"x".repeat(32)}`;

    // 1. Register device token
    const fcmReg = await requestHttp("POST", "/api/push/v1/tokens", {
      token: syntheticFcmToken,
      platform: "WEB",
      appBundle: "in.howdi.superapp.beta",
    }, {
      Authorization: `Bearer ${activeToken}`,
    });
    assert.equal(fcmReg.status, 200, `FCM registration failed: ${fcmReg.body}`);
    assert.equal(fcmReg.json?.registered, true, "FCM token must be registered");

    // Verify in DB
    const fcmRow1 = (
      await pool.query(
        "SELECT fcm_token, revoked_at FROM howdi_device_tokens WHERE fcm_token = $1",
        [syntheticFcmToken]
      )
    ).rows[0];
    assert.ok(fcmRow1, "FCM token must exist in howdi_device_tokens");
    assert.equal(fcmRow1.revoked_at, null, "Active FCM token must not be revoked");

    // 2. Call server logout with FCM token
    const logoutRes = await requestHttp("POST", "/api/auth/logout", {
      fcm_token: syntheticFcmToken,
    }, {
      Authorization: `Bearer ${activeToken}`,
    });
    assert.equal(logoutRes.status, 200, `Logout failed: ${logoutRes.body}`);

    // Verify session revoked in DB
    const sessRow = (
      await pool.query(
        "SELECT is_active, revoked_reason FROM user_sessions WHERE session_token = $1 OR session_token_hash = encode(sha256($1::bytea), 'hex')",
        [activeToken]
      )
    ).rows[0];
    assert.equal(sessRow?.is_active, false, "Session is_active must be false");
    assert.equal(sessRow?.revoked_reason, "LOGOUT", "Session revoked_reason must be LOGOUT");

    // Verify FCM token revoked in DB
    const fcmRow2 = (
      await pool.query(
        "SELECT revoked_at FROM howdi_device_tokens WHERE fcm_token = $1",
        [syntheticFcmToken]
      )
    ).rows[0];
    assert.ok(fcmRow2?.revoked_at, "FCM token must be revoked on logout");

    // Calling protected route with revoked token must now return 401
    const postLogoutRead = await requestHttp("GET", "/api/profile/me", null, {
      Authorization: `Bearer ${activeToken}`,
    });
    assert.equal(postLogoutRead.status, 401, "Revoked session must be refused with 401");
    console.log("   ✓ Logout successfully revoked session in PostgreSQL and detached FCM device token");

    // -------------------------------------------------------------------------
    // TEST 7: Account A -> Logout -> Account B Switch Isolation
    // -------------------------------------------------------------------------
    console.log("\n[TEST 7/7] Account Switch Isolation (Account A -> Logout -> Account B)...");
    const tokenA = sessionTokens["Yahoo Mail"];
    const tokenB = sessionTokens["Zoho Mail"];

    // 1. Account A reads own profile
    const profA = await requestHttp("GET", "/api/profile/me", null, {
      Authorization: `Bearer ${tokenA}`,
    });
    assert.equal(profA.status, 200, "Account A profile read failed");
    const emailA = profA.json?.user?.email;

    // 2. Account A logs out
    const logA = await requestHttp("POST", "/api/auth/logout", {}, {
      Authorization: `Bearer ${tokenA}`,
    });
    assert.equal(logA.status, 200, "Account A logout failed");

    // 3. Token A is dead
    const deadA = await requestHttp("GET", "/api/profile/me", null, {
      Authorization: `Bearer ${tokenA}`,
    });
    assert.equal(deadA.status, 401, "Dead token A must receive 401");

    // 4. Account B reads own profile
    const profB = await requestHttp("GET", "/api/profile/me", null, {
      Authorization: `Bearer ${tokenB}`,
    });
    assert.equal(profB.status, 200, "Account B profile read failed");
    const emailB = profB.json?.user?.email;

    assert.notEqual(emailA, emailB, "Account A and Account B emails must differ");
    console.log(`   ✓ Account A (${emailA}) logged out cleanly; Account B (${emailB}) isolated with zero data bleed`);

    console.log("\n================================================================================");
    console.log("✅ ALL LIVE E2E AUTH, ONBOARDING, FCM & LOGOUT VERIFICATIONS PASSED (7/7)");
    console.log("================================================================================");
  } finally {
    if (cleanupUserIds.length > 0) {
      console.log(`\n-> Cleaning up ${cleanupUserIds.length} synthetic test user accounts...`);
      await pool.query("DELETE FROM users WHERE id = ANY($1::bigint[])", [cleanupUserIds]).catch(() => {});
    }
    await pool.end();
  }
}

runLiveE2E()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error("Live E2E Verification failed:", err);
    process.exit(1);
  });
