'use strict';
// Reschedule policy resolver (provisional sandbox defaults; final values need founder approval before normal-mode activation).
// Rule: missing, empty, non-numeric, non-finite or negative-where-forbidden input -> the default (and a warning is returned);
// a valid number outside the allowed range is clamped to the nearest bound (and a warning is returned).
const DEFAULTS = { maxRequests: 3, cutoffHours: 2, expiryHours: 24 };
const SPEC = [
  ['maxRequests', 'HOWDI_WORKS_RESCHEDULE_MAX_REQUESTS', 1, 10, true],
  ['cutoffHours', 'HOWDI_WORKS_RESCHEDULE_CUTOFF_HOURS', 0, 72, false],
  ['expiryHours', 'HOWDI_WORKS_RESCHEDULE_EXPIRY_HOURS', 1, 168, false],
];
function resolvePolicy(env = process.env) {
  const out = { ...DEFAULTS }; const warnings = [];
  for (const [key, name, lo, hi, integer] of SPEC) {
    const raw = env[name];
    if (raw === undefined) continue;
    const str = String(raw).trim();
    const n = str === '' ? NaN : Number(str);
    if (!Number.isFinite(n)) { warnings.push(`${name}: invalid value, using default ${DEFAULTS[key]}`); continue; }
    let v = integer ? Math.round(n) : n;
    if (v < lo) { warnings.push(`${name}: below ${lo}, using ${lo}`); v = lo; }
    else if (v > hi) { warnings.push(`${name}: above ${hi}, using ${hi}`); v = hi; }
    out[key] = v;
  }
  return { ...out, warnings };
}
module.exports = { resolvePolicy, DEFAULTS };
