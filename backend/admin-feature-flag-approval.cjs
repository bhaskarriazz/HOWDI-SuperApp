"use strict";

const crypto = require("node:crypto");

const REQUEST_PATH = "/api/admin/v165c/feature-flags/:flagKey/change-requests";
const LIST_PATH = "/api/admin/v165c/feature-flags/change-requests";
const DECISION_PATH = "/api/admin/v165c/feature-flags/change-requests/:approvalId/decision";
const MONEY_FLAG_RE = /(?:hpay|payment|checkout|subscription|boost|payout|settlement|wallet|refund|disbursement|billing|invoice|commission|revenue|earning|entitlement|premium|paid|purchase|tip|charge|money|finance|pricing)/i;
const APPROVABLE_MODULES = new Set(["CONNECT", "MY_HOWDI"]);
const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
const fault = (status, code, message) => Object.assign(new Error(message), { httpStatus: status, code });

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
  return JSON.stringify(value);
}

function hashApprovalPayload(value) {
  return crypto.createHash("sha256").update(canonical(value)).digest("hex");
}

function configObject(config) {
  if (config && typeof config === "object" && !Array.isArray(config)) return { ...config };
  if (typeof config === "string") {
    try { const value = JSON.parse(config); return value && typeof value === "object" && !Array.isArray(value) ? { ...value } : {}; }
    catch { return {}; }
  }
  return {};
}

function safeFlagState(row = {}) {
  const config = configObject(row.config);
  const rollout = config.rollout_percentage;
  return {
    flag_key: String(row.flag_key || "").slice(0, 100),
    module: String(row.module || "PLATFORM").toUpperCase().slice(0, 30),
    enabled: row.enabled === true,
    rollout_percentage: typeof rollout === "number" && Number.isInteger(rollout) && rollout >= 0 && rollout <= 100 ? rollout : null,
    kill_switch: typeof config.kill_switch === "boolean" ? config.kill_switch : null,
    updated_at: row.updated_at || null,
  };
}

function normalizePatch(raw = {}) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw fault(400, "INVALID_PATCH", "Provide a feature flag patch object.");
  const allowed = new Set(["enabled", "rollout_percentage", "kill_switch"]);
  if (Object.keys(raw).some((key) => !allowed.has(key))) throw fault(400, "INVALID_PATCH", "Only enabled, rollout_percentage and kill_switch may be changed.");
  const patch = {};
  if (own(raw, "enabled")) {
    if (typeof raw.enabled !== "boolean") throw fault(400, "INVALID_PATCH", "enabled must be a boolean.");
    patch.enabled = raw.enabled;
  }
  if (own(raw, "rollout_percentage")) {
    if (raw.rollout_percentage !== null && (typeof raw.rollout_percentage !== "number" || !Number.isInteger(raw.rollout_percentage) || raw.rollout_percentage < 0 || raw.rollout_percentage > 100)) {
      throw fault(400, "INVALID_PATCH", "rollout_percentage must be an integer from 0 to 100, or null to clear it.");
    }
    patch.rollout_percentage = raw.rollout_percentage;
  }
  if (own(raw, "kill_switch")) {
    if (raw.kill_switch !== null && typeof raw.kill_switch !== "boolean") throw fault(400, "INVALID_PATCH", "kill_switch must be a boolean, or null to clear it.");
    patch.kill_switch = raw.kill_switch;
  }
  if (!Object.keys(patch).length) throw fault(400, "INVALID_PATCH", "Provide at least one supported field.");
  return patch;
}

function applyPatch(config, patch) {
  const next = configObject(config);
  for (const key of ["rollout_percentage", "kill_switch"]) {
    if (!own(patch, key)) continue;
    if (patch[key] === null) delete next[key];
    else next[key] = patch[key];
  }
  return next;
}

async function lockAuthorizedSessionAndGrant(client, sessionId, staffId, action) {
  const session = (await client.query(`SELECT s.id FROM howdi_admin_sessions s
    JOIN howdi_staff st ON st.id=s.staff_id
    WHERE s.id=$1::uuid AND s.staff_id=$2 AND s.auth_method='staff' AND s.is_active=TRUE
      AND s.expires_at>NOW() AND s.mfa_verified_at IS NOT NULL AND st.status='active'
    FOR SHARE OF s,st`, [sessionId, staffId])).rows[0];
  if (!session) throw fault(403, "STAFF_SESSION_REVOKED", "The MFA-verified staff session is no longer active.");
  const grant = (await client.query(`SELECT g.id FROM howdi_staff_grants g
    JOIN howdi_staff st ON st.id=g.staff_id
    WHERE g.staff_id=$1 AND g.action=$2 AND g.organization_id IS NULL AND g.revoked_at IS NULL AND st.status='active'
    FOR SHARE OF g,st`, [staffId, action])).rows[0];
  if (!grant) throw fault(403, "PLATFORM_GRANT_REVOKED", "The required global platform-control grant is no longer active.");
}

function eligibleFlag(row) {
  const module = String(row.module || "PLATFORM").toUpperCase();
  return APPROVABLE_MODULES.has(module) && !MONEY_FLAG_RE.test(String(row.flag_key || ""));
}

function createAdminFeatureFlagApproval({ pool, authz, getBody, sendJSON, getRequestIp = (req) => req.socket?.remoteAddress || null }) {
  if (!pool || !authz || typeof getBody !== "function" || typeof sendJSON !== "function") {
    throw new TypeError("Feature flag approval requires pool, authz, getBody and sendJSON.");
  }
  const reply = (res, status, code, message, body = {}) => {
    res.setHeader?.("Cache-Control", "no-store");
    return sendJSON(res, status, { status: status >= 200 && status < 300 ? "success" : "error", ...(code ? { code } : {}), ...(message ? { message } : {}), ...body });
  };

  async function permitted(req, res, action) {
    const session = req.adminSession;
    if (!session || session.auth_method !== "staff" || !Number.isSafeInteger(Number(session.staff_id)) || Number(session.staff_id) < 1 || !session.mfa_verified_at || !session.id) {
      reply(res, 403, "STAFF_IDENTITY_REQUIRED", "An active MFA-verified individual staff session is required.");
      return false;
    }
    try {
      const result = await authz.can(session, action, { organizationId: null });
      if (result?.allowed) return true;
      const unavailable = result?.reason === "ORG_VALIDATION_UNAVAILABLE";
      reply(res, unavailable ? 503 : 403, unavailable ? "AUTHORIZATION_UNAVAILABLE" : "FORBIDDEN", "The required global platform-control permission was not verified.");
    } catch {
      reply(res, 503, "AUTHORIZATION_UNAVAILABLE", "The required global platform-control permission could not be verified.");
    }
    return false;
  }

  async function withTransaction(work) {
    const client = await pool.connect();
    try { await client.query("BEGIN"); const value = await work(client); await client.query("COMMIT"); return value; }
    catch (error) { try { await client.query("ROLLBACK"); } catch { /* Preserve the original failure. */ } throw error; }
    finally { client.release(); }
  }

  async function appendAudit(client, req, session, action, metadata) {
    await client.query(`INSERT INTO howdi_staff_audit(actor_staff_id,actor_label,session_id,action,ip_address,metadata)
      VALUES($1,$2,$3,$4,$5,$6::jsonb)`, [Number(session.staff_id), `staff:${String(session.staff_code || "STF-UNKNOWN").slice(0, 20)}`,
      session.id, action, String(getRequestIp(req) || "").slice(0, 100), JSON.stringify(metadata)]);
  }

  async function requestChange(req, res) {
    if (!(await permitted(req, res, "platform.config.write"))) return;
    const flagKey = String(req.params?.flagKey || "");
    if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/.test(flagKey) || MONEY_FLAG_RE.test(flagKey)) return reply(res, 400, "FLAG_NOT_ELIGIBLE", "This flag key is invalid or belongs to a money-related control.");
    let body;
    try { body = await getBody(req) || {}; } catch { return reply(res, 400, "INVALID_BODY", "The change request body is invalid."); }
    let patch;
    try { patch = normalizePatch(body.patch); } catch (error) { return reply(res, error.httpStatus || 400, error.code || "INVALID_PATCH", error.message); }
    try {
      const approval = await withTransaction(async (client) => {
        await lockAuthorizedSessionAndGrant(client, req.adminSession.id, Number(req.adminSession.staff_id), "platform.config.write");
        const current = (await client.query(`SELECT flag_key,module,enabled,config,updated_at
          FROM howdi_platform_feature_flags_v165c WHERE flag_key=$1 FOR UPDATE`, [flagKey])).rows[0];
        if (!current) throw fault(404, "FLAG_NOT_FOUND", "The feature flag was not found.");
        if (!eligibleFlag(current)) throw fault(400, "FLAG_NOT_ELIGIBLE", "Money-related flags cannot be changed through this workflow.");
        const pending = (await client.query(`SELECT id,payload,payload_hash,status,expires_at FROM howdi_admin_approvals
          WHERE action='platform.config.write' AND organization_id IS NULL AND maker_staff_id=$1 AND status='pending' AND expires_at>NOW()
          ORDER BY id DESC FOR UPDATE`, [Number(req.adminSession.staff_id)])).rows;
        const existing = pending.find((row) => row.payload?.kind === "feature_flag_change" && row.payload?.flag_key === current.flag_key);
        if (existing) {
          const existingPayload = existing.payload;
          if (existing.payload_hash !== hashApprovalPayload(existingPayload) || existingPayload.version !== 1 ||
              existingPayload.module !== String(current.module || "PLATFORM").toUpperCase() ||
              existingPayload.expected_updated_at !== (current.updated_at ? new Date(current.updated_at).toISOString() : null) ||
              existingPayload.before?.enabled !== (current.enabled === true) ||
              existingPayload.before?.rollout_percentage !== safeFlagState(current).rollout_percentage ||
              existingPayload.before?.kill_switch !== safeFlagState(current).kill_switch) {
            throw fault(409, "APPROVAL_INTEGRITY_FAILURE", "An existing request for this flag is invalid or stale and must be reconciled first.");
          }
          let oldPatch;
          try { oldPatch = normalizePatch(existing.payload.patch); } catch { throw fault(409, "APPROVAL_INTEGRITY_FAILURE", "An existing request for this flag is invalid."); }
          if (canonical(oldPatch) !== canonical(patch)) throw fault(409, "CHANGE_ALREADY_PENDING", "A different change request for this flag is already pending.");
          await appendAudit(client, req, req.adminSession, "PLATFORM_FLAG_CHANGE_REPLAYED", { approval_id: String(existing.id), flag_key: current.flag_key });
          return { replayed: true, approval: { id: String(existing.id), status: existing.status, expires_at: existing.expires_at, flag_key: current.flag_key, patch: oldPatch } };
        }
        const payload = {
          version: 1,
          kind: "feature_flag_change",
          flag_key: current.flag_key,
          module: String(current.module || "PLATFORM").toUpperCase(),
          expected_updated_at: current.updated_at ? new Date(current.updated_at).toISOString() : null,
          before: safeFlagState(current),
          patch,
        };
        const result = (await client.query(`INSERT INTO howdi_admin_approvals(action,organization_id,payload,payload_hash,maker_staff_id,maker_session_id,expires_at)
          VALUES('platform.config.write',NULL,$1::jsonb,$2,$3,$4,NOW()+INTERVAL '24 hours')
          RETURNING id,status,expires_at`, [JSON.stringify(payload), hashApprovalPayload(payload), Number(req.adminSession.staff_id), req.adminSession.id])).rows[0];
        await appendAudit(client, req, req.adminSession, "PLATFORM_FLAG_CHANGE_REQUESTED", {
          approval_id: String(result.id), flag_key: current.flag_key, module: payload.module, patch,
        });
        return { replayed: false, approval: { id: String(result.id), status: result.status, expires_at: result.expires_at, flag_key: current.flag_key, patch } };
      });
      return reply(res, approval.replayed ? 200 : 201, null, null, { approval: approval.approval, replayed: approval.replayed });
    } catch (error) {
      if (error.httpStatus) return reply(res, error.httpStatus, error.code, error.message);
      return reply(res, 503, "CHANGE_REQUEST_UNAVAILABLE", "The audited feature-flag change request could not be saved.");
    }
  }

  async function listPending(req, res) {
    if (!(await permitted(req, res, "platform.config.approve"))) return;
    try {
      const rows = (await pool.query(`SELECT a.id,a.payload,a.payload_hash,a.status,a.maker_staff_id,a.expires_at,a.created_at,s.staff_code
        FROM howdi_admin_approvals a JOIN howdi_staff s ON s.id=a.maker_staff_id
        WHERE a.action='platform.config.write' AND a.organization_id IS NULL AND a.status='pending'
        ORDER BY a.created_at ASC,a.id ASC LIMIT 100`)).rows;
      const approvals = rows.map((row) => {
        const payload = row.payload && typeof row.payload === "object" ? row.payload : null;
        const valid = Boolean(payload && payload.version === 1 && payload.kind === "feature_flag_change" &&
          row.payload_hash === hashApprovalPayload(payload) && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/.test(String(payload.flag_key || "")) &&
          eligibleFlag({ flag_key: payload.flag_key, module: payload.module }));
        if (!valid) return { id: String(row.id), status: row.status, integrity: "invalid", expires_at: row.expires_at, created_at: row.created_at };
        let patch;
        try { patch = normalizePatch(payload.patch); } catch { return { id: String(row.id), status: row.status, integrity: "invalid", expires_at: row.expires_at, created_at: row.created_at }; }
        return { id: String(row.id), status: row.status, integrity: "valid", flag_key: payload.flag_key,
          module: payload.module, patch, requester: String(row.staff_code || "Staff").slice(0, 40),
          expires_at: row.expires_at, created_at: row.created_at };
      });
      return reply(res, 200, null, null, { approvals });
    } catch {
      return reply(res, 503, "APPROVAL_QUEUE_UNAVAILABLE", "Pending feature-flag approvals are unavailable.");
    }
  }

  async function decideChange(req, res) {
    if (!(await permitted(req, res, "platform.config.approve"))) return;
    const id = String(req.params?.approvalId || "");
    if (!/^\d{1,18}$/.test(id)) return reply(res, 400, "INVALID_APPROVAL", "The approval reference is invalid.");
    let body;
    try { body = await getBody(req) || {}; } catch { return reply(res, 400, "INVALID_BODY", "The decision body is invalid."); }
    const decision = String(body.decision || "").toLowerCase();
    const note = typeof body.note === "string" ? body.note.trim() : "";
    if (!(["approve", "reject"].includes(decision)) || note.length < 3 || note.length > 300) return reply(res, 400, "INVALID_DECISION", "Choose approve or reject and include a 3–300 character decision note.");
    try {
      const outcome = await withTransaction(async (client) => {
        await lockAuthorizedSessionAndGrant(client, req.adminSession.id, Number(req.adminSession.staff_id), "platform.config.approve");
        const approval = (await client.query(`SELECT id,action,organization_id,payload,payload_hash,status,maker_staff_id,maker_session_id,expires_at
          FROM howdi_admin_approvals WHERE id=$1 FOR UPDATE`, [id])).rows[0];
        if (!approval) throw fault(404, "APPROVAL_NOT_FOUND", "The feature-flag approval was not found.");
        if (approval.action !== "platform.config.write" || approval.organization_id != null) throw fault(409, "APPROVAL_SCOPE_MISMATCH", "This approval is not a global feature-flag change.");
        if (approval.status !== "pending") throw fault(409, "APPROVAL_ALREADY_DECIDED", "This approval is no longer pending.");
        if (new Date(approval.expires_at).getTime() <= Date.now()) {
          const expired = await client.query(`UPDATE howdi_admin_approvals SET status='expired',decided_at=NOW() WHERE id=$1 AND status='pending'`, [id]);
          if (expired.rowCount !== 1) throw fault(409, "APPROVAL_ALREADY_DECIDED", "This approval is no longer pending.");
          await appendAudit(client, req, req.adminSession, "PLATFORM_FLAG_CHANGE_EXPIRED", { approval_id: id });
          return { error: { status: 409, code: "APPROVAL_EXPIRED", message: "This approval has expired." } };
        }
        const payload = approval.payload && typeof approval.payload === "object" ? approval.payload : null;
        if (!payload || payload.version !== 1 || payload.kind !== "feature_flag_change" || approval.payload_hash !== hashApprovalPayload(payload)) throw fault(409, "APPROVAL_INTEGRITY_FAILURE", "The approval payload failed integrity verification.");
        let patch;
        try { patch = normalizePatch(payload.patch); } catch { throw fault(409, "APPROVAL_INTEGRITY_FAILURE", "The approved feature-flag patch is invalid."); }
        if (Number(approval.maker_staff_id) === Number(req.adminSession.staff_id) || String(approval.maker_session_id) === String(req.adminSession.id)) throw fault(403, "SELF_APPROVAL_FORBIDDEN", "The requester cannot approve their own change.");
        await lockAuthorizedSessionAndGrant(client, approval.maker_session_id, Number(approval.maker_staff_id), "platform.config.write");
        if (decision === "reject") {
          const rejected = await client.query(`UPDATE howdi_admin_approvals SET status='rejected',checker_staff_id=$2,checker_session_id=$3,decided_at=NOW(),decision_note=$4
            WHERE id=$1 AND status='pending'`, [id, Number(req.adminSession.staff_id), req.adminSession.id, note]);
          if (rejected.rowCount !== 1) throw fault(409, "APPROVAL_ALREADY_DECIDED", "This approval is no longer pending.");
          await appendAudit(client, req, req.adminSession, "PLATFORM_FLAG_CHANGE_REJECTED", { approval_id: id, flag_key: payload.flag_key, note });
          return { approval: { id, status: "rejected", flag_key: payload.flag_key } };
        }
        const current = (await client.query(`SELECT flag_key,module,enabled,config,updated_at FROM howdi_platform_feature_flags_v165c WHERE flag_key=$1 FOR UPDATE`, [payload.flag_key])).rows[0];
        if (!current || !eligibleFlag(current)) throw fault(409, "FLAG_TARGET_UNAVAILABLE", "The approved flag target is no longer eligible.");
        const currentState = safeFlagState(current);
        const currentTime = current.updated_at ? new Date(current.updated_at).toISOString() : null;
        if (currentTime !== payload.expected_updated_at || currentState.enabled !== payload.before?.enabled ||
            currentState.rollout_percentage !== payload.before?.rollout_percentage || currentState.kill_switch !== payload.before?.kill_switch ||
            currentState.module !== payload.module) {
          const stale = await client.query(`UPDATE howdi_admin_approvals SET status='rejected',checker_staff_id=$2,checker_session_id=$3,decided_at=NOW(),decision_note='STALE_TARGET'
            WHERE id=$1 AND status='pending'`, [id, Number(req.adminSession.staff_id), req.adminSession.id]);
          if (stale.rowCount !== 1) throw fault(409, "APPROVAL_ALREADY_DECIDED", "This approval is no longer pending.");
          await appendAudit(client, req, req.adminSession, "PLATFORM_FLAG_CHANGE_STALE", { approval_id: id, flag_key: payload.flag_key });
          return { error: { status: 409, code: "STALE_FLAG_TARGET", message: "The flag changed after the request was created. A new request is required." } };
        }
        const nextConfig = applyPatch(current.config, patch);
        const enabled = own(patch, "enabled") ? patch.enabled : current.enabled === true;
        const updated = (await client.query(`UPDATE howdi_platform_feature_flags_v165c SET enabled=$2,config=$3::jsonb,updated_by=$4::uuid,updated_at=NOW()
          WHERE flag_key=$1 RETURNING flag_key,module,enabled,config,updated_at`, [payload.flag_key, enabled, JSON.stringify(nextConfig), req.adminSession.id])).rows[0];
        const changed = await client.query(`UPDATE howdi_admin_approvals SET status='approved',checker_staff_id=$2,checker_session_id=$3,decided_at=NOW(),decision_note=$4
          WHERE id=$1 AND status='pending'`, [id, Number(req.adminSession.staff_id), req.adminSession.id, note]);
        if (changed.rowCount !== 1) throw fault(409, "APPROVAL_ALREADY_DECIDED", "This approval was already decided.");
        await appendAudit(client, req, req.adminSession, "PLATFORM_FLAG_CHANGE_APPLIED", { approval_id: id, before: currentState, after: safeFlagState(updated), note });
        return { approval: { id, status: "approved", flag_key: payload.flag_key }, flag: safeFlagState(updated) };
      });
      if (outcome.error) return reply(res, outcome.error.status, outcome.error.code, outcome.error.message);
      return reply(res, 200, null, null, outcome);
    } catch (error) {
      if (error.httpStatus) return reply(res, error.httpStatus, error.code, error.message);
      return reply(res, 503, "CHANGE_DECISION_UNAVAILABLE", "The independently reviewed feature-flag decision could not be completed.");
    }
  }

  function register(app) {
    app.get(LIST_PATH, listPending);
    app.post(REQUEST_PATH, requestChange);
    app.post(DECISION_PATH, decideChange);
  }
  return { register, listPending, requestChange, decideChange };
}

module.exports = { REQUEST_PATH, LIST_PATH, DECISION_PATH, normalizePatch, safeFlagState, hashApprovalPayload, createAdminFeatureFlagApproval };
