'use strict';

function safeLabel(value, maxLength = 100) {
  return String(value == null ? '' : value)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function projectAdminAuditRows(rows = []) {
  return (Array.isArray(rows) ? rows : []).slice(0, 100).map((row) => ({
    action: safeLabel(row.action, 100) || 'UNKNOWN',
    entity_type: safeLabel(row.entity_type, 80) || null,
    created_at: row.created_at || null,
  }));
}

module.exports = { projectAdminAuditRows };
