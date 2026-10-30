"use strict";
// Admin services for the approved boards AD01 (Boost approvals), AD02 (Campaigns lifecycle), AD03 (Subscriptions), AD06 (SmartView safety).
// Non-money only: no prices are stored or invented ("[PRICE TBD]" stays a label), no refunds/charges/invoices are created.
// Authorization is enforced centrally by admin-route-policy + routeGate BEFORE these handlers run (platform scope, staff sessions only);
// the actor of every write is the server-derived one. Subscription matrix changes use the maker/checker primitives (no self-approval).
const crypto = require("node:crypto");

const BOOST_TYPES = ["Post", "Profile", "Vibe", "Store"];
const BOOST_FLAGS = ["Claims", "Minors", "Health", "Finance", "Adult"];
const PLANS = [["free", "Free", "₹0 · everyone"], ["plus", "HOWDI+", "[PRICE TBD — not set]"], ["creator", "Creator", "[PRICE TBD — not set]"], ["biz", "Business OS", "[PRICE TBD — not set]"], ["pro", "Professional", "[PRICE TBD — not set]"], ["org", "Organisation", "[PRICE TBD — not set]"]];
// approved board AD03 matrix. 2 = locked (always on, not changeable). Order: free, plus, creator, biz, pro, org
const FEATURES = [
  ["learn_earn", "Learn & Earn (always free)", [2, 2, 2, 2, 2, 2]], ["smartview", "SmartView reader & translate", [1, 1, 1, 1, 1, 1]],
  ["ad_free", "Ad-free Connect", [0, 1, 1, 0, 1, 0]], ["creator_ws", "Memberships & Creator workspace", [0, 0, 1, 1, 1, 1]],
  ["store_domain", "My store & custom domain", [0, 0, 0, 1, 0, 1]], ["verified_badge", "Verified professional badge", [0, 0, 0, 0, 1, 1]], ["team_seats", "Team seats & roles", [0, 0, 0, 1, 0, 1]],
];
const PROTECTED_BRANDS = ["howdi", "howdipay", "hpay"];
const OFFICIAL = new Set(["howdi.in", "www.howdi.in"]);
const DOWNLOAD_POLICIES = ["Open in external browser", "Block", "Ask every time"];

const lev = (a, b) => { const m = a.length, n = b.length; const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]); for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n]; };
const isPrivateHost = (h) => /^(localhost|.*\.local|.*\.internal)$/.test(h) || /^\[?::1\]?$/.test(h) || /^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h);
function parseHost(input) {
  const s = String(input || "").trim().slice(0, 300); if (!s) return null;
  try { const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : "https://" + s); if (!["http:", "https:"].includes(u.protocol)) return null; const h = u.hostname.toLowerCase().replace(/\.$/, ""); return h || null; } catch { return null; }
}
const validDomain = (h) => /^(?=.{1,253}$)([a-z0-9-]{1,63}\.)+[a-z0-9-]{2,63}$/.test(h) && !/^\d+\.\d+\.\d+\.\d+$/.test(h);

function createAdminServices({ pool, sendJSON, getBody, audit, actorOf, authz, env = process.env }) {
  const clean = (v, n = 200) => String(v == null ? "" : v).trim().slice(0, n);
  const err = (res, status, code, message) => sendJSON(res, status, { status: "error", code, message });
  async function withTransaction(fn) {
    const client = await pool.connect();
    try { await client.query("BEGIN"); const result = await fn(client); await client.query("COMMIT"); return result; }
    catch (e) { await client.query("ROLLBACK").catch(() => {}); throw e; }
    finally { client.release(); }
  }
  async function ensureSchema() {
    await pool.query(`CREATE SEQUENCE IF NOT EXISTS howdi_boost_seq START 2000`);
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_boost_requests (id BIGSERIAL PRIMARY KEY, code VARCHAR(16) UNIQUE NOT NULL DEFAULT ('BST-'||nextval('howdi_boost_seq')),
      name VARCHAR(160) NOT NULL, owner_label VARCHAR(120) NOT NULL, owner_ref VARCHAR(80), boost_type VARCHAR(10) NOT NULL, flags TEXT[] NOT NULL DEFAULT '{}', creative JSONB NOT NULL DEFAULT '{}'::jsonb,
      status VARCHAR(20) NOT NULL DEFAULT 'pending', submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), decided_at TIMESTAMPTZ, decided_by VARCHAR(80), decision_reason VARCHAR(400), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT howdi_boost_type_chk CHECK (boost_type IN ('Post','Profile','Vibe','Store')),
      CONSTRAINT howdi_boost_status_chk CHECK (status IN ('pending','approved','changes_requested','rejected','paused','stopped')))`);
    await pool.query(`CREATE INDEX IF NOT EXISTS howdi_boost_status_idx ON howdi_boost_requests(status, submitted_at)`);
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_boost_events (id BIGSERIAL PRIMARY KEY, code VARCHAR(16) NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT NOW(), actor VARCHAR(80) NOT NULL, action VARCHAR(24) NOT NULL, from_status VARCHAR(20), to_status VARCHAR(20), reason VARCHAR(400))`);
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_sub_plans (slug VARCHAR(16) PRIMARY KEY, name VARCHAR(40) NOT NULL, price_label VARCHAR(60) NOT NULL, sort INT NOT NULL)`);
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_sub_features (key VARCHAR(24) PRIMARY KEY, label VARCHAR(80) NOT NULL, sort INT NOT NULL)`);
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_sub_matrix (plan VARCHAR(16) NOT NULL REFERENCES howdi_sub_plans(slug), feature VARCHAR(24) NOT NULL REFERENCES howdi_sub_features(key), value SMALLINT NOT NULL CHECK (value IN (0,1,2)), updated_by VARCHAR(80) NOT NULL DEFAULT 'seed', updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY(plan,feature))`);
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_sub_applied (approval_id BIGINT PRIMARY KEY, plan VARCHAR(16) NOT NULL, feature VARCHAR(24) NOT NULL, old_value SMALLINT NOT NULL, new_value SMALLINT NOT NULL, applied_by VARCHAR(80) NOT NULL, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    for (let i = 0; i < PLANS.length; i++) await pool.query(`INSERT INTO howdi_sub_plans(slug,name,price_label,sort) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`, [...PLANS[i], i]);
    for (let i = 0; i < FEATURES.length; i++) { const [k, l, cells] = FEATURES[i]; await pool.query(`INSERT INTO howdi_sub_features(key,label,sort) VALUES($1,$2,$3) ON CONFLICT DO NOTHING`, [k, l, i]);
      for (let j = 0; j < PLANS.length; j++) await pool.query(`INSERT INTO howdi_sub_matrix(plan,feature,value) VALUES($1,$2,$3) ON CONFLICT DO NOTHING`, [PLANS[j][0], k, cells[j]]); }
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_sv_blocklist (domain VARCHAR(253) PRIMARY KEY, kind VARCHAR(20) NOT NULL, reason VARCHAR(200), added_by VARCHAR(80) NOT NULL, added_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), removed_at TIMESTAMPTZ, removed_by VARCHAR(80), removed_reason VARCHAR(200))`);
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_sv_rules (key VARCHAR(20) PRIMARY KEY, label VARCHAR(80) NOT NULL, on_ BOOLEAN NOT NULL, set_by VARCHAR(80) NOT NULL DEFAULT 'seed', set_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await pool.query(`INSERT INTO howdi_sv_rules(key,label,on_) VALUES('private','Block private-network addresses',TRUE),('lookalike','Lookalike detection',TRUE) ON CONFLICT DO NOTHING`);
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_sv_settings (key VARCHAR(30) PRIMARY KEY, value VARCHAR(60) NOT NULL, set_by VARCHAR(80) NOT NULL DEFAULT 'seed', set_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await pool.query(`INSERT INTO howdi_sv_settings(key,value) VALUES('downloads','Open in external browser') ON CONFLICT DO NOTHING`);
    await pool.query(`CREATE SEQUENCE IF NOT EXISTS howdi_sv_report_seq START 70`); await pool.query(`CREATE SEQUENCE IF NOT EXISTS howdi_sv_prompt_seq START 10`);
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_sv_reports (id BIGSERIAL PRIMARY KEY, code VARCHAR(12) UNIQUE NOT NULL DEFAULT ('RPT-'||nextval('howdi_sv_report_seq')), domain VARCHAR(253) NOT NULL, quote VARCHAR(300), reporter_label VARCHAR(80), status VARCHAR(10) NOT NULL DEFAULT 'open', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), decided_by VARCHAR(80), decided_at TIMESTAMPTZ, CONSTRAINT howdi_sv_report_status_chk CHECK (status IN ('open','blocked','dismissed')))`);
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_sv_prompt_reviews (id BIGSERIAL PRIMARY KEY, code VARCHAR(12) UNIQUE NOT NULL DEFAULT ('PRM-'||nextval('howdi_sv_prompt_seq')), text VARCHAR(400) NOT NULL, status VARCHAR(10) NOT NULL DEFAULT 'Open', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), reviewed_by VARCHAR(80), reviewed_at TIMESTAMPTZ, note VARCHAR(300), CONSTRAINT howdi_sv_prompt_status_chk CHECK (status IN ('Open','Reviewed')))`);
  }

  // ---------------------------------------------------------------- Boost (AD01) + Campaign lifecycle (AD02)
  const boostDto = (r) => ({ code: r.code, name: r.name, owner: r.owner_label, type: r.boost_type, flags: r.flags, creative: r.creative, status: r.status, submitted_at: r.submitted_at, decided_at: r.decided_at, decided_by: r.decided_by, reason: r.decision_reason, budget: "[PRICE TBD]" });
  async function boost(req, res, p, m, session) {
    const actor = actorOf(session);
    if (p === "/api/admin/boosts" && m === "GET") {
      const q = new URL(req.url, "http://x").searchParams; const view = q.get("view") === "campaigns" ? "campaigns" : "queue";
      const sts = view === "campaigns" ? ["approved", "paused", "stopped"] : ["pending"];
      const rows = (await pool.query(`SELECT * FROM howdi_boost_requests WHERE status=ANY($1) ORDER BY submitted_at DESC LIMIT 200`, [sts])).rows;
      const c = Object.fromEntries((await pool.query(`SELECT status, COUNT(*)::int n FROM howdi_boost_requests GROUP BY 1`)).rows.map((x) => [x.status, x.n]));
      const flagged = (await pool.query(`SELECT COUNT(*)::int n FROM howdi_boost_requests WHERE status='pending' AND cardinality(flags)>0`)).rows[0].n;
      return sendJSON(res, 200, { status: "success", view, items: rows.map(boostDto), counts: { pending: c.pending || 0, flagged, changes: c.changes_requested || 0, approved: c.approved || 0, paused: c.paused || 0, stopped: c.stopped || 0 } });
    }
    const mm = p.match(/^\/api\/admin\/boosts\/(BST-\d{1,8})(?:\/(decide|state|events))?$/);
    if (!mm) return false;
    const row = (await pool.query(`SELECT * FROM howdi_boost_requests WHERE code=$1`, [mm[1]])).rows[0];
    if (!row) return err(res, 404, "NOT_FOUND", "Boost request not found.");
    if (!mm[2] && m === "GET") return sendJSON(res, 200, { status: "success", item: boostDto(row) });
    if (mm[2] === "events" && m === "GET") return sendJSON(res, 200, { status: "success", events: (await pool.query(`SELECT at,actor,action,from_status,to_status,reason FROM howdi_boost_events WHERE code=$1 ORDER BY id`, [row.code])).rows });
    if (m !== "POST") return false;
    const b = await getBody(req); const reason = clean(b.reason, 400);
    const move = async (from, to, action, needReason) => {
      if (needReason && reason.length < 5) return err(res, 400, "REASON_REQUIRED", "Give a clear reason (at least 5 characters).");
      const result = await withTransaction(async (client) => {
        const current = (await client.query(`SELECT status FROM howdi_boost_requests WHERE code=$1 FOR UPDATE`, [row.code])).rows[0];
        if (!current || !from.includes(current.status)) return null;
        const r = (await client.query(`UPDATE howdi_boost_requests SET status=$3,decided_at=NOW(),decided_by=$4,decision_reason=$5,updated_at=NOW() WHERE code=$1 AND status=ANY($2) RETURNING *`, [row.code, from, to, actor, reason || null])).rows[0];
        if (!r) return null;
        await client.query(`INSERT INTO howdi_boost_events(code,actor,action,from_status,to_status,reason) VALUES($1,$2,$3,$4,$5,$6)`, [row.code, actor, action, current.status, to, reason || null]);
        await audit(req, session, "BOOST_" + action.toUpperCase(), { code: row.code, from: current.status, to }, client);
        return r;
      });
      if (!result) return err(res, 409, "INVALID_STATE", `This request is ${row.status.replace("_", " ")}.`);
      return sendJSON(res, 200, { status: "success", item: boostDto(result), ...(to === "stopped" ? { refund: { state: "MONEY_DISABLED", note: "Any unspent-budget refund is not processed: money operations are disabled." } } : {}) });
    };
    if (mm[2] === "decide") {
      const d = b.decision;
      if (d === "approve") return move(["pending"], "approved", "approve", row.flags.length > 0); // flagged creatives need a recorded reason
      if (d === "request_changes") return move(["pending"], "changes_requested", "request_changes", true);
      if (d === "reject") return move(["pending"], "rejected", "reject", true);
      return err(res, 400, "INVALID_DECISION", "Choose approve, request_changes or reject.");
    }
    if (mm[2] === "state") {
      const a = b.action;
      if (a === "pause") return move(["approved"], "paused", "pause", true);
      if (a === "resume") return move(["paused"], "approved", "resume", false);
      if (a === "stop") return move(["approved", "paused"], "stopped", "stop", true);
      return err(res, 400, "INVALID_ACTION", "Choose pause, resume or stop.");
    }
    return false;
  }

  // ---------------------------------------------------------------- Subscriptions (AD03)
  async function subs(req, res, p, m, session) {
    const actor = actorOf(session);
    if (p === "/api/admin/subscriptions" && m === "GET") {
      const plans = (await pool.query(`SELECT slug,name,price_label FROM howdi_sub_plans ORDER BY sort`)).rows;
      const feats = (await pool.query(`SELECT key,label FROM howdi_sub_features ORDER BY sort`)).rows;
      const mx = (await pool.query(`SELECT plan,feature,value FROM howdi_sub_matrix`)).rows;
      const matrix = feats.map((f) => ({ feature: f.key, label: f.label, cells: plans.map((pl) => (mx.find((x) => x.plan === pl.slug && x.feature === f.key) || { value: 0 }).value) }));
      const pending = (await pool.query(`SELECT a.id,a.payload,a.status,a.created_at,a.decided_at,a.expires_at,(ap.approval_id IS NOT NULL) applied FROM howdi_admin_approvals a LEFT JOIN howdi_sub_applied ap ON ap.approval_id=a.id WHERE a.action='subscriptions.change.initiate' AND (a.status='pending' OR (a.status='approved' AND ap.approval_id IS NULL)) ORDER BY a.id DESC LIMIT 50`)).rows;
      const last = (await pool.query(`SELECT applied_by,applied_at FROM howdi_sub_applied ORDER BY applied_at DESC LIMIT 1`)).rows[0] || null;
      return sendJSON(res, 200, { status: "success", lock: "Changes need founder approval", plans, matrix, pending_changes: pending.map((x) => ({ id: String(x.id), ...x.payload, status: x.status, created_at: x.created_at, decided_at: x.decided_at, expires_at: x.expires_at })), last_applied: last,
        subscribers: { tracked: false, note: "No subscriber records exist yet." }, invoices: { state: "HOLD", note: "Invoices are view-only and on hold: money operations are disabled." } });
    }
    if (p === "/api/admin/subscriptions/changes" && m === "POST") {
      const b = await getBody(req); const plan = clean(b.plan, 16), feature = clean(b.feature, 24), value = Number(b.value), reason = clean(b.reason, 300);
      if (![0, 1].includes(value) || reason.length < 5) return err(res, 400, "INVALID_INPUT", "Choose on (1) or off (0) and give a reason of at least 5 characters.");
      const cur = (await pool.query(`SELECT value FROM howdi_sub_matrix WHERE plan=$1 AND feature=$2`, [plan, feature])).rows[0];
      if (!cur) return err(res, 404, "NOT_FOUND", "Unknown plan or feature.");
      if (cur.value === 2) return err(res, 409, "LOCKED", "This feature is always on and cannot be changed.");
      if (cur.value === value) return err(res, 409, "NO_CHANGE", "That is already the current setting.");
      if (plan === "free" && feature === "learn_earn") return err(res, 409, "LOCKED", "Learn & Earn is always free.");
      const r = await withTransaction(async (client) => {
        const proposed = await authz.propose(session, "subscriptions.change.initiate", null, { plan, feature, from: cur.value, to: value, reason }, client);
        if (!proposed.error) await audit(req, session, "SUBSCRIPTION_CHANGE_PROPOSED", { approval: proposed.row.id, plan, feature, to: value }, client);
        return proposed;
      });
      if (r.error) return err(res, r.status, r.error, "Not allowed.");
      return sendJSON(res, 201, { status: "success", approval_id: String(r.row.id), note: "A different person with founder approval rights must approve this before it can be applied. It expires in 24 hours." });
    }
    const am = p.match(/^\/api\/admin\/subscriptions\/changes\/(\d+)\/apply$/);
    if (am && m === "POST") {
      const a = (await pool.query(`SELECT * FROM howdi_admin_approvals WHERE id=$1 AND action='subscriptions.change.initiate'`, [am[1]])).rows[0];
      if (!a) return err(res, 404, "NOT_FOUND", "Change not found.");
      if (a.status !== "approved") return err(res, 409, "NOT_APPROVED", "This change has not been approved.");
      if (new Date(a.decided_at).getTime() + 24 * 3600 * 1000 < Date.now()) return err(res, 409, "APPROVAL_EXPIRED", "The approval is more than 24 hours old; propose it again.");
      if (a.payload_hash !== require("./admin-authz.cjs").hashPayload(a.payload)) return err(res, 409, "PAYLOAD_ALTERED", "The approved change was altered.");
      const { plan, feature, from, to } = a.payload; const c = await pool.connect();
      try {
        await c.query("BEGIN");
        const cur = (await c.query(`SELECT value FROM howdi_sub_matrix WHERE plan=$1 AND feature=$2 FOR UPDATE`, [plan, feature])).rows[0];
        if (!cur || cur.value === 2 || cur.value !== from) { await c.query("ROLLBACK"); return err(res, 409, "STALE", "The setting changed since this was proposed; propose it again."); }
        const ins = await c.query(`INSERT INTO howdi_sub_applied(approval_id,plan,feature,old_value,new_value,applied_by) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`, [a.id, plan, feature, from, to, actor]);
        if (!ins.rowCount) { await c.query("ROLLBACK"); return err(res, 409, "ALREADY_APPLIED", "This change was already applied."); }
        await c.query(`UPDATE howdi_sub_matrix SET value=$3,updated_by=$4,updated_at=NOW() WHERE plan=$1 AND feature=$2`, [plan, feature, to, actor]);
        await audit(req, session, "SUBSCRIPTION_CHANGE_APPLIED", { approval: a.id, plan, feature, to }, c);
        await c.query("COMMIT");
      } catch (e) { await c.query("ROLLBACK").catch(() => {}); throw e; } finally { c.release(); }
      return sendJSON(res, 200, { status: "success", applied: { plan, feature, value: to } });
    }
    return false;
  }

  // ---------------------------------------------------------------- SmartView safety (AD06)
  async function evaluate(input) {
    const host = parseHost(input); if (!host) return { ok: false, code: "INVALID_URL" };
    const rules = Object.fromEntries((await pool.query(`SELECT key,on_ FROM howdi_sv_rules`)).rows.map((r) => [r.key, r.on_]));
    const reasons = [];
    if (rules.private && isPrivateHost(host)) reasons.push({ kind: "private", text: "Private-network address" });
    const bl = (await pool.query(`SELECT domain,kind FROM howdi_sv_blocklist WHERE removed_at IS NULL AND ($1=domain OR $1 LIKE '%.'||domain)`, [host])).rows[0];
    if (bl) reasons.push({ kind: "blocklist", text: `On the block list (${bl.kind})` });
    if (rules.lookalike && !OFFICIAL.has(host) && !host.endsWith(".howdi.in")) {
      const parts = host.split("."); const label = parts.length > 1 ? parts[parts.length - 2] : parts[0]; const flat = label.replace(/-/g, "");
      const hit = PROTECTED_BRANDS.find((b) => lev(flat, b) <= 2 || flat.includes(b) || label.split("-").includes(b));
      if (hit) reasons.push({ kind: "lookalike", text: `Lookalike of ${hit === "howdi" ? "howdi.in" : hit}` });
    }
    return { ok: true, host, blocked: reasons.length > 0, verdict: reasons.length ? "Blocked · " + reasons.map((r) => r.text.charAt(0).toLowerCase() + r.text.slice(1)).join("; ") : "No issue found", reasons };
  }
  async function smart(req, res, p, m, session) {
    const actor = actorOf(session);
    if (p === "/api/admin/smartview" && m === "GET") {
      const rules = (await pool.query(`SELECT key,label,on_ "on",set_by,set_at FROM howdi_sv_rules ORDER BY key DESC`)).rows;
      const downloads = (await pool.query(`SELECT value,set_by,set_at FROM howdi_sv_settings WHERE key='downloads'`)).rows[0];
      const blocked = (await pool.query(`SELECT domain,kind,reason,added_by,added_at FROM howdi_sv_blocklist WHERE removed_at IS NULL ORDER BY added_at DESC LIMIT 200`)).rows;
      const reports = (await pool.query(`SELECT code,domain,quote,reporter_label,created_at FROM howdi_sv_reports WHERE status='open' ORDER BY id DESC LIMIT 100`)).rows;
      const prompts = (await pool.query(`SELECT code,text,status,created_at,reviewed_by,reviewed_at FROM howdi_sv_prompt_reviews ORDER BY id DESC LIMIT 50`)).rows;
      return sendJSON(res, 200, { status: "success", live: false, rules, downloads: { ...downloads, options: DOWNLOAD_POLICIES }, blocked, reports, prompts });
    }
    if (p === "/api/admin/smartview/test" && m === "POST") {
      const b = await getBody(req); const r = await evaluate(b.url); if (!r.ok) return err(res, 400, "INVALID_URL", "Enter a web address (http or https).");
      return sendJSON(res, 200, { status: "success", host: r.host, blocked: r.blocked, verdict: r.verdict, reasons: r.reasons }); // read-only: nothing is stored
    }
    if (p === "/api/admin/smartview/blocklist" && m === "POST") {
      const b = await getBody(req); const host = parseHost(b.domain); const reason = clean(b.reason, 200); const kind = ["Phishing", "Lookalike", "Malware", "Other"].includes(b.kind) ? b.kind : "Other";
      if (!host || !validDomain(host) || OFFICIAL.has(host)) return err(res, 400, "INVALID_DOMAIN", "Enter a valid domain that is not a HOWDI domain.");
      if (reason.length < 3) return err(res, 400, "REASON_REQUIRED", "Add a short reason.");
      await withTransaction(async (client) => {
        await client.query(`INSERT INTO howdi_sv_blocklist(domain,kind,reason,added_by) VALUES($1,$2,$3,$4) ON CONFLICT(domain) DO UPDATE SET kind=$2,reason=$3,added_by=$4,added_at=NOW(),removed_at=NULL,removed_by=NULL,removed_reason=NULL`, [host, kind, reason, actor]);
        await audit(req, session, "SMARTVIEW_BLOCK_ADDED", { domain: host, kind }, client);
      }); return sendJSON(res, 201, { status: "success", domain: host });
    }
    const bm = p.match(/^\/api\/admin\/smartview\/blocklist\/([a-z0-9.-]{3,253})\/unblock$/);
    if (bm && m === "POST") {
      const reason = clean((await getBody(req)).reason, 200); if (reason.length < 5) return err(res, 400, "REASON_REQUIRED", "Give a reason for unblocking (at least 5 characters).");
      const r = await withTransaction(async (client) => {
        const removed = await client.query(`UPDATE howdi_sv_blocklist SET removed_at=NOW(),removed_by=$2,removed_reason=$3 WHERE domain=$1 AND removed_at IS NULL RETURNING domain`, [bm[1], actor, reason]);
        if (removed.rowCount) await audit(req, session, "SMARTVIEW_BLOCK_REMOVED", { domain: bm[1] }, client);
        return removed;
      });
      if (!r.rowCount) return err(res, 404, "NOT_FOUND", "That domain is not on the block list."); return sendJSON(res, 200, { status: "success" });
    }
    const rm = p.match(/^\/api\/admin\/smartview\/rules\/(private|lookalike)$/);
    if (rm && m === "PUT") {
      const on = (await getBody(req)).on; if (typeof on !== "boolean") return err(res, 400, "INVALID_INPUT", "`on` must be true or false.");
      await withTransaction(async (client) => { await client.query(`UPDATE howdi_sv_rules SET on_=$2,set_by=$3,set_at=NOW() WHERE key=$1`, [rm[1], on, actor]); await audit(req, session, "SMARTVIEW_RULE_SET", { rule: rm[1], on }, client); }); return sendJSON(res, 200, { status: "success", rule: rm[1], on });
    }
    if (p === "/api/admin/smartview/settings/downloads" && m === "PUT") {
      const v = clean((await getBody(req)).value, 60); if (!DOWNLOAD_POLICIES.includes(v)) return err(res, 400, "INVALID_INPUT", "Choose one of the listed options.");
      await withTransaction(async (client) => { await client.query(`UPDATE howdi_sv_settings SET value=$1,set_by=$2,set_at=NOW() WHERE key='downloads'`, [v, actor]); await audit(req, session, "SMARTVIEW_DOWNLOAD_POLICY", { value: v }, client); }); return sendJSON(res, 200, { status: "success", value: v });
    }
    const pm = p.match(/^\/api\/admin\/smartview\/reports\/(RPT-\d+)\/resolve$/);
    if (pm && m === "POST") {
      const b = await getBody(req); const act = b.action; if (!["block", "dismiss"].includes(act)) return err(res, 400, "INVALID_ACTION", "Choose block or dismiss.");
      const rp = (await pool.query(`SELECT * FROM howdi_sv_reports WHERE code=$1`, [pm[1]])).rows[0]; if (!rp) return err(res, 404, "NOT_FOUND", "Report not found."); if (rp.status !== "open") return err(res, 409, "INVALID_STATE", "This report is already " + rp.status + ".");
      if (act === "block" && (!validDomain(rp.domain) || OFFICIAL.has(rp.domain))) return err(res, 409, "UNBLOCKABLE", "This domain can't be blocked.");
      const resolved = await withTransaction(async (client) => {
        const locked = (await client.query(`SELECT status FROM howdi_sv_reports WHERE code=$1 FOR UPDATE`, [rp.code])).rows[0];
        if (!locked || locked.status !== "open") return false;
        if (act === "block") await client.query(`INSERT INTO howdi_sv_blocklist(domain,kind,reason,added_by) VALUES($1,'Other',$2,$3) ON CONFLICT(domain) DO UPDATE SET removed_at=NULL,removed_by=NULL,removed_reason=NULL,added_by=$3,added_at=NOW()`, [rp.domain, "User report " + rp.code, actor]);
        const update = await client.query(`UPDATE howdi_sv_reports SET status=$2,decided_by=$3,decided_at=NOW() WHERE code=$1 AND status='open'`, [rp.code, act === "block" ? "blocked" : "dismissed", actor]);
        if (!update.rowCount) return false;
        await audit(req, session, "SMARTVIEW_REPORT_" + act.toUpperCase(), { report: rp.code, domain: rp.domain }, client);
        return true;
      });
      if (!resolved) return err(res, 409, "INVALID_STATE", "This report is already resolved."); return sendJSON(res, 200, { status: "success" });
    }
    const qm = p.match(/^\/api\/admin\/smartview\/prompts\/(PRM-\d+)\/review$/);
    if (qm && m === "POST") {
      const note = clean((await getBody(req)).note, 300); const r = await withTransaction(async (client) => {
        const reviewed = await client.query(`UPDATE howdi_sv_prompt_reviews SET status='Reviewed',reviewed_by=$2,reviewed_at=NOW(),note=$3 WHERE code=$1 AND status='Open' RETURNING code`, [qm[1], actor, note || null]);
        if (reviewed.rowCount) await audit(req, session, "SMARTVIEW_PROMPT_REVIEWED", { prompt: qm[1] }, client);
        return reviewed;
      });
      if (!r.rowCount) return err(res, 404, "NOT_FOUND", "No open prompt review with that id."); return sendJSON(res, 200, { status: "success" });
    }
    return false;
  }

  async function handle(req, res, pathname, session) {
    const p = pathname.replace(/\/+$/, "") || "/"; const m = String(req.method || "GET").toUpperCase();
    if (!session || session.auth_method !== "staff") return false;   // the gate has already refused anything else on these paths
    if (/^\/api\/admin\/boosts(\/|$)/.test(p)) return (await boost(req, res, p, m, session)) !== false;
    if (/^\/api\/admin\/subscriptions(\/|$)/.test(p)) return (await subs(req, res, p, m, session)) !== false;
    if (/^\/api\/admin\/smartview(\/|$)/.test(p)) return (await smart(req, res, p, m, session)) !== false;
    return false;
  }
  return { ensureSchema, handle, evaluate };
}
module.exports = { createAdminServices, parseHost, lev };
