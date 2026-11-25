"use strict";

// This runner reads operator-prepared synthetic records. It never provisions fixtures.
const { previewFeatureEnabled } = require("../preview-db-gate.cjs");
const { parseMediaPath } = require("../vibe-media-security.cjs");
const { hashSessionToken, plausibleToken } = require("../security-sr04.cjs");

const CLUSTER = "7707858779484052080";
const OWNER = "howdi_b0_dba";
const RUNTIME = "howdi_b0_runtime";
const CASES = ["private", "followers", "blocked", "deleted", "draft"];
const ACTORS = ["owner", "follower", "stranger", "revoked"];
const TABLES = [
  "users", "user_sessions", "vibes", "vibe_media", "vibe_follows",
  "vibe_creator_blocks", "vibe_block_relationships", "vibe_content_safety_state", "howdi_connect_profile_blocks",
];

function guard(condition, code) {
  if (!condition) throw new Error(code);
}

function readTarget(env) {
  const database = env.HOWDI_VIBE_ACCEPTANCE_DB;
  guard(typeof database === "string" && /^howdi_[a-z0-9_]+_preview$/.test(database)
    && database.length <= 63
    && previewFeatureEnabled(env, database, "HOWDI_V8_CUSTOMER_PREVIEW"), "DISPOSABLE_DATABASE_NOT_APPROVED");
  const oid = env.HOWDI_VIBE_ACCEPTANCE_DB_OID;
  guard(typeof oid === "string" && /^[1-9][0-9]{0,9}$/.test(oid), "DISPOSABLE_DATABASE_OID_REQUIRED");
  let dsn;
  try { dsn = new URL(env.HOWDI_VIBE_ACCEPTANCE_DATABASE_URL); } catch { throw new Error("RESTRICTED_DATABASE_URL_REQUIRED"); }
  guard(["postgres:", "postgresql:"].includes(dsn.protocol)
    && dsn.hostname === "127.0.0.1" && dsn.port === "55433" && dsn.pathname === `/${database}`
    && dsn.username === RUNTIME && dsn.password && !dsn.search && !dsn.hash, "RESTRICTED_DATABASE_URL_MISMATCH");
  return { database, oid, dsn };
}

function validateCatalog(target, row) {
  guard(row?.database === target.database && row.oid === target.oid && row.owner === OWNER
    && row.cluster === CLUSTER && row.server_host === "127.0.0.1" && row.server_port === 55433,
  "DISPOSABLE_DATABASE_IDENTITY_MISMATCH");
  guard(row.login === RUNTIME && row.role === RUNTIME && row.transaction_mode === "on"
    && row.restricted === true && row.can_read === true, "DISPOSABLE_DATABASE_RUNTIME_MISMATCH");
}

async function preflight(client, target, fixture) {
  await client.query("BEGIN READ ONLY");
  try {
    const { rows: [row] } = await client.query(`
      SELECT current_database() database, d.oid::text oid, pg_get_userbyid(d.datdba) owner,
        c.system_identifier::text cluster, host(inet_server_addr()) server_host, inet_server_port() server_port,
        session_user login, current_user role, current_setting('transaction_read_only') transaction_mode,
        (NOT r.rolsuper AND NOT r.rolcreatedb AND NOT r.rolcreaterole AND NOT r.rolreplication AND NOT r.rolbypassrls
          AND NOT pg_has_role(current_user, d.datdba, 'MEMBER')) restricted,
        NOT EXISTS (SELECT 1 FROM unnest($1::text[]) AS t(name)
          WHERE has_table_privilege(current_user, to_regclass('public.' || t.name), 'SELECT') IS DISTINCT FROM TRUE) can_read
      FROM pg_catalog.pg_database d
      JOIN pg_catalog.pg_roles r ON r.rolname=current_user
      CROSS JOIN pg_catalog.pg_control_system() c
      WHERE d.datname=current_database()
    `, [TABLES]);
    validateCatalog(target, row);
    if (fixture) await proveFixtures(client, fixture);
  } finally {
    await client.query("ROLLBACK");
  }
}

async function proveFixtures(client, { fixtures, sessions }) {
  const { rows: sessionRows } = await client.query(`
    SELECT e.slot::int, u.id::text actor, s.is_active IS FALSE revoked,
      (s.is_active AND s.expires_at > NOW() AND u.is_active IS TRUE
        AND UPPER(TRIM(COALESCE(u.account_status,'')))='ACTIVE') live
    FROM unnest($1::text[]) WITH ORDINALITY AS e(hash,slot)
    JOIN public.user_sessions s ON s.session_token_hash=e.hash
    JOIN public.users u ON u.id=s.user_id
    ORDER BY e.slot
  `, [ACTORS.map((key) => hashSessionToken(sessions[key]))]);
  const [owner, follower, stranger, revoked] = sessionRows;
  guard(sessionRows.length === ACTORS.length && sessionRows.every((row, index) => row.slot === index + 1)
    && [owner, follower, stranger].every((row) => row.live === true)
    && new Set([owner.actor, follower.actor, stranger.actor]).size === 3
    && revoked.revoked === true && revoked.actor === owner.actor, "SYNTHETIC_SESSION_PROOF_MISMATCH");

  const { rows: mediaRows } = await client.query(`
    SELECT e.slot::int, v.creator_user_id owner, v.status, v.visibility, v.deleted_at IS NOT NULL deleted,
      EXISTS (SELECT 1 FROM public.vibe_follows f
        WHERE f.follower_user_id=$2 AND f.creator_user_id=v.creator_user_id) follows,
      EXISTS (SELECT 1 FROM public.vibe_follows f
        WHERE f.follower_user_id=$3 AND f.creator_user_id=v.creator_user_id) stranger_follows,
      EXISTS (
        SELECT 1 FROM public.vibe_creator_blocks b
        WHERE (b.blocker_user_id=$2 AND b.blocked_creator_user_id=v.creator_user_id)
           OR (b.blocked_creator_user_id=$2 AND b.blocker_user_id=v.creator_user_id)
        UNION ALL
        SELECT 1 FROM public.vibe_block_relationships b
        WHERE (b.blocker_user_id=$2 AND b.blocked_user_id=v.creator_user_id)
           OR (b.blocked_user_id=$2 AND b.blocker_user_id=v.creator_user_id)
        UNION ALL
        SELECT 1 FROM public.howdi_connect_profile_blocks b
        WHERE (b.blocker_user_id::text=$2 AND b.blocked_user_id::text=v.creator_user_id)
           OR (b.blocked_user_id::text=$2 AND b.blocker_user_id::text=v.creator_user_id)
      ) blocked
    FROM unnest($1::text[]) WITH ORDINALITY AS e(path,slot)
    JOIN public.vibes v ON EXISTS (SELECT 1 FROM public.vibe_media m
      WHERE m.vibe_id=v.id AND RIGHT(SPLIT_PART(SPLIT_PART(m.media_url,'#',1),'?',1),CHAR_LENGTH(e.path))=e.path)
    ORDER BY e.slot
  `, [CASES.map((key) => fixtures[key]), follower.actor, stranger.actor]);
  const [privateMedia, followerMedia, blockedMedia, deletedMedia, draftMedia] = mediaRows;
  const published = (row, audience) => row.status === "published" && row.visibility === audience && row.deleted === false;
  guard(mediaRows.length === CASES.length && mediaRows.every((row, index) => row.slot === index + 1)
    && privateMedia.owner === owner.actor && published(privateMedia, "private")
    && followerMedia.owner === owner.actor && published(followerMedia, "followers") && followerMedia.follows === true
    && followerMedia.stranger_follows === false && followerMedia.blocked === false
    && blockedMedia.owner !== owner.actor && published(blockedMedia, "followers")
    && blockedMedia.follows === true && blockedMedia.blocked === true
    && deletedMedia.owner === owner.actor && deletedMedia.deleted === true
    && draftMedia.owner === owner.actor && draftMedia.deleted === false && draftMedia.status === "draft",
  "SYNTHETIC_MEDIA_PROOF_MISMATCH");
}

function readFixtureConfig(env) {
  let origin;
  let fixtures;
  let sessions;
  try {
    origin = new URL(env.HOWDI_VIBE_ACCEPTANCE_ORIGIN);
    fixtures = JSON.parse(env.HOWDI_VIBE_ACCEPTANCE_FIXTURES);
    sessions = JSON.parse(env.HOWDI_VIBE_ACCEPTANCE_SESSIONS);
  } catch { throw new Error("SYNTHETIC_FIXTURE_CONFIGURATION_REQUIRED"); }
  guard(origin.protocol === "http:" && origin.hostname === "127.0.0.1"
    && Number(origin.port) >= 1024 && !["5050", "5051", "5432", "55433"].includes(origin.port)
    && origin.pathname === "/" && !origin.search && !origin.hash && !origin.username && !origin.password,
  "ISOLATED_BACKEND_ORIGIN_REQUIRED");
  guard(fixtures && CASES.every((key) => {
    const value = fixtures[key];
    return typeof value === "string" && parseMediaPath(value)?.suffix === value;
  }) && new Set(CASES.map((key) => fixtures[key])).size === CASES.length, "SYNTHETIC_MEDIA_PATHS_REQUIRED");
  guard(sessions && ACTORS.every((key) => plausibleToken(sessions[key]) && sessions[key].length >= 16)
    && new Set(ACTORS.map((key) => sessions[key])).size === ACTORS.length, "DISTINCT_NATIVE_SESSIONS_REQUIRED");
  return { origin, fixtures, sessions };
}

async function verifyMedia({ origin, fixtures, sessions }, report) {
  const rows = [
    ["owner-full", "private", "owner", "GET", undefined, 200],
    ["owner-head", "private", "owner", "HEAD", undefined, 200],
    ["owner-range", "private", "owner", "GET", "bytes=0-1", 206],
    ["invalid-range", "private", "owner", "GET", "bytes=-0", 416],
    ["anonymous", "private", null, "GET", undefined, 404],
    ["anonymous-head", "private", null, "HEAD", undefined, 404],
    ["other-account", "private", "stranger", "GET", "bytes=0-1", 404],
    ["revoked", "private", "revoked", "GET", "bytes=0-1", 404],
    ["eligible-follower", "followers", "follower", "GET", "bytes=0-1", 206],
    ["non-follower", "followers", "stranger", "GET", undefined, 404],
    ["blocked-follower", "blocked", "follower", "GET", "bytes=0-1", 404],
    ["deleted", "deleted", "owner", "GET", undefined, 404],
    ["draft-owner", "draft", "owner", "GET", undefined, 200],
    ["draft-follower", "draft", "follower", "HEAD", undefined, 404],
  ];
  let failed = false;
  for (const [name, fixture, actor, method, range, expected] of rows) {
    const headers = actor ? { Authorization: `Bearer ${sessions[actor]}` } : {};
    if (range) headers.Range = range;
    let status = 0;
    let pass = false;
    try {
      const res = await fetch(new URL(fixtures[fixture], origin), {
        method, headers, redirect: "error", signal: AbortSignal.timeout(10000),
      });
      status = res.status;
      const privateCache = res.headers.get("cache-control") === "private, no-store";
      const rightRange = expected !== 206 || /^bytes 0-1\/\d+$/.test(res.headers.get("content-range") || "")
        && res.headers.get("content-length") === "2" && (await res.arrayBuffer()).byteLength === 2;
      pass = status === expected && privateCache && rightRange;
      if (!res.bodyUsed) await res.body?.cancel();
    } catch { /* report only fixed case labels and sanitized status. */ }
    failed ||= !pass;
    report({ name, expected, status, pass });
  }
  return !failed;
}

async function main(env = process.env) {
  const target = readTarget(env);
  const fixture = readFixtureConfig(env);
  const { Client } = require("pg");
  const client = new Client({
    connectionString: target.dsn.href, connectionTimeoutMillis: 5000, statement_timeout: 5000,
    lock_timeout: 3000, query_timeout: 7000, application_name: "howdi_vibe_disposable_read_only",
  });
  try {
    await client.connect();
    await preflight(client, target, fixture);
  } finally {
    await client.end();
  }
  const pass = await verifyMedia(fixture, (row) => console.log(JSON.stringify(row)));
  process.exitCode = pass ? 0 : 1;
}

if (require.main === module) {
  main().catch((error) => {
    const safe = /^(DISPOSABLE_DATABASE_|RESTRICTED_DATABASE_|SYNTHETIC_|ISOLATED_BACKEND_|DISTINCT_NATIVE_)[A-Z_]+$/;
    console.error(`VIBE_ACCEPTANCE_BLOCKED ${safe.test(error?.message) ? error.message : "READ_ONLY_PREFLIGHT_FAILED"}`);
    process.exitCode = 1;
  });
}

module.exports = { readTarget, validateCatalog, preflight, readFixtureConfig, verifyMedia };
