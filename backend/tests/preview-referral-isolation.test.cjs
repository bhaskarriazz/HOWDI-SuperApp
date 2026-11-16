"use strict";
// Source-handler fixtures only: no database, HTTP listener, credentials or migrations.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const crypto = require("node:crypto");
const { createPreviewReferralGate, EXCLUDED_TABLES } = require("../preview-referrals.cjs");
const sr02 = require("../security-sr02.cjs");
const sr05 = require("../security-sr05.cjs");
const source = fs.readFileSync(require.resolve("../server.js"), "utf8");
const previewEnv = {
  HOWDI_PREVIEW_REFERRALS_DISABLED: "1", MONEY_DISABLED: "true",
  DATABASE_URL: "postgresql://fixture@127.0.0.1:55433/howdi_b0_preview",
};
const gate = () => createPreviewReferralGate(previewEnv);
const quiet = { log() {}, warn() {}, error() {} };
function between(start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, start);
  return source.slice(a, b);
}

test("isolation is opt-in and refuses any target outside the approved disposable configuration", () => {
  for (const value of [undefined, "", "0", "true"]) {
    assert.equal(createPreviewReferralGate({ HOWDI_PREVIEW_REFERRALS_DISABLED: value }).disabled, false);
  }
  assert.equal(gate().disabled, true);
  for (const url of ["postgresql://fixture@127.0.0.1:55432/howdi_b0_preview", "postgresql://fixture@db.example.test:55433/howdi_b0_preview", "postgresql://fixture@127.0.0.1:55433/production", "invalid"]) {
    assert.throws(() => createPreviewReferralGate({ ...previewEnv, DATABASE_URL: url }), /REQUIRES_APPROVED_LOCAL_PREVIEW/);
  }
  assert.throws(() => createPreviewReferralGate({ ...previewEnv, MONEY_DISABLED: "false" }), /REQUIRES_APPROVED_LOCAL_PREVIEW/);
});

test("referral operations fail closed while auth and unrelated collaboration routes are unaffected", () => {
  const unavailable = ["/api/referrals/profile/me", "/api/referrals/invites", "/api/referrals/1/complete", "/api/connect/spaces/1/referral", "/api/connect/posts/1/refer", "/api/connect/learning-referral", "/api/connect/creator-invites/redeem", "/api/shop/v162d/referrals", "/api/learn/v163c/referrals"];
  for (const path of unavailable) {
    assert.equal(gate().blocks(path), true, path);
    assert.equal(gate().blocks(path.toUpperCase().replaceAll("/", "//")), true, path);
    assert.equal(createPreviewReferralGate({}).blocks(path), false, path);
  }
  assert.equal(gate().blocks("/api/%72eferrals/profile/me?private=excluded"), true);
  for (const path of ["/api/auth/register", "/api/auth/login", "/api/auth/logout", "/api/connect/feed", "/api/connect/spaces/1/cohost-invites", "/api/connect/shared-collections/1/invite", "/api/rewards/me"]) assert.equal(gate().blocks(path), false, path);
});

test("blocked full preview initialization stops before Pool creation and any asynchronous DDL", () => {
  const boundary = between('const previewReferrals = require("./preview-referrals.cjs")', "const pool = new Pool");
  for (const env of [previewEnv, { ...previewEnv, HOWDI_SCHEMA_BOOTSTRAP_ONLY: "1" }, { ...previewEnv, HOWDI_PREVIEW_SCHEMA_READY: "1", HOWDI_SCHEMA_BOOTSTRAP_ONLY: "1" }]) {
    assert.throws(() => vm.runInNewContext(boundary, { require: () => ({ createPreviewReferralGate }), process: { env } }), /PREVIEW_CUSTOMER_SCHEMA_BASELINE_REQUIRED/);
  }
  for (const env of [{}, { ...previewEnv, HOWDI_PREVIEW_SCHEMA_READY: "1" }]) {
    vm.runInNewContext(boundary, { require: () => ({ createPreviewReferralGate }), process: { env } });
  }
});

test("actual request boundary responds without reading a body, identity or database", async () => {
  const boundary = between("// Preview referral isolation runs before every dispatcher", "// V16 app.* compatibility routes");
  for (const path of ["/api/referrals/profile/me", "/api/connect/creator-invites/redeem"]) {
    const context = {
      previewReferrals: gate(), req: { url: path },
      res: { setHeader(name, value) { assert.equal(name, "Cache-Control"); assert.equal(value, "no-store"); } },
      requestURL: req => new URL(req.url, "https://beta.howdi.in"),
      sendJSON: (_res, status, body) => ({ status, body }),
    };
    const response = await vm.runInNewContext(`(async () => {${boundary}})()`, context);
    assert.equal(response.status, 404);
    assert.equal(response.body.code, "PREVIEW_REFERRALS_UNAVAILABLE");
    assert.deepEqual(Object.keys(response.body), ["status", "code", "message"]);
  }
});

test("actual schema blocks skip all 12 referral tables and retain unrelated Shop/Learn DDL", async () => {
  const blocks = [...source.matchAll(/if \(!previewReferrals\.disabled\) \{[\s\S]*?\n        \}/g)].map(m => m[0]);
  const singles = [...source.matchAll(/if \(!previewReferrals\.disabled\) await pool\.query\(`[\s\S]*?`\);/g)].map(m => m[0]);
  assert.equal(blocks.length, 4);
  assert.equal(singles.length, 3);
  const mixed = [
    between("async function ensureShopFinalV162D(){", "runPreviewSchemaBootstrap(() => ensureShopFinalV162D())") + "await ensureShopFinalV162D();",
    between("async function ensureLearnEarnV163C(){", "runPreviewSchemaBootstrap(() => ensureLearnEarnV163C())") + "await ensureLearnEarnV163C();",
  ];
  const allQueries = [];
  for (const disabled of [true, false]) {
    const queries = [];
    const context = { previewReferrals: { disabled }, pool: { query: async sql => { queries.push(sql); return { rows: [] }; } }, console: quiet };
    for (const snippet of [...blocks, ...singles, ...mixed]) await vm.runInNewContext(`(async () => {${snippet}})()`, context);
    const sql = queries.join("\n");
    for (const table of EXCLUDED_TABLES) assert.equal(new RegExp(`\\b${table}\\b`).test(sql), !disabled, table);
    assert.match(sql, /CREATE TABLE IF NOT EXISTS howdi_shop_collections_v162d/);
    assert.match(sql, /CREATE TABLE IF NOT EXISTS howdi_live_classes_v163c/);
    allQueries.push(sql);
  }
  // Every referral CREATE in the actual source is covered by one of these executed boundaries.
  const covered = [...blocks, ...singles, ...mixed].join("\n");
  for (const match of source.matchAll(/CREATE TABLE IF NOT EXISTS\s+([a-z0-9_]*(?:referral|creator_invite)[a-z0-9_]*)/g)) {
    assert.ok(EXCLUDED_TABLES.includes(match[1]), match[1]);
    assert.ok(covered.includes(match[0]), match[0]);
  }
});

async function register({ disabled = true, referral = "UNTRUSTED-OPTIONAL", duplicate = false, password = "Paper lake comet 9!" } = {}) {
  const calls = [];
  const user = { id: 101, full_name: "Synthetic Preview", email: "fixture@example.test", account_type_id: 1, account_status: "ACTIVE", role: "customer" };
  const query = async (sql, params) => {
    calls.push({ sql, params });
    if (/FROM howdi_referral_codes/.test(sql)) return { rows: [{ user_id: 202, referral_code: "NORMAL-CODE" }] };
    if (/SELECT id, email, phone/.test(sql)) return { rows: duplicate ? [user] : [] };
    if (/FROM account_types/.test(sql)) return { rows: [{ id: 1 }] };
    if (/INSERT INTO identity_master/.test(sql)) return { rows: [{ id: 501 }] };
    if (/INSERT INTO users|UPDATE users/.test(sql)) return { rows: [user] };
    return { rows: [{ id: 601 }] };
  };
  const client = { query: async (sql, params) => /SELECT id FROM users WHERE howdi_id/.test(sql) ? { rows: [] } : query(sql, params), release() {} };
  const context = {
    previewReferrals: disabled ? gate() : createPreviewReferralGate({}),
    req: { method: "POST" }, res: {}, pathname: "/api/auth/register", pool: { connect: async () => client },
    getBody: async () => ({ name: user.full_name, email: user.email, password, referral_code: referral }),
    clean: v => String(v || "").trim(), sr02, sr05, crypto, console: quiet,
    customerId: () => "SYNTHETIC-INTERNAL", masterIdentityIdFromUserId: id => `fixture-${id}`,
    createUserSession: async (id, req) => { assert.equal(id, user.id); assert.equal(req.method, "POST"); return { token: "synthetic-session" }; },
    logSecurityEvent: async event => assert.equal(event.userId, user.id),
    sendJSON: (_res, status, body) => ({ status, body }), q004PreviewError: () => {},
  };
  const handler = between("// CUSTOMER REGISTER", "// CUSTOMER SECURITY — CHANGE PASSWORD");
  return { response: await vm.runInNewContext(`(async () => {${handler}})()`, context), calls };
}

test("actual signup handler creates account/session with optional referral input ignored in preview", async () => {
  const { response, calls } = await register();
  assert.equal(response.status, 201);
  assert.equal(response.body.token, "synthetic-session");
  assert.equal(response.body.referral.applied, false);
  assert.equal(response.body.referral.referral_code, null);
  assert.equal("id" in response.body.user, false);
  assert.ok(calls.some(c => /INSERT INTO user_roles/.test(c.sql)));
  assert.ok(calls.some(c => c.sql === "COMMIT"));
  assert.equal(calls.some(c => /referral/i.test(c.sql)), false);
});

test("signup password/duplicate guards and default attribution behavior remain intact", async () => {
  const weak = await register({ password: "weak" });
  assert.equal(weak.response.status, 400); assert.equal(weak.calls.length, 0);
  const duplicate = await register({ duplicate: true });
  assert.equal(duplicate.response.status, 409);
  assert.equal(duplicate.calls.some(c => /INSERT INTO users/.test(c.sql)), false);
  const normal = await register({ disabled: false });
  assert.equal(normal.response.status, 201);
  assert.equal(normal.response.body.referral.applied, true);
  assert.ok(normal.calls.some(c => /INSERT INTO howdi_referrals/.test(c.sql)));
  assert.ok(normal.calls.some(c => /INSERT INTO howdi_referral_events/.test(c.sql)));
});

test("existing account boundary continues to derive A/B identity solely from the authenticated session", async () => {
  const helper = between("async function k5eRequireSelf(req, res)", "// STAGE 2B SECURITY FIX: strips");
  const req = { url: "/api/privacy/preferences/me?user_id=999", body: { user_id: 999 }, headers: { "x-howdi-user-id": "999" } };
  for (const session of [{ id: 101 }, { id: 202 }, null]) {
    let status;
    const result = await vm.runInNewContext(`(async () => {${helper}; return k5eRequireSelf(req, {});})()`, {
      req, getSessionUserFromRequest: async actual => { assert.equal(actual, req); return session; },
      sendJSON: (_res, code) => { status = code; },
    });
    assert.equal(result, session ? session.id : null);
    assert.equal(status, session ? undefined : 401);
  }
});
