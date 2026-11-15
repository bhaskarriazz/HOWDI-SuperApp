"use strict";
// PROPOSAL-ONLY PURE TESTS: no database, runtime, migration, source write or patch apply.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const cp = require("node:child_process");
const crypto = require("node:crypto");
const BASE = "d7062b2ac2f7e954dfea5b9845cf86241ffdd23d";
const BLOB = "5e7625f74237bcd72385a5410804cfc3e2649ab7";
const TARGET = "backend/preview-referrals.cjs";
const repo = process.env.WAVE5_SOURCE_REPO || path.resolve(__dirname, "../../../howdi-source/work/q004-wave4-release");
const git = args => cp.execFileSync("git", ["-C", repo, ...args], { encoding: "utf8", windowsHide: true, maxBuffer: 32 * 1024 * 1024 });
const original = git(["show", BASE + ":" + TARGET]);
const patch = fs.readFileSync(path.join(__dirname, "preview-referrals-wave5.proposed.patch"), "utf8");
const server = git(["show", BASE + ":backend/server.js"]);
function blob(source) {
  const bytes = Buffer.from(source);
  return crypto.createHash("sha1").update(Buffer.from("blob " + bytes.length + "\0")).update(bytes).digest("hex");
}
function patchInMemory(source, diff) {
  assert.match(diff, /^diff --git a\/backend\/preview-referrals\.cjs b\/backend\/preview-referrals\.cjs\n/);
  assert.equal((diff.match(/^diff --git /gm) || []).length, 1);
  const lines = source.split("\n"), out = [], dl = diff.split("\n");
  let cursor = 0, hunks = 0;
  for (let i = 0; i < dl.length; i++) {
    const h = /^@@ -(\d+),(\d+) \+(\d+),(\d+) @@/.exec(dl[i]);
    if (!h) continue;
    hunks++;
    const start = Number(h[1]) - 1;
    assert.ok(start >= cursor);
    out.push(...lines.slice(cursor, start)); cursor = start;
    let removed = 0, added = 0;
    while (++i < dl.length) {
      const line = dl[i], type = line[0];
      if (![" ", "+", "-"].includes(type)) { i--; break; }
      if (type !== "+") { assert.equal(lines[cursor++], line.slice(1)); removed++; }
      if (type !== "-") { out.push(line.slice(1)); added++; }
    }
    assert.equal(removed, Number(h[2])); assert.equal(added, Number(h[4]));
  }
  assert.equal(hunks, 1);
  out.push(...lines.slice(cursor));
  return out.join("\n");
}
const proposed = patchInMemory(original, patch);
function load(source) {
  const context = { module: { exports: {} }, exports: {}, URL, process: { env: {} } };
  new vm.Script(source, { filename: TARGET }).runInNewContext(context);
  return context.module.exports;
}
const baseline = load(original), candidate = load(proposed);
const NAME = "cw2_q004_wave5_20261115_preview";
const env = Object.freeze({
  HOWDI_PREVIEW_REFERRALS_DISABLED: "1", MONEY_DISABLED: "true",
  HOWDI_Q004_DISPOSABLE_ACCEPTANCE: NAME, HOWDI_PREVIEW_SANDBOX: "1",
  HOWDI_PREVIEW_SCHEMA_READY: "1",
  DATABASE_URL: "postgresql://howdi_b0_runtime@127.0.0.1:55433/" + NAME,
});
const gate = config => candidate.createPreviewReferralGate(config || env);
const rejects = config => assert.throws(() => gate(config), /PREVIEW_REFERRAL_ISOLATION_REQUIRES_APPROVED_LOCAL_PREVIEW/);
function between(a, b) {
  const i = server.indexOf(a), j = server.indexOf(b, i + a.length);
  assert.ok(i >= 0 && j > i, a);
  return server.slice(i, j);
}

test("proposal is a single exact-base gate-only patch with valid syntax", () => {
  assert.equal(git(["rev-parse", BASE + ":" + TARGET]).trim(), BLOB);
  assert.equal(blob(original), BLOB);
  assert.match(patch, new RegExp("index " + BLOB + "\\.\\." + blob(proposed)));
  assert.doesNotThrow(() => new vm.Script(proposed));
  assert.equal(proposed.split("function blocks")[1], original.split("function blocks")[1]);
});

test("current canonical refuses the reserved disposable target; proposal permits its exact configuration", () => {
  assert.throws(() => baseline.createPreviewReferralGate(env), /REQUIRES_APPROVED_LOCAL_PREVIEW/);
  assert.equal(gate().disabled, true);
  assert.equal(gate({ ...env, DATABASE_URL: env.DATABASE_URL.replace("postgresql:", "postgres:") }).disabled, true);
});

test("disposable opt-in and every safety flag reject missing, false and non-exact values", () => {
  for (const key of ["HOWDI_Q004_DISPOSABLE_ACCEPTANCE", "HOWDI_PREVIEW_SANDBOX", "HOWDI_PREVIEW_SCHEMA_READY", "MONEY_DISABLED"]) {
    for (const value of [undefined, "", "0", "false", "TRUE", "1", "true", "other"]) {
      if (value === env[key]) continue;
      rejects({ ...env, [key]: value });
    }
  }
});

test("disposable rejects any other host, port, database, runtime identity or malformed URL", () => {
  for (const url of [
    "postgresql://howdi_b0_runtime@localhost:55433/" + NAME,
    "postgresql://howdi_b0_runtime@[::1]:55433/" + NAME,
    "postgresql://howdi_b0_runtime@db.example.test:55433/" + NAME,
    ...["55432", "5432", ""].map(p => "postgresql://howdi_b0_runtime@127.0.0.1" + (p ? ":" + p : "") + "/" + NAME),
    ...["howdi_b0_dba", "postgres", "fixture", "", "howdi_app"].map(u => "postgresql://" + (u ? u + "@" : "") + "127.0.0.1:55433/" + NAME),
    ...["cw2_q004_wave5_org_20261115_preview", NAME + "_other", "postgres", "production"].map(n => "postgresql://howdi_b0_runtime@127.0.0.1:55433/" + n),
    "https://howdi_b0_runtime@127.0.0.1:55433/" + NAME, "invalid",
  ]) rejects({ ...env, DATABASE_URL: url });
});

test("persistent named-preview behavior remains identical and needs no disposable opt-in", () => {
  const persistent = { HOWDI_PREVIEW_REFERRALS_DISABLED: "1", MONEY_DISABLED: "true", DATABASE_URL: "postgresql://fixture@127.0.0.1:55433/howdi_b0_preview" };
  assert.equal(gate(persistent).disabled, baseline.createPreviewReferralGate(persistent).disabled);
  for (const value of ["false", "TRUE", undefined]) {
    assert.throws(() => baseline.createPreviewReferralGate({ ...persistent, MONEY_DISABLED: value }));
    rejects({ ...persistent, MONEY_DISABLED: value });
  }
  for (const url of [persistent.DATABASE_URL.replace("55433", "55432"), persistent.DATABASE_URL.replace("127.0.0.1", "localhost")]) rejects({ ...persistent, DATABASE_URL: url });
});

test("normal non-preview default is unchanged and never enables isolation implicitly", () => {
  for (const value of [undefined, "", "0", "true"]) {
    const config = { DATABASE_URL: "invalid", HOWDI_PREVIEW_REFERRALS_DISABLED: value };
    for (const impl of [baseline, candidate]) {
      const g = impl.createPreviewReferralGate(config);
      assert.equal(g.disabled, false); assert.equal(g.blocks("/api/referrals/profile/me"), false);
      assert.equal(g.signupCode("opaque-input"), "opaque-input");
    }
  }
});

test("disabled disposable routes and signup attribution remain fail-closed", () => {
  for (const p of ["/api/referrals/profile/me", "/api/referrals/invites", "/api/referrals/1/complete", "/api/connect/spaces/1/referral", "/api/connect/posts/1/refer", "/api/connect/learning-referral", "/api/connect/creator-invites/redeem", "/api/shop/v162d/referrals", "/api/learn/v163c/referrals"]) {
    assert.equal(gate().blocks(p), true, p);
    assert.equal(gate().blocks(p.toUpperCase().replaceAll("/", "//")), true, p);
  }
  assert.equal(gate().blocks("/api/%72eferrals/profile/me?secret=excluded"), true);
  for (const p of ["/api/auth/login", "/api/auth/register", "/api/connect/feed"]) assert.equal(gate().blocks(p), false);
  for (const input of [undefined, "", "UNTRUSTED-ATTRIBUTION", { value: "arbitrary" }]) assert.equal(gate().signupCode(input), "");
  assert.equal(JSON.stringify(candidate.EXCLUDED_TABLES), JSON.stringify(baseline.EXCLUDED_TABLES));
  assert.equal(JSON.stringify(candidate.UNAVAILABLE), JSON.stringify(baseline.UNAVAILABLE));
});

test("existing server rejects bootstrap-only mode before Pool and allows only schema-ready gate", () => {
  const boundary = between('const previewReferrals = require("./preview-referrals.cjs")', "const pool = new Pool");
  const run = config => vm.runInNewContext(boundary, { require: () => candidate, process: { env: config } });
  assert.throws(() => run({ ...env, HOWDI_SCHEMA_BOOTSTRAP_ONLY: "1" }), /PREVIEW_CUSTOMER_SCHEMA_BASELINE_REQUIRED/);
  assert.throws(() => run({ ...env, HOWDI_PREVIEW_SCHEMA_READY: undefined }), /REQUIRES_APPROVED_LOCAL_PREVIEW/);
  assert.doesNotThrow(() => run(env));
  assert.doesNotThrow(() => run({}));
});

test("actual route boundary returns controlled 404 without body, identity or database access", async () => {
  const boundary = between("// Preview referral isolation runs before every dispatcher", "// V16 app.* compatibility routes");
  for (const pathname of ["/api/referrals/profile/me", "/api/connect/creator-invites/redeem"]) {
    const response = await vm.runInNewContext("(async () => {" + boundary + "})()", {
      previewReferrals: gate(), req: { url: pathname },
      res: { setHeader(k, v) { assert.equal(k, "Cache-Control"); assert.equal(v, "no-store"); } },
      requestURL: req => new URL(req.url, "https://beta.howdi.in"),
      sendJSON: (_res, status, body) => ({ status, body }),
    });
    assert.equal(response.status, 404);
    assert.equal(response.body.code, "PREVIEW_REFERRALS_UNAVAILABLE");
    assert.deepEqual(Object.keys(response.body), ["status", "code", "message"]);
  }
});
