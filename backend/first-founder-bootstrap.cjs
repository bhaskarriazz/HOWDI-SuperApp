// One-time first-Founder bootstrap: a LOCAL operator tool (see scripts/first-founder-bootstrap.cjs).
//
// Design (Round 5, founder-approved for local implementation only):
//  * No HTTP route. Nothing in server.js exposes this; the only entry point is the operator CLI.
//  * No shared or permanent credential. The operator run issues a single-use ticket (32 random bytes,
//    stored as SHA-256 only, valid 30 minutes). Redeeming the ticket creates ONE founder identity in
//    the invited state; the founder sets a password through the existing activation route, and the
//    existing sign-in flow then forces MFA enrolment before any admin session is minted.
//  * Explicit local authorisation: HOWDI_BOOTSTRAP_ENABLED=1, a short-lived single-use operator
//    credential bound to the environment and action/target, the exact confirmation phrase naming the
//    email, and an operator label for audit attribution. Refused under NODE_ENV=production or a non-loopback database.
//  * Zero-Founder check, made inside a transaction holding a fixed advisory lock, so two concurrent
//    issues or redeems cannot both succeed. A partial unique index keeps at most one outstanding ticket.
//  * Minimum initial permissions: staff.read, staff.invite, staff.grant, all platform-level (no
//    organisation). No money action and no founder-management action (staff.invite.founder,
//    staff.manage.founder, staff.grant.global) is granted. Further authority is added later, by
//    the founder, through the normal approval-controlled grant path.
//  * Audit: every issue, redeem and refusal writes to howdi_staff_audit (append-only by trigger).
//  * Replay protection: a ticket moves issued -> redeemed exactly once (conditional UPDATE); an
//    expired or wrong ticket is refused; the activation token is single-use by the existing route.

const crypto = require("crypto");
const { createCredential, verifyCredential, environmentHash, authKey } = require("./founder-bootstrap-operator-auth.cjs");

const ADVISORY_LOCK_KEY = 728311;          // reserved for the first-founder bootstrap; never used elsewhere
const TICKET_TTL_MINUTES = 30;
const INVITE_TTL_HOURS = 24;
const CONFIRM_PHRASE = (email) => `AUTHORISE FIRST FOUNDER ${email}`;
const FOUNDER_MINIMUM_GRANTS = Object.freeze(["staff.read", "staff.invite", "staff.grant"]);
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);

const sha = (s) => crypto.createHash("sha256").update(String(s || "")).digest("hex");

function refuse(code, message) {
  const e = new Error(message);
  e.code = code;
  e.refusal = true;
  return e;
}

function assertLocalOperatorContext(env, databaseUrl) {
  if (String(env.HOWDI_BOOTSTRAP_ENABLED || "") !== "1") {
    throw refuse("BOOTSTRAP_NOT_AUTHORISED", "Set HOWDI_BOOTSTRAP_ENABLED=1 for this local operator run.");
  }
  if (String(env.NODE_ENV || "").toLowerCase() === "production") {
    throw refuse("BOOTSTRAP_PRODUCTION_REFUSED", "The first-Founder bootstrap never runs with NODE_ENV=production.");
  }
  let host;
  try { host = new URL(databaseUrl).hostname.replace(/^\[|\]$/g, ""); } catch { host = ""; }
  if (!host || !LOOPBACK_HOSTS.has(host)) {
    throw refuse("BOOTSTRAP_DB_NOT_LOCAL", "The bootstrap runs only against a loopback database.");
  }
  environmentHash(env, databaseUrl);
  authKey(env);
}

function validInput(email, displayName) {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) && displayName.length >= 2 && displayName.length <= 120;
}

async function ensureTicketSchema(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS howdi_founder_bootstrap_tickets (
    id BIGSERIAL PRIMARY KEY, token_hash VARCHAR(64) UNIQUE NOT NULL, email VARCHAR(255) NOT NULL, display_name VARCHAR(120) NOT NULL,
    operator_label VARCHAR(80) NOT NULL, status VARCHAR(12) NOT NULL DEFAULT 'issued', issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL, redeemed_at TIMESTAMPTZ, redeemed_staff_id BIGINT,
    CONSTRAINT howdi_fb_status_chk CHECK (status IN ('issued','redeemed','expired')))`);
  await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS howdi_fb_one_outstanding_uidx ON howdi_founder_bootstrap_tickets((status)) WHERE status='issued'`);
  await pool.query(`CREATE TABLE IF NOT EXISTS howdi_founder_bootstrap_operator_credentials (
    jti_hash VARCHAR(64) PRIMARY KEY, action VARCHAR(8) NOT NULL, operator_label VARCHAR(70) NOT NULL,
    environment_hash VARCHAR(64) NOT NULL, target_hash VARCHAR(64), issued_at TIMESTAMPTZ NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL, consumed_at TIMESTAMPTZ,
    CONSTRAINT howdi_fb_operator_action_chk CHECK (action IN ('issue','redeem')))`);
}

async function audit(client, action, { actor, target = null, metadata = {} }) {
  await client.query(
    `INSERT INTO howdi_staff_audit(actor_staff_id,actor_label,session_id,action,target_staff_id,ip_address,metadata) VALUES(NULL,$1,NULL,$2,$3,'local-operator',$4::jsonb)`,
    [`bootstrap:${String(actor).slice(0, 70)}`, action, target, JSON.stringify(metadata)]
  );
}

// Runs fn inside a transaction that holds the bootstrap advisory lock. A refusal is audited
// outside the rolled-back transaction, so a refused attempt still leaves a record.
async function underLock(pool, operator, auditOnRefusal, fn) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1)", [ADVISORY_LOCK_KEY]);
    const out = await fn(client);
    await client.query("COMMIT");
    return out;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    if (e.refusal) {
      await audit(client, auditOnRefusal, { actor: operator, metadata: { reason: e.code } }).catch(() => {});
    }
    throw e;
  } finally {
    client.release();
  }
}

async function founderCount(client) {
  return (await client.query(`SELECT COUNT(*)::int n FROM howdi_staff WHERE role='founder'`)).rows[0].n;
}

async function issueOperatorCredential(pool, { env = process.env, databaseUrl, operator, action, target = null, now = Date.now() }) {
  assertLocalOperatorContext(env, databaseUrl);
  const auth = createCredential({ env, databaseUrl, operator, action, target, now });
  const op = auth.payload.operator;
  return underLock(pool, op, "FIRST_FOUNDER_OPERATOR_AUTH_REFUSED", async (client) => {
    await ensureTicketSchema(client);
    await client.query(`INSERT INTO howdi_founder_bootstrap_operator_credentials(jti_hash,action,operator_label,environment_hash,target_hash,issued_at,expires_at)
      VALUES($1,$2,$3,$4,$5,to_timestamp($6::double precision/1000),to_timestamp($7::double precision/1000))`,
    [auth.jti_hash, action, op, auth.payload.environment_hash, auth.payload.target_hash, auth.payload.issued_at, auth.payload.expires_at]);
    await audit(client, "FIRST_FOUNDER_OPERATOR_CREDENTIAL_ISSUED", { actor: op, metadata: { authorized_action: action } });
    return { credential: auth.token, expires_at: new Date(auth.payload.expires_at).toISOString() };
  });
}

async function consumeOperatorCredential(pool, { env, databaseUrl, operator, action, target, credential, now = Date.now() }) {
  const verified = verifyCredential(credential, { env, databaseUrl, operator, action, target, now });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const row = (await client.query(`SELECT action,operator_label,environment_hash,target_hash,expires_at,consumed_at
      FROM howdi_founder_bootstrap_operator_credentials WHERE jti_hash=$1 FOR UPDATE`, [verified.jti_hash])).rows[0];
    if (!row || row.consumed_at || row.action !== action || row.operator_label !== verified.payload.operator ||
        row.environment_hash !== verified.payload.environment_hash || row.target_hash !== verified.payload.target_hash ||
        new Date(row.expires_at).getTime() <= now) throw refuse("OPERATOR_AUTH_INVALID");
    const used = await client.query(`UPDATE howdi_founder_bootstrap_operator_credentials SET consumed_at=clock_timestamp()
      WHERE jti_hash=$1 AND consumed_at IS NULL AND expires_at>clock_timestamp() RETURNING jti_hash`, [verified.jti_hash]);
    if (used.rowCount !== 1) throw refuse("OPERATOR_AUTH_REPLAYED");
    await audit(client, "FIRST_FOUNDER_OPERATOR_CREDENTIAL_CONSUMED", { actor: operator, metadata: { authorized_action: action } });
    await client.query("COMMIT");
  } catch (error) { await client.query("ROLLBACK").catch(() => {}); throw error; }
  finally { client.release(); }
}

async function issueTicket(pool, { env = process.env, databaseUrl, email, displayName, operator, confirm, credential }) {
  assertLocalOperatorContext(env, databaseUrl);
  const e = String(email || "").trim().toLowerCase(), name = String(displayName || "").trim();
  const op = String(operator || "").trim().slice(0, 70);
  if (!op) throw refuse("OPERATOR_REQUIRED", "Give the operator label.");
  if (!validInput(e, name)) throw refuse("INVALID_INPUT", "A valid founder email and display name are required.");
  if (String(confirm || "") !== CONFIRM_PHRASE(e)) throw refuse("CONFIRMATION_MISMATCH", "The confirmation phrase does not match this email.");
  await consumeOperatorCredential(pool, { env, databaseUrl, operator: op, action: "issue", target: e, credential });
  return underLock(pool, op, "FIRST_FOUNDER_ISSUE_REFUSED", async (client) => {
    await ensureTicketSchema(client); // DDL runs under the advisory lock, so concurrent first runs cannot race on CREATE
    if (await founderCount(client)) throw refuse("FOUNDER_EXISTS", "A Founder already exists. The first-Founder bootstrap is closed.");
    await client.query(`UPDATE howdi_founder_bootstrap_tickets SET status='expired' WHERE status='issued' AND expires_at<=clock_timestamp()`);
    const outstanding = (await client.query(`SELECT 1 FROM howdi_founder_bootstrap_tickets WHERE status='issued' AND expires_at>clock_timestamp()`)).rowCount;
    if (outstanding) throw refuse("TICKET_OUTSTANDING", "A bootstrap ticket is already outstanding. Redeem it or wait for it to expire.");
    const ticket = "fbt-" + crypto.randomBytes(32).toString("hex");
    const row = (await client.query(
      `INSERT INTO howdi_founder_bootstrap_tickets(token_hash,email,display_name,operator_label,expires_at) VALUES($1,$2,$3,$4,clock_timestamp()+($5||' minutes')::interval) RETURNING id,expires_at`,
      [sha(ticket), e, name, op, String(TICKET_TTL_MINUTES)]
    )).rows[0];
    await audit(client, "FIRST_FOUNDER_TICKET_ISSUED", { actor: op, metadata: { ticket_id: String(row.id), email_domain: e.split("@")[1] } });
    return { ticket, expires_at: row.expires_at, ticket_id: String(row.id) };
  });
}

async function redeemTicket(pool, { env = process.env, databaseUrl, ticket, operator, credential }) {
  assertLocalOperatorContext(env, databaseUrl);
  const op = String(operator || "").trim().slice(0, 70);
  if (!op) throw refuse("OPERATOR_REQUIRED", "Give the operator label.");
  const raw = String(ticket || "").trim();
  if (!/^fbt-[0-9a-f]{64}$/.test(raw)) throw refuse("TICKET_INVALID", "The bootstrap ticket is invalid, expired or already used.");
  await consumeOperatorCredential(pool, { env, databaseUrl, operator: op, action: "redeem", target: raw, credential });
  return underLock(pool, op, "FIRST_FOUNDER_REDEEM_REFUSED", async (client) => {
    await ensureTicketSchema(client);
    const t = (await client.query(
      `SELECT * FROM howdi_founder_bootstrap_tickets WHERE token_hash=$1 AND status='issued' AND expires_at>clock_timestamp() FOR UPDATE`, [sha(raw)]
    )).rows[0];
    if (!t) throw refuse("TICKET_INVALID", "The bootstrap ticket is invalid, expired or already used.");
    if (await founderCount(client)) throw refuse("FOUNDER_EXISTS", "A Founder already exists. The first-Founder bootstrap is closed.");
    const code = "STF-" + crypto.randomBytes(4).toString("hex").toUpperCase();
    const invite = "inv-" + crypto.randomBytes(24).toString("hex");
    const staff = (await client.query(
      `INSERT INTO howdi_staff(staff_code,email,display_name,role,status,invite_token_hash,invite_expires_at,created_by_staff_id,created_by_shared) VALUES($1,$2,$3,'founder','invited',$4,NOW()+($5||' hours')::interval,NULL,FALSE) RETURNING id,staff_code`,
      [code, t.email, t.display_name, sha(invite), String(INVITE_TTL_HOURS)]
    )).rows[0];
    for (const action of FOUNDER_MINIMUM_GRANTS) {
      await client.query(
        `INSERT INTO howdi_staff_grants(staff_id,action,organization_id,granted_by_staff_id,granted_by_shared) VALUES($1,$2,NULL,NULL,FALSE)`,
        [staff.id, action]
      );
    }
    const used = await client.query(
      `UPDATE howdi_founder_bootstrap_tickets SET status='redeemed',redeemed_at=clock_timestamp(),redeemed_staff_id=$2 WHERE id=$1 AND status='issued' AND expires_at>clock_timestamp() RETURNING id`, [t.id, staff.id]
    );
    if (used.rowCount !== 1) throw refuse("TICKET_INVALID", "The bootstrap ticket is invalid, expired or already used.");
    await audit(client, "FIRST_FOUNDER_REDEEMED", { actor: op, target: staff.id, metadata: { staff_code: staff.staff_code, grants: [...FOUNDER_MINIMUM_GRANTS] } });
    return { staff_id: String(staff.id), staff_code: staff.staff_code, activation_token: invite, expires_in_hours: INVITE_TTL_HOURS, grants: [...FOUNDER_MINIMUM_GRANTS] };
  });
}

module.exports = { issueTicket, redeemTicket, issueOperatorCredential, assertLocalOperatorContext, CONFIRM_PHRASE, FOUNDER_MINIMUM_GRANTS, ADVISORY_LOCK_KEY, TICKET_TTL_MINUTES };
