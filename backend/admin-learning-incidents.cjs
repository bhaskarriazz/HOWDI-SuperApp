"use strict";

const cleanText = (value, limit) => String(value == null ? "" : value)
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
  .trim()
  .slice(0, limit);

async function listLearningIncidents(pool) {
  const rows = (await pool.query(`
    SELECT incident_code,incident_type,severity,responsible_party,reason,status,resolution,created_at,resolved_at
    FROM learning_incidents
    ORDER BY created_at DESC,incident_code DESC
    LIMIT 100
  `)).rows;
  return rows.map((row) => ({
    case_ref: cleanText(row.incident_code, 40),
    incident_type: cleanText(row.incident_type, 80),
    severity: cleanText(row.severity, 20).toUpperCase(),
    responsible_party: cleanText(row.responsible_party, 30).toUpperCase(),
    reason: cleanText(row.reason, 240) || null,
    status: cleanText(row.status, 30).toUpperCase(),
    resolution: cleanText(row.resolution, 500) || null,
    created_at: row.created_at || null,
    resolved_at: row.resolved_at || null,
  }));
}

module.exports = { listLearningIncidents };
