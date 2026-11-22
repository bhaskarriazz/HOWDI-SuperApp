"use strict";

const clean = (value, limit) => String(value == null ? "" : value)
  .replace(/[\u0000-\u001f\u007f]/g, " ")
  .replace(/\s+/g, " ")
  .trim()
  .slice(0, limit);

async function listSupportQueue(pool) {
  const rows = (await pool.query(`
    SELECT module,subject,priority,status,sla_due_at,created_at,updated_at
    FROM howdi_admin_support_queue_v165c
    ORDER BY created_at DESC,id DESC
    LIMIT 100
  `)).rows;
  return rows.map((row) => ({
    module: clean(row.module, 30).toUpperCase() || "PLATFORM",
    subject: clean(row.subject, 180) || "Support request",
    priority: clean(row.priority, 16).toUpperCase() || "NORMAL",
    status: clean(row.status, 24).toUpperCase() || "OPEN",
    sla_due_at: row.sla_due_at || null,
    created_at: row.created_at || null,
    updated_at: row.updated_at || null,
  }));
}

module.exports = { listSupportQueue };
