#!/usr/bin/env node
"use strict";
// Sole-Founder recovery (ADM-SEC-002). INFRASTRUCTURE-ONLY, time-locked, cancellable, audited. Not an API, not a shared login, not an MFA bypass:
//   * only someone who already controls the database can run it; the API exposes no way to trigger it;
//   * allowed ONLY when the target is a founder AND no OTHER founder is active (otherwise another founder resets them through the normal audited flow);
//   * two phases: `request` records the intent and starts a 24-hour lock; `execute` is refused until the lock has passed and while any active founder
//     has cancelled it. Active founders see pending requests (GET /api/admin/staff/recovery-requests) and may cancel;
//   * `mfa_reset` wipes the authenticator + recovery codes + sessions only. The founder must still know their password and enrol again.
//     `reissue_invite` (password also lost) clears the password and issues ONE new activation code (24h) — the person then sets a password and enrols MFA again;
//   * every step writes an append-only audit row (actor `operator:<name>`); nothing is ever granted, no session is created, and codes are never stored in clear.
// Usage:  DATABASE_URL=... node backend/scripts/founder-recovery.cjs request --staff STF-XXXXXXXX --kind mfa_reset|reissue_invite --operator "Name" --reason "text (10+ chars)"
//         DATABASE_URL=... node backend/scripts/founder-recovery.cjs execute --id N --operator "Name"
//         DATABASE_URL=... node backend/scripts/founder-recovery.cjs status (read-only)
//         DATABASE_URL=... node backend/scripts/founder-recovery.cjs inspect --id N (read-only; no email/token values)
const crypto = require("node:crypto");
const configuredLockHours = Number(process.env.HOWDI_FOUNDER_RECOVERY_LOCK_HOURS ?? 24);
if (!Number.isFinite(configuredLockHours) || configuredLockHours < 24) {
  throw new Error("HOWDI_FOUNDER_RECOVERY_LOCK_HOURS must be at least 24");
}
const LOCK_HOURS = configuredLockHours;
const sha = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");
const arg = (a, k) => { const i = a.indexOf("--" + k); return i >= 0 ? String(a[i + 1] || "") : ""; };

async function ensure(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS howdi_staff_recovery_requests (id BIGSERIAL PRIMARY KEY, staff_id BIGINT NOT NULL REFERENCES howdi_staff(id), kind VARCHAR(16) NOT NULL,
    status VARCHAR(10) NOT NULL DEFAULT 'pending', requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), executes_after TIMESTAMPTZ NOT NULL, operator VARCHAR(80) NOT NULL, reason VARCHAR(300) NOT NULL,
    cancelled_by_staff_id BIGINT, cancelled_at TIMESTAMPTZ, executed_at TIMESTAMPTZ,
    CONSTRAINT howdi_rec_kind_chk CHECK (kind IN ('mfa_reset','reissue_invite')), CONSTRAINT howdi_rec_status_chk CHECK (status IN ('pending','executed','cancelled')))`);
}
const audit = (pool, staffId, action, meta) => pool.query(`INSERT INTO howdi_staff_audit(actor_staff_id,actor_label,action,target_staff_id,ip_address,metadata) VALUES(NULL,$1,$2,$3,'operator-cli',$4::jsonb)`, [meta.actor, action, staffId, JSON.stringify(meta)]);

async function request(pool, { staffCode, kind, operator, reason }) {
  await ensure(pool);
  if (!["mfa_reset", "reissue_invite"].includes(kind)) return { ok: false, code: "BAD_KIND" };
  if (!operator || operator.length < 2) return { ok: false, code: "OPERATOR_REQUIRED" };
  if (String(reason || "").length < 10) return { ok: false, code: "REASON_REQUIRED" };
  const t = (await pool.query(`SELECT id,role,status FROM howdi_staff WHERE staff_code=$1`, [staffCode])).rows[0];
  if (!t) return { ok: false, code: "NOT_FOUND" };
  if (t.role !== "founder" || !["active", "suspended", "invited"].includes(t.status)) return { ok: false, code: "NOT_A_RECOVERABLE_FOUNDER" };
  const others = (await pool.query(`SELECT COUNT(*)::int n FROM howdi_staff WHERE role='founder' AND status='active' AND id<>$1`, [t.id])).rows[0].n;
  if (others > 0) return { ok: false, code: "OTHER_FOUNDER_EXISTS", message: "Another active founder exists: use the normal manager reset." };
  if ((await pool.query(`SELECT 1 FROM howdi_staff_recovery_requests WHERE staff_id=$1 AND status='pending'`, [t.id])).rowCount) return { ok: false, code: "ALREADY_PENDING" };
  const r = (await pool.query(`INSERT INTO howdi_staff_recovery_requests(staff_id,kind,executes_after,operator,reason) VALUES($1,$2,NOW()+($3||' hours')::interval,$4,$5) RETURNING id,executes_after`, [t.id, kind, String(LOCK_HOURS), operator.slice(0, 80), reason.slice(0, 300)])).rows[0];
  await audit(pool, t.id, "FOUNDER_RECOVERY_REQUESTED", { actor: "operator:" + operator.slice(0, 60), request: r.id, kind });
  return { ok: true, id: r.id, executes_after: r.executes_after };
}
async function execute(pool, { id, operator }) {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const q = (await c.query(`SELECT * FROM howdi_staff_recovery_requests WHERE id=$1 FOR UPDATE`, [id])).rows[0];
    if (!q) { await c.query("ROLLBACK"); return { ok: false, code: "NOT_FOUND" }; }
    if (q.status !== "pending") { await c.query("ROLLBACK"); return { ok: false, code: "NOT_PENDING", status: q.status }; }
    // PostgreSQL's clock is authoritative; workstation clock skew cannot end the lock early.
    if ((await c.query(`SELECT ($1::timestamptz > clock_timestamp()) AS locked`, [q.executes_after])).rows[0].locked) { await c.query("ROLLBACK"); return { ok: false, code: "TIME_LOCK", executes_after: q.executes_after }; }
    const t = (await c.query(`SELECT id,role FROM howdi_staff WHERE id=$1 FOR UPDATE`, [q.staff_id])).rows[0];
    const others = (await c.query(`SELECT COUNT(*)::int n FROM howdi_staff WHERE role='founder' AND status='active' AND id<>$1`, [q.staff_id])).rows[0].n;
    if (!t || t.role !== "founder" || others > 0) { await c.query("ROLLBACK"); return { ok: false, code: "NO_LONGER_ELIGIBLE" }; }
    // the person signed in during the lock: they are not locked out, so the request is void
    if ((await c.query(`SELECT 1 FROM howdi_admin_sessions WHERE staff_id=$1 AND created_at>$2 LIMIT 1`, [q.staff_id, q.requested_at])).rowCount) {
      await c.query(`UPDATE howdi_staff_recovery_requests SET status='cancelled',cancelled_at=NOW() WHERE id=$1`, [id]);
      await c.query(`INSERT INTO howdi_staff_audit(actor_staff_id,actor_label,action,target_staff_id,ip_address,metadata) VALUES(NULL,$1,'FOUNDER_RECOVERY_CANCELLED',$2,'operator-cli',$3::jsonb)`, ["operator:" + String(operator || q.operator).slice(0, 60), q.staff_id, JSON.stringify({ request: q.id, reason: "target_authenticated_during_lock" })]);
      await c.query("COMMIT"); return { ok: false, code: "TARGET_ACTIVE" };
    }
    await c.query(`UPDATE howdi_staff SET mfa_secret_enc=NULL,mfa_pending_enc=NULL,mfa_enrolled_at=NULL,mfa_last_step=0,failed_attempts=0,locked_until=NULL,updated_at=NOW() WHERE id=$1`, [q.staff_id]);
    await c.query(`UPDATE howdi_staff_recovery_codes SET used_at=NOW() WHERE staff_id=$1 AND used_at IS NULL`, [q.staff_id]);
    await c.query(`UPDATE howdi_staff_pending SET used=TRUE WHERE staff_id=$1 AND used=FALSE`, [q.staff_id]);
    const killed = (await c.query(`UPDATE howdi_admin_sessions SET is_active=FALSE,revoked_at=NOW(),revoked_reason='founder recovery' WHERE staff_id=$1 AND is_active=TRUE`, [q.staff_id])).rowCount;
    let activation = null;
    if (q.kind === "reissue_invite") {
      activation = "inv-" + crypto.randomBytes(24).toString("hex");
      await c.query(`UPDATE howdi_staff SET password_hash=NULL,status='invited',invite_token_hash=$2,invite_expires_at=NOW()+INTERVAL '24 hours' WHERE id=$1`, [q.staff_id, sha(activation)]);
    }
    await c.query(`UPDATE howdi_staff_recovery_requests SET status='executed',executed_at=NOW() WHERE id=$1`, [id]);
    await c.query(`INSERT INTO howdi_staff_audit(actor_staff_id,actor_label,action,target_staff_id,ip_address,metadata) VALUES(NULL,$1,'FOUNDER_RECOVERY_EXECUTED',$2,'operator-cli',$3::jsonb)`, ["operator:" + String(operator || q.operator).slice(0, 60), q.staff_id, JSON.stringify({ request: q.id, kind: q.kind, sessions_revoked: killed })]);
    await c.query("COMMIT");
    return { ok: true, kind: q.kind, sessions_revoked: killed, activation_token: activation };
  } catch (e) { await c.query("ROLLBACK").catch(() => {}); throw e; } finally { c.release(); }
}

// Read-only eligibility snapshot. This is informational only; it does not verify
// Founder identity/email, create an approval, or authorize recovery execution.
async function inspect(pool, { id, verifiedEmail = null }) {
  if (!Number.isSafeInteger(id) || id <= 0) return { ok: false, code: "BAD_ID" };
  const c = await pool.connect();
  try {
    await c.query("BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const r = (await c.query(`
      SELECT r.id, r.kind, r.status, r.requested_at, r.executes_after,
             (r.executes_after <= clock_timestamp()) AS lock_expired,
             s.role, s.status AS staff_status,
             (s.email IS NOT NULL AND length(trim(s.email)) > 0) AS email_on_record,
             CASE WHEN $2::text IS NULL THEN NULL
                  ELSE lower(trim(s.email))=lower(trim($2::text)) END AS verified_email_match,
             (SELECT COUNT(*)::int FROM howdi_staff x
              WHERE x.role='founder' AND x.status='active' AND x.id<>r.staff_id) AS other_active_founders,
             EXISTS (SELECT 1 FROM howdi_admin_sessions sess
                     WHERE sess.staff_id=r.staff_id AND sess.created_at>r.requested_at) AS session_after_request,
             (SELECT COUNT(*)::int FROM howdi_staff_audit a
              WHERE a.action='FOUNDER_RECOVERY_REQUESTED'
                AND a.metadata->>'request'=r.id::text) AS request_audit_count,
             (SELECT COUNT(*)::int FROM howdi_staff_audit a
              WHERE a.action='FOUNDER_RECOVERY_EXECUTED'
                AND a.metadata->>'request'=r.id::text) AS execution_audit_count
      FROM howdi_staff_recovery_requests r
      JOIN howdi_staff s ON s.id=r.staff_id
      WHERE r.id=$1
    `, [id, verifiedEmail])).rows[0];
    await c.query("COMMIT");
    if (!r) return { ok: false, code: "NOT_FOUND" };
    const preliminaryEligible = r.status === "pending" && r.role === "founder" &&
      ["active", "suspended", "invited"].includes(r.staff_status) && r.lock_expired &&
      r.other_active_founders === 0 && !r.session_after_request &&
      r.request_audit_count === 1 && r.execution_audit_count === 0 && r.verified_email_match === true;
    return { ok: true, request: r, preliminary_eligible: preliminaryEligible,
      note: "Read-only preliminary state only; independently verify identity, verified email, approval and audit integrity before any execution." };
  } catch (e) { await c.query("ROLLBACK").catch(() => {}); throw e; }
  finally { c.release(); }
}

async function runCli(pool, a, io = console) {
    const cmd = a[0]; let r;
    if (cmd === "request") r = await request(pool, { staffCode: arg(a, "staff"), kind: arg(a, "kind"), operator: arg(a, "operator"), reason: arg(a, "reason") });
    else if (cmd === "execute") {
      // There is no approved secure delivery adapter in this script. Refuse
      // reissue before mutation so an activation code cannot be orphaned or printed.
      const id = Number(arg(a, "id"));
      const q = Number.isSafeInteger(id) && id > 0 ? (await pool.query(`SELECT kind FROM howdi_staff_recovery_requests WHERE id=$1`, [id])).rows[0] : null;
      r = !q ? { ok: false, code: "NOT_FOUND" } : q.kind === "reissue_invite"
        ? { ok: false, code: "SECURE_DELIVERY_UNAVAILABLE" }
        : await execute(pool, { id, operator: arg(a, "operator") });
    }
    else if (cmd === "inspect") r = await inspect(pool, { id: Number(arg(a, "id")), verifiedEmail: process.env.HOWDI_RECOVERY_VERIFIED_EMAIL || null });
    else if (cmd === "status") r = { ok: true, requests: (await pool.query(`SELECT id,kind,status,requested_at,executes_after FROM howdi_staff_recovery_requests ORDER BY id DESC LIMIT 20`)).rows };
    else r = { ok: false, code: "USAGE" };
    // Defense in depth: CLI output must never contain a token, email, or staff/database ID.
    if (r && typeof r === "object" && Object.hasOwn(r, "activation_token")) delete r.activation_token;
    io.log(JSON.stringify(r)); return r.ok ? 0 : 1;
}
module.exports = { request, execute, inspect, ensure, runCli, LOCK_HOURS };

if (require.main === module) {
  const { Pool } = require("pg"); const a = process.argv.slice(2);
  if (!process.env.DATABASE_URL) { console.error("DATABASE_URL required"); process.exit(2); }
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
  (async () => { const code = await runCli(pool, a); await pool.end(); process.exit(code); })()
    .catch(async (e) => { console.error(e.message); await pool.end().catch(() => {}); process.exit(1); });
}
