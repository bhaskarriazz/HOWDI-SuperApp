"use strict";
// Audited support access ("view as") — NEVER impersonation. Staff do not become the customer and never receive the customer's session.
//  * Staff (individual staff session + support.access.request) ask to see named scopes of ONE customer, with a case reference and reason.
//  * Nothing is visible until THE CUSTOMER approves (explicit authorisation), choosing the scopes and a duration of 5–60 minutes (default 30).
//  * Strictly read-only and masked: only the approved scopes are returned, to the requesting staff member only, until the expiry. The customer can revoke at any time; staff can end it.
//  * Every request, decision, view, end and expiry is written to an append-only event log (database trigger refuses UPDATE/DELETE) and to the admin security audit.
//  * Scopes today: profile (name, @handle, masked contact, status) and ride_trips (own trip list, no addresses). Nothing about money, messages or documents.
// Staff routes: /api/admin/support-access…   Customer routes: /api/v8/support-access… (customer sign-in; only the customer's own requests).
const crypto = require("node:crypto");
const SCOPES = ["profile", "ride_trips"];
const MIN = 5, MAX = 60, DEF = 30, REQUEST_TTL_H = 24;
const code = () => `SAC-${crypto.randomBytes(8).toString("hex").toUpperCase()}`;
const clean = (v, n = 300) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const maskEmail = (e) => { const [a, d] = String(e || "").split("@"); return d ? `${a.slice(0, 1)}***@${d.slice(0, 1)}***${d.slice(d.lastIndexOf("."))}` : null; };
const maskPhone = (p) => { const s = String(p || "").replace(/\D/g, ""); return s.length >= 4 ? `••••${s.slice(-4)}` : null; };

function createAdminSupportAccess({ pool, sendJSON, getBody, audit, actorOf, getSessionUserFromRequest }) {
  const err = (res, status, c, message) => sendJSON(res, status, { status: "error", code: c, message });
  const ok = (res, body, status = 200) => { res.setHeader("Cache-Control", "no-store"); sendJSON(res, status, { status: "success", ...body }); };
  async function ensureSchema() {
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_support_access (code VARCHAR(20) PRIMARY KEY, user_id BIGINT NOT NULL REFERENCES users(id), staff_id BIGINT NOT NULL, staff_code VARCHAR(40),
      case_ref VARCHAR(60) NOT NULL, reason VARCHAR(300) NOT NULL, scopes TEXT[] NOT NULL, state VARCHAR(10) NOT NULL DEFAULT 'requested', requested_minutes INT NOT NULL,
      granted_scopes TEXT[], requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), request_expires_at TIMESTAMPTZ NOT NULL, decided_at TIMESTAMPTZ, expires_at TIMESTAMPTZ, ended_at TIMESTAMPTZ, ended_by VARCHAR(20),
      CONSTRAINT howdi_support_access_state_chk CHECK (state IN ('requested','granted','declined','revoked','ended','expired')))`);
    await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS howdi_support_access_open_uidx ON howdi_support_access(user_id,staff_id) WHERE state IN ('requested','granted')`);
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_support_access_events (id BIGSERIAL PRIMARY KEY, access_code VARCHAR(20) NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT NOW(), actor VARCHAR(80) NOT NULL, action VARCHAR(30) NOT NULL, detail JSONB NOT NULL DEFAULT '{}'::jsonb)`);
    await pool.query(`CREATE OR REPLACE FUNCTION howdi_support_access_events_ro() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'support access events are append-only'; END $$ LANGUAGE plpgsql`);
    await pool.query(`DROP TRIGGER IF EXISTS howdi_support_access_events_ro_t ON howdi_support_access_events`);
    await pool.query(`CREATE TRIGGER howdi_support_access_events_ro_t BEFORE UPDATE OR DELETE ON howdi_support_access_events FOR EACH ROW EXECUTE FUNCTION howdi_support_access_events_ro()`);
  }
  const ev = (db, c, actor, action, detail = {}) => db.query(`INSERT INTO howdi_support_access_events(access_code,actor,action,detail) VALUES($1,$2,$3,$4)`, [c, actor, action, JSON.stringify(detail)]);
  async function withTransaction(fn) {
    const client = await pool.connect();
    try { await client.query("BEGIN"); const result = await fn(client); await client.query("COMMIT"); return result; }
    catch (e) { await client.query("ROLLBACK").catch(() => {}); throw e; }
    finally { client.release(); }
  }
  async function sweep() { // lazy expiry, each logged once
    const a = (await pool.query(`UPDATE howdi_support_access SET state='expired',ended_at=NOW(),ended_by='system' WHERE (state='granted' AND expires_at<=NOW()) OR (state='requested' AND request_expires_at<=NOW()) RETURNING code`)).rows;
    for (const r of a) await ev(pool, r.code, "system", "expired");
  }
  const dto = (r, forStaff) => ({ code: r.code, case_ref: r.case_ref, reason: r.reason, scopes: r.scopes, state: r.state, requested_minutes: r.requested_minutes, granted_scopes: r.granted_scopes, requested_at: r.requested_at,
    decided_at: r.decided_at, expires_at: r.expires_at, ended_at: r.ended_at, ended_by: r.ended_by, ...(forStaff ? { read_only: true } : { requested_by: r.staff_code ? `HOWDI support (${r.staff_code})` : "HOWDI support" }) });

  async function viewData(r, db = pool) {
    const u = (await db.query(`SELECT u.id,u.full_name,u.email,u.phone,u.account_status,u.created_at,p.public_username FROM users u LEFT JOIN howdi_connect_profiles p ON p.user_id=u.id WHERE u.id=$1`, [r.user_id])).rows[0];
    const out = {};
    if (r.granted_scopes.includes("profile")) out.profile = { name: u.full_name, handle: u.public_username || null, email: maskEmail(u.email), phone: maskPhone(u.phone), account_status: u.account_status || "ACTIVE", joined: u.created_at };
    if (r.granted_scopes.includes("ride_trips")) {
      const has = (await pool.query(`SELECT to_regclass('howdi_rides') AS t`)).rows[0].t;
      out.ride_trips = has ? (await db.query(`SELECT code,state,created_at,quote->>'vehicle_class' AS vehicle_class,CASE WHEN customer_id=$1 THEN 'customer' ELSE 'driver' END AS side FROM howdi_rides WHERE customer_id=$1 OR driver_id=$1 ORDER BY created_at DESC LIMIT 20`, [r.user_id])).rows : [];
    }
    return out;
  }

  async function staff(req, res, p, m, session) {
    if (!/^\/api\/admin\/support-access(\/|$)/.test(p)) return false;
    if (session.auth_method !== "staff") return err(res, 403, "STAFF_SESSION_REQUIRED", "Support access needs an individual staff session."), true;
    await sweep(); const actor = actorOf(session), sid = Number(session.staff_id);
    if (p === "/api/admin/support-access" && m === "GET") { const rows = (await pool.query(`SELECT * FROM howdi_support_access WHERE staff_id=$1 ORDER BY requested_at DESC LIMIT 50`, [sid])).rows; ok(res, { items: rows.map((r) => dto(r, true)), scopes: SCOPES }); return true; }
    if (p === "/api/admin/support-access" && m === "POST") {
      const b = (await getBody(req)) || {}; const handle = clean(b.handle, 60).replace(/^@/, ""), caseRef = clean(b.case_ref, 60), reason = clean(b.reason, 300);
      const scopes = [...new Set(Array.isArray(b.scopes) ? b.scopes.map(String) : [])]; const mins = b.minutes === undefined ? DEF : Number(b.minutes);
      if (!handle || !caseRef || reason.length < 10) return err(res, 400, "DETAILS_REQUIRED", "Give the customer's @handle, a case reference and a reason (at least 10 characters)."), true;
      if (!scopes.length || scopes.some((s) => !SCOPES.includes(s))) return err(res, 400, "SCOPE_INVALID", `Choose from: ${SCOPES.join(", ")}.`), true;
      if (!Number.isInteger(mins) || mins < MIN || mins > MAX) return err(res, 400, "DURATION_INVALID", `Choose ${MIN}–${MAX} minutes.`), true;
      const u = (await pool.query(`SELECT user_id FROM howdi_connect_profiles WHERE public_username=$1`, [handle])).rows[0];
      if (!u) return err(res, 404, "CUSTOMER_NOT_FOUND", "No customer has that @handle."), true;
      try {
        const r = await withTransaction(async (client) => {
          const c = code();
          const item = (await client.query(`INSERT INTO howdi_support_access(code,user_id,staff_id,staff_code,case_ref,reason,scopes,requested_minutes,request_expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,NOW()+($9||' hours')::interval) RETURNING *`,
            [c, u.user_id, sid, session.staff_code || null, caseRef, reason, scopes, mins, String(REQUEST_TTL_H)])).rows[0];
          await ev(client, c, actor, "requested", { case_ref: caseRef, scopes, minutes: mins });
          await audit(req, session, "SUPPORT_ACCESS_REQUESTED", { access: c, scopes }, client);
          return item;
        });
        ok(res, { item: dto(r, true), note: "Nothing is visible until the customer approves." }, 201);
      } catch (e) { if (e.code === "23505") return err(res, 409, "ALREADY_OPEN", "You already have an open support access request for this customer."), true; throw e; }
      return true;
    }
    const mm = p.match(/^\/api\/admin\/support-access\/(SAC-[A-F0-9]{16})(?:\/(view|end))?$/);
    if (!mm) return err(res, 404, "NOT_FOUND", "Not found."), true;
    const r = (await pool.query(`SELECT * FROM howdi_support_access WHERE code=$1 AND staff_id=$2`, [mm[1], sid])).rows[0];
    if (!r) return err(res, 404, "NOT_FOUND", "Support access request not found."), true;
    if (!mm[2] && m === "GET") { ok(res, { item: dto(r, true) }); return true; }
    if (mm[2] === "view" && m === "GET") {
      if (r.state !== "granted") return err(res, 403, "NOT_AUTHORISED", r.state === "requested" ? "The customer has not approved yet." : `Access is ${r.state}.`), true;
      const viewed = await withTransaction(async (client) => {
        const current = (await client.query(`SELECT * FROM howdi_support_access WHERE code=$1 AND staff_id=$2 FOR UPDATE`, [r.code, sid])).rows[0];
        if (!current || current.state !== "granted" || !current.expires_at || new Date(current.expires_at) <= new Date()) return null;
        const data = await viewData(current, client);
        await ev(client, current.code, actor, "viewed", { scopes: current.granted_scopes });
        await audit(req, session, "SUPPORT_ACCESS_VIEWED", { access: current.code, scopes: current.granted_scopes }, client);
        return { current, data };
      });
      if (!viewed) return err(res, 403, "NOT_AUTHORISED", "Support access is no longer active."), true;
      ok(res, { view_as: { read_only: true, customer_authorised: true, scopes: viewed.current.granted_scopes, expires_at: viewed.current.expires_at, case_ref: viewed.current.case_ref }, data: viewed.data }); return true;
    }
    if (mm[2] === "end" && m === "POST") {
      const x = await withTransaction(async (client) => {
        const ended = (await client.query(`UPDATE howdi_support_access SET state='ended',ended_at=NOW(),ended_by='staff' WHERE code=$1 AND staff_id=$2 AND state IN ('requested','granted') RETURNING *`, [r.code, sid])).rows[0];
        if (ended) {
          await ev(client, r.code, actor, "ended_by_staff");
          await audit(req, session, "SUPPORT_ACCESS_ENDED", { access: r.code }, client);
        }
        return ended;
      });
      if (!x) return err(res, 409, "NOT_OPEN", "This request is already closed."), true;
      ok(res, { item: dto(x, true) }); return true;
    }
    return err(res, 405, "METHOD_NOT_ALLOWED", "Unsupported."), true;
  }

  async function customer(req, res, url) {
    const p = url.pathname.replace(/\/+$/, "");
    if (!(p === "/api/v8/support-access" || p.startsWith("/api/v8/support-access/"))) return false;
    const u = await getSessionUserFromRequest(req);
    if (!u) { err(res, 401, "SIGN_IN_REQUIRED", "Sign in to manage support access."); return true; }
    await sweep(); const m = req.method, actor = `customer:${u.id}`;
    if (p === "/api/v8/support-access" && m === "GET") { const rows = (await pool.query(`SELECT * FROM howdi_support_access WHERE user_id=$1 ORDER BY requested_at DESC LIMIT 50`, [u.id])).rows; ok(res, { items: rows.map((r) => dto(r, false)), scopes: SCOPES }); return true; }
    const mm = p.match(/^\/api\/v8\/support-access\/(SAC-[A-F0-9]{16})(?:\/(approve|decline|revoke|activity))?$/);
    if (!mm) { err(res, 404, "NOT_FOUND", "Not found."); return true; }
    const r = (await pool.query(`SELECT * FROM howdi_support_access WHERE code=$1 AND user_id=$2`, [mm[1], u.id])).rows[0];
    if (!r) { err(res, 404, "NOT_FOUND", "Support access request not found."); return true; }
    if (!mm[2] && m === "GET") { ok(res, { item: dto(r, false) }); return true; }
    if (mm[2] === "activity" && m === "GET") { const e = (await pool.query(`SELECT at,action,CASE WHEN actor LIKE 'customer:%' THEN 'you' WHEN actor='system' THEN 'system' ELSE 'HOWDI support' END AS by FROM howdi_support_access_events WHERE access_code=$1 ORDER BY id`, [r.code])).rows; ok(res, { events: e }); return true; }
    if (m !== "POST") { err(res, 405, "METHOD_NOT_ALLOWED", "Unsupported."); return true; }
    const b = (await getBody(req)) || {};
    if (mm[2] === "approve") {
      const scopes = b.scopes === undefined ? r.scopes : [...new Set((Array.isArray(b.scopes) ? b.scopes : []).map(String))]; const mins = b.minutes === undefined ? r.requested_minutes : Number(b.minutes);
      if (!scopes.length || scopes.some((s) => !r.scopes.includes(s))) { err(res, 400, "SCOPE_INVALID", "You can only approve some or all of the scopes that were asked for."); return true; }
      if (!Number.isInteger(mins) || mins < MIN || mins > r.requested_minutes) { err(res, 400, "DURATION_INVALID", `Choose ${MIN}–${r.requested_minutes} minutes.`); return true; }
      const x = (await pool.query(`UPDATE howdi_support_access SET state='granted',granted_scopes=$2,decided_at=NOW(),expires_at=NOW()+($3||' minutes')::interval WHERE code=$1 AND state='requested' RETURNING *`, [r.code, scopes, String(mins)])).rows[0];
      if (!x) { err(res, 409, "NOT_PENDING", "This request is no longer waiting for your answer."); return true; }
      await ev(pool, r.code, actor, "approved", { scopes, minutes: mins }); ok(res, { item: dto(x, false) }); return true;
    }
    const to = mm[2] === "decline" ? ["declined", "requested"] : mm[2] === "revoke" ? ["revoked", "granted"] : null;
    if (!to) { err(res, 405, "METHOD_NOT_ALLOWED", "Unsupported."); return true; }
    const x = (await pool.query(`UPDATE howdi_support_access SET state=$2,decided_at=COALESCE(decided_at,NOW()),ended_at=NOW(),ended_by='customer' WHERE code=$1 AND state=$3 RETURNING *`, [r.code, to[0], to[1]])).rows[0];
    if (!x) { err(res, 409, "NOT_OPEN", `This request can't be ${to[0]} now.`); return true; }
    await ev(pool, r.code, actor, to[0]); ok(res, { item: dto(x, false) }); return true;
  }
  return { ensureSchema, handleStaff: staff, handleCustomer: customer, SCOPES };
}
module.exports = { createAdminSupportAccess, SCOPES };
