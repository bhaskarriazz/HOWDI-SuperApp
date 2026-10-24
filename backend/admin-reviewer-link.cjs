"use strict";
// Reviewer independence: links a HOWDI staff account to the HOWDI customer account the same person uses, so the Organisation
// review API can refuse decisions on applications the reviewer is tied to (applicant, representative or member).
//  * Staff sessions only (the legacy shared admin session never qualifies). The route policy also requires verification.review.
//  * The link is proved: a code is sent to the customer account's phone (purpose staff_link, never a login code) and entered here.
//  * One customer account per staff member, one staff member per customer account.
//  * Customer accounts with the same e-mail as the staff account are ALSO treated as the reviewer's identities (conservative).
//  * reviewerIdentity(session) -> { status: 'verified' | 'unverified', userIds } ; anything else (no staff session, error) -> throws,
//    which the Organisation API treats as "independence cannot be established" (fail closed).
//   GET    /api/admin/reviewer/link            -> { linked, handle, verified_at, email_matches }
//   POST   /api/admin/reviewer/link/request    { phone } -> the same reply for every number
//   POST   /api/admin/reviewer/link/verify     { code }  -> links the account
//   DELETE /api/admin/reviewer/link            -> removes the link (the reviewer can no longer make decisions until relinked)
const PURPOSE = "staff_link";

function createReviewerLink({ pool, sendJSON, getBody, sr04, otpDelivery, audit }) {
  async function ensureSchema() {
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_staff_customer_links (
      staff_id BIGINT PRIMARY KEY REFERENCES howdi_staff(id), user_id BIGINT NOT NULL UNIQUE,
      method VARCHAR(20) NOT NULL DEFAULT 'phone_code' CHECK (method IN ('phone_code')), verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_staff_link_pending (
      staff_id BIGINT PRIMARY KEY REFERENCES howdi_staff(id), phone VARCHAR(10) NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  }
  const staffOf = (session) => (session && session.auth_method === "staff" && Number.isSafeInteger(Number(session.staff_id)) ? Number(session.staff_id) : null);

  async function reviewerIdentity(session) {
    const sid = staffOf(session);
    if (!sid) throw new Error("NOT_A_STAFF_SESSION");
    const st = (await pool.query(`SELECT email, status FROM howdi_staff WHERE id = $1`, [sid])).rows[0];
    if (!st || st.status !== "active") throw new Error("STAFF_NOT_ACTIVE");
    const link = (await pool.query(`SELECT user_id FROM howdi_staff_customer_links WHERE staff_id = $1`, [sid])).rows[0];
    const byEmail = st.email ? (await pool.query(`SELECT id FROM users WHERE email IS NOT NULL AND lower(email) = lower($1)`, [st.email])).rows.map((r) => String(r.id)) : [];
    const userIds = [...new Set([...(link ? [String(link.user_id)] : []), ...byEmail])];
    return { status: link ? "verified" : "unverified", userIds };
  }

  async function handle(req, res, pathname, session) {
    if (!pathname.startsWith("/api/admin/reviewer/link")) return false;
    const send = (code, body) => { sendJSON(res, code, body); return true; };
    const sid = staffOf(session);
    if (!sid) return send(403, { status: "error", code: "STAFF_SESSION_REQUIRED", message: "Sign in with your own HOWDI staff account." });
    const handleOf = async (uid) => (await pool.query(`SELECT public_username FROM howdi_connect_profiles WHERE user_id = $1 LIMIT 1`, [uid]).catch(() => ({ rows: [] }))).rows[0]?.public_username || null;

    if (req.method === "GET" && pathname === "/api/admin/reviewer/link") {
      const link = (await pool.query(`SELECT user_id, verified_at FROM howdi_staff_customer_links WHERE staff_id = $1`, [sid])).rows[0];
      const idn = await reviewerIdentity(session).catch(() => null);
      return send(200, { status: "success", linked: !!link, handle: link ? await handleOf(link.user_id) : null, verified_at: link ? new Date(link.verified_at).toISOString() : null,
        email_matches: idn ? idn.userIds.filter((u) => !link || u !== String(link.user_id)).length : 0 });
    }
    if (req.method === "DELETE" && pathname === "/api/admin/reviewer/link") {
      const r = await pool.query(`DELETE FROM howdi_staff_customer_links WHERE staff_id = $1`, [sid]);
      await audit(req, session, "REVIEWER_LINK_REMOVED", { removed: r.rowCount });
      return send(200, { status: "success", linked: false });
    }
    if (req.method !== "POST") return send(405, { status: "error", message: "Not allowed." });
    const body = (await getBody(req)) || {};

    if (pathname === "/api/admin/reviewer/link/request") {
      const phone = String(body.phone || "").replace(/\D/g, "").slice(-10);
      if (!/^[0-9]{10}$/.test(phone)) return send(400, { status: "error", message: "A valid 10-digit mobile number is required" });
      const GENERIC = { status: "success", message: `If this number has a HOWDI account that can be linked, a ${sr04.OTP.CODE_LENGTH}-digit code is issued to it.`, code_length: sr04.OTP.CODE_LENGTH };
      await pool.query(`INSERT INTO howdi_staff_link_pending (staff_id, phone) VALUES ($1, $2) ON CONFLICT (staff_id) DO UPDATE SET phone = EXCLUDED.phone, created_at = NOW()`, [sid, phone]);
      const u = (await pool.query(`SELECT id FROM users WHERE phone = $1 AND is_active = TRUE LIMIT 1`, [phone])).rows[0];
      await audit(req, session, "REVIEWER_LINK_REQUESTED", {});
      if (!u) return send(200, GENERIC);
      const taken = (await pool.query(`SELECT 1 FROM howdi_staff_customer_links WHERE user_id = $1 AND staff_id <> $2`, [u.id, sid])).rows[0];
      if (taken) return send(200, GENERIC);
      const code = await sr04.issueOtp(pool, phone, PURPOSE);
      if (code) otpDelivery.deliver({ phone, code });
      return send(200, GENERIC);
    }
    if (pathname === "/api/admin/reviewer/link/verify") {
      const code = String(body.code || "").replace(/\D/g, "");
      if (!sr04.isWellFormedCode(code)) return send(400, { status: "error", message: `Enter the ${sr04.OTP.CODE_LENGTH}-digit code.` });
      const pend = (await pool.query(`SELECT phone FROM howdi_staff_link_pending WHERE staff_id = $1 AND created_at > NOW() - INTERVAL '30 minutes'`, [sid])).rows[0];
      const INVALID = { status: "error", code: "CODE_INVALID", message: "That code didn't work. Check it, or request a new one." };
      if (!pend) return send(401, INVALID);
      const r = await sr04.verifyOtp(pool, pend.phone, code, { purpose: PURPOSE });
      if (!r.ok) {
        await audit(req, session, "REVIEWER_LINK_FAILED", { reason: String(r.reason || "invalid").slice(0, 20) });
        if (r.reason === "cooldown" || r.reason === "reauth") return send(429, { status: "error", code: "CODE_RETRY_LATER", message: "Too many attempts. Try again later." });
        return send(401, INVALID);
      }
      const u = (await pool.query(`SELECT id FROM users WHERE phone = $1 AND is_active = TRUE LIMIT 1`, [pend.phone])).rows[0];
      if (!u) return send(401, INVALID);
      try {
        await pool.query(`INSERT INTO howdi_staff_customer_links (staff_id, user_id) VALUES ($1, $2) ON CONFLICT (staff_id) DO UPDATE SET user_id = EXCLUDED.user_id, verified_at = NOW()`, [sid, u.id]);
      } catch (e) {
        if (e && e.code === "23505") return send(409, { status: "error", code: "ALREADY_LINKED", message: "That HOWDI account is already linked to another staff account." });
        throw e;
      }
      await pool.query(`DELETE FROM howdi_staff_link_pending WHERE staff_id = $1`, [sid]);
      await audit(req, session, "REVIEWER_LINK_VERIFIED", {});
      return send(200, { status: "success", linked: true, handle: await handleOf(u.id) });
    }
    return send(404, { status: "error", message: "Not found." });
  }
  return { ensureSchema, handle, reviewerIdentity, PURPOSE };
}
module.exports = { createReviewerLink, PURPOSE };
