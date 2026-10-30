"use strict";
// Reviewer independence: binds a HOWDI staff account to ONE canonical HOWDI customer account (the account the same person uses),
// so the Organisation review API can refuse decisions on applications the reviewer is tied to (applicant, representative, member).
//
// Binding model (founder reviews 24 Oct 2026):
//  1. Manager-verified staff identity. A DIFFERENT staff member holding staff.grant records the person's verified identity on the
//     staff record: legal name + the phone number checked out of band (method: in_person | document_check | hr_record).
//     Every recording (and revocation) is kept in append-only history.
//  2. The staff member proves control of the HOWDI customer account with that SAME phone (code, purpose staff_link). A link can only
//     be made to the account whose phone equals the manager-verified phone.
//  3. Independent approval. The proven link stays "pending approval" until an independently authorised supervisor approves it:
//     the approver must hold BOTH staff.grant and org.reviewer_identity.approve, and must be neither the staff member nor the manager
//     who verified their identity. (Verifying an identity never grants approval or any review decision right.)
//  4. One current link per staff member; one staff member per customer account; a customer account that was ever requested or linked
//     by a different staff member can never be linked again. No self-unlink, no overwrite: only a different staff.grant holder releases
//     a link, with a recorded reason. A release also withdraws the current verified identity, so a relink needs a FRESH identity verification
//     and a fresh independent approval, and only counts seven calendar days after that approval. There is no bypass or override.
//  5. Conflict identities never forget: the current link, every account ever requested or linked, every account holding any phone ever
//     manager-verified for this person, and the account holding the staff e-mail. (Kept permanently, subject to the approved
//     retention policy for audit_trails / organisation_records once legal review sets one.)
//  * reviewerIdentity(session) -> { status, userIds } with status one of: verified | unverified | pending_approval | identity_unverified |
//    identity_mismatch | cooling. Only "verified" may decide. No staff session, inactive staff or any error -> throws (fail closed).
//
// Routes (route policy: verification.review or audit.read for /link*, staff.grant for /links* and /identities*):
//   GET    /api/admin/reviewer/link                              my link + identity state
//   POST   /api/admin/reviewer/link/request    { phone }          code to the verified phone's account (same reply otherwise)
//   POST   /api/admin/reviewer/link/verify     { code }           records the link as pending approval
//   DELETE /api/admin/reviewer/link                              409: self-unlink is not allowed
//   GET    /api/admin/reviewer/links                             managers: staff identity and link states
//   POST   /api/admin/reviewer/identities/{staff_code}  { phone, legal_name, method }   managers: record a verified identity
//   POST   /api/admin/reviewer/links/{staff_code}/approve                               independent approval of a pending link
//   POST   /api/admin/reviewer/links/{staff_code}/reject  { reason }                    reject a pending link
//   POST   /api/admin/reviewer/links/{staff_code}/release { reason }                    release an active link
const PURPOSE = "staff_link";
const RELEASE_REASONS = ["account_lost", "account_closed", "linked_in_error", "staff_offboarding", "security_concern"];
const VERIFY_METHODS = ["in_person", "document_check", "hr_record"];
const RELINK_COOLING_DAYS = 7; // seven calendar days after release-and-relink approval (founder decision); fixed, no override

function createReviewerLink({ pool, sendJSON, getBody, sr04, otpDelivery, audit, authz }) {

  async function ensureSchema() {
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_staff_customer_links (
      staff_id BIGINT PRIMARY KEY REFERENCES howdi_staff(id), user_id BIGINT NOT NULL UNIQUE,
      method VARCHAR(20) NOT NULL DEFAULT 'phone_code' CHECK (method IN ('phone_code')), verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await pool.query(`ALTER TABLE howdi_staff_customer_links ADD COLUMN IF NOT EXISTS effective_at TIMESTAMPTZ`);
    await pool.query(`ALTER TABLE howdi_staff_customer_links ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'active'`);
    await pool.query(`ALTER TABLE howdi_staff_customer_links ADD COLUMN IF NOT EXISTS approved_by BIGINT REFERENCES howdi_staff(id)`);
    await pool.query(`ALTER TABLE howdi_staff_customer_links ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ`);
    await pool.query(`DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'howdi_staff_customer_links_status_chk') THEN
        ALTER TABLE howdi_staff_customer_links ADD CONSTRAINT howdi_staff_customer_links_status_chk CHECK (status IN ('pending_approval', 'active'));
      END IF; END $$`);
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_staff_link_pending (
      staff_id BIGINT PRIMARY KEY REFERENCES howdi_staff(id), phone VARCHAR(10) NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_staff_customer_link_events (
      id BIGSERIAL PRIMARY KEY, staff_id BIGINT NOT NULL REFERENCES howdi_staff(id), user_id BIGINT NOT NULL,
      event VARCHAR(12) NOT NULL, by_staff_id BIGINT REFERENCES howdi_staff(id), reason VARCHAR(30), at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await pool.query(`ALTER TABLE howdi_staff_customer_link_events DROP CONSTRAINT IF EXISTS howdi_staff_customer_link_events_event_check`);
    await pool.query(`DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'howdi_staff_link_events_event_chk') THEN
        ALTER TABLE howdi_staff_customer_link_events ADD CONSTRAINT howdi_staff_link_events_event_chk CHECK (event IN ('linked', 'requested', 'approved', 'rejected', 'released'));
      END IF; END $$`);
    await pool.query(`CREATE INDEX IF NOT EXISTS howdi_staff_customer_link_events_user ON howdi_staff_customer_link_events (user_id)`);
    // Manager-verified staff identity (current) and its append-only history.
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_staff_verified_identities (
      staff_id BIGINT PRIMARY KEY REFERENCES howdi_staff(id), phone VARCHAR(10) NOT NULL CHECK (phone ~ '^[0-9]{10}$'),
      legal_name VARCHAR(120) NOT NULL CHECK (char_length(btrim(legal_name)) >= 2), method VARCHAR(20) NOT NULL CHECK (method IN ('in_person', 'document_check', 'hr_record')),
      verified_by BIGINT NOT NULL REFERENCES howdi_staff(id), verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), CHECK (verified_by <> staff_id))`);
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_staff_identity_events (
      id BIGSERIAL PRIMARY KEY, staff_id BIGINT NOT NULL REFERENCES howdi_staff(id), phone VARCHAR(10) NOT NULL, legal_name VARCHAR(120) NOT NULL,
      method VARCHAR(20) NOT NULL, event VARCHAR(10) NOT NULL CHECK (event IN ('verified')), by_staff_id BIGINT NOT NULL REFERENCES howdi_staff(id), at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await pool.query(`CREATE OR REPLACE FUNCTION howdi_staff_link_events_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION '% is append-only', TG_TABLE_NAME; END $$`);
    for (const [t, trg] of [["howdi_staff_customer_link_events", "howdi_staff_link_events_no_change"], ["howdi_staff_identity_events", "howdi_staff_identity_events_no_change"]]) {
      await pool.query(`DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = '${trg}') THEN
          CREATE TRIGGER ${trg} BEFORE UPDATE OR DELETE ON ${t} FOR EACH ROW EXECUTE FUNCTION howdi_staff_link_events_immutable();
        END IF; END $$`);
    }
    await pool.query(`INSERT INTO howdi_staff_customer_link_events (staff_id, user_id, event, at)
      SELECT l.staff_id, l.user_id, 'linked', l.verified_at FROM howdi_staff_customer_links l
      WHERE NOT EXISTS (SELECT 1 FROM howdi_staff_customer_link_events e WHERE e.staff_id = l.staff_id AND e.user_id = l.user_id)`);
  }
  const staffOf = (session) => (session && session.auth_method === "staff" && Number.isSafeInteger(Number(session.staff_id)) ? Number(session.staff_id) : null);
  const mask = (p) => (p ? "••••••" + String(p).slice(-4) : null);

  async function reviewerIdentity(session) {
    const sid = staffOf(session);
    if (!sid) throw new Error("NOT_A_STAFF_SESSION");
    const st = (await pool.query(`SELECT email, status FROM howdi_staff WHERE id = $1`, [sid])).rows[0];
    if (!st || st.status !== "active") throw new Error("STAFF_NOT_ACTIVE");
    const idv = (await pool.query(`SELECT phone FROM howdi_staff_verified_identities WHERE staff_id = $1`, [sid])).rows[0];
    const link = (await pool.query(`SELECT l.user_id, l.status, COALESCE(l.effective_at, l.verified_at) AS effective_at, u.phone, u.is_active
      FROM howdi_staff_customer_links l LEFT JOIN users u ON u.id = l.user_id WHERE l.staff_id = $1`, [sid])).rows[0];
    const ever = (await pool.query(`SELECT DISTINCT user_id FROM howdi_staff_customer_link_events WHERE staff_id = $1`, [sid])).rows.map((r) => String(r.user_id));
    if (link) ever.push(String(link.user_id));
    const phones = (await pool.query(`SELECT DISTINCT phone FROM howdi_staff_identity_events WHERE staff_id = $1 UNION SELECT phone FROM howdi_staff_verified_identities WHERE staff_id = $1`, [sid])).rows.map((r) => r.phone);
    const related = (await pool.query(
      `SELECT id FROM users WHERE (phone = ANY($1::text[])) OR ($2::text IS NOT NULL AND email IS NOT NULL AND lower(email) = lower($2::text))`,
      [phones, st.email || null])).rows.map((r) => String(r.id));
    const userIds = [...new Set([...ever, ...related])];
    let status;
    if (!link) status = "unverified";
    else if (link.status !== "active") status = "pending_approval";
    else if (!idv) status = "identity_unverified";
    else if (!link.is_active || String(link.phone || "") !== idv.phone) status = "identity_mismatch";
    else if (new Date(link.effective_at).getTime() > Date.now()) status = "cooling";
    else status = "verified";
    return { status, userIds };
  }

  async function holds(session, action) { try { return authz ? (await authz.can(session, action)).allowed === true : false; } catch { return false; } }
  const holdsGrant = (session) => holds(session, "staff.grant");

  async function handle(req, res, pathname, session) {
    if (!pathname.startsWith("/api/admin/reviewer/")) return false;
    const send = (code, body) => { sendJSON(res, code, body); return true; };
    const sid = staffOf(session);
    if (!sid) return send(403, { status: "error", code: "STAFF_SESSION_REQUIRED", message: "Sign in with your own HOWDI staff account." });
    const handleOf = async (uid) => (await pool.query(`SELECT public_username FROM howdi_connect_profiles WHERE user_id = $1 LIMIT 1`, [uid]).catch(() => ({ rows: [] }))).rows[0]?.public_username || null;

    // ---------- manager routes (staff.grant; never about yourself) ----------
    const mgr = pathname.match(/^\/api\/admin\/reviewer\/(identities|links)\/([A-Za-z0-9-]{3,20})(?:\/(approve|reject|release))?$/);
    if (pathname === "/api/admin/reviewer/links" && req.method === "GET") {
      if (!(await holdsGrant(session))) return send(403, { status: "error", code: "FORBIDDEN", message: "You do not have permission for this action." });
      const rows = (await pool.query(`SELECT s.id, s.staff_code, s.display_name, s.status AS staff_status,
          i.phone AS id_phone, i.legal_name, i.method, i.verified_at AS id_at, vb.staff_code AS id_by,
          l.user_id, l.status AS link_status, l.verified_at AS requested_at, l.approved_at, COALESCE(l.effective_at, l.verified_at) AS effective_at, ab.staff_code AS approved_by,
          (SELECT count(*)::int FROM howdi_staff_customer_link_events e WHERE e.staff_id = s.id AND e.event = 'released') AS releases
        FROM howdi_staff s LEFT JOIN howdi_staff_verified_identities i ON i.staff_id = s.id LEFT JOIN howdi_staff vb ON vb.id = i.verified_by
        LEFT JOIN howdi_staff_customer_links l ON l.staff_id = s.id LEFT JOIN howdi_staff ab ON ab.id = l.approved_by
        WHERE s.status = 'active' ORDER BY (l.status = 'pending_approval') DESC NULLS LAST, s.display_name LIMIT 300`)).rows;
      const out = [];
      for (const r of rows) out.push({ staff_code: r.staff_code, name: r.display_name, you: Number(r.id) === sid,
        identity: r.id_phone ? { legal_name: r.legal_name, phone: mask(r.id_phone), method: r.method, verified_by: r.id_by, verified_at: new Date(r.id_at).toISOString() } : null,
        link: r.user_id ? { status: r.link_status, handle: await handleOf(r.user_id), requested_at: new Date(r.requested_at).toISOString(), approved_by: r.approved_by,
          approved_at: r.approved_at ? new Date(r.approved_at).toISOString() : null, effective_at: new Date(r.effective_at).toISOString() } : null,
        releases: r.releases });
      return send(200, { status: "success", staff: out, cooling_days: RELINK_COOLING_DAYS, can_approve: await holds(session, "org.reviewer_identity.approve"), methods: VERIFY_METHODS, reasons: RELEASE_REASONS });
    }
    if (mgr) {
      if (req.method !== "POST") return send(405, { status: "error", message: "Not allowed." });
      const [, kind, code, act] = mgr;
      if (kind === "identities" && act) return send(404, { status: "error", message: "Not found." });
      if (kind === "links" && !act) return send(404, { status: "error", message: "Not found." });
      const label = kind === "identities" ? "IDENTITY_VERIFY" : `LINK_${act.toUpperCase()}`;
      const target = (await pool.query(`SELECT id, status FROM howdi_staff WHERE staff_code = $1`, [code])).rows[0];
      if (!target) return send(404, { status: "error", code: "NOT_FOUND", message: "Staff member not found." });
      if (Number(target.id) === sid) { await audit(req, session, `REVIEWER_${label}_DENIED`, { reason: "self" }); return send(409, { status: "error", code: "SELF_ACTION", message: "Another authorised staff member must do this for you." }); }
      if (!(await holdsGrant(session))) { await audit(req, session, `REVIEWER_${label}_DENIED`, { reason: "no_grant" }); return send(403, { status: "error", code: "FORBIDDEN", message: "You do not have permission for this action." }); }
      const body = (await getBody(req)) || {};

      if (kind === "identities") {
        if (target.status !== "active") return send(409, { status: "error", code: "BAD_STATE", message: "Only active staff can be verified." });
        const phone = String(body.phone || "").replace(/\D/g, "").slice(-10); const legal = String(body.legal_name || "").trim().slice(0, 120); const method = String(body.method || "");
        if (!/^[0-9]{10}$/.test(phone)) return send(400, { status: "error", code: "PHONE_REQUIRED", message: "Enter the 10-digit phone number you verified." });
        if (legal.length < 2) return send(400, { status: "error", code: "NAME_REQUIRED", message: "Enter the legal name you verified." });
        if (!VERIFY_METHODS.includes(method)) return send(400, { status: "error", code: "METHOD_REQUIRED", message: `Choose how you verified it: ${VERIFY_METHODS.join(", ")}.` });
        const c = await pool.connect();
        try {
          await c.query("BEGIN");
          await c.query(`INSERT INTO howdi_staff_verified_identities (staff_id, phone, legal_name, method, verified_by) VALUES ($1, $2, $3, $4, $5)
            ON CONFLICT (staff_id) DO UPDATE SET phone = EXCLUDED.phone, legal_name = EXCLUDED.legal_name, method = EXCLUDED.method, verified_by = EXCLUDED.verified_by, verified_at = NOW()`, [target.id, phone, legal, method, sid]);
          await c.query(`INSERT INTO howdi_staff_identity_events (staff_id, phone, legal_name, method, event, by_staff_id) VALUES ($1, $2, $3, $4, 'verified', $5)`, [target.id, phone, legal, method, sid]);
          await audit(req, session, "REVIEWER_IDENTITY_VERIFIED", { target_staff: code, method }, c);
          await c.query("COMMIT");
        } catch (e) { await c.query("ROLLBACK").catch(() => {}); throw e; } finally { c.release(); }
        return send(200, { status: "success", verified: true });
      }

      const link = (await pool.query(`SELECT user_id, status FROM howdi_staff_customer_links WHERE staff_id = $1`, [target.id])).rows[0];
      if (act === "approve" || act === "reject") {
        if (!link || link.status !== "pending_approval") return send(404, { status: "error", code: "NO_PENDING_LINK", message: "There is no link waiting for approval." });
        if (act === "approve") {
          if (!(await holds(session, "org.reviewer_identity.approve"))) { await audit(req, session, "REVIEWER_LINK_APPROVE_DENIED", { reason: "no_approval_permission" }); return send(403, { status: "error", code: "FORBIDDEN", message: "Approving reviewer identity links needs the reviewer-identity approval permission." }); }
          const idv = (await pool.query(`SELECT phone, verified_by, verified_at FROM howdi_staff_verified_identities WHERE staff_id = $1`, [target.id])).rows[0];
          if (!idv) return send(409, { status: "error", code: "IDENTITY_NOT_VERIFIED", message: "This person's identity has not been verified by a manager." });
          if (Number(idv.verified_by) === sid) { await audit(req, session, "REVIEWER_LINK_APPROVE_DENIED", { reason: "verifier" }); return send(409, { status: "error", code: "NOT_INDEPENDENT", message: "You verified this person's identity; a different staff member must approve the link." }); }
          const u = (await pool.query(`SELECT phone, is_active FROM users WHERE id = $1`, [link.user_id])).rows[0];
          if (!u || !u.is_active || u.phone !== idv.phone) return send(409, { status: "error", code: "IDENTITY_MISMATCH", message: "The linked account's phone no longer matches the verified identity." });
          const lastRelease = (await pool.query(`SELECT max(at) AS at FROM howdi_staff_customer_link_events WHERE staff_id = $1 AND event = 'released'`, [target.id])).rows[0].at;
          // A relink needs an identity verification made after the release (fresh), never the one from before it.
          if (lastRelease && !(new Date(idv.verified_at) > new Date(lastRelease))) return send(409, { status: "error", code: "FRESH_VERIFICATION_REQUIRED", message: "After a release, a manager must verify this person's identity again before the link can be approved." });
          const cool = lastRelease ? RELINK_COOLING_DAYS : 0;
          const c = await pool.connect();
          try {
            await c.query("BEGIN");
            await c.query(`UPDATE howdi_staff_customer_links SET status = 'active', approved_by = $2, approved_at = NOW(), effective_at = NOW() + make_interval(days => $3::int) WHERE staff_id = $1 AND status = 'pending_approval'`, [target.id, sid, cool]);
            await c.query(`INSERT INTO howdi_staff_customer_link_events (staff_id, user_id, event, by_staff_id) VALUES ($1, $2, 'approved', $3)`, [target.id, link.user_id, sid]);
            await audit(req, session, "REVIEWER_LINK_APPROVED", { target_staff: code, cooling_days: cool }, c);
            await c.query("COMMIT");
          } catch (e) { await c.query("ROLLBACK").catch(() => {}); throw e; } finally { c.release(); }
          return send(200, { status: "success", approved: true, cooling_days: cool });
        }
        const reason = String(body.reason || "");
        if (!RELEASE_REASONS.includes(reason)) return send(400, { status: "error", code: "REASON_REQUIRED", message: `Choose a reason: ${RELEASE_REASONS.join(", ")}.` });
        const c = await pool.connect();
        try {
          await c.query("BEGIN");
          await c.query(`DELETE FROM howdi_staff_customer_links WHERE staff_id = $1 AND status = 'pending_approval'`, [target.id]);
          await c.query(`INSERT INTO howdi_staff_customer_link_events (staff_id, user_id, event, by_staff_id, reason) VALUES ($1, $2, 'rejected', $3, $4)`, [target.id, link.user_id, sid, reason]);
          await audit(req, session, "REVIEWER_LINK_REJECTED", { target_staff: code, reason }, c);
          await c.query("COMMIT");
        } catch (e) { await c.query("ROLLBACK").catch(() => {}); throw e; } finally { c.release(); }
        return send(200, { status: "success", rejected: true });
      }
      // release (active links only)
      const reason = String(body.reason || "");
      if (!RELEASE_REASONS.includes(reason)) return send(400, { status: "error", code: "REASON_REQUIRED", message: `Choose a reason: ${RELEASE_REASONS.join(", ")}.` });
      if (!link || link.status !== "active") return send(404, { status: "error", code: "NOT_LINKED", message: "This staff member has no active linked account." });
      const c = await pool.connect();
      try {
        await c.query("BEGIN");
        await c.query(`DELETE FROM howdi_staff_customer_links WHERE staff_id = $1`, [target.id]);
        await c.query(`INSERT INTO howdi_staff_customer_link_events (staff_id, user_id, event, by_staff_id, reason) VALUES ($1, $2, 'released', $3, $4)`, [target.id, link.user_id, sid, reason]);
        // The verified identity is withdrawn with the link (its history stays): a relink starts from a fresh verification.
        await c.query(`DELETE FROM howdi_staff_verified_identities WHERE staff_id = $1`, [target.id]);
        await audit(req, session, "REVIEWER_LINK_RELEASED", { target_staff: code, reason }, c);
        await c.query("COMMIT");
      } catch (e) { await c.query("ROLLBACK").catch(() => {}); throw e; } finally { c.release(); }
      return send(200, { status: "success", released: true });
    }

    // ---------- my own link ----------
    if (!pathname.startsWith("/api/admin/reviewer/link") || pathname.startsWith("/api/admin/reviewer/links")) return send(404, { status: "error", message: "Not found." });
    if (req.method === "GET" && pathname === "/api/admin/reviewer/link") {
      const link = (await pool.query(`SELECT user_id, status, verified_at, COALESCE(effective_at, verified_at) AS effective_at FROM howdi_staff_customer_links WHERE staff_id = $1`, [sid])).rows[0];
      const idv = (await pool.query(`SELECT phone, verified_at FROM howdi_staff_verified_identities WHERE staff_id = $1`, [sid])).rows[0];
      const idn = await reviewerIdentity(session).catch(() => null);
      return send(200, { status: "success", identity_verified: !!idv, verified_phone: idv ? mask(idv.phone) : null,
        linked: !!link, link_status: link ? link.status : null, handle: link ? await handleOf(link.user_id) : null,
        verified_at: link ? new Date(link.verified_at).toISOString() : null, effective_at: link ? new Date(link.effective_at).toISOString() : null,
        state: idn ? idn.status : "unavailable", effective: !!(idn && idn.status === "verified"), cooling_days: RELINK_COOLING_DAYS,
        change_policy: "Links are approved only by an independently authorised supervisor and released only by another staff member with staff.grant; every link stays on record." });
    }
    if (req.method === "DELETE" && pathname === "/api/admin/reviewer/link") {
      await audit(req, session, "REVIEWER_LINK_RELEASE_DENIED", { reason: "self" });
      return send(409, { status: "error", code: "LINK_CHANGE_NEEDS_APPROVAL", message: "Your linked account can only be released by another authorised staff member." });
    }
    if (req.method !== "POST") return send(405, { status: "error", message: "Not allowed." });
    const current = (await pool.query(`SELECT status FROM howdi_staff_customer_links WHERE staff_id = $1`, [sid])).rows[0];
    if (current) return send(409, { status: "error", code: "ALREADY_LINKED", message: current.status === "pending_approval" ? "Your link is waiting for approval." : "You already have a linked account. Another authorised staff member must release it before it can change." });
    const idv = (await pool.query(`SELECT phone FROM howdi_staff_verified_identities WHERE staff_id = $1`, [sid])).rows[0];
    if (!idv) return send(409, { status: "error", code: "IDENTITY_NOT_VERIFIED", message: "A manager must verify your identity before you can link a HOWDI account." });
    const body = (await getBody(req)) || {};
    const takenByOther = async (uid) => (await pool.query(
      `SELECT 1 FROM howdi_staff_customer_links WHERE user_id = $1 AND staff_id <> $2
       UNION ALL SELECT 1 FROM howdi_staff_customer_link_events WHERE user_id = $1 AND staff_id <> $2 LIMIT 1`, [uid, sid])).rows.length > 0;

    if (pathname === "/api/admin/reviewer/link/request") {
      const phone = String(body.phone || "").replace(/\D/g, "").slice(-10);
      if (!/^[0-9]{10}$/.test(phone)) return send(400, { status: "error", message: "A valid 10-digit mobile number is required" });
      if (phone !== idv.phone) { await audit(req, session, "REVIEWER_LINK_FAILED", { reason: "not_verified_phone" }); return send(409, { status: "error", code: "NOT_VERIFIED_PHONE", message: "Use the phone number your manager verified for you." }); }
      const GENERIC = { status: "success", message: `If this number has a HOWDI account that can be linked, a ${sr04.OTP.CODE_LENGTH}-digit code is issued to it.`, code_length: sr04.OTP.CODE_LENGTH };
      const c = await pool.connect();
      try {
        await c.query("BEGIN");
        await c.query(`INSERT INTO howdi_staff_link_pending (staff_id, phone) VALUES ($1, $2) ON CONFLICT (staff_id) DO UPDATE SET phone = EXCLUDED.phone, created_at = NOW()`, [sid, phone]);
        await audit(req, session, "REVIEWER_LINK_REQUESTED", {}, c);
        await c.query("COMMIT");
      } catch (e) { await c.query("ROLLBACK").catch(() => {}); throw e; } finally { c.release(); }
      const u = (await pool.query(`SELECT id FROM users WHERE phone = $1 AND is_active = TRUE LIMIT 1`, [phone])).rows[0];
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
      if (!pend || pend.phone !== idv.phone) return send(401, INVALID);
      const r = await sr04.verifyOtp(pool, pend.phone, code, { purpose: PURPOSE });
      if (!r.ok) {
        await audit(req, session, "REVIEWER_LINK_FAILED", { reason: String(r.reason || "invalid").slice(0, 20) });
        if (r.reason === "cooldown" || r.reason === "reauth") return send(429, { status: "error", code: "CODE_RETRY_LATER", message: "Too many attempts. Try again later." });
        return send(401, INVALID);
      }
      const u = (await pool.query(`SELECT id FROM users WHERE phone = $1 AND is_active = TRUE LIMIT 1`, [pend.phone])).rows[0];
      if (!u) return send(401, INVALID);
      if (await takenByOther(u.id)) return send(409, { status: "error", code: "ALREADY_LINKED", message: "That HOWDI account is or was linked to another staff account and cannot be linked." });
      const c = await pool.connect();
      try {
        await c.query("BEGIN");
        await c.query(`INSERT INTO howdi_staff_customer_links (staff_id, user_id, status) VALUES ($1, $2, 'pending_approval')`, [sid, u.id]);
        await c.query(`INSERT INTO howdi_staff_customer_link_events (staff_id, user_id, event, by_staff_id) VALUES ($1, $2, 'requested', $1)`, [sid, u.id]);
        await c.query(`DELETE FROM howdi_staff_link_pending WHERE staff_id = $1`, [sid]);
        await audit(req, session, "REVIEWER_LINK_VERIFIED", { pending_approval: true }, c);
        await c.query("COMMIT");
      } catch (e) {
        await c.query("ROLLBACK").catch(() => {});
        if (e && e.code === "23505") return send(409, { status: "error", code: "ALREADY_LINKED", message: "That HOWDI account is already linked to another staff account." });
        throw e;
      } finally { c.release(); }
      return send(200, { status: "success", linked: true, link_status: "pending_approval", handle: await handleOf(u.id), effective: false });
    }
    return send(404, { status: "error", message: "Not found." });
  }
  return { ensureSchema, handle, reviewerIdentity, PURPOSE, RELEASE_REASONS, VERIFY_METHODS, RELINK_COOLING_DAYS };
}
module.exports = { createReviewerLink, PURPOSE, RELEASE_REASONS, VERIFY_METHODS, RELINK_COOLING_DAYS };
