"use strict";
const refundStatePolicy = require("./refund-state-policy.cjs"); // SHOP-SEC-02
// ADM-SEC-002 Batch 1 — individual HOWDI staff identity for Admin.
//   * one non-reusable staff record per person (BIGSERIAL id + unique STF- code + unique email that is never released, rows are never deleted)
//   * individual password (scrypt) + MANDATORY TOTP MFA: a session exists only after the second factor is verified
//   * activation / suspension / revocation; suspending or revoking kills the person's sessions at once
//   * server-derived actor (staff code + session ref) and an append-only staff audit trail
//   * shared-credential fallback can be switched off for good with HOWDI_ADMIN_REQUIRE_STAFF=1
// No credential, MFA secret or key is hardcoded: MFA secrets are AES-256-GCM encrypted with HOWDI_STAFF_SECRET_KEY (32 bytes, hex or base64).
// Roles here are templates only. Batch 1 enforces just the interim rule "who may manage staff"; per-action permissions arrive in Batch 2.
const crypto = require("node:crypto");

const ROLES = ["founder", "super_admin", "operations", "support", "finance", "reviewer"];
const INVITE_TTL_H = 72, PENDING_TTL_MS = 5 * 60 * 1000, MAX_PENDING_TRIES = 5, MAX_FAILS = 5, LOCK_MS = 15 * 60 * 1000;
const PUBLIC = new Set(["POST /api/admin/staff/login", "POST /api/admin/staff/activate", "POST /api/admin/staff/mfa/enroll", "POST /api/admin/staff/mfa/confirm", "POST /api/admin/staff/mfa/verify"]);

const sha = (s) => crypto.createHash("sha256").update(String(s || "")).digest("hex");
const eq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const b32 = (buf) => { const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"; let bits = "", out = ""; for (const b of buf) bits += b.toString(2).padStart(8, "0"); for (let i = 0; i < bits.length; i += 5) out += A[parseInt(bits.slice(i, i + 5).padEnd(5, "0"), 2)]; return out; };
const unb32 = (s) => { const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"; let bits = ""; for (const c of String(s).replace(/=+$/, "")) bits += A.indexOf(c).toString(2).padStart(5, "0"); const out = []; for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2)); return Buffer.from(out); };
function totp(secret, step) { const c = Buffer.alloc(8); c.writeBigUInt64BE(BigInt(step)); const h = crypto.createHmac("sha1", secret).update(c).digest(); const o = h[19] & 15; return String(((h[o] & 0x7f) << 24 | h[o + 1] << 16 | h[o + 2] << 8 | h[o + 3]) % 1e6).padStart(6, "0"); }
const stepNow = (now = Date.now()) => Math.floor(now / 30000);
// returns the matching step (within +-1) or 0
function totpMatch(secret, code, now = Date.now()) { const c = String(code || "").replace(/\s/g, ""); if (!/^\d{6}$/.test(c)) return 0; const s = stepNow(now); for (const d of [0, -1, 1]) if (eq(totp(secret, s + d), c)) return s + d; return 0; }
function hashPassword(pw) { const salt = crypto.randomBytes(16); const N = 16384, r = 8, p = 1; return `scrypt$${N}$${r}$${p}$${salt.toString("base64")}$${crypto.scryptSync(pw, salt, 64, { N, r, p }).toString("base64")}`; }
function checkPassword(pw, stored) { try { const [, N, r, p, salt, hash] = String(stored).split("$"); const h = crypto.scryptSync(String(pw), Buffer.from(salt, "base64"), 64, { N: +N, r: +r, p: +p }); return eq(h.toString("base64"), hash); } catch { return false; } }
const DUMMY = hashPassword(crypto.randomBytes(8).toString("hex")); // equalises timing for unknown emails
function strongPassword(pw) { const s = String(pw || ""); return s.length >= 12 && s.length <= 200 && /[a-z]/.test(s) && /[A-Z]/.test(s) && /\d/.test(s) && /[^A-Za-z0-9]/.test(s); }

// ---- SR-05 N-3: staff encryption-key ring and rotation.
//   HOWDI_STAFF_SECRET_KEY            the CURRENT key: seals every new MFA secret and hashes every new recovery code.
//   HOWDI_STAFF_SECRET_KEY_PREVIOUS   optional comma-separated older keys: used only to OPEN existing data during a rotation.
// Sealed values are "v2.<key id>.<iv>.<tag>.<ciphertext>" (key id = first 16 hex of SHA-256 of a label + the key, never the key).
// Older "v1" values (no key id) are opened by trying the current key, then the previous keys (AES-GCM authenticates the key).
// Anything opened with a previous key is re-sealed under the current key on use (and by scripts/staff-key-rotate.cjs).
// Recovery codes are one-way: each row records the id of the key that hashed it; codes under a previous key stay usable while
// that key is configured, and staff can regenerate theirs (session + current TOTP) so a previous key can be retired.
// No usable key → staff MFA answers 503 STAFF_KEY_MISMATCH / STAFF_AUTH_NOT_CONFIGURED (fail closed; never a stack or key).
class StaffKeyMismatch extends Error { constructor() { super("STAFF_KEY_MISMATCH"); this.code = "STAFF_KEY_MISMATCH"; } }
const parseKey = (v) => { v = String(v || "").trim(); if (!v) return null; const k = /^[0-9a-f]{64}$/i.test(v) ? Buffer.from(v, "hex") : Buffer.from(v, "base64"); return k.length === 32 ? k : null; };
const keyId = (key) => crypto.createHash("sha256").update("howdi-staff-key-id:" + key.toString("base64")).digest("hex").slice(0, 16);
function keyRing(env = process.env) {
  const current = parseKey(env.HOWDI_STAFF_SECRET_KEY); if (!current) return null;
  const ring = { current, currentId: keyId(current), previous: [], ignored: 0 };
  const seen = new Set([ring.currentId]);
  for (const part of String(env.HOWDI_STAFF_SECRET_KEY_PREVIOUS || "").split(",").map((x) => x.trim()).filter(Boolean)) {
    const k = parseKey(part); const id = k && keyId(k);
    if (!k || seen.has(id)) { ring.ignored++; continue; }
    seen.add(id); ring.previous.push({ key: k, id });
  }
  ring.all = [{ key: current, id: ring.currentId }, ...ring.previous];
  return ring;
}
function sealRing(ring, plain) { const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", ring.current, iv); const enc = Buffer.concat([c.update(plain), c.final()]); return `v2.${ring.currentId}.${iv.toString("base64")}.${c.getAuthTag().toString("base64")}.${enc.toString("base64")}`; }
function gcmOpen(key, iv, tag, enc) { const d = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64")); d.setAuthTag(Buffer.from(tag, "base64")); return Buffer.concat([d.update(Buffer.from(enc, "base64")), d.final()]); }
// Returns { plain, keyId, current } or throws StaffKeyMismatch.
function openRing(ring, sealed) {
  const parts = String(sealed || "").split(".");
  if (parts[0] === "v2" && parts.length === 5) {
    const k = ring.all.find((x) => x.id === parts[1]); if (!k) throw new StaffKeyMismatch();
    try { return { plain: gcmOpen(k.key, parts[2], parts[3], parts[4]), keyId: k.id, current: k.id === ring.currentId }; } catch { throw new StaffKeyMismatch(); }
  }
  if (parts[0] === "v1" && parts.length === 4) {
    for (const k of ring.all) { try { return { plain: gcmOpen(k.key, parts[1], parts[2], parts[3]), keyId: k.id, current: false }; } catch { /* next key */ } }
  }
  throw new StaffKeyMismatch();
}
const sealedKeyId = (sealed) => { const p = String(sealed || "").split("."); return p[0] === "v2" && p.length === 5 ? p[1] : p[0] === "v1" ? "v1-unlabelled" : null; };
// Founder round 4: named-staff enforcement is the DEFAULT. The shared credential is refused unless an explicit override is set AND the
// server is not in production. A missing, empty or unknown value means enforced (fail closed). HOWDI_ADMIN_REQUIRE_STAFF is now inert.
const staffEnforced = (env = process.env) => !(String(env.HOWDI_ADMIN_SHARED_ALLOWED || "") === "1" && String(env.NODE_ENV || "").toLowerCase() !== "production");
const STEP_UP_MS = 5 * 60 * 1000;
const LOCK_AFTER = 5;
const staffActor = (session) => `staff:${session.staff_code || "STF-UNKNOWN"}#${String(session.id || "").replace(/-/g, "").slice(0, 8)}`;

function createAdminStaff({ pool, sendJSON, getBody, getRequestIp, adminTokenHash, newAdminSessionToken, getAdminSessionFromRequest, authz, env = process.env }) {
  const clean = (v, n = 200) => String(v == null ? "" : v).trim().slice(0, n);
  // Read-only runtime readiness contract. Normal startup marks this ready only after
  // ensureSchema() and admin-authz.ensureSchema() both complete. The schema-ready
  // preview runtime skips DDL, so it must prove the full auth/RBAC shape before any
  // Admin session lookup or permission decision is attempted.
  const REQUIRED_BOOTSTRAP = Object.freeze({
    howdi_staff: ["id", "staff_code", "email", "display_name", "role", "status", "password_hash", "invite_token_hash", "invite_expires_at", "mfa_secret_enc", "mfa_pending_enc", "mfa_enrolled_at", "mfa_last_step", "failed_attempts", "locked_until", "organization_id"],
    howdi_staff_pending: ["id", "token_hash", "staff_id", "step", "tries", "expires_at", "used"],
    howdi_staff_audit: ["id", "at", "actor_staff_id", "actor_label", "session_id", "action", "target_staff_id", "organization_id", "ip_address", "metadata"],
    howdi_staff_recovery_codes: ["id", "staff_id", "code_hash", "key_id", "used_at"],
    howdi_break_glass_custodians: ["id", "staff_id", "designated_by", "designated_at", "expires_at", "revoked_at", "revoked_by"],
    howdi_admin_sessions: ["id", "username", "token_hash", "ip_address", "user_agent", "is_active", "created_at", "last_seen_at", "expires_at", "revoked_at", "revoked_reason", "staff_id", "auth_method", "mfa_verified_at"],
    howdi_admin_security_audit: ["id", "session_id", "username", "action", "method", "path", "ip_address", "metadata", "created_at"],
    howdi_staff_grants: ["id", "staff_id", "action", "organization_id", "granted_by_staff_id", "granted_by_shared", "granted_at", "revoked_at", "revoked_by_staff_id"],
    howdi_admin_approvals: ["id", "action", "organization_id", "payload", "payload_hash", "status", "maker_staff_id", "maker_session_id", "checker_staff_id", "checker_session_id", "decided_at", "decision_note", "expires_at", "created_at"],
  });
  let bootstrapReady = false;
  async function checkBootstrapReady() {
    const tableNames = Object.keys(REQUIRED_BOOTSTRAP);
    const result = await pool.query(`SELECT table_name,column_name
      FROM information_schema.columns
      WHERE table_schema::text = ANY(current_schemas(FALSE)::text[]) AND table_name = ANY($1::text[])`, [tableNames]);
    const columnsByTable = new Map();
    for (const row of result.rows || []) {
      if (!columnsByTable.has(row.table_name)) columnsByTable.set(row.table_name, new Set());
      columnsByTable.get(row.table_name).add(row.column_name);
    }
    const missing = [];
    for (const [tableName, columns] of Object.entries(REQUIRED_BOOTSTRAP)) {
      const found = columnsByTable.get(tableName);
      if (!found) missing.push(`${tableName} (table)`);
      else for (const column of columns) if (!found.has(column)) missing.push(`${tableName}.${column}`);
    }
    if (missing.length) throw new Error(`ADMIN_SCHEMA_INCOMPLETE:${missing.join(",")}`);
    return true;
  }
  async function ensureBootstrapReady(_req, res) {
    if (bootstrapReady) return true;
    try {
      await checkBootstrapReady();
      bootstrapReady = true;
      return true;
    } catch {
      if (res && !res.headersSent) sendJSON(res, 503, { status: "error", code: "ADMIN_SCHEMA_NOT_READY", message: "Admin sign-in and permissions are temporarily unavailable." });
      return false;
    }
  }
  async function ensureSchema() {
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_staff (
      id BIGSERIAL PRIMARY KEY, staff_code VARCHAR(20) UNIQUE NOT NULL, email VARCHAR(255) NOT NULL, display_name VARCHAR(120) NOT NULL,
      role VARCHAR(30) NOT NULL, status VARCHAR(12) NOT NULL DEFAULT 'invited',
      password_hash TEXT, invite_token_hash VARCHAR(64), invite_expires_at TIMESTAMPTZ,
      mfa_secret_enc TEXT, mfa_pending_enc TEXT, mfa_enrolled_at TIMESTAMPTZ, mfa_last_step BIGINT NOT NULL DEFAULT 0,
      failed_attempts INTEGER NOT NULL DEFAULT 0, locked_until TIMESTAMPTZ,
      created_by_staff_id BIGINT, created_by_shared BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT howdi_staff_role_chk CHECK (role IN ('founder','super_admin','operations','support','finance','reviewer')),
      CONSTRAINT howdi_staff_status_chk CHECK (status IN ('invited','active','suspended','revoked')))`);
    await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS howdi_staff_email_uidx ON howdi_staff(lower(email))`);
    await pool.query(`CREATE OR REPLACE FUNCTION howdi_staff_no_delete() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'staff identities are never deleted or reused'; END $$ LANGUAGE plpgsql`);
    await pool.query(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='howdi_staff_no_delete_trg') THEN CREATE TRIGGER howdi_staff_no_delete_trg BEFORE DELETE ON howdi_staff FOR EACH ROW EXECUTE FUNCTION howdi_staff_no_delete(); END IF; END $$`);
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_staff_pending (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), token_hash VARCHAR(64) UNIQUE NOT NULL, staff_id BIGINT NOT NULL REFERENCES howdi_staff(id),
      step VARCHAR(8) NOT NULL, tries INTEGER NOT NULL DEFAULT 0, expires_at TIMESTAMPTZ NOT NULL, used BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_staff_audit (id BIGSERIAL PRIMARY KEY, at TIMESTAMPTZ NOT NULL DEFAULT NOW(), actor_staff_id BIGINT, actor_label VARCHAR(80) NOT NULL, session_id UUID,
      action VARCHAR(60) NOT NULL, target_staff_id BIGINT, organization_id BIGINT, ip_address VARCHAR(100), metadata JSONB NOT NULL DEFAULT '{}'::jsonb)`);
    await pool.query(`CREATE OR REPLACE FUNCTION howdi_staff_audit_append_only() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'howdi_staff_audit is append-only'; END $$ LANGUAGE plpgsql`);
    await pool.query(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='howdi_staff_audit_ro_trg') THEN CREATE TRIGGER howdi_staff_audit_ro_trg BEFORE UPDATE OR DELETE ON howdi_staff_audit FOR EACH ROW EXECUTE FUNCTION howdi_staff_audit_append_only(); END IF; END $$`);
    await pool.query(`ALTER TABLE howdi_admin_sessions ADD COLUMN IF NOT EXISTS staff_id BIGINT`);
    await pool.query(`ALTER TABLE howdi_admin_sessions ADD COLUMN IF NOT EXISTS auth_method VARCHAR(10) NOT NULL DEFAULT 'shared'`);
    await pool.query(`ALTER TABLE howdi_admin_sessions ADD COLUMN IF NOT EXISTS mfa_verified_at TIMESTAMPTZ`);
    await pool.query(`ALTER TABLE howdi_admin_security_audit ADD COLUMN IF NOT EXISTS staff_id BIGINT`).catch(() => {});
    // Founder round 4 (decision 5): two separately designated break-glass custodians, with expiry and revocation. No custodian, no break-glass.
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_break_glass_custodians (id BIGSERIAL PRIMARY KEY, staff_id BIGINT NOT NULL REFERENCES howdi_staff(id),
      designated_by BIGINT NOT NULL REFERENCES howdi_staff(id), designated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), expires_at TIMESTAMPTZ NOT NULL,
      revoked_at TIMESTAMPTZ, revoked_by BIGINT REFERENCES howdi_staff(id))`);
    await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS howdi_bg_custodian_active ON howdi_break_glass_custodians(staff_id) WHERE revoked_at IS NULL`);
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_staff_recovery_codes (id BIGSERIAL PRIMARY KEY, staff_id BIGINT NOT NULL REFERENCES howdi_staff(id), code_hash VARCHAR(64) NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), used_at TIMESTAMPTZ)`);
    await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS howdi_staff_recovery_hash_uidx ON howdi_staff_recovery_codes(code_hash)`);
    await pool.query(`ALTER TABLE howdi_staff_recovery_codes ADD COLUMN IF NOT EXISTS key_id VARCHAR(16)`); // SR-05 N-3 (NULL = before SR-05)
    { const r = keyRing(env); if (r) console.log(`✅ SR-05 staff keys: current ${r.currentId}; previous: ${r.previous.length ? r.previous.map((x) => x.id).join(",") : "none usable"}; ignored ${r.ignored}`); }
    await require('./scripts/founder-recovery.cjs').ensure(pool);
    await authz.ensureSchema();
    bootstrapReady = true;
  }
  // Recovery codes: 8 per enrolment, 60 random bits each, stored only as HMAC(server key); single use; using one forces re-enrolment of the authenticator.
  const rcHash = (key, code) => crypto.createHmac("sha256", key).update(String(code).toLowerCase().replace(/[^a-z2-7]/g, "")).digest("hex");
  async function issueRecoveryCodes(ring, staffId, db = pool) { const key = ring.current; // SR-05 N-3: always the current key; the row records its id
    await db.query(`UPDATE howdi_staff_recovery_codes SET used_at=NOW() WHERE staff_id=$1 AND used_at IS NULL`, [staffId]);
    const out = [];
    for (let i = 0; i < 8; i++) { const raw = b32(crypto.randomBytes(8)).toLowerCase().replace(/=/g, "").slice(0, 12); const code = raw.match(/.{4}/g).join("-"); out.push(code);
      await db.query(`INSERT INTO howdi_staff_recovery_codes(staff_id,code_hash,key_id) VALUES($1,$2,$3)`, [staffId, rcHash(key, code), ring.currentId]); }
    return out;
  }
  const audit = (req, actor, action, target, meta = {}) => pool.query(`INSERT INTO howdi_staff_audit(actor_staff_id,actor_label,session_id,action,target_staff_id,ip_address,metadata) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb)`,
    [actor && actor.staff_id || null, actor ? (actor.staff_code ? staffActor(actor) : `shared:${actor.username || "admin"}#${String(actor.id || "").replace(/-/g, "").slice(0, 8)}`) : "anonymous", actor && actor.id || null, action, target || null, getRequestIp(req), JSON.stringify(meta)]).catch(() => {});
  const auditRequired = (client, req, actor, action, target, meta = {}) => client.query(`INSERT INTO howdi_staff_audit(actor_staff_id,actor_label,session_id,action,target_staff_id,ip_address,metadata) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb)`,
    [actor && actor.staff_id || null, actor ? (actor.staff_code ? staffActor(actor) : `shared:${actor.username || "admin"}#${String(actor.id || "").replace(/-/g, "").slice(0, 8)}`) : "anonymous", actor && actor.id || null, action, target || null, getRequestIp(req), JSON.stringify(meta)]);

  async function mintSession(req, staff) {
    const raw = newAdminSessionToken(); const hours = Math.max(1, Math.min(8, Number(env.ADMIN_SESSION_HOURS || 8)));
    const row = (await pool.query(`INSERT INTO howdi_admin_sessions(username,token_hash,ip_address,user_agent,expires_at,staff_id,auth_method,mfa_verified_at) VALUES($1,$2,$3,$4,NOW()+($5||' hours')::interval,$6,'staff',NOW()) RETURNING id,expires_at`,
      [staff.staff_code, adminTokenHash(raw), getRequestIp(req), String(req.headers["user-agent"] || "").slice(0, 1000), String(hours), staff.id])).rows[0];
    await audit(req, { staff_id: staff.id, staff_code: staff.staff_code, id: row.id }, "STAFF_LOGIN_SUCCESS", staff.id, { mfa: true });
    return { token: raw, session: { id: row.id, expires_at: row.expires_at }, staff: publicStaff(staff) };
  }
  const publicStaff = (s) => ({ id: String(s.id), staff_code: s.staff_code, email: s.email, display_name: s.display_name, role: s.role, status: s.status, organization_id: s.organization_id == null ? null : String(s.organization_id), mfa_enrolled: Boolean(s.mfa_enrolled_at) });
  async function newPending(staffId, step) { const raw = "stp-" + crypto.randomBytes(24).toString("hex"); await pool.query(`INSERT INTO howdi_staff_pending(token_hash,staff_id,step,expires_at) VALUES($1,$2,$3,NOW()+($4||' milliseconds')::interval)`, [sha(raw), staffId, step, String(PENDING_TTL_MS)]); return raw; }
  async function takePending(raw, step) { // only a live, unused pending token of the right step; counts every attempt
    const r = (await pool.query(`UPDATE howdi_staff_pending SET tries=tries+1 WHERE token_hash=$1 AND used=FALSE AND expires_at>NOW() AND step=$2 AND tries<$3 RETURNING id,staff_id`, [sha(raw), step, MAX_PENDING_TRIES])).rows[0];
    return r || null;
  }
  const deny = (res, code = 401, msg = "Invalid credentials or code.", c = "STAFF_AUTH_FAILED") => sendJSON(res, code, { status: "error", code: c, message: msg });
  // Founder round 4: failed TOTP, recovery or step-up attempts count toward the same lockout as passwords (5 failures, 15 minutes).
  const applyMfaFail = (staffId, db = pool) => db.query(`UPDATE howdi_staff SET failed_attempts=failed_attempts+1, locked_until=CASE WHEN failed_attempts+1>=$2 THEN NOW()+($3||' milliseconds')::interval ELSE locked_until END WHERE id=$1`, [staffId, LOCK_AFTER, String(LOCK_MS)]);
  const mfaFail = (staffId) => applyMfaFail(staffId).catch(() => {});
  const isLocked = (s) => Boolean(s && s.locked_until && new Date(s.locked_until) > new Date());
  const loadStaff = async (id) => (await pool.query(`SELECT * FROM howdi_staff WHERE id=$1`, [id])).rows[0] || null;

  // SR-05 N-3: open a sealed MFA secret with the key ring; re-seal under the current key when an older key was used.
  async function openOrDeny(req, res, s, sealed, column = null, db = pool) {
    const ring = keyRing(env);
    try {
      const o = openRing(ring, sealed);
      if (!o.current && column) {
        await db.query(`UPDATE howdi_staff SET ${column === "mfa_secret_enc" ? "mfa_secret_enc" : "mfa_pending_enc"}=$2,updated_at=NOW() WHERE id=$1 AND ${column === "mfa_secret_enc" ? "mfa_secret_enc" : "mfa_pending_enc"}=$3`, [s.id, sealRing(ring, o.plain), sealed]);
        await audit(req, { staff_id: s.id, staff_code: s.staff_code }, "STAFF_MFA_SECRET_RESEALED", s.id, { from_key: o.keyId, to_key: ring.currentId });
      }
      return o.plain;
    } catch (e) {
      if (!(e instanceof StaffKeyMismatch)) throw e;
      await audit(req, { staff_id: s.id, staff_code: s.staff_code }, "STAFF_KEY_MISMATCH", s.id, { sealed_key: sealedKeyId(sealed), current_key: ring.currentId });
      deny(res, 503, "Staff sign-in cannot read this account's authenticator with the configured keys. Contact the HOWDI security owner.", "STAFF_KEY_MISMATCH");
      return null;
    }
  }

  async function pub(req, res, route) {
    const ring = keyRing(env); const key = ring && ring.current; const body = await getBody(req);
    if (route === "activate") {
      const token = clean(body.token, 200), pw = String(body.password || "");
      if (!strongPassword(pw)) return sendJSON(res, 400, { status: "error", code: "WEAK_PASSWORD", message: "Use at least 12 characters with upper and lower case letters, a number and a symbol." });
      const client = await pool.connect(); let row;
      try {
        await client.query("BEGIN");
        row = (await client.query(`UPDATE howdi_staff SET password_hash=$2,status='active',invite_token_hash=NULL,invite_expires_at=NULL,updated_at=NOW()
          WHERE invite_token_hash=$1 AND invite_expires_at>NOW() AND status='invited' RETURNING id,staff_code,role`, [sha(token), hashPassword(pw)])).rows[0];
        if (!row) { await client.query("ROLLBACK"); return deny(res, 400, "This activation link is invalid or has expired.", "ACTIVATION_INVALID"); }
        await auditRequired(client, req, { staff_id: row.id, staff_code: row.staff_code }, row.role === "founder" ? "FOUNDER_ACCEPTED" : "STAFF_ACTIVATED", row.id, { role: row.role });
        await client.query("COMMIT");
      } catch (e) { await client.query("ROLLBACK").catch(() => {}); throw e; }
      finally { client.release(); }
      return sendJSON(res, 200, { status: "success", message: "Account activated. Sign in and set up your authenticator." });
    }
    if (route === "login") {
      const email = clean(body.email, 255).toLowerCase(), pw = String(body.password || "");
      const s = email ? (await pool.query(`SELECT * FROM howdi_staff WHERE lower(email)=$1`, [email])).rows[0] : null;
      const locked = s && s.locked_until && new Date(s.locked_until) > new Date();
      const okPw = checkPassword(pw, s && s.password_hash && !locked ? s.password_hash : DUMMY) && s && s.password_hash && !locked;
      if (!okPw || s.status !== "active") {
        if (s && s.status === "active" && !locked) { const f = s.failed_attempts + 1; await pool.query(`UPDATE howdi_staff SET failed_attempts=$2::int,locked_until=CASE WHEN $2::int>=$3::int THEN NOW()+($4||' milliseconds')::interval ELSE locked_until END WHERE id=$1`, [s.id, f, MAX_FAILS, String(LOCK_MS)]); }
        await audit(req, s ? { staff_id: s.id, staff_code: s.staff_code } : null, "STAFF_LOGIN_FAILED", s && s.id, { reason: !s ? "unknown" : locked ? "locked" : s.status !== "active" ? s.status : "password" });
        return deny(res);
      }
      // The failure counter is NOT reset here: only a verified second factor resets it, so re-signing in cannot clear a lockout.
      const step = s.mfa_enrolled_at ? "verify" : "enroll";
      return sendJSON(res, 200, { status: "mfa_required", step, pending_token: await newPending(s.id, step), expires_in: PENDING_TTL_MS / 1000 });
    }
    if (!key) return deny(res, 503, "Staff sign-in is not configured on this server.", "STAFF_AUTH_NOT_CONFIGURED");
    const pend = await takePending(clean(body.pending_token, 200), route === "mfa/enroll" || route === "mfa/confirm" ? "enroll" : "verify");
    if (!pend) return deny(res);
    const s = await loadStaff(pend.staff_id); if (!s || s.status !== "active") return deny(res);
    if (isLocked(s)) { await audit(req, { staff_id: s.id, staff_code: s.staff_code }, "STAFF_LOCKED_REFUSED", s.id, { route }); return deny(res, 423, "This account is locked. Ask a second founder for a break-glass reset.", "STAFF_LOCKED"); }
    if (route === "mfa/enroll") {
      if (s.mfa_enrolled_at || s.mfa_secret_enc) return deny(res);
      const secret = crypto.randomBytes(20);
      const pending = await pool.query(`UPDATE howdi_staff SET mfa_pending_enc=$2 WHERE id=$1 AND mfa_enrolled_at IS NULL AND mfa_secret_enc IS NULL RETURNING id`, [s.id, sealRing(ring, secret)]);
      if (!pending.rowCount) return deny(res);
      return sendJSON(res, 200, { status: "success", secret_base32: b32(secret), otpauth_uri: `otpauth://totp/HOWDI%20Admin:${encodeURIComponent(s.staff_code)}?secret=${b32(secret)}&issuer=HOWDI%20Admin&digits=6&period=30` });
    }
    if (route === "mfa/confirm") {
      if (s.mfa_enrolled_at || s.mfa_secret_enc || !s.mfa_pending_enc) return deny(res);
      const secret = await openOrDeny(req, res, s, s.mfa_pending_enc); if (!secret) return; const st = totpMatch(secret, body.code);
      if (!st) { await mfaFail(s.id); await audit(req, { staff_id: s.id, staff_code: s.staff_code }, "STAFF_MFA_FAILED", s.id, { phase: "enroll" }); return deny(res); }
      const confirmed = await pool.query(`UPDATE howdi_staff SET mfa_secret_enc=mfa_pending_enc,mfa_pending_enc=NULL,mfa_enrolled_at=NOW(),mfa_last_step=$2 WHERE id=$1 AND mfa_enrolled_at IS NULL AND mfa_secret_enc IS NULL AND mfa_pending_enc=$3 RETURNING id`, [s.id, st, s.mfa_pending_enc]);
      if (!confirmed.rowCount) return deny(res);
      await pool.query(`UPDATE howdi_staff_pending SET used=TRUE WHERE staff_id=$1 AND step='enroll' AND used=FALSE`, [s.id]);
      await audit(req, { staff_id: s.id, staff_code: s.staff_code }, "STAFF_MFA_ENROLLED", s.id);
      const recovery_codes = await issueRecoveryCodes(ring, s.id);
      return sendJSON(res, 200, { status: "success", ...(await mintSession(req, { ...s, mfa_enrolled_at: new Date() })), recovery_codes, recovery_note: "Shown once. Each works once; using one resets your authenticator." });
    }
    // mfa/verify — with `recovery_code` instead of `code`: consume it, drop the old authenticator, revoke live sessions, require re-enrolment
    if (route === "mfa/verify" && body.recovery_code) {
      const used = (await pool.query(`UPDATE howdi_staff_recovery_codes SET used_at=NOW() WHERE staff_id=$1 AND code_hash = ANY($2::text[]) AND used_at IS NULL RETURNING id`, [s.id, ring.all.map((k) => rcHash(k.key, clean(body.recovery_code, 40)))])).rowCount; // SR-05 N-3: any configured key
      if (!used) { await mfaFail(s.id); await audit(req, { staff_id: s.id, staff_code: s.staff_code }, "STAFF_MFA_FAILED", s.id, { phase: "recovery" }); return deny(res); }
      await pool.query(`UPDATE howdi_staff_pending SET used=TRUE WHERE id=$1`, [pend.id]);
      await pool.query(`UPDATE howdi_staff SET mfa_secret_enc=NULL,mfa_pending_enc=NULL,mfa_enrolled_at=NULL,mfa_last_step=0,updated_at=NOW() WHERE id=$1`, [s.id]);
      await pool.query(`UPDATE howdi_staff_recovery_codes SET used_at=NOW() WHERE staff_id=$1 AND used_at IS NULL`, [s.id]);
      const killed = (await pool.query(`UPDATE howdi_admin_sessions SET is_active=FALSE,revoked_at=NOW(),revoked_reason='mfa recovery' WHERE staff_id=$1 AND is_active=TRUE`, [s.id])).rowCount;
      await audit(req, { staff_id: s.id, staff_code: s.staff_code }, "STAFF_MFA_RECOVERY_USED", s.id, { sessions_revoked: killed });
      return sendJSON(res, 200, { status: "mfa_required", step: "enroll", pending_token: await newPending(s.id, "enroll"), expires_in: PENDING_TTL_MS / 1000, note: "Recovery code accepted. Set up a new authenticator to continue." });
    }
    if (!s.mfa_secret_enc) return deny(res);
    const totpSecret = await openOrDeny(req, res, s, s.mfa_secret_enc, "mfa_secret_enc"); if (!totpSecret) return;
    const st = totpMatch(totpSecret, body.code);
    const advanced = st ? (await pool.query(`UPDATE howdi_staff SET mfa_last_step=$2 WHERE id=$1 AND mfa_last_step<$2`, [s.id, st])).rowCount : 0; // a code (step) can be used once
    if (!st || !advanced) { await mfaFail(s.id); await audit(req, { staff_id: s.id, staff_code: s.staff_code }, "STAFF_MFA_FAILED", s.id, { phase: "verify", replay: Boolean(st) }); return deny(res); }
    await pool.query(`UPDATE howdi_staff SET failed_attempts=0, locked_until=NULL WHERE id=$1`, [s.id]);
    await pool.query(`UPDATE howdi_staff_pending SET used=TRUE WHERE id=$1`, [pend.id]);
    return sendJSON(res, 200, { status: "success", ...(await mintSession(req, s)) });
  }

  // ---- authorisation (ADM-SEC-002 Batch 2): every protected action goes through authz.can(); the role label itself grants nothing.
  const { CATALOG, TEMPLATES } = require("./admin-authz.cjs");
  const num = (v) => (v === undefined || v === null || v === "" ? null : Number(v));
  async function need(req, res, session, action, org, extra = {}) {
    const d = await authz.can(session, action, { organizationId: org });
    if (d.allowed) return true;
    await audit(req, session, "AUTHZ_DENIED", extra.target || null, { action, organization_id: org, reason: d.reason });
    deny(res, 403, "Not allowed.", "FORBIDDEN"); return false;
  }
  async function needFounderAction(req, res, session) {
    if (session.auth_method !== "staff" || session.staff_role !== "founder") {
      await audit(req, session, "AUTHZ_DENIED", null, { action: "staff.manage.founder", reason: "FOUNDER_SESSION_REQUIRED" });
      sendJSON(res, 403, { status: "error", code: "BREAK_GLASS_FOUNDER_ONLY", message: "Founder session required." });
      return false;
    }
    return need(req, res, session, "staff.manage.founder", null);
  }
  async function sessionHasFreshMfa(client, session) {
    if (!session || session.auth_method !== "staff" || !session.staff_id) return false;
    const row = (await client.query(`SELECT s.mfa_verified_at,st.role,st.status FROM howdi_admin_sessions s
      JOIN howdi_staff st ON st.id=s.staff_id WHERE s.id=$1::uuid AND s.staff_id=$2 AND s.is_active=TRUE AND s.expires_at>NOW()`, [session.id, session.staff_id])).rows[0];
    if (!row || row.role !== "founder" || row.status !== "active" || !row.mfa_verified_at) return false;
    const age = Date.now() - new Date(row.mfa_verified_at).getTime();
    return age >= 0 && age <= STEP_UP_MS;
  }
  async function managed(req, res, pathname, session) {
    const m = req.method;
    if (m === "GET" && pathname === "/api/admin/staff/me") return sendJSON(res, 200, { status: "success", identity: session.auth_method === "staff" ? { type: "staff", staff_code: session.staff_code, role: session.staff_role, display_name: session.staff_name } : { type: "shared", warning: "Shared admin credential: not an individual identity." }, session_ref: String(session.id).slice(0, 8) });
    // SR-05 N-3: regenerate my recovery codes (staff session + a fresh TOTP code); old codes are invalidated; new ones use the current key.
    if (m === "POST" && pathname === "/api/admin/staff/me/recovery-codes") {
      if (session.auth_method !== "staff" || !session.staff_id) return sendJSON(res, 403, { status: "error", code: "STAFF_ONLY", message: "Only an individual staff session can do this." });
      const ring = keyRing(env); if (!ring) return deny(res, 503, "Staff sign-in is not configured on this server.", "STAFF_AUTH_NOT_CONFIGURED");
      const b = await getBody(req), client = await pool.connect();
      try {
        await client.query("BEGIN");
        const s = (await client.query(`SELECT * FROM howdi_staff WHERE id=$1 FOR UPDATE`, [session.staff_id])).rows[0];
        if (!s || s.status !== "active" || !s.mfa_secret_enc) { await client.query("ROLLBACK"); return deny(res); }
        if (isLocked(s)) { await client.query("ROLLBACK"); return deny(res, 423, "This account is locked. Ask a second founder for a break-glass reset.", "STAFF_LOCKED"); }
        const secret = await openOrDeny(req, res, s, s.mfa_secret_enc, "mfa_secret_enc", client);
        if (!secret) { await client.query("ROLLBACK"); return; }
        const st = totpMatch(secret, b.code);
        const advanced = st ? (await client.query(`UPDATE howdi_staff SET mfa_last_step=$2 WHERE id=$1 AND mfa_last_step<$2 RETURNING id`, [s.id, st])).rowCount : 0;
        if (!st || !advanced) {
          await applyMfaFail(s.id, client);
          await client.query("COMMIT");
          await audit(req, session, "STAFF_MFA_FAILED", s.id, { phase: "recovery_regenerate", replay: Boolean(st) });
          return deny(res);
        }
        const recovery_codes = await issueRecoveryCodes(ring, s.id, client);
        await client.query("COMMIT");
        await audit(req, session, "STAFF_RECOVERY_CODES_REGENERATED", s.id, { count: recovery_codes.length, key_id: ring.currentId });
        return sendJSON(res, 200, { status: "success", recovery_codes, recovery_note: "Shown once. Your previous recovery codes no longer work." });
      } catch (e) { await client.query("ROLLBACK").catch(() => {}); throw e; }
      finally { client.release(); }
    }
    // Founder round 4: step-up. A fresh authenticator code (replay-protected) re-verifies THIS session for five minutes.
    if (m === "POST" && pathname === "/api/admin/staff/me/step-up") {
      if (session.auth_method !== "staff" || !session.staff_id) return sendJSON(res, 403, { status: "error", code: "STAFF_ONLY", message: "Only an individual staff session can do this." });
      const b = await getBody(req); const s = await loadStaff(session.staff_id);
      if (!s || s.status !== "active" || !s.mfa_secret_enc || isLocked(s)) return deny(res, isLocked(s) ? 423 : 401, isLocked(s) ? "This account is locked." : "Invalid credentials or code.", isLocked(s) ? "STAFF_LOCKED" : "STAFF_AUTH_FAILED");
      const secret = await openOrDeny(req, res, s, s.mfa_secret_enc, "mfa_secret_enc"); if (!secret) return true;
      const st = totpMatch(secret, b.code);
      const advanced = st ? (await pool.query(`UPDATE howdi_staff SET mfa_last_step=$2 WHERE id=$1 AND mfa_last_step<$2`, [s.id, st])).rowCount : 0;
      if (!st || !advanced) { await mfaFail(s.id); await audit(req, session, "STAFF_STEP_UP_FAILED", s.id, { replay: Boolean(st) }); return deny(res); }
      await pool.query(`UPDATE howdi_admin_sessions SET mfa_verified_at=NOW() WHERE id=$1::uuid`, [session.id]);
      await pool.query(`UPDATE howdi_staff SET failed_attempts=0, locked_until=NULL WHERE id=$1`, [s.id]);
      await audit(req, session, "STAFF_STEP_UP_OK", s.id);
      return sendJSON(res, 200, { status: "success", step_up_valid_seconds: STEP_UP_MS / 1000 });
    }
    // Founder decision round 4 (5): custodian designation, expiry and revocation. Founder-only, with a fresh step-up for each change.
    const custodianActive = async (staffId) => Boolean((await pool.query(`SELECT 1 FROM howdi_break_glass_custodians WHERE staff_id=$1 AND revoked_at IS NULL AND expires_at>NOW()`, [staffId])).rows[0]);
    {
      const revoke = pathname.match(/^\/api\/admin\/staff\/break-glass\/custodians\/(\d+)\/revoke\/?$/);
      if (pathname === "/api/admin/staff/break-glass/custodians" && m === "GET") {
        if (!(await needFounderAction(req, res, session))) return;
        const rows = (await pool.query(`SELECT c.id, c.staff_id, st.staff_code, c.designated_at, c.expires_at, c.revoked_at FROM howdi_break_glass_custodians c JOIN howdi_staff st ON st.id=c.staff_id ORDER BY c.id DESC LIMIT 200`)).rows;
        return sendJSON(res, 200, { status: "success", custodians: rows });
      }
      if ((m === "POST" && pathname === "/api/admin/staff/break-glass/custodians") || (m === "POST" && revoke)) {
        if (!(await needFounderAction(req, res, session))) return;
        const sv = (await pool.query(`SELECT mfa_verified_at FROM howdi_admin_sessions WHERE id=$1::uuid`, [session.id])).rows[0];
        const stepAge = sv && sv.mfa_verified_at ? Date.now() - new Date(sv.mfa_verified_at).getTime() : Infinity;
        if (!(stepAge >= 0 && stepAge <= STEP_UP_MS)) return sendJSON(res, 403, { status: "error", code: "STEP_UP_REQUIRED", message: "Confirm with your authenticator code first." });
        if (revoke) {
          const client = await pool.connect();
          try {
            await client.query("BEGIN");
            const r = (await client.query(`UPDATE howdi_break_glass_custodians SET revoked_at=NOW(), revoked_by=$2 WHERE id=$1 AND revoked_at IS NULL RETURNING staff_id`, [Number(revoke[1]), session.staff_id])).rows[0];
            if (!r) { await client.query("ROLLBACK"); return sendJSON(res, 404, { status: "error", code: "NOT_FOUND", message: "No active custodian designation." }); }
            await auditRequired(client, req, session, "BREAK_GLASS_CUSTODIAN_REVOKED", r.staff_id, { designation: Number(revoke[1]) });
            await client.query("COMMIT");
            return sendJSON(res, 200, { status: "success", message: "Custodian designation revoked." });
          } catch (e) { await client.query("ROLLBACK").catch(() => {}); throw e; } finally { client.release(); }
        }
        const b = await getBody(req); const target = Number(b.staff_id); const days = Math.min(Math.max(Number(b.expires_in_days) || 90, 1), 180);
        const who = target ? (await pool.query(`SELECT id, status, mfa_enrolled_at FROM howdi_staff WHERE id=$1`, [target])).rows[0] : null;
        if (!who || who.status !== "active" || !who.mfa_enrolled_at || target === Number(session.staff_id)) return sendJSON(res, 400, { status: "error", code: "CUSTODIAN_INVALID", message: "The custodian must be a different active staff member with an enrolled authenticator." });
        // An expired designation is closed (audited) so the person can be renewed; an active one still blocks a duplicate.
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const closed = (await client.query(`UPDATE howdi_break_glass_custodians SET revoked_at=NOW(), revoked_by=$2 WHERE staff_id=$1 AND revoked_at IS NULL AND expires_at<=NOW() RETURNING id`, [target, session.staff_id])).rows;
          for (const c of closed) await auditRequired(client, req, session, 'BREAK_GLASS_CUSTODIAN_EXPIRED', target, { designation: Number(c.id) });
          const row = (await client.query(`INSERT INTO howdi_break_glass_custodians (staff_id, designated_by, expires_at) VALUES ($1,$2, NOW() + ($3||' days')::interval) RETURNING id, expires_at`, [target, session.staff_id, String(days)])).rows[0];
          await auditRequired(client, req, session, "BREAK_GLASS_CUSTODIAN_DESIGNATED", target, { designation: Number(row.id), expires_in_days: days });
          await client.query("COMMIT");
          return sendJSON(res, 201, { status: "success", designation: row.id, expires_at: row.expires_at });
        } catch (error) {
          await client.query("ROLLBACK").catch(() => {});
          if (error && error.code === "23505") return sendJSON(res, 409, { status: "error", code: "ALREADY_CUSTODIAN", message: "This person is already a custodian." });
          throw error;
        } finally { client.release(); }
      }
    }
    // Founder round 4: audited break-glass. Only a founder can request it, and a DIFFERENT founder must approve with their own fresh
    // session. It clears the lock and the authenticator, revokes the person's sessions, and forces re-enrolment. It never sets a password,
    // never bypasses MFA, and never creates a shared credential. Both actors are audited.
    {
      const bg = pathname.match(/^\/api\/admin\/staff\/(\d+)\/break-glass\/?$/);
      if (m === "POST" && bg) {
        if (!(await needFounderAction(req, res, session))) return;
        if (session.auth_method !== "staff" || !(await custodianActive(session.staff_id))) return sendJSON(res, 403, { status: "error", code: "BREAK_GLASS_CUSTODIAN_ONLY", message: "Break-glass needs a designated custodian session." });
        const b = await getBody(req); const reason = clean(b.reason, 300);
        if (reason.length < 10) return sendJSON(res, 400, { status: "error", code: "REASON_REQUIRED", message: "Give a reason of at least 10 characters." });
        const approverRaw = String(b.approver_token || "").trim();
        const ap = approverRaw ? (await pool.query(`SELECT s.id AS session_id, st.id AS staff_id, st.role, st.staff_code, s.mfa_verified_at FROM howdi_admin_sessions s JOIN howdi_staff st ON st.id=s.staff_id
            WHERE s.token_hash=$1 AND s.is_active=TRUE AND s.expires_at>NOW() AND s.auth_method='staff' AND st.status='active' LIMIT 1`, [adminTokenHash(approverRaw)])).rows[0] : null;
        const approverAge = ap && ap.mfa_verified_at ? Date.now() - new Date(ap.mfa_verified_at).getTime() : Infinity;
        const fresh = approverAge >= 0 && approverAge <= STEP_UP_MS;
        const approverSession = ap && { id: ap.session_id, staff_id: ap.staff_id, auth_method: "staff", staff_role: ap.role, staff_code: ap.staff_code, mfa_verified_at: ap.mfa_verified_at };
        const approverGrant = approverSession ? await authz.can(approverSession, "staff.manage.founder", { organizationId: null }) : { allowed: false, reason: "NO_SESSION" };
        const approverCustodian = ap ? await custodianActive(ap.staff_id) : false;
        if (!ap || ap.role !== "founder" || !approverGrant.allowed || !approverCustodian || !fresh || String(ap.staff_id) === String(session.staff_id)) {
          const reason = !ap ? "no_approver" : ap.role !== "founder" ? "approver_not_founder" : !approverGrant.allowed ? "approver_missing_founder_grant" : !approverCustodian ? "approver_not_custodian" : !fresh ? "approver_not_fresh" : "same_person";
          await audit(req, session, "BREAK_GLASS_REFUSED", Number(bg[1]), { reason });
          return sendJSON(res, 403, { status: "error", code: "SECOND_CUSTODIAN_REQUIRED", message: "A different designated custodian must approve with a fresh session." });
        }
        const target = await loadStaff(Number(bg[1])); if (!target) return sendJSON(res, 404, { status: "error", code: "NOT_FOUND", message: "Staff not found." });
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const lockedTarget = (await client.query(`SELECT id FROM howdi_staff WHERE id=$1 FOR UPDATE`, [target.id])).rows[0];
          if (!lockedTarget) { await client.query("ROLLBACK"); return sendJSON(res, 404, { status: "error", code: "NOT_FOUND", message: "Staff not found." }); }
          await client.query(`UPDATE howdi_staff SET locked_until=NULL, failed_attempts=0, mfa_secret_enc=NULL, mfa_pending_enc=NULL, mfa_enrolled_at=NULL, mfa_last_step=0, updated_at=NOW() WHERE id=$1`, [target.id]);
          await client.query(`UPDATE howdi_admin_sessions SET is_active=FALSE, revoked_at=NOW(), revoked_reason='break-glass reset' WHERE staff_id=$1 AND is_active=TRUE`, [target.id]);
          await client.query(`UPDATE howdi_staff_recovery_codes SET used_at=NOW() WHERE staff_id=$1 AND used_at IS NULL`, [target.id]);
          await auditRequired(client, req, session, "BREAK_GLASS_RESET", target.id, { reason, approver_staff_id: String(ap.staff_id), approver_session: String(ap.session_id) });
          await auditRequired(client, req, { staff_id: ap.staff_id, staff_code: ap.staff_code, id: ap.session_id }, "BREAK_GLASS_APPROVED", target.id, { reason, requester_staff_id: String(session.staff_id) });
          await client.query("COMMIT");
        } catch (e) { await client.query("ROLLBACK").catch(() => {}); throw e; }
        finally { client.release(); }
        return sendJSON(res, 200, { status: "success", message: "Reset. The person must sign in with their password and set up a new authenticator." });
      }
    }
    if (m === "POST" && pathname === "/api/admin/staff/logout") { await pool.query(`UPDATE howdi_admin_sessions SET is_active=FALSE,revoked_at=NOW(),revoked_reason='logout' WHERE id=$1::uuid`, [session.id]); await audit(req, session, "STAFF_LOGOUT", session.staff_id); return sendJSON(res, 200, { status: "success" }); }
    if (m === "GET" && pathname === "/api/admin/authz/whoami") {
      if (session.auth_method !== "staff") return sendJSON(res, 200, { status: "success", identity: "shared", grants: [] });
      const g = (await pool.query(`SELECT action,organization_id FROM howdi_staff_grants WHERE staff_id=$1 AND revoked_at IS NULL ORDER BY action`, [session.staff_id])).rows;
      return sendJSON(res, 200, { status: "success", staff_code: session.staff_code, role_label: session.staff_role, note: "The role label grants nothing; only these grants do.", grants: g.map((x) => ({ action: x.action, scope: x.organization_id == null ? "global" : `org:${x.organization_id}` })), money_enabled: authz.moneyEnabled() });
    }
    // ADM-UI-S22-01: read-only catalogue for the explicit-permission picker. Describes actions and the roles' REFERENCE sets only;
    // it grants nothing. What a person may confer is still decided per request by the invite and grant routes (held in scope, not money).
    if (m === "GET" && pathname === "/api/admin/authz/catalogue") {
      if (session.auth_method !== "staff") return sendJSON(res, 401, { status: "error", code: "STAFF_SESSION_REQUIRED", message: "Staff session required." });
      if (!(await need(req, res, session, "staff.read", null))) return;
      const actions = Object.keys(CATALOG).sort().map((a) => ({ action: a, risk: CATALOG[a].risk || "standard", money: Boolean(CATALOG[a].money), global_only: Boolean(CATALOG[a].global_only), checker: Boolean(CATALOG[a].checker) }));
      const roles = {}; for (const r of ROLES) roles[r] = { global: Boolean(TEMPLATES[r].global), reference_actions: TEMPLATES[r].actions.slice() };
      return sendJSON(res, 200, { status: "success", actions, roles, money_enabled: authz.moneyEnabled(), max_grants_per_invite: 40, note: "Reference sets are documentation only; every permission must be selected explicitly and must be held by the person conferring it." });
    }
    if (m === "POST" && pathname === "/api/admin/authz/check") { const b = await getBody(req); const d = await authz.can(session, clean(b.action, 80), { organizationId: num(b.organization_id) }); return sendJSON(res, 200, { status: "success", allowed: d.allowed, reason: d.reason }); }
    // ---- maker / checker primitives (non-money test action: ops.config.change; money actions are refused while money is disabled)
    if (pathname === "/api/admin/authz/approvals" && m === "POST") {
      const b = await getBody(req); const action = clean(b.action, 80); const base = action.replace(/\.(initiate|approve)$/, "");
      const r = await authz.propose(session, CATALOG[action] ? action : base + ".initiate", num(b.organization_id), b.payload);
      if (r.error) { await audit(req, session, "APPROVAL_PROPOSE_DENIED", null, { action, reason: r.error }); return sendJSON(res, r.status, { status: "error", code: r.error, message: "Not allowed." }); }
      await audit(req, session, "APPROVAL_PROPOSED", null, { approval: r.row.id, action: r.row.action, organization_id: r.row.organization_id });
      return sendJSON(res, 201, { status: "success", approval: pubApproval(r.row), note: "Nothing is executed by this record; a different authorised person must approve it." });
    }
    if (pathname === "/api/admin/authz/approvals" && m === "GET") {
      if (session.auth_method !== "staff") return deny(res, 403, "Not allowed.", "FORBIDDEN");
      const rows = (await pool.query(`SELECT * FROM howdi_admin_approvals WHERE maker_staff_id=$1 OR checker_staff_id=$1 OR action IN (SELECT replace(action,'.approve','.initiate') FROM howdi_staff_grants WHERE staff_id=$1 AND revoked_at IS NULL AND action LIKE '%.approve') ORDER BY id DESC LIMIT 100`, [session.staff_id])).rows;
      const out = []; for (const a of rows) { if (Number(a.maker_staff_id) === Number(session.staff_id) || Number(a.checker_staff_id) === Number(session.staff_id) || (await authz.can(session, CATALOG[a.action].checker, { organizationId: a.organization_id })).allowed) out.push(pubApproval(a)); }
      return sendJSON(res, 200, { status: "success", approvals: out });
    }
    const am = pathname.match(/^\/api\/admin\/authz\/approvals\/(\d+)\/(approve|reject|cancel)\/?$/);
    if (m === "POST" && am) {
      const b = await getBody(req); const id = Number(am[1]);
      if (am[2] === "cancel") { const r = await pool.query(`UPDATE howdi_admin_approvals SET status='cancelled',decided_at=NOW() WHERE id=$1 AND status='pending' AND maker_staff_id=$2 RETURNING id`, [id, session.staff_id || 0]); return r.rowCount ? sendJSON(res, 200, { status: "success" }) : deny(res, 404, "Not found.", "NOT_FOUND"); }
      const r = await authz.decide(session, id, am[2], b.note);
      if (r.error) { await audit(req, session, "APPROVAL_DECISION_DENIED", null, { approval: id, reason: r.error, ...(r.audit || {}) }); return sendJSON(res, r.status, { status: "error", code: r.error, message: "Not allowed." }); }
      await audit(req, session, "APPROVAL_" + r.row.status.toUpperCase(), null, { approval: r.row.id, action: r.row.action, maker_staff_id: Number(r.row.maker_staff_id) });
      return sendJSON(res, 200, { status: "success", approval: pubApproval(r.row) });
    }
    // ---- grants
    const gm = pathname.match(/^\/api\/admin\/staff\/(\d+)\/grants(?:\/(\d+)\/revoke)?\/?$/);
    if (gm) {
      const t = await loadStaff(Number(gm[1])); if (!t) return sendJSON(res, 404, { status: "error", code: "NOT_FOUND", message: "Staff member not found." });
      if (m === "GET" && !gm[2]) { if (!(await need(req, res, session, "staff.read", t.organization_id, { target: t.id }))) return; const g = (await pool.query(`SELECT id,action,organization_id,granted_at,revoked_at FROM howdi_staff_grants WHERE staff_id=$1 ORDER BY id`, [t.id])).rows; return sendJSON(res, 200, { status: "success", grants: g }); }
      if (m === "POST") {
        if (session.staff_id && Number(session.staff_id) === Number(t.id)) { await audit(req, session, "AUTHZ_DENIED", t.id, { reason: "SELF_GRANT" }); return sendJSON(res, 409, { status: "error", code: "SELF_ACTION", message: "You cannot change your own permissions." }); }
        if (t.status !== "active" && t.status !== "invited") return sendJSON(res, 409, { status: "error", code: "BAD_STATE", message: "Only active or invited staff can receive permissions." });
        if (gm[2]) { // revoke one grant
          const g = (await pool.query(`SELECT * FROM howdi_staff_grants WHERE id=$1 AND staff_id=$2 AND revoked_at IS NULL`, [Number(gm[2]), t.id])).rows[0]; if (!g) return deny(res, 404, "Not found.", "NOT_FOUND");
          if (!(await need(req, res, session, "staff.grant", g.organization_id, { target: t.id }))) return;
          if (g.organization_id == null && !(await need(req, res, session, "staff.grant.global", null, { target: t.id }))) return;
          const client = await pool.connect();
          try {
            await client.query("BEGIN");
            const revoked = await client.query(`UPDATE howdi_staff_grants SET revoked_at=NOW(),revoked_by_staff_id=$2 WHERE id=$1 AND staff_id=$3 AND revoked_at IS NULL RETURNING id`, [g.id, session.staff_id || null, t.id]);
            if (!revoked.rowCount) { await client.query("ROLLBACK"); return deny(res, 404, "Not found.", "NOT_FOUND"); }
            await auditRequired(client, req, session, "GRANT_REVOKED", t.id, { action: g.action, organization_id: g.organization_id });
            await client.query("COMMIT");
            return sendJSON(res, 200, { status: "success" });
          } catch (e) { await client.query("ROLLBACK").catch(() => {}); throw e; } finally { client.release(); }
        }
        const b = await getBody(req); const action = clean(b.action, 80), org = num(b.organization_id); const def = CATALOG[action];
        if (!def) return sendJSON(res, 400, { status: "error", code: "UNKNOWN_ACTION", message: "Unknown action." });
        if (def.money && !authz.moneyEnabled()) return sendJSON(res, 409, { status: "error", code: "MONEY_DISABLED", message: "Money-affecting permissions cannot be granted while money actions are disabled." });
        if (def.global_only && org !== null) return sendJSON(res, 400, { status: "error", code: "GLOBAL_ONLY", message: "This permission is platform-level only." });
        if (!(await need(req, res, session, "staff.grant", org, { target: t.id }))) return;
        if (org === null && !(await need(req, res, session, "staff.grant.global", null, { target: t.id }))) return;
        if (!(await need(req, res, session, action, org, { target: t.id }))) return;               // you cannot hand out what you do not hold, in that scope
        if (org === null && !TEMPLATES[t.role].global) return sendJSON(res, 409, { status: "error", code: "GLOBAL_NOT_FOR_ROLE", message: "This role is organisation-scoped; global permissions are not allowed." });
        if (org !== null && t.organization_id != null && Number(t.organization_id) !== org) return sendJSON(res, 409, { status: "error", code: "ORG_MISMATCH", message: "This person belongs to a different organisation." });
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const ins = await client.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id,granted_by_staff_id,granted_by_shared) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id`, [t.id, action, org, session.staff_id || null, session.auth_method !== "staff"]);
          if (ins.rowCount) await auditRequired(client, req, session, "GRANT_ADDED", t.id, { action, organization_id: org });
          await client.query("COMMIT");
          return sendJSON(res, ins.rowCount ? 201 : 200, { status: "success", granted: Boolean(ins.rowCount) });
        } catch (e) { await client.query("ROLLBACK").catch(() => {}); throw e; } finally { client.release(); }
      }
    }
    // ---- sole-founder recovery requests (created only by the infrastructure CLI; founders can see and cancel)
    if (pathname === "/api/admin/staff/recovery-requests" && m === "GET") {
      if (!(await need(req, res, session, "staff.manage.founder", null))) return;
      const r = (await pool.query(`SELECT q.id,q.kind,q.status,q.requested_at,q.executes_after,q.operator,q.reason,s.staff_code FROM howdi_staff_recovery_requests q JOIN howdi_staff s ON s.id=q.staff_id ORDER BY q.id DESC LIMIT 50`)).rows;
      return sendJSON(res, 200, { status: "success", requests: r.map((x) => ({ id: String(x.id), staff_code: x.staff_code, kind: x.kind, status: x.status, requested_at: x.requested_at, executes_after: x.executes_after, operator: x.operator, reason: x.reason })) });
    }
    const rc = pathname.match(/^\/api\/admin\/staff\/recovery-requests\/(\d+)\/cancel\/?$/);
    if (m === "POST" && rc) {
      if (!(await need(req, res, session, "staff.manage.founder", null))) return;
      const r = await pool.query(`UPDATE howdi_staff_recovery_requests SET status='cancelled',cancelled_by_staff_id=$2,cancelled_at=NOW() WHERE id=$1 AND status='pending' RETURNING staff_id`, [rc[1], session.staff_id || null]);
      if (!r.rowCount) return sendJSON(res, 409, { status: "error", code: "NOT_PENDING", message: "That request is not pending." });
      await audit(req, session, "FOUNDER_RECOVERY_CANCELLED", r.rows[0].staff_id, { request: Number(rc[1]) }); return sendJSON(res, 200, { status: "success" });
    }
    // ---- manager-assisted MFA reset (identity verified out of band by the manager; audited; sessions revoked; re-enrolment forced)
    const mr = pathname.match(/^\/api\/admin\/staff\/(\d+)\/mfa\/reset\/?$/);
    if (m === "POST" && mr) {
      const id = Number(mr[1]); const t = await loadStaff(id);
      if (!t) return sendJSON(res, 404, { status: "error", code: "NOT_FOUND", message: "Staff member not found." });
      if (session.staff_id && Number(session.staff_id) === id) return sendJSON(res, 409, { status: "error", code: "SELF_ACTION", message: "You cannot reset your own MFA; ask another manager." });
      if (!(await need(req, res, session, "staff.mfa.reset", t.organization_id, { target: id }))) return;
      if (t.role === "founder" && !(await need(req, res, session, "staff.manage.founder", null, { target: id }))) return;
      const b = await getBody(req); const method = clean(b.verification_method, 40), note = clean(b.verification_note, 300);
      if (!["in_person", "video_id_check", "verified_callback"].includes(method) || note.length < 10 || clean(b.confirm_staff_code, 20) !== t.staff_code)
        return sendJSON(res, 400, { status: "error", code: "VERIFICATION_REQUIRED", message: "State how you verified the person's identity (in_person | video_id_check | verified_callback), add a note of at least 10 characters, and confirm their staff code." });
      if (t.status !== "active" && t.status !== "suspended") return sendJSON(res, 409, { status: "error", code: "BAD_STATE", message: "Only active or suspended staff can have MFA reset." });
      await pool.query(`UPDATE howdi_staff SET mfa_secret_enc=NULL,mfa_pending_enc=NULL,mfa_enrolled_at=NULL,mfa_last_step=0,failed_attempts=0,locked_until=NULL,updated_at=NOW() WHERE id=$1`, [id]);
      await pool.query(`UPDATE howdi_staff_recovery_codes SET used_at=NOW() WHERE staff_id=$1 AND used_at IS NULL`, [id]);
      await pool.query(`UPDATE howdi_staff_pending SET used=TRUE WHERE staff_id=$1 AND used=FALSE`, [id]);
      const killed = (await pool.query(`UPDATE howdi_admin_sessions SET is_active=FALSE,revoked_at=NOW(),revoked_reason='mfa reset' WHERE staff_id=$1 AND is_active=TRUE`, [id])).rowCount;
      await audit(req, session, "STAFF_MFA_RESET", id, { verification_method: method, note, sessions_revoked: killed });
      return sendJSON(res, 200, { status: "success", sessions_revoked: killed, note: "The person must sign in with their password and enrol a new authenticator (new recovery codes are issued then)." });
    }
    // ---- staff list / invite / lifecycle
    if (m === "GET" && pathname === "/api/admin/staff") {
      const sc = session.auth_method === "staff" ? await authz.scopeOf(session, "staff.read") : ((await authz.can(session, "staff.read")).allowed ? { global: true, orgs: [] } : { global: false, orgs: [] });
      if (!sc.global && !sc.orgs.length) { await audit(req, session, "AUTHZ_DENIED", null, { action: "staff.read", reason: "NO_GRANT" }); return deny(res, 403, "Not allowed.", "FORBIDDEN"); }
      const r = (await pool.query(`SELECT id,staff_code,email,display_name,role,status,mfa_enrolled_at,organization_id,created_at FROM howdi_staff WHERE ($1::boolean OR organization_id=ANY($2::bigint[])) ORDER BY id`, [sc.global, sc.orgs])).rows;
      return sendJSON(res, 200, { status: "success", staff: r.map(publicStaff) });
    }
    const transferPath = /^\/api\/admin\/staff\/(?:\d+\/role|founder\/transfer)\/?$/;
    if (["PUT", "PATCH", "POST"].includes(m) && transferPath.test(pathname)) {
      await audit(req, session, "FOUNDER_TRANSFER_REFUSED", null, { reason: "SEPARATE_CONTINUITY_APPROVAL_REQUIRED" });
      return sendJSON(res, 403, { status: "error", code: "FOUNDER_TRANSFER_BLOCKED", message: "Founder-role transfers require a separately approved continuity procedure." });
    }
    if (m === "POST" && pathname === "/api/admin/staff") {
      const b = await getBody(req); const role = clean(b.role, 30).toLowerCase(), email = clean(b.email, 255).toLowerCase(), name = clean(b.display_name, 120);
      if (!ROLES.includes(role)) return sendJSON(res, 400, { status: "error", code: "INVALID_ROLE", message: "Unknown role." });
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !name) return sendJSON(res, 400, { status: "error", code: "INVALID_INPUT", message: "A valid email and display name are required." });
      const tpl = TEMPLATES[role], org = num(b.organization_id);
      if (tpl.global && org !== null) return sendJSON(res, 400, { status: "error", code: "ORG_NOT_ALLOWED", message: "This role is platform-level and cannot be tied to one organisation." });
      if (!tpl.global && (org === null || !Number.isSafeInteger(org) || org <= 0)) return sendJSON(res, 400, { status: "error", code: "ORG_REQUIRED", message: "This role must be tied to one organisation." });
      const requested = b.grants === undefined ? [] : b.grants;
      if (!Array.isArray(requested) || requested.length > 40) return sendJSON(res, 400, { status: "error", code: "INVALID_GRANTS", message: "Provide an explicit list of at most 40 scoped permissions." });
      if (role === "founder" && requested.length === 0) return sendJSON(res, 400, { status: "error", code: "FOUNDER_GRANTS_REQUIRED", message: "Select explicit permissions for the new Founder." });
      if (!(await need(req, res, session, "staff.invite", org))) return;
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        let actor = null, actorGrants = [];
        if (session.staff_id && session.auth_method === "staff") {
          actor = (await client.query(`SELECT id,email,role,status FROM howdi_staff WHERE id=$1 FOR SHARE`, [session.staff_id])).rows[0];
          if (!actor || actor.status !== "active") { await client.query("ROLLBACK"); return sendJSON(res, 403, { status: "error", code: "FORBIDDEN", message: "Active staff authority is required." }); }
          if (String(actor.email).toLowerCase() === email) { await client.query("ROLLBACK"); return sendJSON(res, 409, { status: "error", code: "SELF_ACTION", message: "Staff cannot invite their own identity." }); }
          actorGrants = (await client.query(`SELECT action,organization_id FROM howdi_staff_grants WHERE staff_id=$1 AND revoked_at IS NULL FOR SHARE`, [session.staff_id])).rows;
          const mayInvite = actorGrants.some((g) => g.action === "staff.invite" && (g.organization_id == null || (org != null && Number(g.organization_id) === org)));
          if (!mayInvite) { await client.query("ROLLBACK"); return sendJSON(res, 403, { status: "error", code: "FORBIDDEN", message: "The inviter must hold an active staff.invite permission in this scope." }); }
        }
        if (role === "founder") {
          if (!actor || actor.role !== "founder" || !await sessionHasFreshMfa(client, session)) { await client.query("ROLLBACK"); return sendJSON(res, 403, { status: "error", code: "FOUNDER_AUTHORITY_REQUIRED", message: "An active Founder with fresh MFA must authorize a second Founder." }); }
          const hasGlobal = (action) => actorGrants.some((g) => g.action === action && g.organization_id == null);
          if (!hasGlobal("staff.invite") || !hasGlobal("staff.grant")) { await client.query("ROLLBACK"); return sendJSON(res, 403, { status: "error", code: "FOUNDER_AUTHORITY_REQUIRED", message: "The Founder must hold explicit global staff.invite and staff.grant permissions." }); }
        }
        const explicitGrants = [], grantKeys = new Set();
        for (const item of requested) {
          if (!item || typeof item !== "object" || Array.isArray(item) || typeof item.action !== "string" || !Object.prototype.hasOwnProperty.call(item, "organization_id")) { await client.query("ROLLBACK"); return sendJSON(res, 400, { status: "error", code: "INVALID_GRANTS", message: "Each permission must name an action and an explicit scope." }); }
          const action = clean(item.action, 80), def = CATALOG[action], grantOrg = num(item.organization_id);
          if (!def || (grantOrg !== null && (!Number.isSafeInteger(grantOrg) || grantOrg <= 0)) || (def.global_only && grantOrg !== null) || (def.money && !authz.moneyEnabled())) { await client.query("ROLLBACK"); return sendJSON(res, 400, { status: "error", code: "INVALID_GRANT_SCOPE", message: "Permission or scope is unavailable." }); }
          if (!tpl.global && grantOrg !== org) { await client.query("ROLLBACK"); return sendJSON(res, 400, { status: "error", code: "GRANT_SCOPE_MISMATCH", message: "Permissions for this role must match its organisation." }); }
          const grantKey = `${action}:${grantOrg == null ? "global" : grantOrg}`;
          if (grantKeys.has(grantKey)) { await client.query("ROLLBACK"); return sendJSON(res, 400, { status: "error", code: "DUPLICATE_GRANT", message: "A permission scope can be selected only once." }); }
          grantKeys.add(grantKey);
          const has = (wanted, scope) => actorGrants.some((g) => g.action === wanted && (g.organization_id == null || (scope != null && Number(g.organization_id) === scope)));
          const hasExactGlobal = (wanted) => actorGrants.some((g) => g.action === wanted && g.organization_id == null);
          const founderPeerCopy = role === "founder" && actor.role === "founder" && hasExactGlobal(action) && hasExactGlobal("staff.grant");
          if (!has(action, grantOrg) || !has("staff.grant", grantOrg) || (grantOrg === null && !hasExactGlobal("staff.grant.global") && !founderPeerCopy)) {
            await client.query("ROLLBACK");
            return sendJSON(res, 403, { status: "error", code: "GRANT_ESCALATION_DENIED", message: "Only explicitly held permissions may be assigned in an authorized scope." });
          }
          explicitGrants.push({ action, organization_id: grantOrg });
        }
        const invite = "inv-" + crypto.randomBytes(24).toString("hex"), code = "STF-" + crypto.randomBytes(4).toString("hex").toUpperCase();
        const row = (await client.query(`INSERT INTO howdi_staff(staff_code,email,display_name,role,organization_id,invite_token_hash,invite_expires_at,created_by_staff_id,created_by_shared)
          VALUES($1,$2,$3,$4,$5,$6,NOW()+($7||' hours')::interval,$8,$9) RETURNING *`, [code, email, name, role, org, sha(invite), String(INVITE_TTL_H), session.staff_id || null, session.auth_method !== "staff"])).rows[0];
        for (const grant of explicitGrants) await client.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id,granted_by_staff_id,granted_by_shared)
          VALUES($1,$2,$3,$4,$5)`, [row.id, grant.action, grant.organization_id, session.staff_id || null, session.auth_method !== "staff"]);
        await auditRequired(client, req, session, role === "founder" ? "SECOND_FOUNDER_INVITED" : "STAFF_INVITED", row.id, { role, organization_id: org, explicit_grants: explicitGrants });
        await client.query("COMMIT");
        return sendJSON(res, 201, { status: "success", staff: publicStaff(row), activation_token: invite, grants_issued: explicitGrants, note: "Shown once. Give it to the person over a trusted channel." });
      } catch (e) { await client.query("ROLLBACK").catch(() => {}); if (e.code === "23505") return sendJSON(res, 409, { status: "error", code: "STAFF_EXISTS", message: "That email already has a staff identity (identities are never reused)." }); throw e; }
      finally { client.release(); }
    }
    const mm = pathname.match(/^\/api\/admin\/staff\/(\d+)\/(suspend|reactivate|revoke)\/?$/);
    if (m === "POST" && mm) {
      const id = Number(mm[1]), act = mm[2]; const t = await loadStaff(id);
      if (!t) return sendJSON(res, 404, { status: "error", code: "NOT_FOUND", message: "Staff member not found." });
      if (session.staff_id && Number(session.staff_id) === id) return sendJSON(res, 409, { status: "error", code: "SELF_ACTION", message: "You cannot change your own access." });
      if (!(await need(req, res, session, "staff." + act, t.organization_id, { target: id }))) return;
      if (t.role === "founder" && !(await need(req, res, session, "staff.manage.founder", null, { target: id }))) return;
      const to = { suspend: "suspended", reactivate: "active", revoke: "revoked" }[act];
      if (t.status === "revoked") return sendJSON(res, 409, { status: "error", code: "REVOKED_FINAL", message: "Revoked access cannot be restored; invite a new identity if needed." });
      if (act === "suspend" && t.status !== "active") return sendJSON(res, 409, { status: "error", code: "BAD_STATE", message: "Only active staff can be suspended." });
      if (act === "reactivate" && t.status !== "suspended") return sendJSON(res, 409, { status: "error", code: "BAD_STATE", message: "Only suspended staff can be reactivated." });
      const client = await pool.connect(); let killed = 0;
      try {
        await client.query("BEGIN");
        const locked = (await client.query(`SELECT id,role,status FROM howdi_staff WHERE id=$1 FOR UPDATE`, [id])).rows[0];
        if (!locked) { await client.query("ROLLBACK"); return sendJSON(res, 404, { status: "error", code: "NOT_FOUND", message: "Staff member not found." }); }
        if (locked.role === "founder" && locked.status === "active" && ["suspend", "revoke"].includes(act)) {
          const active = (await client.query(`SELECT id FROM howdi_staff WHERE role='founder' AND status='active' ORDER BY id FOR UPDATE`)).rows;
          if (active.length <= 1) { await client.query("ROLLBACK"); return sendJSON(res, 409, { status: "error", code: "LAST_FOUNDER_CONTINUITY_BLOCKED", message: "The last active Founder cannot be suspended or revoked before a separately approved continuity procedure." }); }
        }
        await client.query(`UPDATE howdi_staff SET status=$2,updated_at=NOW() WHERE id=$1`, [id, to]);
        if (act !== "reactivate") killed = (await client.query(`UPDATE howdi_admin_sessions SET is_active=FALSE,revoked_at=NOW(),revoked_reason=$2 WHERE staff_id=$1 AND is_active=TRUE`, [id, "staff " + to])).rowCount;
        if (act === "revoke") await client.query(`UPDATE howdi_staff_grants SET revoked_at=NOW(),revoked_by_staff_id=$2 WHERE staff_id=$1 AND revoked_at IS NULL`, [id, session.staff_id || null]);
        await auditRequired(client, req, session, "STAFF_" + to.toUpperCase(), id, { sessions_revoked: killed, role: locked.role });
        await client.query("COMMIT");
        return sendJSON(res, 200, { status: "success", staff: publicStaff({ ...t, status: to }), sessions_revoked: killed });
      } catch (e) { await client.query("ROLLBACK").catch(() => {}); throw e; } finally { client.release(); }
    }
    return false;
  }
  const pubApproval = (a) => ({ id: String(a.id), action: a.action, organization_id: a.organization_id == null ? null : String(a.organization_id), status: a.status, maker_staff_id: String(a.maker_staff_id), checker_staff_id: a.checker_staff_id == null ? null : String(a.checker_staff_id), expires_at: a.expires_at, decided_at: a.decided_at, payload: a.payload });
  // returns true when the request was handled
  async function handle(req, res, pathname, session /* verified admin session or null */) {
    if (!pathname.startsWith("/api/admin/staff") && !pathname.startsWith("/api/admin/authz/")) return false;
    if (!(await ensureBootstrapReady(req, res))) return true;
    const k = `${req.method} ${pathname.replace(/\/$/, "")}`;
    if (PUBLIC.has(k)) { await pub(req, res, pathname.replace(/^\/api\/admin\/staff\//, "").replace(/\/$/, "")); return true; }
    if (!session) { sendJSON(res, 401, { status: "error", code: "ADMIN_SESSION_REQUIRED", message: "Admin session expired or invalid." }); return true; }
    const r = await managed(req, res, pathname, session); if (r === false) return false; return true;
  }
  const isPublic = (method, pathname) => PUBLIC.has(`${method} ${String(pathname).replace(/\/$/, "")}`);

  // ---- ADM-SEC-002 Batch 3: central, fail-closed route gate. Called after the session is verified. Returns true when the request may proceed.
  const policy = require("./admin-route-policy.cjs");
  async function routeGate(req, res, pathname, session) {
    const method = String(req.method || "GET").toUpperCase();
    const c = policy.classify(method, pathname);
    // Founder round 4: a privileged change needs a FRESH second factor (verified within 5 minutes on this session). Applies before the
    // 'self' shortcut, because the staff routes are classified self. Exempt: logout and the step-up itself (which carries its own TOTP).
    const STEP_EXEMPT = new Set(["/api/admin/staff/logout", "/api/admin/staff/me/step-up", "/api/admin/staff/me/recovery-codes"]);
    if (!["GET", "HEAD", "OPTIONS"].includes(method) && session && session.auth_method === "staff" && !STEP_EXEMPT.has(String(pathname).replace(/\/$/, ""))) {
      const at = session.mfa_verified_at ? new Date(session.mfa_verified_at).getTime() : 0;
      const age = Date.now() - at;
      if (!(age >= 0 && age <= STEP_UP_MS)) { await audit(req, session, "STEP_UP_REQUIRED", null, { path: String(pathname).slice(0, 200), method }); sendJSON(res, 403, { status: "error", code: "STEP_UP_REQUIRED", message: "Confirm with your authenticator code to continue." }); return false; }
    }
    const q = (() => { try { return new URL(req.url, "http://x").searchParams; } catch { return new URLSearchParams(); } })();
    const deny = async (status, code, extra = {}) => {
      try { await audit(req, session, "ROUTE_POLICY_DENIED", null, { path: String(pathname).slice(0, 200), method, code, ...extra }); } catch {}
      sendJSON(res, status, { status: "error", code, message: code === "MONEY_DISABLED" ? "Money-affecting admin operations are disabled." : code === "UNCLASSIFIED_ROUTE" ? "This admin route has no authorization policy and is blocked." : "You do not have permission for this action." });
      return false;
    };
    if (c.kind === "self") return true;
    if (c.kind === "unclassified") return deny(403, "UNCLASSIFIED_ROUTE");
    if (c.kind === "money" && !c.read) return deny(403, "MONEY_DISABLED");
    const action = c.kind === "money" ? "finance.read" : c.action;
    // Effective organisations = query values + every organisation id found anywhere in a JSON body (nested objects/arrays, depth<=6).
    const ORG_KEYS = new Set(["organization_id", "organizationid", "tenant_id", "tenantid", "org_id", "orgid", "organisation_id"]);
    const found = [];
    for (const k of ["organization_id", "tenant_id", "org_id", "organisation_id"]) { const v = q.get(k); if (v != null && v !== "") found.push(v); }
    const walk = (o, depth) => { if (depth > 6 || o === null || typeof o !== "object") return; if (Array.isArray(o)) { for (const x of o.slice(0, 500)) walk(x, depth + 1); return; }
      for (const [k, v] of Object.entries(o)) { if (ORG_KEYS.has(String(k).toLowerCase())) { if (v !== null && v !== undefined && v !== "") found.push(typeof v === "object" ? "x" : v); } else walk(v, depth + 1); } };
    const hasBody = !["GET", "HEAD", "OPTIONS"].includes(method); let parsedBody = null;
    if (hasBody && c.kind === "action" && !/multipart/i.test(String(req.headers["content-type"] || "")) && session && session.auth_method === "staff") {
      try { parsedBody = await getBody(req); walk(parsedBody, 0); } catch { return deny(400, "BAD_BODY"); }
    }
    const orgs = [];
    for (const v of found) { const n = Number(v); if (typeof v === "object" || !Number.isSafeInteger(n) || n <= 0) return deny(400, "BAD_SCOPE"); if (!orgs.includes(n)) orgs.push(n); }
    if (c.kind === "money" && session && session.auth_method !== "staff") return deny(403, "SHARED_IDENTITY_NOT_AUTHORISED", { action });
    // Shared (legacy) sessions keep working on classified non-money routes until HOWDI_ADMIN_REQUIRE_STAFF=1 (the guard already rejects them then).
    // Q001-04B-R1: a platformOnly family (the admin order family) is never reachable by the legacy shared session, read or write; no compatibility exception.
    if (session && session.auth_method !== "staff") return (c.staffOnly || c.platformOnly) ? deny(403, "SHARED_IDENTITY_NOT_AUTHORISED", { action }) : true;
    // Every distinct organisation named anywhere must be authorised (a request cannot smuggle a second tenant in the body).
    // Q001-04B Step A: a platformOnly family is authorised at PLATFORM scope only. Caller-supplied organisation ids (query or body) are ignored for
    // authorisation, so an organisation-scoped grant can never pass by naming its own organisation; only a platform (organization_id NULL) grant does.
    for (const org of c.platformOnly ? [null] : (orgs.length ? orgs : [null])) {
      // anyOf: the caller needs any one of the listed actions; otherwise the first refusal is reported.
      let d = null;
      for (const a of c.anyOf || [action]) { const x = await authz.can(session, a, { organizationId: org }); if (x.allowed) { d = x; break; } if (!d) d = x; }
      if (!d.allowed) return deny(d.reason === "ORG_VALIDATION_UNAVAILABLE" ? 503 : 403, d.reason === "ORG_VALIDATION_UNAVAILABLE" ? "ORG_VALIDATION_UNAVAILABLE" : "FORBIDDEN", { action, reason: d.reason, organization_id: org });
    }
    // SHOP-SEC-02 (Option 3): on the admin order family a body that names a refund state is a money operation in disguise and is
    // refused like every other money write, whatever the caller holds — unconditional, like the MONEY_DISABLED rule above.
    // Evaluated after the Step A / R1 checks so their denial codes are unchanged for callers they already refuse.
    if (c.platformOnly && refundStatePolicy.bodyNamesRefundState(parsedBody)) return deny(403, "MONEY_DISABLED", { action, reason: "REFUND_STATE_VIA_STATUS_ROUTE" });
    return true;
  }

  return { routeGate, ensureSchema, handle, isPublic, ensureBootstrapReady, staffEnforced: () => staffEnforced(env) };
}
module.exports = { createAdminStaff, staffActor, staffEnforced, totp, totpMatch, stepNow, b32, unb32, hashPassword, checkPassword, strongPassword, ROLES,
  keyRing, keyId, sealRing, openRing, sealedKeyId, StaffKeyMismatch }; // SR-05 N-3 key ring (used by scripts/staff-key-rotate.cjs)
