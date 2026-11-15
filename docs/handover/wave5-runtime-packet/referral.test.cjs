"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const cp = require("node:child_process");
const vm = require("node:vm");
const { planReferral, reverseReferral, blob, SOURCE_SHA, TARGET, BEFORE_BLOB, AFTER_BLOB, PATCH_SHA256 } = require("./referral.cjs");
const repo = path.resolve(__dirname, "../../..");
const git = args => cp.execFileSync("git", ["-C", repo, ...args], { maxBuffer: 32 * 1024 * 1024, windowsHide: true });
const source = git(["show", SOURCE_SHA + ":" + TARGET]);
const patch = fs.readFileSync(path.join(__dirname, "preview-referrals-wave5.proposed.patch"));
const result = planReferral(source, patch);
function load(buffer) {
  const context = { module: { exports: {} }, exports: {}, URL, process: { env: {} } };
  new vm.Script(buffer.toString("utf8")).runInNewContext(context);
  return context.module.exports;
}
const baseline = load(source), proposal = load(result.after);
const NAME = "cw2_q004_wave5_20261115_preview";
const config = { HOWDI_PREVIEW_REFERRALS_DISABLED: "1", MONEY_DISABLED: "true",
  HOWDI_Q004_DISPOSABLE_ACCEPTANCE: NAME, HOWDI_PREVIEW_SANDBOX: "1", HOWDI_PREVIEW_SCHEMA_READY: "1",
  DATABASE_URL: "postgresql://howdi_b0_runtime@127.0.0.1:55433/" + NAME };
const rejected = value => assert.throws(() => proposal.createPreviewReferralGate(value), /REQUIRES_APPROVED_LOCAL_PREVIEW/);

test("exact approved base and proposal bytes are pinned and planned without persistence", () => {
  assert.equal(blob(source), BEFORE_BLOB);
  assert.equal(result.beforeBlob, BEFORE_BLOB); assert.equal(result.afterBlob, AFTER_BLOB);
  assert.equal(result.patchSha, PATCH_SHA256); assert.equal(result.target, TARGET);
  assert.equal(result.persisted, false); assert.equal(result.direction, "apply");
  assert.ok(result.before.equals(source));
});
test("rollback reproduces only the exact approved original bytes", () => {
  const reversed = reverseReferral(result.after, patch);
  assert.ok(reversed.after.equals(source));
  assert.equal(reversed.beforeBlob, AFTER_BLOB); assert.equal(reversed.afterBlob, BEFORE_BLOB);
  assert.equal(reversed.persisted, false); assert.equal(reversed.direction, "rollback");
  assert.ok(planReferral(reversed.after, patch).after.equals(result.after));
});
test("source drift, repeated apply and wrong-state rollback fail closed", () => {
  for (const value of [Buffer.concat([source, Buffer.from("\n")]), source.toString().replace("MONEY_DISABLED", "MONEY_ENABLED")])
    assert.throws(() => planReferral(value, patch), e => e.code === "REFERRAL_SOURCE_DRIFT");
  assert.throws(() => planReferral(result.after, patch), e => e.code === "REFERRAL_SOURCE_DRIFT");
  assert.throws(() => reverseReferral(source, patch), e => e.code === "REFERRAL_ROLLBACK_SOURCE_DRIFT");
  assert.throws(() => reverseReferral(Buffer.concat([result.after, Buffer.from("// other change\n")]), patch), e => e.code === "REFERRAL_ROLLBACK_SOURCE_DRIFT");
});
test("Git LF pins also validate uniform Windows CRLF and preserve exact rollback bytes", () => {
  const crlf = Buffer.from(source.toString().replaceAll("\n", "\r\n"));
  const planned = planReferral(crlf, patch);
  assert.ok(planned.before.equals(crlf));
  assert.equal(planned.beforeBlob, BEFORE_BLOB); assert.equal(planned.afterBlob, AFTER_BLOB);
  assert.equal(planned.after.toString().replaceAll("\r\n", "" ).includes("\n"), false);
  assert.equal(planned.after.toString().replaceAll("\r\n", "\n"), result.after.toString());
  assert.ok(reverseReferral(planned.after, patch).after.equals(crlf));
  assert.throws(() => planReferral(source.toString().replace("\n", "\r\n"), patch), e => e.code === "REFERRAL_SOURCE_MIXED_LINE_ENDINGS");
  assert.throws(() => planReferral(source.toString().replace("\n", "\r"), patch), e => e.code === "REFERRAL_SOURCE_MIXED_LINE_ENDINGS");
});
test("modified hunk, extra file, wrong target, whitespace and weakened guards cannot use the approval", () => {
  for (const value of [
    patch.toString().replace("@@ -19,9", "@@ -19,8"),
    patch.toString() + "diff --git a/backend/server.js b/backend/server.js\n",
    patch.toString().replaceAll(TARGET, "backend/server.js"),
    patch.toString().replace("MONEY_DISABLED", "UNRELATED_SETTING"),
    patch.toString().replace('db.username === "howdi_b0_runtime"', "true"),
    patch.toString().replaceAll("\n", "\r\n"),
  ]) assert.throws(() => planReferral(source, value), e => e.code === "REFERRAL_PATCH_HASH_MISMATCH");
});
test("only exact disposable target and explicitly approved isolation flags enable the exception", () => {
  assert.throws(() => baseline.createPreviewReferralGate(config), /REQUIRES_APPROVED_LOCAL_PREVIEW/);
  assert.equal(proposal.createPreviewReferralGate(config).disabled, true);
  for (const [key, value] of Object.entries(config)) {
    if (key === "HOWDI_PREVIEW_REFERRALS_DISABLED") continue;
    for (const invalid of [undefined, "", "0", "false", "other"]) if (invalid !== value) rejected({ ...config, [key]: invalid });
  }
});
test("wrong host, role, port or database remains denied", () => {
  for (const url of [
    config.DATABASE_URL.replace("127.0.0.1", "localhost"),
    config.DATABASE_URL.replace("127.0.0.1", "203.0.113.5"),
    config.DATABASE_URL.replace("55433", "55432"),
    config.DATABASE_URL.replace("howdi_b0_runtime", "howdi_b0_dba"),
    config.DATABASE_URL.replace(NAME, "cw2_q004_wave5_org_20261115_preview"),
    config.DATABASE_URL.replace(NAME, NAME + "_other"),
  ]) rejected({ ...config, DATABASE_URL: url });
});
test("existing persistent preview and normal production defaults are unchanged", () => {
  const persistent = { HOWDI_PREVIEW_REFERRALS_DISABLED: "1", MONEY_DISABLED: "true", DATABASE_URL: "postgresql://fixture@127.0.0.1:55433/howdi_b0_preview" };
  assert.equal(proposal.createPreviewReferralGate(persistent).disabled, baseline.createPreviewReferralGate(persistent).disabled);
  for (const value of [undefined, "", "0", "true"]) {
    const env = { HOWDI_PREVIEW_REFERRALS_DISABLED: value, DATABASE_URL: "invalid" };
    for (const library of [baseline, proposal]) {
      const gate = library.createPreviewReferralGate(env);
      assert.equal(gate.disabled, false); assert.equal(gate.blocks("/api/referrals/profile/me"), false);
    }
  }
});
test("disabled referral signup, route refusals and exclusions stay identical", () => {
  const gate = proposal.createPreviewReferralGate(config);
  for (const pathname of ["/api/referrals/profile/me", "/api/connect/creator-invites/redeem", "/api/connect/posts/1/refer", "/api/learn/v163c/referrals"])
    assert.equal(gate.blocks(pathname), true);
  for (const code of [undefined, "", "UNTRUSTED", { code: "not-authority" }]) assert.equal(gate.signupCode(code), "");
  assert.equal(JSON.stringify(proposal.EXCLUDED_TABLES), JSON.stringify(baseline.EXCLUDED_TABLES));
  assert.equal(JSON.stringify(proposal.UNAVAILABLE), JSON.stringify(baseline.UNAVAILABLE));
  assert.equal(result.after.toString().split("function blocks")[1], source.toString().split("function blocks")[1]);
});
test("proposal has no application, account/session, SQL, RBAC or RLS source edit", () => {
  assert.equal((patch.toString().match(/^diff --git /gm) || []).length, 1);
  assert.equal((patch.toString().match(/^@@ /gm) || []).length, 1);
  const added = patch.toString().split("\n").filter(line => line.startsWith("+") && !line.startsWith("+++ ")).join("\n");
  assert.doesNotMatch(added, /App\.jsx|ZenHost|authEpoch|sessionBoundary|user_sessions|SELECT|INSERT|UPDATE|DELETE|GRANT|ALTER|CREATE|RLS/);
});
