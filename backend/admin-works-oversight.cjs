"use strict";

const WORK_STATES = new Set(["open", "offered", "assigned", "in_progress", "completed", "cancelled"]);
const CASE_STATES = new Set(["open", "in_review", "approved", "rejected", "resolved", "closed"]);
const count = (value) => Number.isSafeInteger(Number(value)) && Number(value) >= 0 ? Number(value) : 0;
const groupedCounts = (rows, allowed) => Object.fromEntries(rows
  .map((row) => [String(row.status || "").toLowerCase(), count(row.total)])
  .filter(([status]) => allowed.has(status)));

async function assertDisposablePreviewDatabase(pool) {
  const database = String((await pool.query("SELECT current_database() AS name")).rows[0]?.name || "");
  if (!database.endsWith("_preview") || database === "howdi_b0_preview") {
    const error = new Error("Work oversight is restricted to a disposable preview database.");
    error.code = "PREVIEW_DATABASE_REQUIRED";
    throw error;
  }
  return database;
}

async function readWorkOversight(pool) {
  await assertDisposablePreviewDatabase(pool);
  const [orders, cases] = await Promise.all([
    pool.query("SELECT LOWER(status) AS status,COUNT(*)::int AS total FROM works_work_orders GROUP BY LOWER(status)"),
    pool.query("SELECT LOWER(status) AS status,COUNT(*)::int AS total FROM works_cases GROUP BY LOWER(status)"),
  ]);
  return {
    preview_only: true,
    production_gate: "CLOSED",
    money_disabled: true,
    work_orders: groupedCounts(orders.rows, WORK_STATES),
    cases: groupedCounts(cases.rows, CASE_STATES),
  };
}

module.exports = { assertDisposablePreviewDatabase, readWorkOversight };
