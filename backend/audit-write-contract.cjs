'use strict';

// Best-effort audit/telemetry writes only. Callers must use a transaction-aware
// path when an audit row is mandatory evidence for a protected mutation.
// This helper deliberately logs only a stable label and database error code;
// SQL text, values, tokens and error messages are never emitted.
function safeErrorCode(error) {
  const code = error && typeof error.code === 'string' && /^[A-Z0-9_]{1,32}$/.test(error.code)
    ? error.code
    : 'DB_ERROR';
  return code;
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
