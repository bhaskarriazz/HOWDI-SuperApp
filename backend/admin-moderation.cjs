"use strict";
// Admin moderation workflow over the stored Connect/profile reports (howdi_connect_trust_moderation_queue).
//   GET  /api/admin/moderation/summary
//   GET  /api/admin/moderation/reports?status=&mine=1&limit=&before=         triage list (no reporter identity)
//   GET  /api/admin/moderation/reports/MOD-n                                  one report, evidence snapshot, attributed timeline
//   POST /api/admin/moderation/reports/MOD-n/claim                            take an unassigned report (captures the evidence snapshot)
//   POST /api/admin/moderation/reports/MOD-n/assign   {staff_code}            supervisor assigns/reassigns to a moderator
//   POST /api/admin/moderation/reports/MOD-n/release  {note}                  assignee (or supervisor) returns it to the queue
//   POST /api/admin/moderation/reports/MOD-n/escalate {note}                  assignee asks a different moderator to decide
//   POST /api/admin/moderation/reports/MOD-n/decide   {outcome: dismiss|confirmed, note}
// Rules enforced here (the route gate has already required an individual staff session and the platform-scope permission):
//  * moderation.* are global_only: an organisation-scoped grant can never satisfy them.
//  * every transition is one atomic UPDATE guarded by the expected status/assignee, so a report is decided at most once and two
//    moderators can never both claim or both decide it; the loser gets 409.
//  * only the assignee decides; an escalated report can never be claimed, assigned or decided by the person who escalated it.
//  * the evidence snapshot is captured once and a database trigger refuses any later change to it or to the original report fields;
//    decided reports are frozen; the event log is append-only (UPDATE/DELETE raise).
//  * the reporter is never exposed: only a stable pseudonym (HMAC with a key kept in the database) so repeat reporters are visible.
//  * "confirmed" records the finding only. No sanction is applied automatically: enforcement stays a separate, deliberate step.
const crypto = require("node:crypto");
const OUTCOMES = ["dismiss", "confirmed"];
const OPEN_STATES = ["OPEN", "IN_REVIEW", "ESCALATED"];
const STATUSES = [...OPEN_STATES, "RESOLVED"];

function createAdminModeration({ pool, sendJSON, getBody, audit, actorOf }) {
  const clean = (v, n = 500) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
  const err = (res, status, code, message) => sendJSON(res, status, { status: "error", code, message });
  const ok = (res, body, status = 200) => { res.setHeader("Cache-Control", "no-store"); sendJSON(res, status, { status: "success", ...body }); };
  let keyCache = null;

  async function ensureSchema() {
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_connect_trust_moderation_queue(
      id BIGSERIAL PRIMARY KEY, reporter_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL, target_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
      entity_type VARCHAR(30) NOT NULL, entity_id VARCHAR(80) NOT NULL, reason VARCHAR(80) NOT NULL, details VARCHAR(1200) NOT NULL DEFAULT '',
      trust_weight INTEGER NOT NULL DEFAULT 0, status VARCHAR(20) NOT NULL DEFAULT 'OPEN', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), resolved_at TIMESTAMPTZ)`);
    for (const c of ["assigned_staff_id BIGINT", "assigned_at TIMESTAMPTZ", "escalated_by_staff_id BIGINT", "outcome VARCHAR(20)", "outcome_note VARCHAR(500)", "decided_by_staff_id BIGINT", "decided_at TIMESTAMPTZ", "evidence JSONB", "evidence_at TIMESTAMPTZ"])
      await pool.query(`ALTER TABLE howdi_connect_trust_moderation_queue ADD COLUMN IF NOT EXISTS ${c}`);
    await pool.query(`CREATE INDEX IF NOT EXISTS howdi_mod_queue_assignee_idx ON howdi_connect_trust_moderation_queue(assigned_staff_id) WHERE assigned_staff_id IS NOT NULL`);
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_moderation_events(id BIGSERIAL PRIMARY KEY, report_id BIGINT NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT NOW(), staff_id BIGINT NOT NULL,
      staff_label VARCHAR(80) NOT NULL, action VARCHAR(20) NOT NULL, from_status VARCHAR(20), to_status VARCHAR(20), note VARCHAR(500))`);
    await pool.query(`CREATE INDEX IF NOT EXISTS howdi_moderation_events_report_idx ON howdi_moderation_events(report_id, id)`);
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_moderation_settings(key VARCHAR(40) PRIMARY KEY, value VARCHAR(200) NOT NULL)`);
    await pool.query(`INSERT INTO howdi_moderation_settings(key,value) VALUES('pseudonym_key',$1) ON CONFLICT DO NOTHING`, [crypto.randomBytes(32).toString("hex")]);
    await pool.query(`CREATE OR REPLACE FUNCTION howdi_moderation_events_append_only() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'moderation events are append-only'; END $$ LANGUAGE plpgsql`);
    await pool.query(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='howdi_moderation_events_append_only_trg') THEN CREATE TRIGGER howdi_moderation_events_append_only_trg BEFORE UPDATE OR DELETE ON howdi_moderation_events FOR EACH ROW EXECUTE FUNCTION howdi_moderation_events_append_only(); END IF; END $$`);
    await pool.query(`CREATE OR REPLACE FUNCTION howdi_moderation_queue_guard() RETURNS trigger AS $$ BEGIN
      IF OLD.outcome IS NOT NULL AND (NEW.status IS DISTINCT FROM OLD.status OR NEW.outcome IS DISTINCT FROM OLD.outcome OR NEW.outcome_note IS DISTINCT FROM OLD.outcome_note OR NEW.assigned_staff_id IS DISTINCT FROM OLD.assigned_staff_id OR NEW.decided_by_staff_id IS DISTINCT FROM OLD.decided_by_staff_id OR NEW.decided_at IS DISTINCT FROM OLD.decided_at) THEN RAISE EXCEPTION 'a decided moderation report is frozen'; END IF;
      IF NEW.reporter_user_id IS DISTINCT FROM OLD.reporter_user_id AND NEW.reporter_user_id IS NOT NULL THEN RAISE EXCEPTION 'the original report cannot be changed'; END IF;
      IF NEW.target_user_id IS DISTINCT FROM OLD.target_user_id AND NEW.target_user_id IS NOT NULL THEN RAISE EXCEPTION 'the original report cannot be changed'; END IF;
      IF NEW.entity_type IS DISTINCT FROM OLD.entity_type OR NEW.entity_id IS DISTINCT FROM OLD.entity_id OR NEW.reason IS DISTINCT FROM OLD.reason
         OR NEW.details IS DISTINCT FROM OLD.details OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN RAISE EXCEPTION 'the original report cannot be changed'; END IF;
      IF OLD.evidence IS NOT NULL AND (NEW.evidence IS DISTINCT FROM OLD.evidence OR NEW.evidence_at IS DISTINCT FROM OLD.evidence_at) THEN RAISE EXCEPTION 'the evidence snapshot cannot be changed'; END IF;
      RETURN NEW; END $$ LANGUAGE plpgsql`);
    await pool.query(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='howdi_moderation_queue_guard_trg') THEN CREATE TRIGGER howdi_moderation_queue_guard_trg BEFORE UPDATE ON howdi_connect_trust_moderation_queue FOR EACH ROW EXECUTE FUNCTION howdi_moderation_queue_guard(); END IF; END $$`);
  }

  const key = async () => (keyCache || (keyCache = (await pool.query(`SELECT value FROM howdi_moderation_settings WHERE key='pseudonym_key'`)).rows[0].value));
  const pseudo = (k, uid) => (uid == null ? "R-unknown" : "R-" + crypto.createHmac("sha256", k).update(String(uid)).digest("hex").slice(0, 8));
  const codeOf = (id) => "MOD-" + id;
  const idOf = (code) => { const m = /^MOD-(\d{1,12})$/.exec(String(code || "")); return m ? Number(m[1]) : null; };
  const label = async (staffId) => { if (staffId == null) return null; const r = (await pool.query(`SELECT staff_code, display_name FROM howdi_staff WHERE id=$1`, [staffId])).rows[0]; return r ? { staff_code: r.staff_code, name: r.display_name } : null; };
  const holds = async (staffId, action) => Boolean((await pool.query(`SELECT 1 FROM howdi_staff_grants g JOIN howdi_staff s ON s.id=g.staff_id WHERE g.staff_id=$1 AND g.action=$2 AND g.organization_id IS NULL AND g.revoked_at IS NULL AND s.status='active' LIMIT 1`, [staffId, action])).rows[0]);

  async function dto(r, k) {
    const similar = Number((await pool.query(`SELECT COUNT(*)::int c FROM howdi_connect_trust_moderation_queue WHERE entity_type=$1 AND entity_id=$2 AND id<>$3 AND status<>'RESOLVED'`, [r.entity_type, r.entity_id, r.id])).rows[0].c);
    return { code: codeOf(r.id), status: r.status, entity_type: r.entity_type, entity_id: r.entity_id, reason: r.reason, details: r.details, reported_at: r.created_at,
      reporter: pseudo(k, r.reporter_user_id), reporter_trust: r.trust_weight, similar_open: similar,
      assigned_to: await label(r.assigned_staff_id), assigned_at: r.assigned_at, escalated_by: await label(r.escalated_by_staff_id),
      outcome: r.outcome, outcome_note: r.outcome_note, decided_by: await label(r.decided_by_staff_id), decided_at: r.decided_at, evidence_captured_at: r.evidence_at };
  }

  async function snapshot(r) {
    const ev = { entity_type: r.entity_type, entity_id: r.entity_id, reason: r.reason, reporter_details: r.details, reported_at: r.created_at };
    if (r.target_user_id != null) {
      const u = (await pool.query(`SELECT u.full_name, p.public_username, p.headline, p.about FROM users u LEFT JOIN howdi_connect_profiles p ON p.user_id=u.id WHERE u.id=$1`, [r.target_user_id])).rows[0];
      if (u) ev.target = { name: u.full_name, handle: u.public_username || null, headline: clean(u.headline, 240), about: clean(u.about, 600) };
    }
    if (/^POST$/i.test(r.entity_type) && /^\d{1,12}$/.test(r.entity_id)) {
      const p = (await pool.query(`SELECT content, created_at FROM howdi_community_posts WHERE id=$1`, [Number(r.entity_id)]).catch(() => ({ rows: [] }))).rows[0];
      if (p) ev.content = { text: clean(p.content, 1000), posted_at: p.created_at };
    }
    ev.reports_against_target = Number((await pool.query(`SELECT COUNT(*)::int c FROM howdi_connect_trust_moderation_queue WHERE entity_type=$1 AND entity_id=$2`, [r.entity_type, r.entity_id])).rows[0].c);
    return ev;
  }

  async function record(client, id, session, action, from, to, note) {
    await client.query(`INSERT INTO howdi_moderation_events(report_id,staff_id,staff_label,action,from_status,to_status,note) VALUES($1,$2,$3,$4,$5,$6,$7)`, [id, session.staff_id, actorOf(session).slice(0, 80), action, from, to, note || null]);
  }
  async function tx(fn) { const c = await pool.connect(); try { await c.query("BEGIN"); const out = await fn(c); await c.query("COMMIT"); return out; } catch (e) { await c.query("ROLLBACK").catch(() => {}); throw e; } finally { c.release(); } }
  const conflict = (res, r) => err(res, 409, "INVALID_STATE", r ? `This report is ${String(r.status).toLowerCase().replace("_", " ")}${r.assigned_staff_id ? " and assigned" : ""}; it can't be changed that way.` : "This report can't be changed that way.");

  async function handle(req, res, pathname, session) {
    const p = pathname.replace(/\/+$/, "") || "/"; const m = String(req.method || "GET").toUpperCase();
    if (!/^\/api\/admin\/moderation(\/|$)/.test(p)) return false;
    if (!session || session.auth_method !== "staff" || !session.staff_id) return false;
    const k = await key(); const me = Number(session.staff_id);

    if (p === "/api/admin/moderation/summary" && m === "GET") {
      const rows = (await pool.query(`SELECT status, COUNT(*)::int c FROM howdi_connect_trust_moderation_queue GROUP BY status`)).rows;
      const counts = Object.fromEntries(STATUSES.map((s) => [s, 0])); for (const r of rows) if (r.status in counts) counts[r.status] = r.c;
      const mine = Number((await pool.query(`SELECT COUNT(*)::int c FROM howdi_connect_trust_moderation_queue WHERE assigned_staff_id=$1 AND status='IN_REVIEW'`, [me])).rows[0].c);
      ok(res, { counts, mine }); return true;
    }
    if (p === "/api/admin/moderation/reports" && m === "GET") {
      const u = new URL(req.url, "http://x"); const st = String(u.searchParams.get("status") || "").toUpperCase();
      if (st && !STATUSES.includes(st)) { err(res, 400, "INVALID_FILTER", "Unknown status."); return true; }
      const lim = Math.min(50, Math.max(1, parseInt(u.searchParams.get("limit") || "20", 10) || 20)); const before = parseInt(u.searchParams.get("before") || "0", 10) || 0;
      const rows = (await pool.query(`SELECT * FROM howdi_connect_trust_moderation_queue WHERE ($1='' OR status=$1) AND ($2::boolean IS NOT TRUE OR assigned_staff_id=$3) AND ($4=0 OR id<$4) ORDER BY (CASE status WHEN 'ESCALATED' THEN 0 WHEN 'OPEN' THEN 1 WHEN 'IN_REVIEW' THEN 2 ELSE 3 END), trust_weight DESC, id DESC LIMIT $5`,
        [st, u.searchParams.get("mine") === "1", me, before, lim])).rows;
      ok(res, { items: await Promise.all(rows.map((r) => dto(r, k))), next_before: rows.length === lim ? rows[rows.length - 1].id : null }); return true;
    }
    const rm = p.match(/^\/api\/admin\/moderation\/reports\/(MOD-\d+)(?:\/(claim|assign|release|escalate|decide))?$/);
    if (!rm) { err(res, 404, "NOT_FOUND", "Not found."); return true; }
    const id = idOf(rm[1]); const act = rm[2] || null;
    const row = (await pool.query(`SELECT * FROM howdi_connect_trust_moderation_queue WHERE id=$1`, [id])).rows[0];
    if (!row) { err(res, 404, "NOT_FOUND", "Report not found."); return true; }

    if (!act && m === "GET") {
      const ev = (await pool.query(`SELECT at, staff_label, action, from_status, to_status, note FROM howdi_moderation_events WHERE report_id=$1 ORDER BY id`, [id])).rows;
      ok(res, { report: await dto(row, k), evidence: row.evidence || null, timeline: ev.map((e) => ({ at: e.at, by: e.staff_label, action: e.action, from: e.from_status, to: e.to_status, note: e.note })) }); return true;
    }
    if (!act || m !== "POST") { err(res, 405, "METHOD_NOT_ALLOWED", "Not supported."); return true; }
    const b = (await getBody(req)) || {};

    if (act === "claim") {
      const ev = row.evidence ? null : await snapshot(row);
      const out = await tx(async (c) => {
        const r = (await c.query(`UPDATE howdi_connect_trust_moderation_queue SET status='IN_REVIEW', assigned_staff_id=$2, assigned_at=NOW(), evidence=COALESCE(evidence,$3::jsonb), evidence_at=COALESCE(evidence_at, CASE WHEN evidence IS NULL THEN NOW() END)
          WHERE id=$1 AND status IN ('OPEN','ESCALATED') AND assigned_staff_id IS NULL AND (escalated_by_staff_id IS NULL OR escalated_by_staff_id<>$2) RETURNING *`, [id, me, ev ? JSON.stringify(ev) : null])).rows[0];
        if (r) { await record(c, id, session, "claim", row.status, "IN_REVIEW", null); await audit(req, session, "MODERATION_CLAIM", { report: rm[1] }, c); } return r;
      });
      if (!out) { if (row.escalated_by_staff_id != null && Number(row.escalated_by_staff_id) === me && !row.assigned_staff_id) return err(res, 403, "FOUR_EYES", "You escalated this report; a different moderator must take it."), true; return conflict(res, row), true; }
      ok(res, { report: await dto(out, k) }); return true;
    }
    if (act === "assign") {
      const sc = clean(b.staff_code, 20); const t = (await pool.query(`SELECT id, status FROM howdi_staff WHERE staff_code=$1`, [sc])).rows[0];
      if (!t || t.status !== "active") { err(res, 404, "NOT_FOUND", "No active staff member with that code."); return true; }
      if (!(await holds(Number(t.id), "moderation.manage"))) { err(res, 409, "NOT_A_MODERATOR", "That person doesn't hold moderation permission."); return true; }
      const ev = row.evidence ? null : await snapshot(row);
      const out = await tx(async (c) => {
        const r = (await c.query(`UPDATE howdi_connect_trust_moderation_queue SET status='IN_REVIEW', assigned_staff_id=$2, assigned_at=NOW(), evidence=COALESCE(evidence,$3::jsonb), evidence_at=COALESCE(evidence_at, CASE WHEN evidence IS NULL THEN NOW() END)
          WHERE id=$1 AND status IN ('OPEN','IN_REVIEW','ESCALATED') AND (escalated_by_staff_id IS NULL OR escalated_by_staff_id<>$2) RETURNING *`, [id, Number(t.id), ev ? JSON.stringify(ev) : null])).rows[0];
        if (r) { await record(c, id, session, "assign", row.status, "IN_REVIEW", `to ${sc}${b.note ? ": " + clean(b.note, 300) : ""}`); await audit(req, session, "MODERATION_ASSIGN", { report: rm[1], to: sc }, c); } return r;
      });
      if (!out) { if (row.escalated_by_staff_id != null && Number(row.escalated_by_staff_id) === Number(t.id)) return err(res, 403, "FOUR_EYES", "That person escalated this report; assign a different moderator."), true; return conflict(res, row), true; }
      ok(res, { report: await dto(out, k) }); return true;
    }
    if (act === "release") {
      const supervisor = (await holds(me, "moderation.assign"));
      const out = await tx(async (c) => {
        const r = (await c.query(`UPDATE howdi_connect_trust_moderation_queue SET status=CASE WHEN escalated_by_staff_id IS NULL THEN 'OPEN' ELSE 'ESCALATED' END, assigned_staff_id=NULL, assigned_at=NULL
          WHERE id=$1 AND status='IN_REVIEW' AND (assigned_staff_id=$2 OR $3::boolean) RETURNING *`, [id, me, supervisor])).rows[0];
        if (r) { await record(c, id, session, "release", "IN_REVIEW", r.status, clean(b.note, 300)); await audit(req, session, "MODERATION_RELEASE", { report: rm[1] }, c); } return r;
      });
      if (!out) { if (row.status === "IN_REVIEW") return err(res, 403, "NOT_ASSIGNEE", "Only the assigned moderator or a supervisor can release it."), true; return conflict(res, row), true; }
      ok(res, { report: await dto(out, k) }); return true;
    }
    if (act === "escalate") {
      const note = clean(b.note, 300); if (note.length < 10) { err(res, 400, "NOTE_REQUIRED", "Say why you are escalating (at least 10 characters)."); return true; }
      const out = await tx(async (c) => {
        const r = (await c.query(`UPDATE howdi_connect_trust_moderation_queue SET status='ESCALATED', escalated_by_staff_id=$2, assigned_staff_id=NULL, assigned_at=NULL WHERE id=$1 AND status='IN_REVIEW' AND assigned_staff_id=$2 AND escalated_by_staff_id IS NULL RETURNING *`, [id, me])).rows[0];
        if (r) { await record(c, id, session, "escalate", "IN_REVIEW", "ESCALATED", note); await audit(req, session, "MODERATION_ESCALATE", { report: rm[1] }, c); } return r;
      });
      if (!out) { if (row.status === "IN_REVIEW" && Number(row.assigned_staff_id) !== me) return err(res, 403, "NOT_ASSIGNEE", "Only the assigned moderator can escalate it."), true; return conflict(res, row), true; }
      ok(res, { report: await dto(out, k) }); return true;
    }
    if (act === "decide") {
      const outcome = String(b.outcome || ""); if (!OUTCOMES.includes(outcome)) { err(res, 400, "INVALID_OUTCOME", "Choose dismiss or confirmed."); return true; }
      const note = clean(b.note, 500); if (outcome === "confirmed" && note.length < 10) { err(res, 400, "NOTE_REQUIRED", "Record what you found (at least 10 characters)."); return true; }
      const out = await tx(async (c) => {
        const r = (await c.query(`UPDATE howdi_connect_trust_moderation_queue SET status='RESOLVED', outcome=$3, outcome_note=$4, decided_by_staff_id=$2, decided_at=NOW(), resolved_at=NOW() WHERE id=$1 AND status='IN_REVIEW' AND assigned_staff_id=$2 AND outcome IS NULL RETURNING *`, [id, me, outcome, note || null])).rows[0];
        if (r) { await record(c, id, session, "decide", "IN_REVIEW", "RESOLVED", `${outcome}${note ? ": " + note : ""}`); await audit(req, session, "MODERATION_DECIDE", { report: rm[1], outcome }, c); } return r;
      });
      if (!out) { if (row.status === "IN_REVIEW" && Number(row.assigned_staff_id) !== me) return err(res, 403, "NOT_ASSIGNEE", "Only the assigned moderator can decide this report."), true; return conflict(res, row), true; }
      ok(res, { report: await dto(out, k), enforcement: "none_applied" }); return true;
    }
    err(res, 405, "METHOD_NOT_ALLOWED", "Not supported."); return true;
  }
  return { ensureSchema, handle };
}
module.exports = { createAdminModeration, OUTCOMES };
