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
const {
  hasGoogleIdentitySchema,
  findGoogleIdentity,
  insertGoogleIdentity,
  linkGoogleIdentity,
  validSessionId,
  validSubject,
} = require("./customer-auth-identities.cjs");

const pendingGoogleStates = new Map();
const inMemoryEmailStore = new CustomerEmailTokenStore();
const GOOGLE_BROWSER_COOKIE = "__Host-howdi-oauth";
const GOOGLE_STATE_MAX_AGE_SECONDS = 10 * 60;

function googleBrowserBinding(req) {
  const prefix = `${GOOGLE_BROWSER_COOKIE}=`;
  const matches = String(req.headers.cookie || "").split(";")
    .map((part) => part.trim()).filter((part) => part.startsWith(prefix));
  if (matches.length !== 1) return null;
  const value = matches[0].slice(prefix.length);
  return /^[a-f0-9]{64}$/.test(value) ? value : null;
}

function scriptString(value) {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function writeGoogleBrowserCallback(res, { token, user, isNewUser = false }) {
  const nonce = crypto.randomBytes(24).toString("base64");
  const nextPath = isNewUser ? "/onboarding/pillars" : "/";
  const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Signing into HOWDI...</title></head>
<body>
<p>Signing in...</p>
<script nonce="${nonce}">
  try {
    localStorage.setItem("howdiSessionToken", ${scriptString(token)});
    localStorage.setItem("howdiUser", ${scriptString(JSON.stringify(user))});
  } catch (e) {}
  window.location.replace(${scriptString(nextPath)});
</script>
</body>
</html>`;
  res.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`,
  });
  res.end(html);
  return true;
}

function writeGoogleLinkCallback(res) {
  res.writeHead(302, {
    Location: "/?auth_notice=google_linked",
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
  });
  res.end();
  return true;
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
  getSessionUserFromRequest,
}) {
  const _rawSendJSON = sendJSON;
  sendJSON = (res, statusCode, data) => {
    _rawSendJSON(res, statusCode, data);
    return true;
  };
  const cfg = googleConfig(config);
  const smtpSender = smtp || createCustomerSmtpSender();
  const isDevMode = config.NODE_ENV !== "production";
  const isTestMode = config.NODE_ENV === "test";
  const isLiveMode = config.NODE_ENV === "production" || (!isTestMode && Boolean(pool));

  async function sessionForExistingCustomer(user, { req, channel }) {
    if (user.is_active === false || (user.account_status && user.account_status !== "ACTIVE")) {
      throw { statusCode: 403, code: "ACCOUNT_INACTIVE", message: "This account is inactive or suspended." };
    }
    let publicUsername = null;
    try {
      const prof = await pool.query(
        "SELECT public_username FROM howdi_connect_profiles WHERE user_id = $1 LIMIT 1",
        [user.id]
      );
      if (prof.rows.length > 0 && prof.rows[0].public_username) publicUsername = prof.rows[0].public_username;
    } catch {}
    const session = await createUserSession(user.id, req);
    if (typeof logSecurityEvent === "function") {
      await logSecurityEvent({ userId: user.id, eventType: "LOGIN_SUCCESS", eventMessage: `Customer logged in via ${channel}`, req }).catch(() => {});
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
      },
    };
  }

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
  async function resolveOrCreateCustomer({ email, fullName, req, channel, googleSubject = null }) {
    const normEmail = email.toLowerCase().trim();
    if (!pool || typeof pool.query !== "function") {
      // Mock / standalone mode for unit testing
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

    // Google login is keyed by the verified provider subject, never by email alone.
    let existing;
    if (channel === "google_oauth") {
      if (!validSubject(googleSubject)) {
        throw { statusCode: 401, code: "GOOGLE_IDENTITY_INVALID", message: "Google identity is invalid." };
      }
      if (!(await hasGoogleIdentitySchema(pool))) {
        throw { statusCode: 503, code: "GOOGLE_IDENTITY_STORAGE_UNAVAILABLE", message: "Google sign-in is not initialized." };
      }
      const linked = await findGoogleIdentity(pool, googleSubject);
      if (linked) {
        if (String(linked.account_type_code || "").trim().toUpperCase() !== "CUSTOMER") {
          throw {
            statusCode: 403,
            code: "CUSTOMER_ACCOUNT_REQUIRED",
            message: "Google sign-in is available only for Customer accounts.",
          };
        }
        existing = { rows: [linked] };
      } else {
        existing = await pool.query(
          `SELECT id, full_name, email, phone, role, is_active, account_status, account_type_id, howdi_id, master_id
             FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
          [normEmail]
        );
        if (existing.rows.length) {
          throw {
            statusCode: 409,
            code: "GOOGLE_ACCOUNT_LINK_REQUIRED",
            message: "Sign in to the existing HOWDI account and link Google from its security settings.",
          };
        }
      }
    } else {
      existing = await pool.query(
        `SELECT id, full_name, email, phone, role, is_active, account_status, account_type_id, howdi_id, master_id
           FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
        [normEmail]
      );
    }

    if (existing.rows.length > 0) {
      return sessionForExistingCustomer(existing.rows[0], { req, channel });
    }

    // 2. Create new customer user transactionally
    const client = await pool.connect();
    let clientReleased = false;
    try {
      await client.query("BEGIN");

      // Resolve the active Customer type from authoritative reference data.
      const atRes = await client.query(
        "SELECT id FROM account_types WHERE code = 'CUSTOMER' AND is_active = TRUE LIMIT 1"
      );
      if (!atRes.rows.length || !atRes.rows[0].id) {
        throw {
          statusCode: 503,
          code: "CUSTOMER_ACCOUNT_TYPE_UNAVAILABLE",
          message: "Customer account creation is temporarily unavailable.",
        };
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
         RETURNING id, full_name, email, phone, howdi_id, identity_uuid, account_type_id, account_status, role, is_active`,
        [displayName, normEmail, howdiId, identityUuid, accountTypeId]
      );

      const newUser = insertRes.rows[0];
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

      if (channel === "google_oauth") {
        await insertGoogleIdentity(client, newUser.id, googleSubject);
      }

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
        },
      };
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      if (channel === "google_oauth" && (err.code === "23505" || err.code === "GOOGLE_IDENTITY_CONFLICT")) {
        const linked = await findGoogleIdentity(client, googleSubject).catch(() => null);
        if (linked) {
          client.release();
          clientReleased = true;
          return sessionForExistingCustomer(linked, { req, channel });
        }
        const emailOwner = await client.query(
          `SELECT id FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
          [normEmail]
        ).catch(() => ({ rows: [] }));
        if (emailOwner.rows.length) {
          throw {
            statusCode: 409,
            code: "GOOGLE_ACCOUNT_LINK_REQUIRED",
            message: "Sign in to the existing HOWDI account and link Google from its security settings.",
          };
        }
      }
      throw err;
    } finally {
      if (!clientReleased) client.release();
    }
  }

  return async function handle(req, res, pathname) {
    // ----------------------------------------------------
    // GOOGLE OAUTH: START
    // ----------------------------------------------------
    const googleLoginStart = req.method === "GET" && pathname === "/api/auth/google/start";
    const googleLinkStart = req.method === "POST" && pathname === "/api/auth/google/link/start";
    if (googleLoginStart || googleLinkStart) {
      let linkContext = null;
      if (googleLinkStart) {
        const activeSession = typeof getSessionUserFromRequest === "function"
          ? await getSessionUserFromRequest(req).catch(() => null)
          : null;
        const userId = activeSession?.id;
        const sessionId = activeSession?.__sr04SessionId;
        if (!userId || !validSessionId(sessionId)) {
          return sendJSON(res, 401, { status: "error", code: "SESSION_REQUIRED", message: "Sign in before linking Google." });
        }
        if (!(await hasGoogleIdentitySchema(pool))) {
          return sendJSON(res, 503, { status: "error", code: "GOOGLE_IDENTITY_STORAGE_UNAVAILABLE", message: "Google account linking is not initialized." });
        }
        linkContext = { userId: String(userId), sessionId: String(sessionId) };
      } else if (pool && !(await hasGoogleIdentitySchema(pool))) {
        if (req.headers.accept?.includes("application/json")) {
          return sendJSON(res, 503, { status: "error", code: "GOOGLE_IDENTITY_STORAGE_UNAVAILABLE", message: "Google sign-in is not initialized." });
        }
        res.writeHead(302, { Location: "/?auth_error=google_identity_storage_unavailable", "Cache-Control": "no-store" });
        res.end();
        return true;
      }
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
      // Login callbacks require the browser cookie. Linking starts from an
      // authenticated Bearer request and binds the state to the active HOWDI
      // user/session; it deliberately does not depend on cross-origin cookies.
      const browserBinding = googleLinkStart ? null : (googleBrowserBinding(req) || crypto.randomBytes(32).toString("hex"));
      const now = Date.now();
      pendingGoogleStates.set(state, {
        pkce, nonce, browserBinding, createdAt: now,
        intent: googleLinkStart ? "link" : "login",
        linkUserId: linkContext?.userId || null,
        linkSessionId: linkContext?.sessionId || null,
      });

      for (const [st, val] of pendingGoogleStates.entries()) {
        if (now - val.createdAt > GOOGLE_STATE_MAX_AGE_SECONDS * 1000) {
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

      res.writeHead(googleLinkStart ? 200 : 302, {
        Location: u.toString(),
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
        ...(googleLinkStart ? {
          "Content-Type": "application/json; charset=utf-8",
          "Access-Control-Allow-Origin": "*",
        } : {
          "Set-Cookie": `${GOOGLE_BROWSER_COOKIE}=${browserBinding}; Max-Age=${GOOGLE_STATE_MAX_AGE_SECONDS}; Path=/; Secure; HttpOnly; SameSite=Lax`,
        }),
      });
      res.end(googleLinkStart ? JSON.stringify({ status: "success", authorization_url: u.toString() }) : undefined);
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
      const p = state && pendingGoogleStates.get(state);
      const browserBinding = googleBrowserBinding(req);
      const sameBrowser = Boolean(p && p.browserBinding && browserBinding && timingSafeMatch(browserBinding, p.browserBinding));
      // Account linking is authorized by the initiating HOWDI bearer session
      // and its opaque, one-time OAuth state. The callback then revalidates
      // that exact session in the database before writing the provider link.
      const stateBound = Boolean(p && (p.intent === "link" || sameBrowser));
      const expired = p && Date.now() - p.createdAt > GOOGLE_STATE_MAX_AGE_SECONDS * 1000;

      if (errParam) {
        if (stateBound || expired) pendingGoogleStates.delete(state);
        if (req.headers.accept?.includes("application/json")) {
          return sendJSON(res, 400, {
            status: "error",
            code: "GOOGLE_OAUTH_ERROR",
            message: "Google sign-in did not complete.",
          });
        }
        res.writeHead(302, { Location: "/?auth_error=google_oauth_failed", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
        res.end();
        return true;
      }

      if (!stateBound || expired || !code) {
        if (expired) pendingGoogleStates.delete(state);
        return sendJSON(res, 400, {
          status: "error",
          code: "GOOGLE_OAUTH_INVALID",
          message: "Google sign-in session expired or invalid. Please try again.",
        });
      }

      pendingGoogleStates.delete(state);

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
        if (!validSubject(verified.user?.sub)) {
          return sendJSON(res, 401, {
            status: "error",
            code: "GOOGLE_IDENTITY_INVALID",
            message: "Google identity is invalid.",
          });
        }

        if (p.intent === "link") {
          const link = await linkGoogleIdentity(pool, {
            userId: p.linkUserId,
            sessionId: p.linkSessionId,
            subject: verified.user.sub,
          });
          if (req.headers.accept?.includes("application/json")) {
            return sendJSON(res, 200, { status: "success", provider: "google", linked: true, already_linked: link.alreadyLinked });
          }
          return writeGoogleLinkCallback(res);
        }

        // Resolve by immutable OIDC subject. An email match alone must never link identities.
        const authResult = await resolveOrCreateCustomer({
          email: verified.user.email,
          fullName: verified.user.name,
          googleSubject: verified.user.sub,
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

        return writeGoogleBrowserCallback(res, authResult);
      } catch (err) {
        if (err?.statusCode === 403 && err.code === "ACCOUNT_INACTIVE") {
          return sendJSON(res, 403, {
            status: "error",
            code: "ACCOUNT_INACTIVE",
            message: "This account is inactive or suspended.",
          });
        }
        if (err?.statusCode && [
          "GOOGLE_ACCOUNT_LINK_REQUIRED",
          "GOOGLE_IDENTITY_ALREADY_LINKED",
          "GOOGLE_PROVIDER_ALREADY_LINKED",
          "CUSTOMER_ACCOUNT_REQUIRED",
          "CUSTOMER_ACCOUNT_TYPE_UNAVAILABLE",
          "GOOGLE_LINK_SESSION_EXPIRED",
          "GOOGLE_IDENTITY_STORAGE_UNAVAILABLE",
          "GOOGLE_IDENTITY_AUDIT_UNAVAILABLE",
        ].includes(err.code)) {
          if (!req.headers.accept?.includes("application/json")) {
            const authError = err.code.toLowerCase();
            res.writeHead(302, {
              Location: `/?auth_error=${encodeURIComponent(authError)}`,
              "Cache-Control": "no-store",
              "Referrer-Policy": "no-referrer",
            });
            res.end();
            return true;
          }
          return sendJSON(res, err.statusCode, { status: "error", code: err.code, message: err.message });
        }
        console.error("Google callback failed");
        return sendJSON(res, 500, {
          status: "error",
          code: "GOOGLE_AUTH_FAILED",
          message: "Failed to complete Google sign-in.",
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
          dev: isDevMode,
        });

        if (!smtpResult || smtpResult.accepted === false) {
          throw new Error(`SMTP_DELIVERY_FAILED: ${smtpResult ? smtpResult.error : "Unknown delivery error"}`);
        }

        return sendJSON(res, 200, {
          status: "success",
          message: "Verification code sent to your email.",
          resend_after_seconds: resendAfter,
          code_length: 4,
          dev_code: isDevMode ? code : undefined,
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

module.exports = { createCustomerAuthRoutes, writeGoogleBrowserCallback };
