"use strict";
// Reviewer independence: binds a HOWDI staff account to ONE canonical HOWDI customer account (the account the same person uses),
// so the Organisation review API can refuse decisions on applications the reviewer is tied to (applicant, representative, member).
//
// Binding model (founder review 24 Oct 2026):
//  * Staff sessions only (the legacy shared admin session never qualifies). The route policy also requires verification.review.
//  * Establishing: the staff member proves the account with a code sent to that customer account's phone (purpose staff_link,
//    never a login code) and enters it here. This is self-service ONLY for a staff member with no current link.
//  * One current link per staff member, one staff member per customer account; a customer account that was EVER linked to a
//    different staff member can never be linked again (no hand-over of identities between staff).
//  * Changing the link: the staff member cannot unlink or overwrite it. A DIFFERENT staff member holding staff.grant releases it
//    with a recorded reason; only then may the person link again. An optional cooling period (HOWDI_REVIEWER_RELINK_COOLING_HOURS,
//    default 0 = founder decision pending) keeps a new link from counting as verified until it has passed.
//  * History is append-only (database trigger refuses UPDATE and DELETE): every link and release stays on record.
//  * Conflict identities are conservative and never forget: the current link, EVERY previously linked account, and the customer account
//    holding the staff e-mail (customer e-mails are unique). E-mail equality is one input, not the basis.
//  * reviewerIdentity(session) -> { status: 'verified' | 'unverified' | 'cooling', userIds } ; no staff session, inactive staff or any
//    error -> throws, which the Organisation API treats as "independence cannot be established" (fail closed).
//   GET    /api/admin/reviewer/link                         -> { linked, handle, verified_at, effective, email_matches, previous_links }
//   POST   /api/admin/reviewer/link/request    { phone }    -> the same reply for every number
//   POST   /api/admin/reviewer/link/verify     { code }     -> links the account (only when no current link)
//   DELETE /api/admin/reviewer/link                         -> 409 LINK_CHANGE_NEEDS_APPROVAL (self-unlink is not allowed)
//   POST   /api/admin/reviewer/links/{staff_code}/release { reason } -> a different staff member with staff.grant releases the link
const PURPOSE = "staff_link";
const RELEASE_REASONS = ["account_lost", "account_closed", "linked_in_error", "staff_offboarding", "security_concern"];

function createReviewerLink({ pool, sendJSON, getBody, sr04, otpDelivery, audit, authz, env = process.env }) {
  const coolingHours = () => { const n = Number(env.HOWDI_REVIEWER_RELINK_COOLING_HOURS || 0); return Number.isFinite(n) && n > 0 ? n : 0; };
  async function ensureSchema() {
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_staff_customer_links (
      staff_id BIGINT PRIMARY KEY REFERENCES howdi_staff(id), user_id BIGINT NOT NULL UNIQUE,
      method VARCHAR(20) NOT NULL DEFAULT 'phone_code' CHECK (method IN ('phone_code')), verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await pool.query(`ALTER TABLE howdi_staff_customer_links ADD COLUMN IF NOT EXISTS effective_at TIMESTAMPTZ`);
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_staff_link_pending (
      staff_id BIGINT PRIMARY KEY REFERENCES howdi_staff(id), phone VARCHAR(10) NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_staff_customer_link_events (
      id BIGSERIAL PRIMARY KEY, staff_id BIGINT NOT NULL REFERENCES howdi_staff(id), user_id BIGINT NOT NULL,
      event VARCHAR(12) NOT NULL CHECK (event IN ('linked', 'released')), by_staff_id BIGINT REFERENCES howdi_staff(id),
      reason VARCHAR(30), at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await pool.query(`CREATE INDEX IF NOT EXISTS howdi_staff_customer_link_events_user ON howdi_staff_customer_link_events (user_id)`);
    await pool.query(`CREATE OR REPLACE FUNCTION howdi_staff_link_events_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'howdi_staff_customer_link_events is append-only'; END $$`);
    await pool.query(`DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'howdi_staff_link_events_no_change') THEN
        CREATE TRIGGER howdi_staff_link_events_no_change BEFORE UPDATE OR DELETE ON howdi_staff_customer_link_events
          FOR EACH ROW EXECUTE FUNCTION howdi_staff_link_events_immutable();
      END IF; END $$`);
    // Links made before history existed get their history row once (so they are never forgotten either).
    await pool.query(`INSERT INTO howdi_staff_customer_link_events (staff_id, user_id, event, at)
      SELECT l.staff_id, l.user_id, 'linked', l.verified_at FROM howdi_staff_customer_links l
      WHERE NOT EXISTS (SELECT 1 FROM howdi_staff_customer_link_events e WHERE e.staff_id = l.staff_id AND e.user_id = l.user_id AND e.event = 'linked')`);
  }
  const staffOf = (session) => (session && session.auth_method === "staff" && Number.isSafeInteger(Number(session.staff_id)) ? Number(session.staff_id) : null);

  async function reviewerIdentity(session) {
    const sid = staffOf(session);
    if (!sid) throw new Error("NOT_A_STAFF_SESSION");
    const st = (await pool.query(`SELECT email, status FROM howdi_staff WHERE id = $1`, [sid])).rows[0];
    if (!st || st.status !== "active") throw new Error("STAFF_NOT_ACTIVE");
    const link = (await pool.query(`SELECT user_id, COALESCE(effective_at, verified_at) AS effective_at FROM howdi_staff_customer_links WHERE staff_id = $1`, [sid])).rows[0];
    const linked = (await pool.query(`SELECT DISTINCT user_id FROM howdi_staff_customer_link_events WHERE staff_id = $1`, [sid])).rows.map((r) => String(r.user_id));
    if (link) linked.push(String(link.user_id));
    // Every customer account that shares an e-mail with the staff account or with any account this person ever linked.
    const related = (await pool.query(
      `SELECT u.id FROM users u WHERE u.email IS NOT NULL AND btrim(u.email) <> '' AND lower(u.email) IN (
         SELECT lower($1::text) WHERE $1::text IS NOT NULL
         UNION SELECT lower(x.email) FROM users x WHERE x.id = ANY($2::bigint[]) AND x.email IS NOT NULL AND btrim(x.email) <> '')`,
      [st.email || null, linked.map(Number)])).rows.map((r) => String(r.id));
    const userIds = [...new Set([...linked, ...related])];
    const status = !link ? "unverified" : new Date(link.effective_at).getTime() > Date.now() ? "cooling" : "verified";
    return { status, userIds };
  }

  async function handle(req, res, pathname, session) {
    if (!pathname.startsWith("/api/admin/reviewer/link")) return false;
    const send = (code, body) => { sendJSON(res, code, body); return true; };
    const sid = staffOf(session);
    if (!sid) return send(403, { status: "error", code: "STAFF_SESSION_REQUIRED", message: "Sign in with your own HOWDI staff account." });
    const handleOf = async (uid) => (await pool.query(`SELECT public_username FROM howdi_connect_profiles WHERE user_id = $1 LIMIT 1`, [uid]).catch(() => ({ rows: [] }))).rows[0]?.public_username || null;

    // Release by a different, authorised staff member.
    const rel = pathname.match(/^\/api\/admin\/reviewer\/links\/([A-Za-z0-9-]{3,20})\/release$/);
    if (rel) {
      if (req.method !== "POST") return send(405, { status: "error", message: "Not allowed." });
      const target = (await pool.query(`SELECT id FROM howdi_staff WHERE staff_code = $1`, [rel[1]])).rows[0];
      if (!target) return send(404, { status: "error", code: "NOT_FOUND", message: "Staff member not found." });
      if (Number(target.id) === sid) { await audit(req, session, "REVIEWER_LINK_RELEASE_DENIED", { reason: "self" }); return send(409, { status: "error", code: "SELF_ACTION", message: "Another authorised staff member must release your link." }); }
      let allowed = false; try { allowed = authz ? (await authz.can(session, "staff.grant")).allowed === true : false; } catch { allowed = false; }
      if (!allowed) { await audit(req, session, "REVIEWER_LINK_RELEASE_DENIED", { reason: "no_grant" }); return send(403, { status: "error", code: "FORBIDDEN", message: "You do not have permission for this action." }); }
      const body = (await getBody(req)) || {};
      const reason = String(body.reason || "");
      if (!RELEASE_REASONS.includes(reason)) return send(400, { status: "error", code: "REASON_REQUIRED", message: `Choose a reason: ${RELEASE_REASONS.join(", ")}.` });
      const c = await pool.connect();
      try {
        await c.query("BEGIN");
        const link = (await c.query(`DELETE FROM howdi_staff_customer_links WHERE staff_id = $1 RETURNING user_id`, [target.id])).rows[0];
        if (!link) { await c.query("ROLLBACK"); return send(404, { status: "error", code: "NOT_LINKED", message: "This staff member has no linked account." }); }
        await c.query(`INSERT INTO howdi_staff_customer_link_events (staff_id, user_id, event, by_staff_id, reason) VALUES ($1, $2, 'released', $3, $4)`, [target.id, link.user_id, sid, reason]);
        await c.query("COMMIT");
      } catch (e) { await c.query("ROLLBACK").catch(() => {}); throw e; } finally { c.release(); }
      await audit(req, session, "REVIEWER_LINK_RELEASED", { target_staff: rel[1], reason });
      return send(200, { status: "success", released: true });
    }

    if (req.method === "GET" && pathname === "/api/admin/reviewer/link") {
      const link = (await pool.query(`SELECT user_id, verified_at, COALESCE(effective_at, verified_at) AS effective_at FROM howdi_staff_customer_links WHERE staff_id = $1`, [sid])).rows[0];
      const idn = await reviewerIdentity(session).catch(() => null);
      const prev = Number((await pool.query(`SELECT count(*)::int n FROM howdi_staff_customer_link_events WHERE staff_id = $1 AND event = 'released'`, [sid])).rows[0].n);
      return send(200, { status: "success", linked: !!link, handle: link ? await handleOf(link.user_id) : null,
        verified_at: link ? new Date(link.verified_at).toISOString() : null, effective_at: link ? new Date(link.effective_at).toISOString() : null,
        effective: !!(idn && idn.status === "verified"), previous_links: prev,
        email_matches: idn ? idn.userIds.filter((u) => !link || u !== String(link.user_id)).length : 0,
        change_policy: "Only another staff member with staff.grant can release a link; all links stay on record." });
    }
    if (req.method === "DELETE" && pathname === "/api/admin/reviewer/link") {
      await audit(req, session, "REVIEWER_LINK_RELEASE_DENIED", { reason: "self" });
      return send(409, { status: "error", code: "LINK_CHANGE_NEEDS_APPROVAL", message: "Your linked account can only be released by another authorised staff member." });
    }
    if (req.method !== "POST") return send(405, { status: "error", message: "Not allowed." });
    const current = (await pool.query(`SELECT 1 FROM howdi_staff_customer_links WHERE staff_id = $1`, [sid])).rows[0];
    if (current) return send(409, { status: "error", code: "ALREADY_LINKED", message: "You already have a linked account. Another authorised staff member must release it before it can change." });
    const body = (await getBody(req)) || {};
    const takenByOther = async (uid) => (await pool.query(
      `SELECT 1 FROM howdi_staff_customer_links WHERE user_id = $1 AND staff_id <> $2
       UNION ALL SELECT 1 FROM howdi_staff_customer_link_events WHERE user_id = $1 AND staff_id <> $2 LIMIT 1`, [uid, sid])).rows.length > 0;

    if (pathname === "/api/admin/reviewer/link/request") {
      const phone = String(body.phone || "").replace(/\D/g, "").slice(-10);
      if (!/^[0-9]{10}$/.test(phone)) return send(400, { status: "error", message: "A valid 10-digit mobile number is required" });
      const GENERIC = { status: "success", message: `If this number has a HOWDI account that can be linked, a ${sr04.OTP.CODE_LENGTH}-digit code is issued to it.`, code_length: sr04.OTP.CODE_LENGTH };
      await pool.query(`INSERT INTO howdi_staff_link_pending (staff_id, phone) VALUES ($1, $2) ON CONFLICT (staff_id) DO UPDATE SET phone = EXCLUDED.phone, created_at = NOW()`, [sid, phone]);
      const u = (await pool.query(`SELECT id FROM users WHERE phone = $1 AND is_active = TRUE LIMIT 1`, [phone])).rows[0];
      await audit(req, session, "REVIEWER_LINK_REQUESTED", {});
      if (!u || (await takenByOther(u.id))) return send(200, GENERIC);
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
      if (await takenByOther(u.id)) return send(409, { status: "error", code: "ALREADY_LINKED", message: "That HOWDI account is or was linked to another staff account and cannot be linked." });
      const hadBefore = (await pool.query(`SELECT 1 FROM howdi_staff_customer_link_events WHERE staff_id = $1 AND event = 'released' LIMIT 1`, [sid])).rows[0];
      const cool = hadBefore ? coolingHours() : 0;
      const c = await pool.connect();
      try {
        await c.query("BEGIN");
        await c.query(`INSERT INTO howdi_staff_customer_links (staff_id, user_id, effective_at) VALUES ($1, $2, NOW() + make_interval(hours => $3::int))`, [sid, u.id, cool]);
        await c.query(`INSERT INTO howdi_staff_customer_link_events (staff_id, user_id, event, by_staff_id) VALUES ($1, $2, 'linked', $1)`, [sid, u.id]);
        await c.query(`DELETE FROM howdi_staff_link_pending WHERE staff_id = $1`, [sid]);
        await c.query("COMMIT");
      } catch (e) {
        await c.query("ROLLBACK").catch(() => {});
        if (e && e.code === "23505") return send(409, { status: "error", code: "ALREADY_LINKED", message: "That HOWDI account is already linked to another staff account." });
        throw e;
      } finally { c.release(); }
      await audit(req, session, "REVIEWER_LINK_VERIFIED", { cooling_hours: cool });
      return send(200, { status: "success", linked: true, handle: await handleOf(u.id), effective: cool === 0 });
    }
    return send(404, { status: "error", message: "Not found." });
  }
  return { ensureSchema, handle, reviewerIdentity, PURPOSE, RELEASE_REASONS };
}
module.exports = { createReviewerLink, PURPOSE, RELEASE_REASONS };
