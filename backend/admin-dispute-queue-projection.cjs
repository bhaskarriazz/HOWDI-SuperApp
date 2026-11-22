'use strict';

const text = (value, max = 240) => String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);

function redactDisputeDescription(value) {
  return text(value, 5000)
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[email redacted]')
    .replace(/\b(?:https?:\/\/|www\.)[^\s<>"']+/gi, '[link redacted]')
    .replace(/\b(?:home|delivery|shipping|billing)?\s*address\s*(?:is|:)\s*[^.!?;\n]*(?:[.!?]|$)/gi, '[address redacted].')
    .replace(/\b\d{1,5}\s+(?:[A-Z0-9.'-]+\s+){0,4}(?:street|st|road|rd|avenue|ave|lane|ln|drive|dr|boulevard|blvd|way|nagar|colony|layout)\b[^,;.!?\n]*/gi, '[address redacted]')
    .replace(/(?<!\w)(?:\+?\d[\s().-]*){9,15}(?!\w)/g, '[phone redacted]');
}

function evidenceLabel() {
  // Original filenames are user supplied and may contain names, addresses or contact details.
  return 'Attachment';
}

function projectAdminDisputeQueues(disputes = [], risk = []) {
  return {
    disputes: (Array.isArray(disputes) ? disputes : []).map((row) => ({
      id: String(row.id || ''),
      order_id: String(row.order_id || ''),
      dispute_type: text(row.dispute_type, 50),
      description: redactDisputeDescription(row.description),
      evidence_json: (Array.isArray(row.evidence_json) ? row.evidence_json : []).slice(0, 20).map(evidenceLabel),
      status: text(row.status, 24),
      created_at: row.created_at || null,
      updated_at: row.updated_at || null,
    })),
    risk: (Array.isArray(risk) ? risk : []).map((row) => ({
      risk_type: text(row.risk_type, 50),
      risk_score: Number.isFinite(Number(row.risk_score)) ? Number(row.risk_score) : 0,
      status: text(row.status, 24),
      created_at: row.created_at || null,
    })),
  };
}

module.exports = { evidenceLabel, redactDisputeDescription, projectAdminDisputeQueues };
