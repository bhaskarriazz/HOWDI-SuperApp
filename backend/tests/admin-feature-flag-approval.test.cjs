"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { CATALOG } = require("../admin-authz.cjs");
const { classify } = require("../admin-route-policy.cjs");
const {
  LIST_PATH, REQUEST_PATH, DECISION_PATH, createAdminFeatureFlagApproval, normalizePatch, safeFlagState,
} = require("../admin-feature-flag-approval.cjs");

const clone = (value) => structuredClone(value);
const iso = (n) => new Date(n).toISOString();
const MAKER_SESSION = "11111111-1111-4111-8111-111111111111";
const CHECKER_SESSION = "22222222-2222-4222-8222-222222222222";
const STALE_SESSION = "33333333-3333-4333-8333-333333333333";

function harness({ failAudit = false } = {}) {
  let auditFailure = failAudit;
  let revokeMakerGrant = false;
  const state = {
    flags: new Map([["connect.feed", { flag_key: "connect.feed", module: "CONNECT", enabled: true,
      config: { rollout_percentage: 10, kill_switch: false, private_note: "preserve" }, updated_at: iso(Date.now() - 60_000) }]]),
    approvals: new Map(), audits: [], nextId: 1,
    sessions: new Map([
      [MAKER_SESSION, { id: MAKER_SESSION, staff_id: 11, auth_method: "staff", is_active: true, mfa_verified_at: new Date(), expires_at: new Date(Date.now() + 3600_000), staff_status: "active" }],
      [CHECKER_SESSION, { id: CHECKER_SESSION, staff_id: 22, auth_method: "staff", is_active: true, mfa_verified_at: new Date(), expires_at: new Date(Date.now() + 3600_000), staff_status: "active" }],
      [STALE_SESSION, { id: STALE_SESSION, staff_id: 33, auth_method: "staff", is_active: true, mfa_verified_at: new Date(), expires_at: new Date(Date.now() + 3600_000), staff_status: "active" }],
    ]),
    grants: new Set(["11:platform.config.write", "11:platform.config.approve", "22:platform.config.approve", "33:platform.config.write"]),
  };
  const pool = {
    state,
    async connect() {
      let tx = null;
      return {
        async query(sql, params = []) {
          const q = String(sql).replace(/\s+/g, " ").trim();
          if (q === "BEGIN") { tx = clone(state); return { rows: [] }; }
          if (q === "ROLLBACK") { tx = null; return { rows: [] }; }
          if (q === "COMMIT") { for (const key of Object.keys(state)) delete state[key]; Object.assign(state, tx); tx = null; return { rows: [] }; }
          const db = tx || state;
          if (q.startsWith("SELECT s.id FROM howdi_admin_sessions")) {
            const session = db.sessions.get(params[0]);
            return { rows: session && session.staff_id === params[1] && session.auth_method === "staff" && session.is_active &&
              session.expires_at > new Date() && session.mfa_verified_at && session.staff_status === "active" ? [{ id: session.id }] : [] };
          }
          if (q.startsWith("SELECT g.id FROM howdi_staff_grants")) {
            const key = `${params[0]}:${params[1]}`;
            if (revokeMakerGrant && params[0] === 11) db.grants.delete(key);
            return { rows: db.grants.has(key) ? [{ id: 1 }] : [] };
          }
          if (q.startsWith("SELECT flag_key,module,enabled,config,updated_at FROM howdi_platform_feature_flags_v165c")) {
            const row = db.flags.get(params[0]); return { rows: row ? [clone(row)] : [] };
          }
          if (q.startsWith("SELECT id,payload,payload_hash,status,expires_at FROM howdi_admin_approvals")) {
            return { rows: [...db.approvals.values()].filter((row) => row.maker_staff_id === params[0] && row.status === "pending" && row.expires_at > new Date()).map(clone) };
          }
          if (q.startsWith("INSERT INTO howdi_admin_approvals")) {
            const id = String(db.nextId++);
            const payload = JSON.parse(params[0]);
            const row = { id, action: "platform.config.write", organization_id: null, payload, payload_hash: params[1],
              maker_staff_id: params[2], maker_session_id: params[3], status: "pending", expires_at: new Date(Date.now() + 86_400_000), created_at: new Date() };
            db.approvals.set(id, row); return { rows: [{ id, status: "pending", expires_at: row.expires_at }] };
          }
          if (q.startsWith("INSERT INTO howdi_staff_audit")) {
            if (auditFailure) throw new Error("audit unavailable");
            db.audits.push({ action: params[3], metadata: JSON.parse(params[5]) }); return { rows: [] };
          }
          if (q.startsWith("SELECT id,action,organization_id,payload,payload_hash,status,maker_staff_id,maker_session_id,expires_at FROM howdi_admin_approvals")) {
            const row = db.approvals.get(String(params[0])); return { rows: row ? [clone(row)] : [] };
          }
          if (q.startsWith("UPDATE howdi_admin_approvals SET status='expired'")) {
            const row = db.approvals.get(String(params[0])); if (row?.status === "pending") { row.status = "expired"; row.decided_at = new Date(); }
            return { rowCount: row ? 1 : 0, rows: [] };
          }
          if (q.startsWith("UPDATE howdi_admin_approvals SET status='rejected'")) {
            const row = db.approvals.get(String(params[0])); if (row?.status === "pending") Object.assign(row, { status: "rejected", checker_staff_id: params[1], checker_session_id: params[2], decided_at: new Date(), decision_note: params[3] });
            return { rowCount: row ? 1 : 0, rows: [] };
          }
          if (q.startsWith("UPDATE howdi_admin_approvals SET status='approved'")) {
            const row = db.approvals.get(String(params[0])); if (row?.status !== "pending") return { rowCount: 0, rows: [] };
            Object.assign(row, { status: "approved", checker_staff_id: params[1], checker_session_id: params[2], decided_at: new Date(), decision_note: params[3] });
            return { rowCount: 1, rows: [] };
          }
          if (q.startsWith("UPDATE howdi_platform_feature_flags_v165c SET enabled=")) {
            const row = db.flags.get(params[0]);
            row.enabled = params[1]; row.config = JSON.parse(params[2]); row.updated_by = params[3]; row.updated_at = new Date();
            return { rows: [clone(row)], rowCount: 1 };
          }
          throw new Error(`Unexpected fake SQL: ${q}`);
        },
        release() {},
      };
    },
    async query(sql) {
      const q = String(sql).replace(/\s+/g, " ").trim();
      if (q.startsWith("SELECT a.id,a.payload,a.payload_hash")) return { rows: [...state.approvals.values()].filter((a) => a.status === "pending").map((a) => ({ ...clone(a), staff_code: `STF-${a.maker_staff_id}` })) };
      throw new Error(`Unexpected pool SQL: ${q}`);
    },
  };
  const authz = { async can(session, action) {
    const key = `${session?.staff_id}:${action}`;
    return { allowed: state.grants.has(key), reason: state.grants.has(key) ? "GLOBAL_GRANT" : "NO_GRANT" };
  } };
  const api = createAdminFeatureFlagApproval({ pool, authz, getBody: async (req) => req.body,
    sendJSON: (res, status, body) => { res.statusCode = status; res.body = body; return res; }, getRequestIp: () => "127.0.0.1" });
  const staff = (id, sessionId) => ({ auth_method: "staff", staff_id: id, id: sessionId, staff_code: `STF-${id}`, mfa_verified_at: new Date() });
  const response = () => ({ setHeader(name, value) { this.headers ||= {}; this.headers[name] = value; } });
  const req = (session, params, body) => ({ adminSession: session, params, body, socket: { remoteAddress: "127.0.0.1" } });
  return { api, state, staff, response, req, setAuditFailure(value) { auditFailure = value; }, setRevokeMakerGrant(value) { revokeMakerGrant = value; } };
}

test("feature-control routes require independent global write and approve grants", () => {
  assert.equal(CATALOG["platform.config.write"].checker, "platform.config.approve");
  assert.equal(CATALOG["platform.config.approve"].global_only, true);
  assert.deepEqual(classify("POST", "/api/admin/v165c/feature-flags/connect.feed/change-requests"), {
    kind: "action", action: "platform.config.write", staffOnly: true, platformOnly: true,
    family: String(/^\/api\/admin\/v165c\/feature-flags\/[^/]+\/change-requests$/),
  });
  assert.equal(classify("GET", LIST_PATH).action, "platform.config.approve");
  assert.equal(classify("POST", "/api/admin/v165c/feature-flags/change-requests/12/decision").action, "platform.config.approve");
  assert.equal(classify("PUT", "/api/admin/v165c/feature-flags/connect.feed").action, "platform.config.write");
  const registrations = [];
  harness().api.register({ get: (route) => registrations.push(["GET", route]), post: (route) => registrations.push(["POST", route]) });
  assert.deepEqual(registrations, [["GET", LIST_PATH], ["POST", REQUEST_PATH], ["POST", DECISION_PATH]]);
  const server = fs.readFileSync(path.join(__dirname, "../server.js"), "utf8");
  assert.match(server, /createAdminFeatureFlagApproval\([\s\S]*?\)\.register\(app\)/);
});

test("generic approval API cannot create or decide platform flag workflows", async () => {
  const { createAdminAuthz } = require("../admin-authz.cjs");
  const authz = createAdminAuthz({ pool: { async query(sql) {
    if (String(sql).startsWith("SELECT * FROM howdi_admin_approvals")) return { rows: [{ id: 7, action: "platform.config.write", organization_id: null }] };
    throw new Error("Generic platform-flag approval must not reach mutation SQL.");
  } } });
  const session = { auth_method: "staff", staff_id: 22, id: CHECKER_SESSION };
  assert.deepEqual(await authz.propose(session, "platform.config.write", null, { arbitrary: true }), { error: "DOMAIN_APPROVAL_REQUIRED", status: 409 });
  assert.deepEqual(await authz.decide(session, 7, "approve", "generic"), { error: "DOMAIN_APPROVAL_REQUIRED", status: 409 });
});

test("patch and public state validators allow only bounded fields and hide raw config", () => {
  assert.deepEqual(normalizePatch({ enabled: false, rollout_percentage: 40, kill_switch: true }), { enabled: false, rollout_percentage: 40, kill_switch: true });
  assert.throws(() => normalizePatch({ config: { secret: "x" } }), /Only enabled/);
  assert.throws(() => normalizePatch({ rollout_percentage: 101 }), /integer/);
  assert.throws(() => normalizePatch({ enabled: "false" }), /boolean/);
  const state = safeFlagState({ flag_key: "connect.feed", module: "CONNECT", enabled: true, config: { rollout_percentage: 15, kill_switch: false, secret: "hidden" } });
  assert.deepEqual(state, { flag_key: "connect.feed", module: "CONNECT", enabled: true, rollout_percentage: 15, kill_switch: false, updated_at: null });
  assert.ok(!JSON.stringify(state).includes("hidden"));
});

test("unauthenticated, shared, non-MFA, or ungranted makers are denied before storage", async () => {
  const h = harness();
  for (const session of [null, { auth_method: "shared", staff_id: 11, id: MAKER_SESSION, mfa_verified_at: new Date() },
    { auth_method: "staff", staff_id: 11, id: MAKER_SESSION }]) {
    const res = h.response(); await h.api.requestChange(h.req(session, { flagKey: "connect.feed" }, { patch: { enabled: false } }), res);
    assert.equal(res.statusCode, 403); assert.equal(h.state.approvals.size, 0);
  }
  const res = h.response(); await h.api.requestChange(h.req(h.staff(22, CHECKER_SESSION), { flagKey: "connect.feed" }, { patch: { enabled: false } }), res);
  assert.equal(res.statusCode, 403); assert.equal(h.state.approvals.size, 0);
});

test("money flags and modules outside the approved safe registry cannot enter the queue", async () => {
  const h = harness(); h.state.flags.set("checkout.live", { flag_key: "checkout.live", module: "SHOP", enabled: true, config: {}, updated_at: new Date() });
  h.state.flags.set("ai.inference", { flag_key: "ai.inference", module: "SPARK", enabled: false, config: {}, updated_at: new Date() });
  h.state.flags.set("shop.catalog", { flag_key: "shop.catalog", module: "SHOP", enabled: true, config: {}, updated_at: new Date() });
  for (const flagKey of ["checkout.live", "ai.inference", "shop.catalog"]) {
    const res = h.response(); await h.api.requestChange(h.req(h.staff(11, MAKER_SESSION), { flagKey }, { patch: { enabled: true } }), res);
    assert.equal(res.statusCode, 400); assert.equal(res.body.code, "FLAG_NOT_ELIGIBLE");
  }
  assert.equal(h.state.approvals.size, 0);
});

test("proposal is atomically recorded with audit, then independently approved and applied", async () => {
  const h = harness(); const maker = h.staff(11, MAKER_SESSION);
  const requestRes = h.response(); await h.api.requestChange(h.req(maker, { flagKey: "connect.feed" }, { patch: { enabled: false, rollout_percentage: 30 } }), requestRes);
  assert.equal(requestRes.statusCode, 201); const id = requestRes.body.approval.id;
  assert.equal(h.state.flags.get("connect.feed").enabled, true, "maker cannot apply own request");
  assert.equal(h.state.audits[0].action, "PLATFORM_FLAG_CHANGE_REQUESTED");
  const listRes = h.response(); await h.api.listPending(h.req(h.staff(22, CHECKER_SESSION), {}, {}), listRes);
  assert.equal(listRes.statusCode, 200); assert.equal(listRes.body.approvals[0].integrity, "valid");
  assert.equal(listRes.body.approvals[0].requester, "STF-11");
  assert.ok(!JSON.stringify(listRes.body).includes("private_note"));
  const decideRes = h.response(); await h.api.decideChange(h.req(h.staff(22, CHECKER_SESSION), { approvalId: id }, { decision: "approve", note: "Reviewed safe rollout" }), decideRes);
  assert.equal(decideRes.statusCode, 200); assert.equal(h.state.approvals.get(id).status, "approved");
  const flag = h.state.flags.get("connect.feed");
  assert.equal(flag.enabled, false); assert.equal(flag.config.rollout_percentage, 30); assert.equal(flag.config.kill_switch, false);
  assert.equal(flag.config.private_note, "preserve", "unknown configuration remains untouched");
  assert.equal(flag.updated_by, CHECKER_SESSION);
  assert.deepEqual(h.state.audits.map((a) => a.action), ["PLATFORM_FLAG_CHANGE_REQUESTED", "PLATFORM_FLAG_CHANGE_APPLIED"]);
});

test("same-maker duplicate requests are idempotent and conflicting requests are refused", async () => {
  const h = harness(); const maker = h.staff(11, MAKER_SESSION);
  const first = h.response(); await h.api.requestChange(h.req(maker, { flagKey: "connect.feed" }, { patch: { enabled: false } }), first);
  const replay = h.response(); await h.api.requestChange(h.req(maker, { flagKey: "connect.feed" }, { patch: { enabled: false } }), replay);
  assert.equal(first.statusCode, 201); assert.equal(replay.statusCode, 200); assert.equal(replay.body.replayed, true);
  assert.equal(replay.body.approval.id, first.body.approval.id); assert.equal(h.state.approvals.size, 1);
  const conflict = h.response(); await h.api.requestChange(h.req(maker, { flagKey: "connect.feed" }, { patch: { enabled: true } }), conflict);
  assert.equal(conflict.statusCode, 409); assert.equal(conflict.body.code, "CHANGE_ALREADY_PENDING");
});

test("self-approval, forged MFA, and revoked maker grant are denied", async () => {
  const h = harness(); const res = h.response();
  await h.api.requestChange(h.req(h.staff(11, MAKER_SESSION), { flagKey: "connect.feed" }, { patch: { enabled: false } }), res);
  const id = res.body.approval.id;
  const self = h.response(); await h.api.decideChange(h.req(h.staff(11, MAKER_SESSION), { approvalId: id }, { decision: "approve", note: "Self approval" }), self);
  assert.equal(self.statusCode, 403); assert.equal(self.body.code, "SELF_APPROVAL_FORBIDDEN");
  const h2 = harness(); const reqRes = h2.response(); await h2.api.requestChange(h2.req(h2.staff(11, MAKER_SESSION), { flagKey: "connect.feed" }, { patch: { enabled: false } }), reqRes);
  const approvalId = reqRes.body.approval.id;
  const noMfa = h2.response(); await h2.api.decideChange(h2.req({ ...h2.staff(22, CHECKER_SESSION), mfa_verified_at: null }, { approvalId }, { decision: "approve", note: "Not MFA" }), noMfa);
  assert.equal(noMfa.statusCode, 403); assert.equal(h2.state.flags.get("connect.feed").enabled, true);
  const h3 = harness(); const req3 = h3.response();
  await h3.api.requestChange(h3.req(h3.staff(11, MAKER_SESSION), { flagKey: "connect.feed" }, { patch: { enabled: false } }), req3);
  h3.setRevokeMakerGrant(true);
  const revoked = h3.response(); await h3.api.decideChange(h3.req(h3.staff(22, CHECKER_SESSION), { approvalId: req3.body.approval.id }, { decision: "approve", note: "Check grant" }), revoked);
  assert.equal(revoked.statusCode, 403); assert.equal(revoked.body.code, "PLATFORM_GRANT_REVOKED");
  assert.equal(h3.state.flags.get("connect.feed").enabled, true);
  const h4 = harness(); const req4 = h4.response();
  await h4.api.requestChange(h4.req(h4.staff(11, MAKER_SESSION), { flagKey: "connect.feed" }, { patch: { enabled: false } }), req4);
  h4.state.sessions.get(CHECKER_SESSION).is_active = false;
  const inactiveChecker = h4.response(); await h4.api.decideChange(h4.req(h4.staff(22, CHECKER_SESSION), { approvalId: req4.body.approval.id }, { decision: "approve", note: "Inactive checker" }), inactiveChecker);
  assert.equal(inactiveChecker.statusCode, 403); assert.equal(inactiveChecker.body.code, "STAFF_SESSION_REVOKED");
  assert.equal(h4.state.flags.get("connect.feed").enabled, true);
});

test("payload tampering and stale target changes fail closed", async () => {
  const h = harness(); const created = h.response(); await h.api.requestChange(h.req(h.staff(11, MAKER_SESSION), { flagKey: "connect.feed" }, { patch: { enabled: false } }), created);
  const id = created.body.approval.id; h.state.approvals.get(id).payload.patch.enabled = true;
  const tampered = h.response(); await h.api.decideChange(h.req(h.staff(22, CHECKER_SESSION), { approvalId: id }, { decision: "approve", note: "Verify hash" }), tampered);
  assert.equal(tampered.statusCode, 409); assert.equal(tampered.body.code, "APPROVAL_INTEGRITY_FAILURE");
  assert.equal(h.state.flags.get("connect.feed").enabled, true);
  const h2 = harness(); const proposal = h2.response(); await h2.api.requestChange(h2.req(h2.staff(11, MAKER_SESSION), { flagKey: "connect.feed" }, { patch: { enabled: false } }), proposal);
  const id2 = proposal.body.approval.id; h2.state.flags.get("connect.feed").updated_at = new Date();
  const stale = h2.response(); await h2.api.decideChange(h2.req(h2.staff(22, CHECKER_SESSION), { approvalId: id2 }, { decision: "approve", note: "Check stale" }), stale);
  assert.equal(stale.statusCode, 409); assert.equal(stale.body.code, "STALE_FLAG_TARGET");
  assert.equal(h2.state.flags.get("connect.feed").enabled, true); assert.equal(h2.state.approvals.get(id2).status, "rejected");
});

test("expiry and rejection are audited without changing the flag", async () => {
  const h = harness(); const created = h.response(); await h.api.requestChange(h.req(h.staff(11, MAKER_SESSION), { flagKey: "connect.feed" }, { patch: { enabled: false } }), created);
  const id = created.body.approval.id; h.state.approvals.get(id).expires_at = new Date(Date.now() - 1000);
  const expired = h.response(); await h.api.decideChange(h.req(h.staff(22, CHECKER_SESSION), { approvalId: id }, { decision: "approve", note: "Expired" }), expired);
  assert.equal(expired.statusCode, 409); assert.equal(h.state.approvals.get(id).status, "expired");
  assert.equal(h.state.flags.get("connect.feed").enabled, true); assert.equal(h.state.audits.at(-1).action, "PLATFORM_FLAG_CHANGE_EXPIRED");
  const h2 = harness(); const created2 = h2.response(); await h2.api.requestChange(h2.req(h2.staff(11, MAKER_SESSION), { flagKey: "connect.feed" }, { patch: { enabled: false } }), created2);
  const rejected = h2.response(); await h2.api.decideChange(h2.req(h2.staff(22, CHECKER_SESSION), { approvalId: created2.body.approval.id }, { decision: "reject", note: "Hold pending review" }), rejected);
  assert.equal(rejected.statusCode, 200); assert.equal(rejected.body.approval.status, "rejected");
  assert.equal(h2.state.flags.get("connect.feed").enabled, true); assert.equal(h2.state.audits.at(-1).action, "PLATFORM_FLAG_CHANGE_REJECTED");
});

test("audit failure rolls back both proposal and approved mutation", async () => {
  const h = harness({ failAudit: true }); const create = h.response();
  await h.api.requestChange(h.req(h.staff(11, MAKER_SESSION), { flagKey: "connect.feed" }, { patch: { enabled: false } }), create);
  assert.equal(create.statusCode, 503); assert.equal(h.state.approvals.size, 0); assert.equal(h.state.flags.get("connect.feed").enabled, true);
  const h2 = harness(); const request = h2.response(); await h2.api.requestChange(h2.req(h2.staff(11, MAKER_SESSION), { flagKey: "connect.feed" }, { patch: { enabled: false } }), request);
  h2.setAuditFailure(true);
  const decide = h2.response(); await h2.api.decideChange(h2.req(h2.staff(22, CHECKER_SESSION), { approvalId: request.body.approval.id }, { decision: "approve", note: "Must audit change" }), decide);
  assert.equal(decide.statusCode, 503); assert.equal(decide.body.code, "CHANGE_DECISION_UNAVAILABLE");
  assert.equal(h2.state.approvals.get(request.body.approval.id).status, "pending");
  assert.equal(h2.state.flags.get("connect.feed").enabled, true);
  assert.equal(h2.state.audits.length, 1, "request audit remains; failed decision audit and mutation roll back together");
});

test("approval queue hides tampered payload fields and self-approval is always blocked", async () => {
  const h = harness(); const created = h.response(); await h.api.requestChange(h.req(h.staff(11, MAKER_SESSION), { flagKey: "connect.feed" }, { patch: { enabled: false } }), created);
  const id = created.body.approval.id; h.state.approvals.get(id).payload.patch.enabled = true;
  const list = h.response(); await h.api.listPending(h.req(h.staff(22, CHECKER_SESSION), {}, {}), list);
  assert.equal(list.statusCode, 200); assert.equal(list.body.approvals[0].integrity, "invalid");
  assert.equal(JSON.stringify(list.body).includes("patch"), false);
  const duplicate = h.response(); await h.api.decideChange(h.req(h.staff(22, CHECKER_SESSION), { approvalId: id }, { decision: "approve", note: "Replay attempt" }), duplicate);
  assert.equal(duplicate.statusCode, 409); assert.equal(h.state.flags.get("connect.feed").enabled, true);
});
