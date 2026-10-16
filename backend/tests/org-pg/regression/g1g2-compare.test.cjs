'use strict';
// Comparator tests for the G1/G2 verdict (no database, no summaries needed):
//   node --test backend/tests/org-pg/regression/g1g2-compare.test.cjs
// g1g2.test.cjs loads this file too, so the CI "g1g2-verdict" job runs these before it judges the real summaries.
const test = require('node:test');
const assert = require('node:assert/strict');
const { compare, evidenceProblem, g1Gating, g1Key, g2Key } = require('./g1g2-compare.cjs');

// A failing fixture with failure lines gets complete, count-verified evidence (as the driver records it) unless the
// test passes its own `evidence`; a failing fixture without failure lines gets none.
const complete = (n) => ({ complete: true, expected: n, counted: n, reason: 'test fixture' });
const withEv = (x, failures, evidence) => (x.status === 'fail' && (evidence !== undefined || failures.length) ? { ...x, evidence: evidence === undefined ? complete(failures.length) : evidence } : x);
const s2 = (file, status, failures = [], evidence) => withEv({ group: 'k5e', file, status, summary: '', failures }, failures, evidence);
const s1 = (id, status, failures = [], evidence) => withEv({ id, status, failures }, failures, evidence);
const g2 = (base, head) => compare(base, head, g2Key);
const g1 = (base, head) => compare(g1Gating(base), g1Gating(head), g1Key);

// The comparator as it was at 9f4c05f, kept verbatim only to show the false green it allowed.
function compareAt9f4c05f(baseItems, headItems, key) {
  const b = new Map(baseItems.map((x) => [key(x), x]));
  const h = new Map(headItems.map((x) => [key(x), x]));
  const problems = [];
  for (const [k, bx] of b) {
    const hx = h.get(k);
    if (!hx) { problems.push(`${k}: ran at base but not at head`); continue; }
    if (bx.status === 'pass' && hx.status !== 'pass') problems.push(`${k}: passes at base, ${hx.status} at head`);
    if (bx.status === 'skip' && hx.status === 'fail') problems.push(`${k}: skipped at base, fails at head`);
    if (bx.status === 'fail' && hx.status === 'fail') {
      const known = new Set(bx.failures || []);
      for (const f of hx.failures || []) if (!known.has(f)) problems.push(`${k}: new failure at head: ${f}`);
    }
  }
  for (const [k, hx] of h) if (!b.has(k) && hx.status === 'fail') problems.push(`${k}: fails at head and does not exist at base`);
  return problems;
}

test('C1 base FAIL → head SKIP is rejected (the false green the 9f4c05f comparator accepted)', () => {
  const base = [s2('07-review-closure.cjs', 'fail', ['x']), s2('01-a.cjs', 'pass')];
  const head = [s2('07-review-closure.cjs', 'skip'), s2('01-a.cjs', 'pass')];
  assert.deepEqual(compareAt9f4c05f(base, head, g2Key), [], 'old comparator: no problem reported (false green)');
  assert.deepEqual(g2(base, head), ['k5e/07-review-closure.cjs: fail at base, skip at head']);
  assert.deepEqual(g1([s1('playwright-browser-gates', 'fail', ['y'])], [s1('playwright-browser-gates', 'skip')]),
    ['playwright-browser-gates: fail at base, skip at head'], 'same for G1 steps');
});

test('C2 PASS → FAIL, PASS → SKIP and SKIP → FAIL are rejected', () => {
  assert.deepEqual(g2([s2('a.cjs', 'pass')], [s2('a.cjs', 'fail', ['boom'])]), ['k5e/a.cjs: pass at base, fail at head']);
  assert.deepEqual(g2([s2('a.cjs', 'pass')], [s2('a.cjs', 'skip')]), ['k5e/a.cjs: pass at base, skip at head']);
  assert.deepEqual(g2([s2('a.cjs', 'skip')], [s2('a.cjs', 'fail')]), ['k5e/a.cjs: skip at base, fail at head']);
});

test('C3 a check present at base and missing at head is rejected, whatever its base status', () => {
  for (const st of ['pass', 'fail', 'skip']) {
    assert.deepEqual(g2([s2('a.cjs', st), s2('b.cjs', 'pass')], [s2('b.cjs', 'pass')]), [`k5e/a.cjs: ran at base (${st}) but not at head`]);
  }
  assert.deepEqual(g2([s2('a.cjs', 'pass')], []), ['k5e/a.cjs: ran at base (pass) but not at head'], 'empty head');
});

test('C4 a gating G1 step that becomes "info" (continue-on-error) at head counts as missing', () => {
  assert.deepEqual(g1([s1('b1-restart-proof', 'pass')], [s1('b1-restart-proof', 'info')]), ['b1-restart-proof: ran at base (pass) but not at head']);
  assert.deepEqual(g1([s1('k5e-06-route-crawl', 'fail', ['x'])], [s1('k5e-06-route-crawl', 'info')]), ['k5e-06-route-crawl: ran at base (fail) but not at head']);
  assert.deepEqual(g1([s1('works (continue-on-error in B1)', 'info')], [s1('works (continue-on-error in B1)', 'info')]), [], 'info on both sides is not compared');
});

test('C5 genuine unchanged baseline failures are still accepted; a new failure entry inside them is rejected', () => {
  const base = [s2('09-connect.cjs', 'fail', ['GET /a', 'GET /b'])];
  assert.deepEqual(g2(base, [s2('09-connect.cjs', 'fail', ['GET /a', 'GET /b'])]), [], 'identical');
  assert.deepEqual(g2(base, [s2('09-connect.cjs', 'fail', ['GET /b'])]), [], 'fewer failures');
  assert.deepEqual(g2(base, [s2('09-connect.cjs', 'fail', ['GET /a', 'GET /c'])]), ['k5e/09-connect.cjs: new failure at head: GET /c']);
});

test('C6 accepted transitions: pass→pass, fail→pass, skip→skip, skip→pass; checks new at head may pass or skip but not fail', () => {
  assert.deepEqual(g2(
    [s2('a.cjs', 'pass'), s2('b.cjs', 'fail', ['x']), s2('c.cjs', 'skip'), s2('d.cjs', 'skip')],
    [s2('a.cjs', 'pass'), s2('b.cjs', 'pass'), s2('c.cjs', 'skip'), s2('d.cjs', 'pass'), s2('new1.cjs', 'pass'), s2('new2.cjs', 'skip')]), []);
  assert.deepEqual(g2([], [s2('new.cjs', 'fail', ['x'])]), ['k5e/new.cjs: fails at head and does not exist at base']);
});

test('C7 unknown or absent statuses are rejected on either side', () => {
  assert.deepEqual(g2([s2('a.cjs', 'fail')], [s2('a.cjs', 'error')]), ['k5e/a.cjs: unknown status "error" at head']);
  assert.deepEqual(g2([s2('a.cjs', 'pass')], [{ group: 'k5e', file: 'a.cjs' }]), ['k5e/a.cjs: unknown status "undefined" at head']);
  assert.deepEqual(g2([s2('a.cjs', 'PASS')], [s2('a.cjs', 'pass')]), ['k5e/a.cjs: unknown status "PASS" at base']);
  assert.deepEqual(g2([], [s2('n.cjs', 'todo')]), ['k5e/n.cjs: unknown status "todo" at head']);
});

test('C8 a check listed twice is rejected (a duplicate cannot mask a failure)', () => {
  assert.deepEqual(g2([s2('a.cjs', 'pass')], [s2('a.cjs', 'fail', ['x']), s2('a.cjs', 'pass')]),
    ['k5e/a.cjs: listed more than once at head', 'k5e/a.cjs: pass at base, fail at head']);
  assert.deepEqual(g2([s2('a.cjs', 'fail', ['x']), s2('a.cjs', 'pass')], [s2('a.cjs', 'fail', ['x'])]), ['k5e/a.cjs: listed more than once at base']);
});

test('C9 exhaustive: of every base × head status pair (incl. missing), exactly the five listed transitions are accepted', () => {
  const sts = ['pass', 'fail', 'skip', 'missing'];
  const accepted = [];
  for (const bs of sts) for (const hs of sts) {
    const base = bs === 'missing' ? [] : [s2('x.cjs', bs, bs === 'fail' ? ['e'] : [])];
    const head = hs === 'missing' ? [] : [s2('x.cjs', hs, hs === 'fail' ? ['e'] : [])];
    if (g2(base, head).length === 0) accepted.push(`${bs}>${hs}`);
  }
  // Written out here on purpose (not read from the module), so widening the module's allow-list fails this test.
  assert.deepEqual(accepted.sort(), ['fail>fail', 'fail>pass', 'missing>missing', 'missing>pass', 'missing>skip', 'pass>pass', 'skip>pass', 'skip>skip']);
});

// ---- Failure evidence for FAIL → FAIL (Codex Main review of 75a8132) -------------------------------------------
const FF = (bf, bev, hf, hev) => g2([s2('07-review-closure.cjs', 'fail', bf, bev)], [s2('07-review-closure.cjs', 'fail', hf, hev)]);

test('C10 FAIL → FAIL with missing or empty failure details is rejected on either side', () => {
  assert.deepEqual(FF([], undefined, [], undefined), [
    'k5e/07-review-closure.cjs: fails at base and head, but the base failure cannot be verified (no failure details recorded)',
    'k5e/07-review-closure.cjs: fails at base and head, but the head failure cannot be verified (no failure details recorded)']);
  assert.deepEqual(FF(['a'], undefined, [], undefined), ['k5e/07-review-closure.cjs: fails at base and head, but the head failure cannot be verified (no failure details recorded)'],
    'the 75a8132 false green: empty head details were accepted as a subset of the base');
  assert.deepEqual(FF(['a'], undefined, [''], complete(1)), ['k5e/07-review-closure.cjs: fails at base and head, but the head failure cannot be verified (empty or non-text failure entry)']);
  assert.deepEqual(g2([s2('a.cjs', 'fail', ['a'])], [{ group: 'k5e', file: 'a.cjs', status: 'fail' }]), ['k5e/a.cjs: fails at base and head, but the head failure cannot be verified (no failure details recorded)'], 'failures field absent');
});

test('C11 FAIL → FAIL without a complete evidence record is rejected (no record, incomplete, uncounted, miscounted)', () => {
  const crash = { complete: false, expected: null, counted: 0, reason: 'suite aborted (CRASH)' };
  assert.match(FF(['a'], undefined, ['a'], null)[0], /head failure cannot be verified \(no evidence record\)/);
  assert.match(FF(['CRASH fetch failed'], crash, ['CRASH fetch failed'], crash).join('\n'), /base failure cannot be verified \(evidence incomplete: suite aborted \(CRASH\)\)[\s\S]*head failure cannot be verified/,
    'identical but unverifiable evidence on both sides is not "unchanged"');
  assert.match(FF(['a'], undefined, ['a'], { complete: true, expected: null, counted: 1 })[0], /no positive failure count/);
  assert.match(FF(['a'], undefined, ['a'], { complete: true, expected: 3, counted: 1 })[0], /counted 1 of 3 failures/);
  assert.match(FF(['a'], undefined, ['a'], { complete: true, expected: 2, counted: 2 })[0], /lists 1 failure entries for 2 counted failures/);
  assert.match(FF(['a'], undefined, ['a'], { complete: 'yes', expected: 1, counted: 1 })[0], /evidence incomplete/);
});

test('C12 incomplete head evidence cannot hide a changed failure behind a matching subset', () => {
  // base: 2 complete failures; head: the parser saw only one of its lines and marked the record incomplete.
  const out = FF(['a', 'b'], undefined, ['a'], { complete: false, expected: 2, counted: 1, reason: 'output reports 2 failure(s) but 1 failure line(s) were found' });
  assert.deepEqual(out, ['k5e/07-review-closure.cjs: fails at base and head, but the head failure cannot be verified (evidence incomplete: output reports 2 failure(s) but 1 failure line(s) were found)']);
});

test('C13 changed failures are rejected even with complete evidence (different, extra, or more often)', () => {
  assert.deepEqual(FF(['a'], undefined, ['b'], undefined), ['k5e/07-review-closure.cjs: new failure at head: b']);
  assert.deepEqual(FF(['a'], undefined, ['a', 'b'], undefined), ['k5e/07-review-closure.cjs: new failure at head: b']);
  assert.deepEqual(FF(['a'], undefined, ['a', 'a'], undefined), ['k5e/07-review-closure.cjs: new failure at head: a (2× at head, 1× at base)'], 'duplicates count');
});

test('C14 legitimate unchanged (or partly fixed) baseline failures with complete evidence are still accepted', () => {
  assert.deepEqual(FF(['a', 'b'], undefined, ['a', 'b'], undefined), []);
  assert.deepEqual(FF(['a', 'b'], undefined, ['b', 'a'], undefined), [], 'order does not matter');
  assert.deepEqual(FF(['a', 'a', 'b'], undefined, ['a'], undefined), [], 'fewer failures at head');
  assert.equal(evidenceProblem(s2('x.cjs', 'fail', ['a', 'b'])), null);
});
