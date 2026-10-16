'use strict';
// G1/G2 base-vs-head comparator (pure; no I/O). Used by g1g2.test.cjs and tested by g1g2-compare.test.cjs.
//
// A check is identified by its key. Its status at base and at head must be one of STATUSES. Only these
// transitions are accepted; every other one is a problem, so nothing can turn green by disappearing or skipping:
//
//   base  → head   accepted when
//   pass  → pass   always
//   fail  → pass   always (a pre-existing failure was fixed)
//   fail  → fail   BOTH sides carry complete failure evidence (see evidenceProblem) and head has no failure entry the
//                  base does not have, counting duplicates (a genuine unchanged — or partly fixed — baseline failure)
//   skip  → skip   always (the existing runner skips it on both sides)
//   skip  → pass   always
//   (none)→ pass | skip   a check that only exists at head and does not fail
//
// Rejected, among others: pass → fail, pass → skip, fail → skip, skip → fail, any check present at base and missing
// at head, a check only at head that fails, an unknown status on either side, a key listed twice on either side, and
// fail → fail where either side's failure evidence is missing, empty, malformed or incomplete (fails closed: a parser
// that missed the details of a changed failure cannot make it look unchanged).
const STATUSES = new Set(['pass', 'fail', 'skip']);
const ALLOWED = new Set(['pass>pass', 'fail>pass', 'fail>fail', 'skip>skip', 'skip>pass']);

function index(items, key, side, problems) {
  const m = new Map();
  for (const x of items) {
    const k = key(x);
    if (m.has(k)) { problems.push(`${k}: listed more than once at ${side}`); continue; }
    if (!STATUSES.has(x.status)) problems.push(`${k}: unknown status "${x.status}" at ${side}`);
    m.set(k, x);
  }
  return m;
}

// Evidence is trusted only when the driver could check it against the log's own failure count (legacy-evidence.cjs).
function evidenceProblem(x) {
  const f = x.failures;
  if (!Array.isArray(f) || f.length === 0) return 'no failure details recorded';
  if (f.some((e) => typeof e !== 'string' || e.trim() === '')) return 'empty or non-text failure entry';
  const e = x.evidence;
  if (!e || typeof e !== 'object') return 'no evidence record';
  if (e.complete !== true) return `evidence incomplete: ${e.reason || 'no reason given'}`;
  if (!Number.isInteger(e.expected) || e.expected < 1) return 'evidence has no positive failure count';
  if (e.counted !== e.expected) return `evidence counted ${e.counted} of ${e.expected} failures`;
  if (f.length < e.counted) return `evidence lists ${f.length} failure entries for ${e.counted} counted failures`;
  return null;
}

const tally = (list) => { const m = new Map(); for (const x of list) m.set(x, (m.get(x) || 0) + 1); return m; };

function compare(baseItems, headItems, key) {
  const problems = [];
  const b = index(baseItems, key, 'base', problems);
  const h = index(headItems, key, 'head', problems);
  for (const [k, bx] of b) {
    const hx = h.get(k);
    if (!hx) { problems.push(`${k}: ran at base (${bx.status}) but not at head`); continue; }
    if (!STATUSES.has(bx.status) || !STATUSES.has(hx.status)) continue; // already reported
    if (!ALLOWED.has(`${bx.status}>${hx.status}`)) { problems.push(`${k}: ${bx.status} at base, ${hx.status} at head`); continue; }
    if (bx.status === 'fail' && hx.status === 'fail') {
      const pb = evidenceProblem(bx); const ph = evidenceProblem(hx);
      if (pb) problems.push(`${k}: fails at base and head, but the base failure cannot be verified (${pb})`);
      if (ph) problems.push(`${k}: fails at base and head, but the head failure cannot be verified (${ph})`);
      if (pb || ph) continue;
      const known = tally(bx.failures);
      for (const [f, n] of tally(hx.failures)) {
        const was = known.get(f) || 0;
        if (n > was) problems.push(`${k}: new failure at head: ${f}${was ? ` (${n}× at head, ${was}× at base)` : ''}`);
      }
    }
  }
  for (const [k, hx] of h) if (!b.has(k) && hx.status === 'fail') problems.push(`${k}: fails at head and does not exist at base`);
  return problems;
}

// G1 steps marked "info" are continue-on-error in the B1 workflow and are not compared. A gating step that turns into
// "info" at head is therefore missing at head and rejected by compare().
const g1Gating = (steps) => steps.filter((s) => s.status !== 'info');
const g1Key = (s) => s.id;
const g2Key = (s) => `${s.group}/${s.file}`;

module.exports = { compare, evidenceProblem, g1Gating, g1Key, g2Key, STATUSES, ALLOWED };
