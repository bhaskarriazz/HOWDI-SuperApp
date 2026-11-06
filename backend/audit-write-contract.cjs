'use strict';

// Best-effort audit/telemetry writes only. Callers must use a transaction-aware
// path when an audit row is mandatory evidence for a protected mutation.
// This helper deliberately logs only a stable label and database error code;
// SQL text, values, tokens and error messages are never emitted.
function safeErrorCode(error) {
  const code = error && typeof error.code === 'string' ? error.code : '';
  const categories = new Map([
    ['23502', 'CONSTRAINT'], ['23503', 'CONSTRAINT'], ['23505', 'CONSTRAINT'],
    ['42501', 'PERMISSION'], ['42P01', 'SCHEMA_MISSING'], ['42703', 'SCHEMA_MISMATCH'],
    ['57014', 'TIMEOUT'], ['08000', 'CONNECTION'], ['08003', 'CONNECTION'], ['08006', 'CONNECTION']
  ]);
  return categories.get(code) || 'DB_ERROR';
}

async function bestEffortAuditWrite({ write, label, logger = console }) {
  if (typeof write !== 'function') throw new TypeError('write must be a function');
  const safeLabel = typeof label === 'string' && /^[a-z0-9._-]{1,64}$/i.test(label) ? label : 'audit';
  try {
    await write();
    return { ok: true };
  } catch (error) {
    const code = safeErrorCode(error);
    try {
      if (logger && typeof logger.error === 'function') {
        logger.error(`[audit-write-best-effort-failed] ${safeLabel}`, code);
      }
    } catch (_) {
      // Diagnostics must never turn optional telemetry failure into a request failure.
    }
    return { ok: false, code };
  }
}

module.exports = { bestEffortAuditWrite, safeErrorCode };
