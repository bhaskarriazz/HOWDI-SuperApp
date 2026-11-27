"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { createCustomerAuthRoutes } = require("../customer-auth-routes.cjs");
const { base64url } = require("../customer-auth-providers.cjs");
const { GOOGLE_ISSUER, findGoogleIdentity, linkGoogleIdentity } = require("../customer-auth-identities.cjs");

const clientId = "oauth-link-test.apps.googleusercontent.com";
const validSessionUuid = "b8b8b381-cbe5-4e82-8ecf-1b31a94ee8d2";
const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "oauth-link-test-kid", alg: "RS256", use: "sig" };

function signJwt(payload) {
  const header = base64url(JSON.stringify({ alg: "RS256", kid: jwk.kid, typ: "JWT" }));
  const claims = base64url(JSON.stringify(payload));
  const input = `${header}.${claims}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(input);
  return `${input}.${signer.sign(privateKey).toString("base64url")}`;
}

function makePool({ schema = true, emailUser = null, identities = [], activeSession = true, auditFails = false, accountTypeCode = "CUSTOMER" } = {}) {
  const state = { identities: identities.map((x) => ({ ...x })), emailUser, activeSession, auditFails, accountTypeCode, events: [] };
  const pool = {
    async query(sql, values = []) {
      state.events.push({ sql: String(sql), values });
      if (String(sql).includes("to_regclass('public.customer_auth_identities')")) return { rows: [{ relation: schema ? "customer_auth_identities" : null }] };
      if (String(sql).includes("FROM customer_auth_identities i") && String(sql).includes("JOIN users u")) {
        const row = state.identities.find((x) => x.provider === values[0] && x.issuer === values[1] && x.subject === values[2]);
        return { rows: row ? [{ ...row.user, account_type_code: row.user.account_type_code || state.accountTypeCode }] : [] };
      }
      if (String(sql).includes("FROM users") && String(sql).includes("LOWER(email)")) return { rows: state.emailUser ? [{ ...state.emailUser }] : [] };
      if (String(sql).includes("SELECT public_username FROM howdi_connect_profiles")) return { rows: [{ public_username: "sample_user" }] };
      throw new Error(`Unexpected pool query in test: ${String(sql).slice(0, 100)}`);
    },
    async connect() {
      return {
        async query(sql, values = []) {
          const q = String(sql);
          state.events.push({ sql: q, values });
          if (/^BEGIN|^COMMIT|^ROLLBACK/.test(q)) return { rows: [] };
          if (q.includes("FROM user_sessions s") && q.includes("FOR UPDATE OF s")) return { rows: state.activeSession ? [{ id: values[0], account_type_code: state.accountTypeCode }] : [] };
          if (q.includes("SELECT user_id FROM customer_auth_identities") && q.includes("subject = $3")) {
            const found = state.identities.find((x) => x.provider === values[0] && x.issuer === values[1] && x.subject === values[2]);
            return { rows: found ? [{ user_id: found.userId }] : [] };
          }
          if (q.includes("SELECT subject FROM customer_auth_identities")) {
            const found = state.identities.find((x) => String(x.userId) === String(values[0]) && x.provider === values[1] && x.issuer === values[2]);
            return { rows: found ? [{ subject: found.subject }] : [] };
          }
          if (q.includes("INSERT INTO customer_auth_identities")) {
            const [userId, provider, issuer, subject] = values;
            const conflict = state.identities.some((x) =>
              (x.provider === provider && x.issuer === issuer && x.subject === subject) ||
              (String(x.userId) === String(userId) && x.provider === provider && x.issuer === issuer)
            );
            if (conflict) return { rows: [] };
            state.identities.push({ userId, provider, issuer, subject });
            return { rows: [{ user_id: userId }] };
          }
          if (q.includes("INSERT INTO user_security_events")) {
            if (state.auditFails) throw Object.assign(new Error("permission denied"), { code: "42501" });
            return { rows: [] };
          }
          throw new Error(`Unexpected client query in test: ${q.slice(0, 100)}`);
        },
        release() { state.events.push({ release: true }); },
      };
    },
  };
  return { pool, state };
}

function responseCapture() {
  return {
    statusCode: null,
    headers: null,
    body: null,
    writeHead(statusCode, headers) { this.statusCode = statusCode; this.headers = headers; },
    end(body) { this.body = body; },
  };
}

async function startGoogle(handler, path = "/api/auth/google/start", method = "GET", reqHeaders = {}) {
  const res = responseCapture();
  await handler({ method, url: path, headers: reqHeaders }, res, path);
  const data = res.statusCode === 200 && res.body ? JSON.parse(res.body) : null;
  const authorizationUrl = data?.authorization_url || res.headers?.Location;
  const cookie = res.headers?.["Set-Cookie"]?.split(";", 1)[0];
  return { res, authorizationUrl, cookie };
}

function signedIdentity(nonce, { sub = "google-subject-001", email = "owner@example.test" } = {}) {
  return signJwt({
    iss: GOOGLE_ISSUER,
    aud: clientId,
    sub,
    email,
    name: "Test Customer",
    email_verified: true,
    nonce,
    exp: Math.floor(Date.now() / 1000) + 600,
  });
}

function routeHarness({ pool, getSessionUserFromRequest, sessionCalls }) {
  const responses = [];
  const handler = createCustomerAuthRoutes({
    pool,
    sendJSON(res, statusCode, body) { responses.push({ statusCode, body }); return true; },
    getBody: async () => ({}),
    createUserSession: async (id) => { sessionCalls.count++; return { token: `session-${id}` }; },
    getSessionUserFromRequest,
    config: { NODE_ENV: "production", HOWDI_GOOGLE_OAUTH_CLIENT_ID: clientId, HOWDI_GOOGLE_OAUTH_CLIENT_SECRET: "test-only" },
    jwks: { keys: [jwk] },
    tokenExchangeAdapter: async () => ({ id_token: signedIdentity(routeHarness.nonce) }),
  });
  return { handler, responses };
}

routeHarness.nonce = null;

(async () => {
  // Linked login resolves by immutable (provider, issuer, subject) and never by email.
  {
    const user = { id: 12, full_name: "Existing", email: "owner@example.test", role: "customer", is_active: true, account_status: "ACTIVE", account_type_id: 1 };
    const { pool, state } = makePool({ identities: [{ userId: 12, provider: "google", issuer: GOOGLE_ISSUER, subject: "google-subject-001", user }] });
    const sessionCalls = { count: 0 };
    const { handler, responses } = routeHarness({ pool, sessionCalls });
    const started = await startGoogle(handler);
    routeHarness.nonce = new URL(started.authorizationUrl).searchParams.get("nonce");
    const callback = responseCapture();
    await handler({ method: "GET", url: `/api/auth/google/callback?state=${new URL(started.authorizationUrl).searchParams.get("state")}&code=valid`, headers: { accept: "application/json", cookie: started.cookie } }, callback, "/api/auth/google/callback");
    assert.equal(responses.at(-1).statusCode, 200);
    assert.equal(responses.at(-1).body.user.email, "owner@example.test");
    assert.equal(responses.at(-1).body.token, "session-12");
    assert.equal(sessionCalls.count, 1);
    assert.ok(state.events.some((e) => e.values?.[2] === "google-subject-001"));
  }

  // Existing HOWDI email without a provider binding returns a link-required result, no session.
  {
    const { pool } = makePool({ emailUser: { id: 13, full_name: "Email Account", email: "owner@example.test", is_active: true, account_status: "ACTIVE" } });
    const sessionCalls = { count: 0 };
    const { handler, responses } = routeHarness({ pool, sessionCalls });
    const started = await startGoogle(handler);
    const startUrl = new URL(started.authorizationUrl);
    routeHarness.nonce = startUrl.searchParams.get("nonce");
    const callback = responseCapture();
    await handler({ method: "GET", url: `/api/auth/google/callback?state=${startUrl.searchParams.get("state")}&code=valid`, headers: { accept: "application/json", cookie: started.cookie } }, callback, "/api/auth/google/callback");
    assert.equal(responses.at(-1).statusCode, 409);
    assert.equal(responses.at(-1).body.code, "GOOGLE_ACCOUNT_LINK_REQUIRED");
    assert.equal(sessionCalls.count, 0);
  }

  // Authenticated linking binds the verified subject to the user of a current server session only.
  {
    const { pool, state } = makePool();
    const sessionCalls = { count: 0 };
    const getSessionUserFromRequest = async (req) => req.headers.authorization === "Bearer current-session"
      ? Object.defineProperty({ id: 15 }, "__sr04SessionId", { value: validSessionUuid })
      : null;
    const { handler, responses } = routeHarness({ pool, getSessionUserFromRequest, sessionCalls });
    const started = await startGoogle(handler, "/api/auth/google/link/start", "POST", { authorization: "Bearer current-session" });
    assert.equal(started.res.statusCode, 200);
    assert.equal(started.cookie, undefined, "linking must not depend on cross-origin cookies");
    assert.equal(started.res.headers["Access-Control-Allow-Origin"], "*", "link-start must be browser-callable with explicit Bearer auth");
    const url = new URL(started.authorizationUrl);
    routeHarness.nonce = url.searchParams.get("nonce");
    const callback = responseCapture();
    await handler({ method: "GET", url: `/api/auth/google/callback?state=${url.searchParams.get("state")}&code=valid`, headers: { accept: "application/json" } }, callback, "/api/auth/google/callback");
    assert.equal(responses.at(-1).statusCode, 200);
    assert.deepEqual(responses.at(-1).body, { status: "success", provider: "google", linked: true, already_linked: false });
    assert.equal(state.identities.length, 1);
    assert.equal(state.identities[0].userId, "15");
    assert.equal(state.identities[0].subject, "google-subject-001");
    assert.ok(state.events.some((e) => e.values?.[0] === validSessionUuid), "UUID session ID must reach the active-session SQL check");
    const audit = state.events.find((e) => e.sql?.includes("INSERT INTO user_security_events"));
    assert.deepEqual(audit.values, ["15"]);
    assert.match(audit.sql, /GOOGLE_PROVIDER_LINKED/);
    assert.doesNotMatch(audit.sql, /subject|email/i, "audit entry must not include provider subject or email");
    assert.equal(sessionCalls.count, 0, "linking must not create or switch the signed-in session");
  }

  // A cross-origin link start remains unusable without the caller's HOWDI Bearer session.
  {
    const { pool } = makePool();
    const sessionCalls = { count: 0 };
    const getSessionUserFromRequest = async (req) => req.headers.authorization === "Bearer current-session"
      ? Object.defineProperty({ id: 15 }, "__sr04SessionId", { value: validSessionUuid })
      : null;
    const { handler, responses } = routeHarness({ pool, getSessionUserFromRequest, sessionCalls });
    await handler({ method: "POST", url: "/api/auth/google/link/start", headers: {} }, responseCapture(), "/api/auth/google/link/start");
    assert.equal(responses.at(-1).statusCode, 401);
    assert.equal(responses.at(-1).body.code, "SESSION_REQUIRED");
  }

  // The live user_sessions.id is UUID; a numeric placeholder cannot initiate linking.
  {
    const { pool } = makePool();
    const sessionCalls = { count: 0 };
    const getSessionUserFromRequest = async () => Object.defineProperty({ id: 15 }, "__sr04SessionId", { value: 88 });
    const { handler, responses } = routeHarness({ pool, getSessionUserFromRequest, sessionCalls });
    await handler({ method: "POST", url: "/api/auth/google/link/start", headers: { authorization: "Bearer current-session" } }, responseCapture(), "/api/auth/google/link/start");
    assert.equal(responses.at(-1).statusCode, 401);
    assert.equal(responses.at(-1).body.code, "SESSION_REQUIRED");
  }

  // Missing, expired, mismatched, and cross-account link attempts fail closed.
  {
    const { pool } = makePool({ activeSession: false });
    await assert.rejects(
      linkGoogleIdentity(pool, { userId: 15, sessionId: validSessionUuid, subject: "google-subject-001" }),
      (error) => error.code === "GOOGLE_LINK_SESSION_EXPIRED" && error.statusCode === 401
    );
  }
  {
    const { pool, state } = makePool({ accountTypeCode: "ADMIN" });
    await assert.rejects(
      linkGoogleIdentity(pool, { userId: 15, sessionId: validSessionUuid, subject: "google-subject-001" }),
      (error) => error.code === "CUSTOMER_ACCOUNT_REQUIRED" && error.statusCode === 403
    );
    assert.equal(state.events.some((event) => event.sql?.includes("INSERT INTO customer_auth_identities")), false,
      "non-Customer accounts must not persist a Google identity link");
  }
  {
    const { pool } = makePool({ identities: [{ userId: 20, provider: "google", issuer: GOOGLE_ISSUER, subject: "google-subject-001" }] });
    await assert.rejects(
      linkGoogleIdentity(pool, { userId: 15, sessionId: validSessionUuid, subject: "google-subject-001" }),
      (error) => error.code === "GOOGLE_IDENTITY_ALREADY_LINKED" && error.statusCode === 409
    );
  }
  {
    const { pool } = makePool({ identities: [{ userId: 15, provider: "google", issuer: GOOGLE_ISSUER, subject: "different-subject" }] });
    await assert.rejects(
      linkGoogleIdentity(pool, { userId: 15, sessionId: validSessionUuid, subject: "google-subject-001" }),
      (error) => error.code === "GOOGLE_PROVIDER_ALREADY_LINKED" && error.statusCode === 409
    );
  }
  {
    const { pool } = makePool({ schema: false });
    await assert.rejects(
      linkGoogleIdentity(pool, { userId: 15, sessionId: validSessionUuid, subject: "google-subject-001" }),
      (error) => error.code === "GOOGLE_IDENTITY_STORAGE_UNAVAILABLE" && error.statusCode === 503
    );
    assert.equal(await findGoogleIdentity(pool, "google-subject-001").catch(() => null), null);
  }

  await assert.rejects(
    linkGoogleIdentity(makePool().pool, { userId: 15, sessionId: 88, subject: "google-subject-001" }),
    (error) => error.code === "GOOGLE_LINK_INVALID"
  );

  {
    const { pool, state } = makePool({ auditFails: true });
    await assert.rejects(
      linkGoogleIdentity(pool, { userId: 15, sessionId: validSessionUuid, subject: "google-subject-001" }),
      (error) => error.code === "GOOGLE_IDENTITY_AUDIT_UNAVAILABLE" && error.statusCode === 503
    );
    assert.ok(state.events.some((e) => e.sql === "ROLLBACK"), "audit failure must roll back the provider binding transaction");
  }

  console.log("customer-oauth-identity-linking: 11 focused scenarios passed");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
