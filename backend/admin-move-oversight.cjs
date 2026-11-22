"use strict";

const ALLOWED_CLASSES = new Set(["AUTO", "CAB", "BIKE", "WOMEN SPECIAL"]);
const count = (value) => Number.isSafeInteger(Number(value)) && Number(value) >= 0 ? Number(value) : 0;

async function assertDisposablePreviewDatabase(pool) {
  const database = String((await pool.query("SELECT current_database() AS name")).rows[0]?.name || "");
  if (!database.endsWith("_preview") || database === "howdi_b0_preview") {
    const error = new Error("Move oversight is restricted to a disposable preview database.");
    error.code = "PREVIEW_DATABASE_REQUIRED";
    throw error;
  }
  return database;
}

async function readMoveOversight(pool) {
  await assertDisposablePreviewDatabase(pool);

  const [rides, applications, cases, zones] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE state='requested')::int AS requested,
      COUNT(*) FILTER (WHERE state='accepted')::int AS accepted,
      COUNT(*) FILTER (WHERE state='in_trip')::int AS in_trip,
      COUNT(*) FILTER (WHERE state='completed')::int AS completed,
      COUNT(*) FILTER (WHERE state='cancelled')::int AS cancelled,
      COUNT(*) FILTER (WHERE state='expired')::int AS expired
      FROM howdi_rides`),
    pool.query("SELECT state,COUNT(*)::int AS total FROM howdi_ride_applications GROUP BY state"),
    pool.query("SELECT COUNT(*) FILTER (WHERE state='open')::int AS open,COUNT(*) FILTER (WHERE state<>'open')::int AS closed FROM howdi_ride_cases"),
    pool.query("SELECT vehicle_class,paused,COUNT(*)::int AS total FROM howdi_ride_zones GROUP BY vehicle_class,paused"),
  ]);

  const appStates = Object.fromEntries(applications.rows.map((row) => [String(row.state || "unknown").toLowerCase(), count(row.total)]));
  const zoneClasses = zones.rows
    .filter((row) => ALLOWED_CLASSES.has(String(row.vehicle_class || "").toUpperCase()))
    .map((row) => ({ vehicle_class: String(row.vehicle_class).toUpperCase(), paused: row.paused === true, total: count(row.total) }));

  return {
    preview_only: true,
    production_gate: "CLOSED",
    financial_operations: false,
    rides: Object.fromEntries(Object.entries(rides.rows[0] || {}).map(([key, value]) => [key, count(value)])),
    applications: appStates,
    cases: { open: count(cases.rows[0]?.open), closed: count(cases.rows[0]?.closed) },
    zone_classes: zoneClasses,
  };
}

module.exports = { assertDisposablePreviewDatabase, readMoveOversight };
