"use strict";

const crypto = require("node:crypto");
const https = require("node:https");
const {
  createPkce,
  createGoogleState,
  createGoogleNonce,
  issueEmailToken,
  verifyEmailToken,
  hashEmailToken,
  isValidEmail,
  isAllowedEmailDomain,
  verifyGoogleIdToken,
  CustomerEmailTokenStore,
  googleConfig,
  timingSafeMatch,
} = require("./customer-auth-providers.cjs");
const { createCustomerSmtpSender } = require("./customer-smtp-transport.cjs");

const pendingGoogleStates = new Map();
const inMemoryEmailStore = new CustomerEmailTokenStore();
const GOOGLE_TXN_COOKIE = "howdi_google_txn";

function sha256hex(value) {
  return crypto.createHash("sha256").update(String(value || "")).digest("hex");
}

function cookieValue(header, name) {
  const prefix = `${name}=`;
  for (const item of String(header || "").split(";")) {
    const part = item.trim();
    if (part.startsWith(prefix)) return decodeURIComponent(part.slice(prefix.length));
  }
  return "";
}

function safeInlineJson(value) {
  return JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, ch => ({
    "<": "\\u003c", ">": "\\u003e", "&": "\\u0026", "\u2028": "\\u2028", "\u2029": "\\u2029",
  })[ch]);
}

// Generates fallback customerId matching server.js format
function defaultCustomerId() {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const rand = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `HOWDI-CUS-${year}${month}${day}-${rand}`;
}

// Generates masterIdentityId matching server.js format
function defaultMasterIdentityId(userId) {
  return `HWD-M-${String(userId || "0").padStart(7, "0")}`;
}

// Exchange Google Auth code via HTTPS
function exchangeGoogleCodeViaHttp({ code, verifier, cfg }) {
  return new Promise((resolve, reject) => {
    const postData = new URLSearchParams({
      code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: cfg.redirectUri,
      grant_type: "authorization_code",
      code_verifier: verifier,
    }).toString();

    const req = https.request(
      "https://oauth2.googleapis.com/token",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "Content-Length": Buffer.byteLength(postData),
        },
        timeout: 15000,
      },
      (res) => {
        let body = "";
        res.on("data", (chunk) => (body += chunk));
        res.on("end", () => {
          try {
            const data = JSON.parse(body);
            if (res.statusCode >= 200 && res.statusCode < 300) {
              resolve(data);
            } else {
              reject(new Error(data.error_description || data.error || `HTTP ${res.statusCode}`));
            }
          } catch (e) {
            reject(new Error(`Failed to parse token response: ${e.message}`));
          }
        });
      }
    );

    req.on("error", reject);
    req.on("timeout", () => {
      req.destroy();
      reject(new Error("Google token exchange timed out"));
    });

    req.write(postData);
    req.end();
  });
}

function createCustomerAuthRoutes({
  pool,
  sendJSON,
  getBody,
  createUserSession,
  logSecurityEvent,
  customerId = defaultCustomerId,
  masterIdentityIdFromUserId = defaultMasterIdentityId,
  clean = (s) => String(s || "").trim(),
  config = process.env,
  smtp,
  tokenExchangeAdapter,
  jwks,
}) {
  const _rawSendJSON = sendJSON;
  sendJSON = (res, statusCode, data) => {
    _rawSendJSON(res, statusCode, data);
    return true;
  };
  const cfg = googleConfig(config);
  const smtpSender = smtp || createCustomerSmtpSender({ env: config });
  const isTestMode = config.NODE_ENV === "test";
  const isLiveMode = config.NODE_ENV === "production" || (!isTestMode && Boolean(pool));

  // Check if DB table customer_email_verification_tokens exists
  let dbTableChecked = false;
  let dbTableExists = false;

  async function checkEmailTableExists() {
    if (dbTableChecked && dbTableExists) return true;
    if (!pool || typeof pool.query !== "function") {
      dbTableChecked = true;
      dbTableExists = false;
      return false;
    }
    try {
      const res = await pool.query(
        "SELECT to_regclass('public.customer_email_verification_tokens') AS tbl"
      );
      dbTableExists = Boolean(res.rows && res.rows[0] && res.rows[0].tbl);
      dbTableChecked = true;
    } catch {
      dbTableExists = false;
    }
    return dbTableExists;
  }

  // Helper to resolve or create customer account
  async function resolveOrCreateCustomer({ email, fullName, req, channel, providerSubject = "" }) {
    const normEmail = email.toLowerCase().trim();
    if (!pool || typeof pool.query !== "function") {
      // Test-only synthetic identities. A live/development server without the
      // HOWDI identity database must never manufacture an authenticated session.
      if (!isTestMode) {
        throw { statusCode: 503, code: "IDENTITY_STORE_UNAVAILABLE", message: "HOWDI customer identity storage is unavailable." };
      }
      const syntheticUserId = 999999;
      const session = createUserSession ? await createUserSession(syntheticUserId, req) : { token: "mock_session_token" };
      return {
        isNewUser: false,
        token: session.token,
        user: {
          name: fullName || normEmail.split("@")[0],
          full_name: fullName || normEmail.split("@")[0],
          email: normEmail,
          phone: null,
          public_username: normEmail.split("@")[0].replace(/[^a-zA-Z0-9_]/g, ""),
          account_type_id: 1,
          account_status: "ACTIVE",
          role: "customer",
        },
      };
    }

    if (channel === "google_oauth") {
      if (!providerSubject) {
        throw { statusCode: 401, code: "GOOGLE_SUBJECT_REQUIRED", message: "Google did not provide a verified account subject." };
      }
      let identityTable;
      try {
        identityTable = (await pool.query("SELECT to_regclass('public.customer_auth_identities') AS tbl")).rows?.[0]?.tbl;
      } catch { identityTable = null; }
      if (!identityTable) {
        throw { statusCode: 503, code: "GOOGLE_IDENTITY_STORAGE_UNAVAILABLE", message: "Google account linking is not enabled on this HOWDI backend." };
      }
      const linked = await pool.query(
        `SELECT u.id,u.full_name,u.email,u.phone,u.role,u.is_active,u.account_status,u.account_type_id,u.howdi_id,u.master_id,u.created_at,at.code AS account_type_code
           FROM customer_auth_identities i JOIN users u ON u.id=i.user_id
           LEFT JOIN account_types at ON at.id=u.account_type_id
          WHERE i.provider='google' AND i.provider_subject=$1 LIMIT 1`,
        [providerSubject]
      );
      if (linked.rows[0]) {
        const user = linked.rows[0];
        const isCustomer = String(user.account_type_code || "").toUpperCase() === "CUSTOMER" || String(user.role || "").toLowerCase() === "customer";
        if (!isCustomer || (user.account_type_code && String(user.account_type_code).toUpperCase() !== "CUSTOMER")) {
          throw { statusCode: 403, code: "CUSTOMER_ACCOUNT_REQUIRED", message: "This identity cannot sign in through Customer authentication." };
        }
        if (user.is_active === false || (user.account_status && user.account_status !== "ACTIVE")) {
          throw { statusCode: 403, code: "ACCOUNT_INACTIVE", message: "This account is inactive or suspended." };
        }
        const publicUsername = (await pool.query(
          "SELECT public_username FROM howdi_connect_profiles WHERE user_id=$1 LIMIT 1", [user.id]
        ).catch(() => ({ rows: [] }))).rows?.[0]?.public_username || null;
        const session = await createUserSession(user.id, req);
        return {
          isNewUser: false, token: session.token,
          user: { name: user.full_name, full_name: user.full_name, email: user.email, phone: user.phone,
            public_username: publicUsername, account_type_id: user.account_type_id || 1,
            account_status: user.account_status || "ACTIVE", role: "customer",
            ...(user.created_at ? { created_at: user.created_at } : {}) },
        };
      }
    }

    // 1. Check existing user
    const existing = await pool.query(
      `SELECT u.id, u.full_name, u.email, u.phone, u.role, u.is_active, u.account_status, u.account_type_id, u.howdi_id, u.master_id, u.created_at,
              at.code AS account_type_code
       FROM users u LEFT JOIN account_types at ON at.id=u.account_type_id
       WHERE LOWER(u.email) = LOWER($1)
       LIMIT 1`,
      [normEmail]
    );

    if (existing.rows.length > 0) {
      const user = existing.rows[0];
      const isCustomer = String(user.account_type_code || "").toUpperCase() === "CUSTOMER" || String(user.role || "").toLowerCase() === "customer";
      if (!isCustomer || (user.account_type_code && String(user.account_type_code).toUpperCase() !== "CUSTOMER")) {
        throw { statusCode: 403, code: "CUSTOMER_ACCOUNT_REQUIRED", message: "This identity cannot sign in through Customer authentication." };
      }
      if (channel === "google_oauth") {
        throw { statusCode: 409, code: "GOOGLE_LINK_UNAVAILABLE", message: "This Google identity is not linked to a HOWDI account. Sign in with an existing HOWDI method; automatic account linking is disabled." };
      }
      if (user.is_active === false || (user.account_status && user.account_status !== "ACTIVE")) {
        throw { statusCode: 403, code: "ACCOUNT_INACTIVE", message: "This account is inactive or suspended." };
      }

      // Fetch public_username from howdi_connect_profiles
      let publicUsername = null;
      try {
        const prof = await pool.query(
          "SELECT public_username FROM howdi_connect_profiles WHERE user_id = $1 LIMIT 1",
          [user.id]
        );
        if (prof.rows.length > 0 && prof.rows[0].public_username) {
          publicUsername = prof.rows[0].public_username;
        }
      } catch {}

      const session = await createUserSession(user.id, req);
      if (typeof logSecurityEvent === "function") {
        await logSecurityEvent({
          userId: user.id,
          eventType: "LOGIN_SUCCESS",
          eventMessage: `Customer logged in via ${channel}`,
          req,
        }).catch(() => {});
      }

      return {
        isNewUser: false,
        token: session.token,
        user: {
          name: user.full_name,
          full_name: user.full_name,
          email: user.email,
          phone: user.phone,
          public_username: publicUsername,
          account_type_id: user.account_type_id || 1,
          account_status: user.account_status || "ACTIVE",
          role: user.role || "customer",
          ...(user.created_at ? { created_at: user.created_at } : {}),
        },
      };
    }

    // 2. Create new customer user transactionally
    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      // Verify CUSTOMER account type
      const atRes = await client.query(
        "SELECT id FROM account_types WHERE code = 'CUSTOMER' AND is_active = TRUE LIMIT 1"
      );
      if (!atRes.rows.length) {
        throw { statusCode: 503, code: "CUSTOMER_ACCOUNT_TYPE_UNAVAILABLE", message: "Customer account setup is unavailable on this HOWDI backend." };
      }
      const accountTypeId = atRes.rows[0].id;

      let howdiId = customerId();
      let existsCheck = await client.query("SELECT id FROM users WHERE howdi_id = $1 LIMIT 1", [howdiId]);
      while (existsCheck.rows.length > 0) {
        howdiId = customerId();
        existsCheck = await client.query("SELECT id FROM users WHERE howdi_id = $1 LIMIT 1", [howdiId]);
      }

      const identityUuid = crypto.randomUUID();
      const displayName = clean(fullName) || normEmail.split("@")[0];

      const insertRes = await client.query(
        `INSERT INTO users (
           full_name, email, phone, password_hash, password_enabled,
           howdi_id, identity_uuid, master_id, account_type_id,
           account_status, role, is_active, created_at, updated_at
         ) VALUES (
           $1, $2, NULL, NULL, FALSE,
           $3, $4, NULL, $5,
           'ACTIVE', 'customer', TRUE, NOW(), NOW()
         )
         RETURNING id, full_name, email, phone, howdi_id, identity_uuid, account_type_id, account_status, role, is_active, created_at`,
        [displayName, normEmail, howdiId, identityUuid, accountTypeId]
      );

      const newUser = insertRes.rows[0];

      // Store the verified provider subject in the same transaction as the
      // Customer identity. Matching email alone never links an existing HOWDI
      // account; this path is only reached for a newly-created Customer.
      if (channel === "google_oauth") {
        await client.query(
          `INSERT INTO customer_auth_identities (user_id,provider,provider_subject,verified_email,created_at)
           VALUES ($1,'google',$2,$3,NOW())`,
          [newUser.id, providerSubject, normEmail]
        );
      }

      const masterId = masterIdentityIdFromUserId(newUser.id);

      const imRes = await client.query(
        `INSERT INTO identity_master (master_id, identity_uuid, account_status, primary_user_id)
         VALUES ($1, $2, 'ACTIVE', $3)
         RETURNING id`,
        [masterId, identityUuid, newUser.id]
      );
      const identityMasterId = imRes.rows[0].id;

      await client.query(
        "UPDATE users SET master_id = $1, updated_at = NOW() WHERE id = $2",
        [masterId, newUser.id]
      );

      await client.query(
        `INSERT INTO identity_accounts (
           identity_master_id, account_type_id, user_id,
           account_reference, account_status, is_primary
         ) VALUES ($1, $2, $3, $4, 'ACTIVE', TRUE)`,
        [identityMasterId, accountTypeId, newUser.id, howdiId]
      );

      await client.query(
        `INSERT INTO user_roles (user_id, role_id, is_primary)
         SELECT $1, r.id, TRUE FROM roles r WHERE r.code = 'CUSTOMER'
         ON CONFLICT (user_id, role_id) DO UPDATE SET is_primary = TRUE`,
        [newUser.id]
      );

      // Generate initial public username
      const cleanBase = displayName.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 15) || "user";
      const randomSuffix = crypto.randomBytes(2).toString("hex");
      const publicUsername = `${cleanBase}${randomSuffix}`;

      try {
        await client.query(
          `INSERT INTO howdi_connect_profiles (user_id, public_username, updated_at)
           VALUES ($1, $2, NOW())
           ON CONFLICT DO NOTHING`,
          [newUser.id, publicUsername]
        );
      } catch {}

      await client.query("COMMIT");

      const session = await createUserSession(newUser.id, req);
      if (typeof logSecurityEvent === "function") {
        await logSecurityEvent({
          userId: newUser.id,
          eventType: "REGISTER_SUCCESS",
          eventMessage: `New customer registered via ${channel}`,
          req,
        }).catch(() => {});
      }

      return {
        isNewUser: true,
        token: session.token,
        user: {
          name: newUser.full_name,
          full_name: newUser.full_name,
          email: newUser.email,
          phone: newUser.phone,
          public_username: publicUsername,
          account_type_id: newUser.account_type_id,
          account_status: newUser.account_status,
          role: newUser.role,
          ...(newUser.created_at ? { created_at: newUser.created_at } : {}),
        },
      };
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      // Concurrent callbacks for the same Google subject converge on the row
      // created by the winner. A conflict involving only an existing email is
      // intentionally not auto-linked.
      if (channel === "google_oauth" && err?.code === "23505") {
        const winner = await pool.query(
          `SELECT u.id,u.full_name,u.email,u.phone,u.is_active,u.account_status,u.account_type_id,at.code AS account_type_code
             FROM customer_auth_identities i JOIN users u ON u.id=i.user_id
             LEFT JOIN account_types at ON at.id=u.account_type_id
            WHERE i.provider='google' AND i.provider_subject=$1 LIMIT 1`, [providerSubject]
        ).catch(() => ({ rows: [] }));
        const user = winner.rows?.[0];
        if (user && user.is_active !== false && (!user.account_status || user.account_status === "ACTIVE") &&
            (String(user.account_type_code || "").toUpperCase() === "CUSTOMER" || String(user.role || "").toLowerCase() === "customer") &&
            (!user.account_type_code || String(user.account_type_code).toUpperCase() === "CUSTOMER")) {
          const publicUsername = (await pool.query(
            "SELECT public_username FROM howdi_connect_profiles WHERE user_id=$1 LIMIT 1", [user.id]
          ).catch(() => ({ rows: [] }))).rows?.[0]?.public_username || null;
          const session = await createUserSession(user.id, req);
          return { isNewUser: false, token: session.token,
            user: { name: user.full_name, full_name: user.full_name, email: user.email, phone: user.phone,
              public_username: publicUsername, account_type_id: user.account_type_id || 1,
              account_status: user.account_status || "ACTIVE", role: "customer" } };
        }
      }
      throw err;
    } finally {
      client.release();
    }
  }

  return async function handle(req, res, pathname) {
    // ----------------------------------------------------
    // GOOGLE OAUTH: START
    // ----------------------------------------------------
    if (req.method === "GET" && pathname === "/api/auth/google/start") {
      if (!cfg.clientId) {
        if (req.headers.accept?.includes("application/json")) {
          return sendJSON(res, 503, {
            status: "error",
            code: "GOOGLE_OAUTH_UNAVAILABLE",
            message: "Google sign-in is not configured.",
          });
        }
        res.writeHead(302, { Location: "/?auth_error=google_oauth_unavailable" });
        res.end();
        return true;
      }

      const pkce = createPkce();
      const state = createGoogleState();
      const nonce = createGoogleNonce();
      const browserBinding = crypto.randomBytes(32).toString("base64url");
      pendingGoogleStates.set(state, { pkce, nonce, browserBindingHash: sha256hex(browserBinding), createdAt: Date.now() });

      // Clean up states older than 15 minutes
      for (const [st, val] of pendingGoogleStates.entries()) {
        if (Date.now() - val.createdAt > 15 * 60 * 1000) {
          pendingGoogleStates.delete(st);
        }
      }

      const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      u.searchParams.set("client_id", cfg.clientId);
      u.searchParams.set("redirect_uri", cfg.redirectUri);
      u.searchParams.set("response_type", "code");
      u.searchParams.set("scope", "openid email profile");
      u.searchParams.set("state", state);
      u.searchParams.set("nonce", nonce);
      u.searchParams.set("code_challenge", pkce.challenge);
      u.searchParams.set("code_challenge_method", "S256");

      res.writeHead(302, {
        Location: u.toString(),
        "Cache-Control": "no-store",
        "Set-Cookie": `${GOOGLE_TXN_COOKIE}=${encodeURIComponent(browserBinding)}; HttpOnly; SameSite=Lax; Path=/api/auth/google; Max-Age=600${config.NODE_ENV === "production" || cfg.redirectUri.startsWith("https:") ? "; Secure" : ""}`,
      });
      res.end();
      return true;
    }

    // ----------------------------------------------------
    // GOOGLE OAUTH: CALLBACK
    // ----------------------------------------------------
    if (req.method === "GET" && pathname === "/api/auth/google/callback") {
      const q = new URL(req.url, "http://localhost").searchParams;
      const state = q.get("state");
      const code = q.get("code");
      const errParam = q.get("error");
      const browserBinding = cookieValue(req.headers?.cookie, GOOGLE_TXN_COOKIE);
      const clearTransactionCookie = () => {
        if (typeof res.setHeader === "function") {
          res.setHeader("Set-Cookie", `${GOOGLE_TXN_COOKIE}=; HttpOnly; SameSite=Lax; Path=/api/auth/google; Max-Age=0${config.NODE_ENV === "production" || cfg.redirectUri.startsWith("https:") ? "; Secure" : ""}`);
        }
      };

      if (errParam) {
        clearTransactionCookie();
        if (req.headers.accept?.includes("application/json")) {
          return sendJSON(res, 400, {
            status: "error",
            code: "GOOGLE_OAUTH_ERROR",
            message: `Google returned error: ${errParam}`,
          });
        }
        res.writeHead(302, { Location: `/?auth_error=${encodeURIComponent(errParam)}` });
        res.end();
        return true;
      }

      const p = state && pendingGoogleStates.get(state);
      const browserMatches = p && browserBinding && timingSafeMatch(p.browserBindingHash, sha256hex(browserBinding));
      if (!p || !browserMatches || Date.now() - p.createdAt > 10 * 60 * 1000 || !code) {
        if (state) pendingGoogleStates.delete(state);
        clearTransactionCookie();
        return sendJSON(res, 400, {
          status: "error",
          code: "GOOGLE_OAUTH_INVALID",
          message: "Google sign-in session expired or invalid. Please try again.",
        });
      }

      pendingGoogleStates.delete(state);
      clearTransactionCookie();

      if (!cfg.clientId || (!config.HOWDI_GOOGLE_OAUTH_CLIENT_SECRET && !tokenExchangeAdapter)) {
        return sendJSON(res, 503, {
          status: "error",
          code: "GOOGLE_OAUTH_UNAVAILABLE",
          message: "Google OAuth credentials are incomplete on this server.",
        });
      }

      try {
        // Exchange code for tokens
        let tokenResponse;
        if (typeof tokenExchangeAdapter === "function") {
          tokenResponse = await tokenExchangeAdapter({ code, verifier: p.pkce.verifier, cfg });
        } else {
          tokenResponse = await exchangeGoogleCodeViaHttp({ code, verifier: p.pkce.verifier, cfg });
        }

        if (!tokenResponse || !tokenResponse.id_token) {
          throw new Error("Missing id_token in Google response");
        }

        // Validate OIDC ID token with cryptographic signature and nonce verification
        const verified = await verifyGoogleIdToken(tokenResponse.id_token, cfg.clientId, {
          expectedNonce: p.nonce,
          jwks: jwks || cfg.jwks,
        });
        if (!verified.ok) {
          return sendJSON(res, 401, {
            status: "error",
            code: "GOOGLE_TOKEN_INVALID",
            message: `Invalid Google identity token (${verified.error}).`,
          });
        }

        // Account resolution or registration
        const authResult = await resolveOrCreateCustomer({
          email: verified.user.email,
          fullName: verified.user.name,
          providerSubject: verified.user.sub,
          req,
          channel: "google_oauth",
        });

        // If client requested JSON (AJAX / API test)
        if (req.headers.accept?.includes("application/json")) {
          return sendJSON(res, 200, {
            status: "success",
            is_new_user: authResult.isNewUser,
            token: authResult.token,
            user: authResult.user,
          });
        }

        // Browser navigation: return auto-auth script to store in localStorage and redirect cleanly
        const userJson = safeInlineJson(JSON.stringify(authResult.user));
        const tokenStr = authResult.token;
        const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Signing into HOWDI...</title></head>
<body>
<p>Signing in...</p>
<script>
  try {
    localStorage.setItem("howdiSessionToken", ${safeInlineJson(tokenStr)});
    localStorage.setItem("howdiUser", ${safeInlineJson(userJson)});
  } catch (e) {}
  window.location.replace(${safeInlineJson(authResult.isNewUser ? "/onboarding/pillars" : "/")});
</script>
</body>
</html>`;
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
        });
        res.end(html);
        return true;
      } catch (err) {
        console.error("❌ Google callback error:", err.message || err);
        const statusCode = err.statusCode || 500;
        return sendJSON(res, statusCode, {
          status: "error",
          code: err.code || "GOOGLE_AUTH_FAILED",
          message: err.message || "Failed to complete Google sign-in.",
        });
      }
    }

    // ----------------------------------------------------
    // EMAIL AUTH: VERIFY REQUEST
    // ----------------------------------------------------
    if (req.method === "POST" && pathname === "/api/auth/email/verify-request") {
      let b;
      try {
        b = await getBody(req);
      } catch {
        return sendJSON(res, 400, { status: "error", code: "INVALID_REQUEST", message: "Malformed request body." });
      }

      const address = String(b.email || "").trim().toLowerCase();
      if (!isValidEmail(address) || !isAllowedEmailDomain(address)) {
        return sendJSON(res, 400, {
          status: "error",
          code: "INVALID_EMAIL",
          message: "Please enter a valid email address.",
        });
      }

      try {
        const hasTable = await checkEmailTableExists();
        let code;
        let token;
        let resendAfter = 60;

        if (hasTable) {
          // Database storage
          const recent = await pool.query(
            `SELECT id, created_at, last_sent_at, token_hash
             FROM customer_email_verification_tokens
             WHERE LOWER(email) = LOWER($1) AND used_at IS NULL AND expires_at > NOW()
             ORDER BY created_at DESC
             LIMIT 1`,
            [address]
          );

          if (recent.rows.length > 0) {
            const elapsed = Math.floor((Date.now() - new Date(recent.rows[0].last_sent_at || recent.rows[0].created_at).getTime()) / 1000);
            if (elapsed < 60) {
              return sendJSON(res, 429, {
                status: "error",
                code: "RATE_LIMITED",
                message: `Please wait ${60 - elapsed} seconds before requesting another code.`,
                resend_after_seconds: 60 - elapsed,
              });
            }
          }

          const issued = issueEmailToken();
          code = issued.code;
          token = issued.token;

          await pool.query(
            `INSERT INTO customer_email_verification_tokens (
               email, token_hash, expires_at, created_at, last_sent_at
             ) VALUES ($1, $2, $3, NOW(), NOW())`,
            [address, issued.codeHash, issued.expiresAt]
          );
        } else {
          // If in live mode, require durable table - never silently fall back
          if (isLiveMode) {
            return sendJSON(res, 503, {
              status: "error",
              code: "STORAGE_UNAVAILABLE",
              message: "Durable verification token storage is not initialized. Please try again later.",
            });
          }
          // In-memory fallback for test harnesses without database
          const storeRes = inMemoryEmailStore.requestVerification(address);
          if (storeRes.rateLimited) {
            return sendJSON(res, 429, {
              status: "error",
              code: "RATE_LIMITED",
              message: `Please wait ${storeRes.retryAfterSeconds} seconds before requesting another code.`,
              resend_after_seconds: storeRes.retryAfterSeconds,
            });
          }
          code = storeRes.code;
          token = storeRes.token;
          resendAfter = storeRes.resendAfterSeconds;
        }

        // Deliver email via SMTP
        const smtpResult = await smtpSender({
          to: address,
          code,
          token,
          dev: isTestMode,
        });

        if (!smtpResult || smtpResult.accepted === false) {
          throw new Error(`SMTP_DELIVERY_FAILED: ${smtpResult ? smtpResult.error : "Unknown delivery error"}`);
        }

        return sendJSON(res, 200, {
          status: "success",
          message: "Verification code sent to your email.",
          resend_after_seconds: resendAfter,
          code_length: 4,
          dev_code: isTestMode ? code : undefined,
        });
      } catch (err) {
        console.error("❌ Email verify-request error:", err.message || err);
        return sendJSON(res, 500, {
          status: "error",
          code: "EMAIL_DELIVERY_FAILED",
          message: "Unable to send verification code. Please try again.",
        });
      }
    }

    // ----------------------------------------------------
    // EMAIL AUTH: VERIFY CODE & SIGN IN / ONBOARD
    // ----------------------------------------------------
    if (req.method === "POST" && pathname === "/api/auth/email/verify") {
      let b;
      try {
        b = await getBody(req);
      } catch {
        return sendJSON(res, 400, { status: "error", code: "INVALID_REQUEST", message: "Malformed request body." });
      }

      const address = String(b.email || "").trim().toLowerCase();
      const codeOrToken = String(b.code || b.token || "").trim();
      const name = String(b.name || "").trim();

      if (!isValidEmail(address)) {
        return sendJSON(res, 400, { status: "error", code: "INVALID_EMAIL", message: "A valid email address is required." });
      }
      if (!codeOrToken) {
        return sendJSON(res, 400, { status: "error", code: "CODE_REQUIRED", message: "Verification code is required." });
      }

      try {
        const hasTable = await checkEmailTableExists();
        let verificationPassed = false;

        if (hasTable) {
          const client = await pool.connect();
          try {
            await client.query("BEGIN");
            const q = await client.query(
              `SELECT id, token_hash, expires_at, used_at, attempt_count
               FROM customer_email_verification_tokens
               WHERE LOWER(email) = LOWER($1) AND used_at IS NULL AND expires_at > NOW()
               ORDER BY created_at DESC
               LIMIT 1
               FOR UPDATE`,
              [address]
            );

            if (q.rows.length === 0) {
              await client.query("ROLLBACK");
              return sendJSON(res, 400, {
                status: "error",
                code: "CODE_EXPIRED",
                message: "Verification code has expired or was not requested. Please request a new code.",
              });
            }

            const row = q.rows[0];
            if (row.attempt_count >= 5) {
              await client.query("ROLLBACK");
              return sendJSON(res, 400, {
                status: "error",
                code: "TOO_MANY_ATTEMPTS",
                message: "Too many failed attempts. Please request a new code.",
              });
            }

            const candidateHash = hashEmailToken(codeOrToken);
            if (!timingSafeMatch(row.token_hash, candidateHash)) {
              await client.query(
                "UPDATE customer_email_verification_tokens SET attempt_count = attempt_count + 1 WHERE id = $1",
                [row.id]
              );
              await client.query("COMMIT");
              const remaining = Math.max(0, 4 - row.attempt_count);
              return sendJSON(res, 400, {
                status: "error",
                code: "INVALID_CODE",
                remaining_attempts: remaining,
                message: remaining > 0 ? `Incorrect verification code. ${remaining} attempt(s) remaining.` : "Incorrect verification code. Maximum attempts reached.",
              });
            }

            // Mark consumed
            await client.query(
              "UPDATE customer_email_verification_tokens SET used_at = NOW() WHERE id = $1",
              [row.id]
            );
            await client.query("COMMIT");
            verificationPassed = true;
          } catch (e) {
            await client.query("ROLLBACK").catch(() => {});
            throw e;
          } finally {
            client.release();
          }
        } else {
          // If in live mode, require durable table - never silently fall back
          if (isLiveMode) {
            return sendJSON(res, 503, {
              status: "error",
              code: "STORAGE_UNAVAILABLE",
              message: "Durable verification token storage is not initialized. Please try again later.",
            });
          }
          // In-memory verification for test harnesses without database
          const vRes = inMemoryEmailStore.verifyCode(address, codeOrToken);
          if (!vRes.ok) {
            return sendJSON(res, 400, {
              status: "error",
              code: vRes.error,
              remaining_attempts: vRes.remainingAttempts,
              message: vRes.message,
            });
          }
          verificationPassed = true;
        }

        if (!verificationPassed) {
          return sendJSON(res, 400, { status: "error", code: "VERIFICATION_FAILED", message: "Verification failed." });
        }

        // Account resolution or registration
        const authResult = await resolveOrCreateCustomer({
          email: address,
          fullName: name,
          req,
          channel: "email_verification",
        });

        return sendJSON(res, 200, {
          status: "success",
          is_new_user: authResult.isNewUser,
          token: authResult.token,
          user: authResult.user,
        });
      } catch (err) {
        console.error("❌ Email verify error:", err.message || err);
        const statusCode = err.statusCode || 500;
        return sendJSON(res, statusCode, {
          status: "error",
          code: err.code || "AUTH_VERIFY_ERROR",
          message: err.message || "Unable to verify code. Please try again.",
        });
      }
    }

    // PUT /api/auth/username — G05 Public Handle Setup & Verification
    if (req.method === "PUT" && pathname === "/api/auth/username") {
      try {
        let sessionUser = null;
        if (typeof getSessionUserFromRequest === "function") {
          sessionUser = await getSessionUserFromRequest(req).catch(() => null);
        }
        if (!sessionUser?.id) {
          const authHdr = String(req.headers.authorization || "");
          const token = authHdr.toLowerCase().startsWith("bearer ") ? authHdr.slice(7).trim() : "";
          if (token && pool && typeof pool.query === "function") {
            const sessRes = await pool.query(
              `SELECT user_id AS id FROM user_sessions WHERE (session_token = $1 OR session_token_hash = encode(sha256($1::bytea), 'hex')) AND is_active = TRUE LIMIT 1`,
              [token]
            );
            sessionUser = sessRes.rows[0];
          }
        }
        if (!sessionUser?.id) {
          return sendJSON(res, 401, { status: "error", message: "Please sign in again to set your username." });
        }

        const body = await getBody(req);
        const rawUsername = clean(body.username ?? body.public_username ?? body.publicUsername ?? "");
        const username = rawUsername.trim().toLowerCase().replace(/^@+/, "");
        if (!username || !/^[a-z0-9._]{3,30}$/.test(username)) {
          return sendJSON(res, 400, {
            status: "error",
            code: "INVALID_USERNAME",
            message: "Username must be 3–30 characters using lowercase letters, numbers, dot or underscore",
          });
        }
        const reserved = new Set(["admin", "howdi", "support", "help", "official", "security", "payments", "hpay", "root", "system"]);
        if (reserved.has(username)) {
          return sendJSON(res, 409, { status: "error", code: "RESERVED_USERNAME", message: "That username is reserved" });
        }

        const uid = Number(sessionUser.id);
        if (pool && typeof pool.query === "function") {
          const taken = (await pool.query(
            "SELECT 1 FROM howdi_connect_profiles WHERE LOWER(public_username) = LOWER($1) AND user_id <> $2 LIMIT 1",
            [username, uid]
          )).rows[0];
          if (taken) {
            return sendJSON(res, 409, { status: "error", code: "USERNAME_TAKEN", message: "Username is already taken" });
          }
          await pool.query(
            `INSERT INTO howdi_connect_profiles (user_id, public_username, updated_at)
             VALUES ($1, $2, NOW())
             ON CONFLICT (user_id) DO UPDATE SET public_username = EXCLUDED.public_username, updated_at = NOW()`,
            [uid, username]
          );
        }

        return sendJSON(res, 200, {
          status: "success",
          public_username: username,
          username,
          message: "Username updated successfully",
        });
      } catch (err) {
        console.error("❌ Username update error:", err.message || err);
        return sendJSON(res, 500, { status: "error", message: "Unable to update username" });
      }
    }

    return false;
  };
}

module.exports = { createCustomerAuthRoutes };
