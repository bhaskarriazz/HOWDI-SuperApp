"use strict";

const { runHpayReconciliationSandbox } = require("./hpay-reconciliation-sandbox.cjs");

const ROUTE = "/api/admin/hpay/sandbox/reconciliation";

function createHpaySandboxRoutes({ getBody, sendJSON, audit, env = process.env }) {
  async function handle(req, res, url) {
    const pathname = url?.pathname || String(req.url || "").split("?", 1)[0];
    if (pathname !== ROUTE) return false;
    res.setHeader("Cache-Control", "no-store");
    if (req.method !== "POST") {
      sendJSON(res, 405, { status: "error", code: "METHOD_NOT_ALLOWED", message: "Use POST to run a fixed synthetic scenario." });
      return true;
    }
    if (env.MONEY_DISABLED !== "true") {
      sendJSON(res, 503, { status: "error", code: "FINANCE_SANDBOX_DISABLED", message: "The finance rehearsal requires MONEY_DISABLED=true." });
      return true;
    }
    let body;
    try { body = await getBody(req) || {}; }
    catch {
      sendJSON(res, 400, { status: "error", code: "BAD_BODY", message: "Provide a valid preset scenario request." });
      return true;
    }
    if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some((key) => key !== "scenario_id")) {
      sendJSON(res, 400, { status: "error", code: "INVALID_SANDBOX_INPUT", message: "Only a preset scenario_id is accepted." });
      return true;
    }
    let simulation;
    try { simulation = runHpayReconciliationSandbox(body.scenario_id); }
    catch (error) {
      if (error?.code === "INVALID_SANDBOX_SCENARIO") {
        sendJSON(res, 400, { status: "error", code: error.code, message: error.message });
      } else {
        sendJSON(res, 503, { status: "error", code: "FINANCE_SANDBOX_UNAVAILABLE", message: "Finance rehearsal is temporarily unavailable." });
      }
      return true;
    }
    try {
      await audit(req, req.adminSession || null, "HPAY_SANDBOX_RECONCILIATION_RUN", {
        scenario_id: simulation.scenarioId,
        evidence_type: simulation.evidenceType,
        financial_movement: false,
        provider_calls: 0,
        result: simulation.control.startsWith("PASS") ? "PASS" : "REVIEW",
      }, { required: true });
      sendJSON(res, 200, { status: "success", simulation, controls: {
        moneyDisabled: true, financialRecordsPersisted: false, providerCalled: false, adminAuditRecorded: true,
      } });
    } catch {
      sendJSON(res, 503, { status: "error", code: "FINANCE_SANDBOX_AUDIT_UNAVAILABLE", message: "Finance rehearsal is unavailable because its audit record could not be confirmed." });
    }
    return true;
  }

  return { handle };
}

module.exports = { ROUTE, createHpaySandboxRoutes };
