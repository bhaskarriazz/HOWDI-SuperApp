"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { readTarget, validateCatalog, preflight, readFixtureConfig } = require("./vibe-media-disposable-acceptance.cjs");

const database = "howdi_unit_vibe_preview";
const base = {
  NODE_ENV: "test", HOWDI_V8_CUSTOMER_PREVIEW: "1", HOWDI_PREVIEW_SANDBOX: "1",
  HOWDI_PREVIEW_DB_ALLOWLIST: database, HOWDI_VIBE_ACCEPTANCE_DB: database,
  HOWDI_VIBE_ACCEPTANCE_DB_OID: "12345",
  HOWDI_VIBE_ACCEPTANCE_DATABASE_URL: `postgresql://howdi_b0_runtime:unit@127.0.0.1:55433/${database}`,
};
const row = {
  database, oid: "12345", owner: "howdi_b0_dba", cluster: "7707858779484052080",
  server_host: "127.0.0.1", server_port: 55433, login: "howdi_b0_runtime", role: "howdi_b0_runtime",
  transaction_mode: "on", restricted: true, can_read: true,
};

test("requires a dedicated exact allowlist and never falls back to generic database credentials", () => {
  assert.equal(readTarget(base).database, database);
  for (const bad of [
    {}, { ...base, NODE_ENV: "production" }, { ...base, HOWDI_PREVIEW_DB_ALLOWLIST: "another_preview" },
    ...["howdi_b0_preview", "howdi_org_q004_preview", "cw2_q004_wave5_20261115_preview"].map((name) => ({
      ...base, HOWDI_VIBE_ACCEPTANCE_DB: name, HOWDI_PREVIEW_DB_ALLOWLIST: name,
    })),
  ]) assert.throws(() => readTarget(bad), /DISPOSABLE_DATABASE_NOT_APPROVED/);
  assert.throws(() => readTarget({ ...base, DATABASE_URL: base.HOWDI_VIBE_ACCEPTANCE_DATABASE_URL,
    HOWDI_VIBE_ACCEPTANCE_DATABASE_URL: undefined }), /RESTRICTED_DATABASE_URL_REQUIRED/);
  for (const dsn of [
    base.HOWDI_VIBE_ACCEPTANCE_DATABASE_URL.replace("55433", "5432"),
    base.HOWDI_VIBE_ACCEPTANCE_DATABASE_URL.replace("howdi_b0_runtime", "howdi_b0_dba"),
    base.HOWDI_VIBE_ACCEPTANCE_DATABASE_URL + "?options=unsafe",
  ]) assert.throws(() => readTarget({ ...base, HOWDI_VIBE_ACCEPTANCE_DATABASE_URL: dsn }), /RESTRICTED_DATABASE_URL_MISMATCH/);
});

test("catalog independently verifies cluster, database, owner, read-only mode and runtime privileges", () => {
  const target = readTarget(base);
  assert.doesNotThrow(() => validateCatalog(target, row));
  for (const changed of [{ oid: "54321" }, { owner: "other" }, { cluster: "wrong" }, { server_port: 5432 }]) {
    assert.throws(() => validateCatalog(target, { ...row, ...changed }), /DISPOSABLE_DATABASE_IDENTITY_MISMATCH/);
  }
  for (const changed of [{ restricted: false }, { can_read: false }, { transaction_mode: "off" }, { role: "owner" }]) {
    assert.throws(() => validateCatalog(target, { ...row, ...changed }), /DISPOSABLE_DATABASE_RUNTIME_MISMATCH/);
  }
});

test("preflight rolls back on success and mismatch", async () => {
  for (const catalog of [row, { ...row, restricted: false }]) {
    const calls = [];
    const fake = { async query(sql) { calls.push(sql); return { rows: [catalog] }; } };
    const result = preflight(fake, readTarget(base));
    if (!catalog.restricted) await assert.rejects(result, /DISPOSABLE_DATABASE_RUNTIME_MISMATCH/);
    else await result;
    assert.equal(calls[0], "BEGIN READ ONLY");
    assert.equal(calls[2], "ROLLBACK");
    assert.match(calls[1], /^\s*SELECT/);
  }
});

test("a denied case needs a known restricted fixture rather than an absent row", async () => {
  const tokens = Object.fromEntries(["owner", "follower", "stranger", "revoked"].map((key) => [key, `unit-only-session-${key}`]));
  const fixtures = Object.fromEntries(["private", "followers", "blocked", "deleted", "draft"].map((key) => [key, `/media/vibes/folder/${key}.mp4`]));
  const sessionRows = [
    { slot: 1, actor: "1", live: true }, { slot: 2, actor: "2", live: true },
    { slot: 3, actor: "3", live: true }, { slot: 4, actor: "1", revoked: true },
  ];
  const mediaRows = [
    { slot: 1, owner: "1", status: "published", visibility: "private", deleted: false },
    { slot: 2, owner: "1", status: "published", visibility: "followers", deleted: false, follows: true, stranger_follows: false, blocked: false },
    { slot: 3, owner: "8", status: "published", visibility: "followers", deleted: false, follows: true, blocked: true },
    { slot: 4, owner: "1", deleted: true },
    { slot: 5, owner: "1", status: "draft", deleted: false },
  ];
  for (const valid of [true, false]) {
    let calls = 0;
    const client = { async query(sql, args) {
      calls++;
      if (/pg_control_system/.test(sql)) return { rows: [row] };
      if (/session_token_hash/.test(sql)) {
        assert.ok(args[0].every((value) => /^[0-9a-f]{64}$/.test(value)));
        return { rows: sessionRows };
      }
      if (/FROM public.vibe_media/.test(sql)) return { rows: valid ? mediaRows : mediaRows.slice(0, -1) };
      return {};
    } };
    const probe = preflight(client, readTarget(base), { fixtures, sessions: tokens });
    if (valid) await probe;
    else await assert.rejects(probe, /SYNTHETIC_MEDIA_PROOF_MISMATCH/);
    assert.equal(calls, 5);
  }
});

test("fixture probe refuses public destinations and existing service ports", () => {
  const cfg = {
    HOWDI_VIBE_ACCEPTANCE_FIXTURES: JSON.stringify(Object.fromEntries(
      ["private", "followers", "blocked", "deleted", "draft"].map((key) => [key, `/media/vibes/folder/${key}.mp4`]))),
    HOWDI_VIBE_ACCEPTANCE_SESSIONS: JSON.stringify(Object.fromEntries(
      ["owner", "follower", "stranger", "revoked"].map((key) => [key, `unit-only-session-${key}`]))),
  };
  for (const origin of ["https://beta.howdi.in", "http://127.0.0.1:5050", "http://127.0.0.1:5051"]) {
    assert.throws(() => readFixtureConfig({ ...cfg, HOWDI_VIBE_ACCEPTANCE_ORIGIN: origin }), /ISOLATED_BACKEND_ORIGIN_REQUIRED/);
  }
  assert.equal(readFixtureConfig({ ...cfg, HOWDI_VIBE_ACCEPTANCE_ORIGIN: "http://127.0.0.1:5999" }).origin.port, "5999");
});
