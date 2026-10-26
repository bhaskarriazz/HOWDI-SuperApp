'use strict';
// G1/G2 verdict: compares the legacy-regression summaries of the PR base and the PR head.
//
//   ORG_REGRESSION_BASE=base.json ORG_REGRESSION_HEAD=head.json [ORG_REGRESSION_BASE_SHA=<sha>] node --test g1g2.test.cjs
//
// * G1/G2 PASS only if every base → head transition is an accepted one (g1g2-compare.cjs): no new failure, every
//   check the base runs is still run at head, and a check that passes or fails at base may not turn into a skip.
// * A failure counts as "unchanged" only if both sides carry complete, count-verified failure evidence.
// * The comparator's and the evidence parser's own tests (g1g2-compare.test.cjs, legacy-evidence.test.cjs) are loaded
//   first, so this job also proves both.
// * Every failure that already exists at the base is reported as its own `todo` test (it really fails; node:test
//   counts it as todo, never as pass), so pre-existing problems stay visible.
// * Checks skipped by the existing runners (e.g. k5b 05 without K5B_BROWSER=1) are reported as skipped tests.
// * Missing summaries fail; they are never skipped.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const { compare, evidenceProblem, g1Gating, g1Key, g2Key } = require('./g1g2-compare.cjs');
require('./g1g2-compare.test.cjs');
require('./legacy-evidence.test.cjs');

const load = (envName) => {
  const p = process.env[envName];
  if (!p) throw new Error(`${envName} is required`);
  return JSON.parse(fs.readFileSync(p, 'utf8'));
};
const base = load('ORG_REGRESSION_BASE');
const head = load('ORG_REGRESSION_HEAD');

test('G0 both summaries are complete and describe the expected commits', () => {
  assert.equal(base.label, 'base'); assert.equal(head.label, 'head');
  assert.equal(base.schema, 2, 'base summary records failure evidence (schema 2)'); assert.equal(head.schema, 2, 'head summary records failure evidence (schema 2)');
  assert.match(base.sha, /^[0-9a-f]{40}$/); assert.match(head.sha, /^[0-9a-f]{40}$/);
  assert.notEqual(base.sha, head.sha);
  if (process.env.ORG_REGRESSION_BASE_SHA) assert.equal(base.sha, process.env.ORG_REGRESSION_BASE_SHA);
  if (process.env.ORG_REGRESSION_HEAD_SHA) assert.equal(head.sha, process.env.ORG_REGRESSION_HEAD_SHA);
  for (const s of [base, head]) { assert.ok(s.g1 && s.g1.steps.length >= 10, `${s.label} G1 complete`); assert.ok(s.g2 && s.g2.suites.length >= 20, `${s.label} G2 complete`); }
});

test('G1 the B1 runtime-gate steps show no new failure at head relative to base', () => {
  assert.deepEqual(compare(g1Gating(base.g1.steps), g1Gating(head.g1.steps), g1Key), []);
});
test('G2 the k5a, k5b and k5e suites show no new failure at head relative to base', () => {
  assert.deepEqual(compare(base.g2.suites, head.g2.suites, g2Key), []);
});

// Pre-existing failures: one todo test each, failing for real, with the evidence in the message. Whether the failure is
// verifiably unchanged is decided by G1/G2 above (evidence must be complete on both sides); the todo only reports it.
const evidenceNote = (b, h) => { const pb = evidenceProblem(b); const ph = evidenceProblem(h); return !pb && !ph ? 'complete at base and head' : `base: ${pb || 'complete'}; head: ${ph || 'complete'}`; };
for (const s of head.g1.steps.filter((x) => x.status === 'fail')) {
  const atBase = base.g1.steps.find((x) => x.id === s.id);
  if (atBase && atBase.status === 'fail') {
    test(`G1 pre-existing failure (also at base ${base.sha.slice(0, 7)}): ${s.id}`, { todo: 'pre-existing; owner action required, outside PR #18' }, () => {
      assert.fail(`${s.id} fails at base and head: ${(s.failures || []).join(' | ') || `exit ${s.exit}`} [evidence: ${evidenceNote(atBase, s)}]`);
    });
  }
}
for (const s of head.g2.suites.filter((x) => x.status === 'fail')) {
  const atBase = base.g2.suites.find((x) => g2Key(x) === g2Key(s));
  if (atBase && atBase.status === 'fail') {
    test(`G2 pre-existing failure (also at base ${base.sha.slice(0, 7)}): ${g2Key(s)}`, { todo: 'pre-existing; owner action required, outside PR #18' }, () => {
      assert.fail(`${g2Key(s)} fails at base and head: ${(s.failures || []).join(' | ') || s.summary} [evidence: ${evidenceNote(atBase, s)}]`);
    });
  }
}
for (const s of head.g2.suites.filter((x) => x.status === 'skip')) {
  test(`G2 skipped by the existing runner: ${g2Key(s)}`, { skip: s.summary || 'runner default skip' }, () => {});
}
for (const s of head.g1.steps.filter((x) => x.status === 'info')) {
  test(`G1 informational step (continue-on-error in B1): ${s.id} exit ${s.exit}`, { skip: 'not gating in the B1 workflow; exit code recorded' }, () => {});
}
