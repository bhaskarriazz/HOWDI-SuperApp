"use strict";

const PATH = "/api/admin/hpay/oversight/export.csv";
const SECTION_KEYS = Object.freeze({
  refunds: ["records", "amount"], payoutBatches: ["batches", "payout"], tips: ["records", "amount"],
  ledger: ["records", "amount"], paymentIntents: ["records", "amount"], walletRefunds: ["records", null],
  transfers: ["records", "amount"], transactions: ["records", "amount"],
});

function numberCell(value) {
  const n = Number(value);
  return Number.isFinite(n) ? String(Math.round(n * 100) / 100) : "0";
}

function safeLabel(value, fallback = "OTHER", max = 60) {
  const text = String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().toUpperCase().slice(0, max);
  if (!text || /[@/\\]|\d{6,}|[A-F0-9]{24,}/.test(text) || !/^[A-Z][A-Z0-9 _.-]*$/.test(text)) return fallback;
  return text;
}

function csvCell(value) {
  let text = String(value ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ");
  if (/^\s*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function buildAggregateCsv(overview = {}) {
  const lines = [["section", "category", "status", "currency", "count", "amount"].map(csvCell).join(",")];
  const add = (section, category, status, currency, count, amount) => {
    lines.push([section, safeLabel(category), safeLabel(status, "ALL"), /^[A-Z]{3}$/.test(String(currency || "").toUpperCase()) ? String(currency).toUpperCase() : "", count == null ? "" : numberCell(count), amount == null ? "" : numberCell(amount)].map(csvCell).join(","));
  };

  for (const [section, keys] of Object.entries(SECTION_KEYS)) {
    const group = overview.operationalRecords?.[section];
    if (group?.available !== true || !Array.isArray(group.byStatus)) continue;
    for (const row of group.byStatus.slice(0, 80)) {
      const category = row.eventType || row.direction || row.module || row.source || section;
      const status = row.status || "ALL";
      const currency = row.currency || "";
      const count = row[keys[0]];
      const amount = keys[1] ? row[keys[1]] : null;
      add(section.toUpperCase(), category, status, currency, count, amount);
    }
  }

  if (overview.close && typeof overview.close === "object") {
    add("FINANCE_CLOSE", "LATEST_CLOSED_PERIOD", overview.close.status || "UNKNOWN", "", 1, overview.close.total);
  }
  for (const row of (Array.isArray(overview.programTotals) ? overview.programTotals : []).slice(0, 3)) {
    add("PROGRAM_TOTAL", row.program, "LATEST_CLOSED_PERIOD", "", null, row.net);
  }
  return `${lines.join("\r\n")}\r\n`;
}

function createHpayReadOnlyExport({ pool, authz, audit, sendJSON, getOverview, env = process.env }) {
  if (!pool || !authz || typeof audit !== "function" || typeof sendJSON !== "function" || typeof getOverview !== "function") {
    throw new TypeError("Finance export requires pool, authz, audit, sendJSON and getOverview.");
  }

  async function handle(req, res) {
    if (String(new URL(req.url || PATH, "http://localhost").pathname).replace(/\/+$/, "") !== PATH) return false;
    res.setHeader?.("Cache-Control", "no-store");
    if (req.method !== "GET") {
      sendJSON(res, 405, { status: "error", code: "METHOD_NOT_ALLOWED", message: "Use GET to export aggregate finance records." });
      return true;
    }
    if (env.MONEY_DISABLED !== "true") {
      sendJSON(res, 503, { status: "error", code: "FINANCE_EXPORT_DISABLED", message: "Finance exports require MONEY_DISABLED=true." });
      return true;
    }
    const session = req.adminSession;
    if (!session || session.auth_method !== "staff" || !Number.isSafeInteger(Number(session.staff_id)) || Number(session.staff_id) < 1 || !session.mfa_verified_at) {
      sendJSON(res, 403, { status: "error", code: "STAFF_IDENTITY_REQUIRED", message: "An active MFA-verified staff session is required." });
      return true;
    }
    try {
      const decision = await authz.can(session, "finance.read", { organizationId: null });
      if (!decision?.allowed) {
        const unavailable = decision?.reason === "ORG_VALIDATION_UNAVAILABLE";
        sendJSON(res, unavailable ? 503 : 403, { status: "error", code: unavailable ? "AUTHORIZATION_UNAVAILABLE" : "FORBIDDEN", message: "The platform finance read permission was not verified." });
        return true;
      }
      await audit(req, session, "ADMIN_FINANCE_AGGREGATE_EXPORT_ATTEMPT", { scope: "aggregate-only", money_movement: false }, { required: true });
      const overview = await getOverview(pool);
      const csv = buildAggregateCsv(overview);
      const lineCount = csv.split("\r\n").filter(Boolean).length - 1;
      await audit(req, session, "ADMIN_FINANCE_AGGREGATE_EXPORT_COMPLETE", { scope: "aggregate-only", rows: lineCount, money_movement: false }, { required: true });
      res.statusCode = 200;
      res.setHeader?.("Content-Type", "text/csv; charset=utf-8");
      res.setHeader?.("Content-Disposition", `attachment; filename="howdi-finance-aggregates-${new Date().toISOString().slice(0, 10)}.csv"`);
      res.setHeader?.("X-Content-Type-Options", "nosniff");
      res.end(csv);
    } catch {
      sendJSON(res, 503, { status: "error", code: "FINANCE_EXPORT_UNAVAILABLE", message: "The audited aggregate export could not be completed." });
    }
    return true;
  }

  function register(app) { app.get(PATH, handle); }
  return { handle, register };
}

module.exports = { PATH, SECTION_KEYS, safeLabel, csvCell, buildAggregateCsv, createHpayReadOnlyExport };
