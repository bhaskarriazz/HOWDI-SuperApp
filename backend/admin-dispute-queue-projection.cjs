'use strict';

const text = (value, max = 240) => String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);

function evidenceLabel(item) {
  if (typeof item === 'string') {
    const value = text(item, 180);
    if (!value || /^(?:https?:|data:|blob:|file:|javascript:)/i.test(value)) return 'Attachment';
    if (/[?&](?:token|key|sig|signature|auth)=/i.test(value)) return 'Attachment';
    return value.split(/[\\/]/).pop().slice(0, 100) || 'Attachment';
  }
  if (!item || typeof item !== 'object' || Array.isArray(item)) return 'Attachment';
  const name = text(item.name, 180);
  const type = text(item.type, 50);
  const safeName = /^(?:https?:|data:|blob:|file:|javascript:)/i.test(name) || /[?&](?:token|key|sig|signature|auth)=/i.test(name)
    ? 'Attachment' : (name.split(/[\\/]/).pop().slice(0, 100) || 'Attachment');
  return { name: safeName, type: type || 'file' };
}

function projectAdminDisputeQueues(disputes = [], risk = []) {
  return {
    disputes: (Array.isArray(disputes) ? disputes : []).map((row) => ({
      id: String(row.id || ''),
      order_id: String(row.order_id || ''),
      dispute_type: text(row.dispute_type, 50),
      description: text(row.description, 5000),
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

module.exports = { evidenceLabel, projectAdminDisputeQueues };
