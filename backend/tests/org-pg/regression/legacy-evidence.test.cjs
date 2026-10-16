'use strict';
// Failure-evidence parser tests (no database). Fixtures are verbatim excerpts of the raw logs of GitHub Actions run
// 38382589377 (legacy-regression base/head on 9f4c05f), plus constructed variants of them.
//   node --test backend/tests/org-pg/regression/legacy-evidence.test.cjs
// g1g2.test.cjs loads this file too, so the CI "g1g2-verdict" job runs these tests.
const test = require('node:test');
const assert = require('node:assert/strict');
const ev = require('./legacy-evidence.cjs');
const { evidenceProblem, compare, g2Key } = require('./g1g2-compare.cjs');

const K5B_LOG = [
  'PASS  03-params-injection-spoof.cjs  k5b 03 params + injection + spoofing: 87 passed, 0 failed',
  'FAIL  04-public-codes.cjs',
  'FAIL the Shop catalogue does not treat a PRD- code as a product id (no 200) :: 200',
  'k5b 04 public-code deep-link safety: 25 passed, 1 failed',
  'PASS  06-client-ip-rate-limit.cjs  k5b 06 client-ip rate-limit trust boundary: 10 passed, 0 failed',
].join('\n');
const K5E_LOG = [
  'PASS  06-route-crawl-leak-scan.cjs  routes crawled per round: 327 statuses {"200":1631} | LEAKS []',
  'FAIL  07-review-closure.cjs      } |   } | }',
  'CRASH [TypeError: fetch failed] {',
  'FAIL  08-second-review-closure.cjs      port: 40741 |   } | }',
  'CRASH [TypeError: fetch failed] {',
].join('\n');
const CRAWL_LOG = 'FAIL  06-route-crawl-leak-scan.cjs   "carol GET /api/connect/institution-community .circles.6.id(person)=6", |  "carol GET /api/connect/groups-channels/:id/messages .messages.0.id(person)=3" | ]\nLEAKS [\n';
const PW_LOG = [
  '  ✓  1 scripts/ci/b1-runtime.spec.cjs:52:3 › Spark follows approved navigation at 390px (4.0s)',
  '  ✘  2 scripts/ci/b1-runtime.spec.cjs:80:3 › B1 runtime flow at 390px (2.5s)',
  '  ✓  3 scripts/ci/b1-runtime.spec.cjs:52:3 › Spark follows approved navigation at 768px (3.4s)',
  '  ✘  4 scripts/ci/b1-runtime.spec.cjs:80:3 › B1 runtime flow at 768px (2.5s)',
  '  ✓  5 scripts/ci/b1-runtime.spec.cjs:52:3 › Spark follows approved navigation at 1440px (3.5s)',
  '  ✘  6 scripts/ci/b1-runtime.spec.cjs:80:3 › B1 runtime flow at 1440px (2.7s)',
  '',
  '  3 failed',
  '    scripts/ci/b1-runtime.spec.cjs:80:3 › B1 runtime flow at 390px ─────────',
  '  3 passed (24.1s)',
].join('\n');

test('E1 k5b: a failing suite with its final "passed, failed" line yields complete, count-verified evidence', () => {
  const [, s] = ev.parseRunner(K5B_LOG, 'k5b');
  assert.equal(s.file, '04-public-codes.cjs'); assert.equal(s.status, 'fail');
  assert.deepEqual(s.failures, ['the Shop catalogue does not treat a PRD- code as a product id (no 200) :: 200'], 'kept verbatim: numbers are part of the identity');
  assert.deepEqual(s.evidence, { complete: true, expected: 1, counted: 1, reason: 'final "passed, failed" line: 1 of 1 failure(s) recorded' });
  assert.equal(evidenceProblem(s), null);
});

test('E2 k5b: missing count line, missing FAIL line, or a count that disagrees → incomplete', () => {
  const noCount = ev.parseRunner(K5B_LOG.replace('k5b 04 public-code deep-link safety: 25 passed, 1 failed\n', ''), 'k5b')[1];
  assert.equal(noCount.evidence.complete, false); assert.match(noCount.evidence.reason, /did not reach its final/);
  const noFail = ev.parseRunner(K5B_LOG.replace(/^FAIL the Shop.*\n/m, ''), 'k5b')[1];
  assert.deepEqual(noFail.failures, []); assert.match(noFail.evidence.reason, /reports 1 failure\(s\) but 0 failure line/);
  const more = ev.parseRunner(K5B_LOG.replace('25 passed, 1 failed', '24 passed, 2 failed'), 'k5b')[1];
  assert.match(more.evidence.reason, /reports 2 failure\(s\) but 1 failure line/, 'a second failure the parser did not see');
  const zero = ev.parseRunner(K5B_LOG.replace('25 passed, 1 failed', '26 passed, 0 failed'), 'k5b')[1];
  assert.match(zero.evidence.reason, /reports 0 failures but the check failed/);
  for (const s of [noCount, noFail, more, zero]) assert.notEqual(evidenceProblem(s), null);
});

test('E3 k5e: suites that CRASH (k5e 07/08/09 in the real logs) are recorded with the crash line but as incomplete', () => {
  const [, s7, s8] = ev.parseRunner(K5E_LOG, 'k5e');
  for (const s of [s7, s8]) {
    assert.equal(s.status, 'fail');
    assert.deepEqual(s.failures, ['CRASH [TypeError: fetch failed] {']);
    assert.equal(s.evidence.complete, false); assert.match(s.evidence.reason, /suite aborted \(CRASH\)/);
    assert.match(evidenceProblem(s), /evidence incomplete: suite aborted \(CRASH\)/);
  }
});

test('E4 k5e: a suite that completes with "PASS p  FAIL f" is complete only when f FAIL lines were seen; capped output is incomplete', () => {
  const log = (tail, lines) => ['FAIL  07-review-closure.cjs  ' + tail, ...lines].join('\n');
  const good = ev.parseRunner(log('  FAIL a | PASS 40  FAIL 2', ['  FAIL a', '  FAIL b', 'PASS 40  FAIL 2']), 'k5e')[0];
  assert.deepEqual(good.failures, ['a', 'b']); assert.equal(good.evidence.complete, true); assert.equal(good.evidence.expected, 2);
  const short = ev.parseRunner(log('  FAIL b | PASS 40  FAIL 2', ['  FAIL b', 'PASS 40  FAIL 2']), 'k5e')[0];
  assert.match(short.evidence.reason, /reports 2 failure\(s\) but 1/);
  const noCount = ev.parseRunner(log('x | y | z', ['  FAIL a']), 'k5e')[0];
  assert.match(noCount.evidence.reason, /no failure count/);
  const capped = ev.parseRunner(log('PASS 1  FAIL 40', Array.from({ length: ev.K5E_FILTER_CAP }, (_, i) => `  FAIL f${i}`)), 'k5e')[0];
  assert.match(capped.evidence.reason, /maximum of 30/);
});

test('E5 runner headers: only "PASS|FAIL|SKIP  NN-name.cjs" lines start a suite; an assertion line naming a .cjs file does not', () => {
  const suites = ev.parseRunner('FAIL  04-x.cjs\nFAIL loads 05-other.cjs without error\nk5b 04 x: 3 passed, 1 failed\nSKIP  05-browser-leak-scan.cjs  (set K5B_BROWSER=1)', 'k5b');
  assert.deepEqual(suites.map((s) => `${s.file}:${s.status}`), ['04-x.cjs:fail', '05-browser-leak-scan.cjs:skip']);
  assert.equal(suites[0].evidence.complete, true);
});

test('E6 G1 crawl: the real two-leak tail does not show the start of the list, so it is incomplete (earlier leaks may be hidden)', () => {
  const c = ev.crawlEvidence(CRAWL_LOG);
  assert.deepEqual(c.failures, ['carol GET /api/connect/institution-community', 'carol GET /api/connect/groups-channels/:id/messages']);
  assert.equal(c.evidence.complete, false); assert.match(c.evidence.reason, /do not include the start of the leak list/);
});

test('E7 G1 crawl: a tail that shows the whole leak list is complete; a crash or no result line is not', () => {
  const one = 'FAIL  06-route-crawl-leak-scan.cjs   LEAKS [ |  "carol GET /api/x .a.0.id(person)=3" | ]\nLEAKS [\n';
  const c = ev.crawlEvidence(one);
  assert.deepEqual(c.failures, ['carol GET /api/x']); assert.equal(c.evidence.complete, true); assert.equal(c.evidence.expected, 1);
  assert.match(ev.crawlEvidence('server did not start').evidence.reason, /did not run/);
  assert.match(ev.crawlEvidence(one + 'CRASH [Error: x]\n').evidence.reason, /aborted \(CRASH\)/);
});

test('E8 Playwright: three failing viewports are three distinct, count-verified failures (not collapsed into one)', () => {
  const p = ev.playwrightEvidence(PW_LOG);
  assert.deepEqual(p.failures, [
    'scripts/ci/b1-runtime.spec.cjs:80:3 › B1 runtime flow at 390px',
    'scripts/ci/b1-runtime.spec.cjs:80:3 › B1 runtime flow at 768px',
    'scripts/ci/b1-runtime.spec.cjs:80:3 › B1 runtime flow at 1440px']);
  assert.deepEqual(p.counts, { passed: 3, failed: 3 });
  assert.equal(p.evidence.complete, true); assert.equal(p.evidence.expected, 3);
});

test('E9 Playwright: a missing ✘ line, a missing "N failed" line, flaky/interrupted/not-run tests or no tests → incomplete', () => {
  assert.match(ev.playwrightEvidence(PW_LOG.replace(/^.*B1 runtime flow at 768px \(2\.5s\)\n/m, '')).evidence.reason, /reports 3 failure\(s\) but 2/);
  assert.match(ev.playwrightEvidence(PW_LOG.replace('  3 failed\n', '')).evidence.reason, /no failure count/);
  assert.match(ev.playwrightEvidence(PW_LOG + '\n  1 flaky').evidence.reason, /flaky/);
  assert.match(ev.playwrightEvidence(PW_LOG + '\n  2 did not run').evidence.reason, /did not run/);
  assert.match(ev.playwrightEvidence('Error: No tests found').evidence.reason, /found no tests/);
});

test('E10 node:test steps: failing test names before the recap, checked against "ℹ fail N"', () => {
  const out = '✔ a (1ms)\n✖ b breaks (2.1ms)\n✖ c breaks (0.3ms)\nℹ tests 3\nℹ pass 1\nℹ fail 2\n\n✖ failing tests:\n\ntest at x:1:1\n✖ b breaks (2.1ms)\n';
  const n = ev.nodeTestEvidence(out);
  assert.deepEqual(n.failures, ['b breaks', 'c breaks']); assert.equal(n.evidence.complete, true);
  assert.match(ev.nodeTestEvidence(out.replace('ℹ fail 2', 'ℹ fail 3')).evidence.reason, /reports 3 failure\(s\) but 2/);
});

test('E11 steps that only record an exit code or a first error line are incomplete by construction', () => {
  for (const e of [ev.exitOnly('the exit code'), ev.exitOnly('the first error line')]) { assert.equal(e.complete, false); assert.match(e.reason, /^only the/); }
  assert.match(evidenceProblem({ status: 'fail', failures: ['exit 1'], evidence: ev.exitOnly('the exit code') }), /evidence incomplete: only the exit code is recorded/);
});

// ---- Normalisation must not hide meaningful differences (Codex Main review of c3804ad) -----------------------------
const k5b = (assertion) => `FAIL  04-public-codes.cjs\nFAIL ${assertion}\nk5b 04 public-code deep-link safety: 25 passed, 1 failed\n`;
const k5bSuite = (assertion) => ev.parseRunner(k5b(assertion), 'k5b')[0];
const k5bVerdict = (baseAssertion, headAssertion) => compare([k5bSuite(baseAssertion)], [k5bSuite(headAssertion)], g2Key);

test('E12 HTTP 401 and 403 are different failures: parsed identities differ and FAIL → FAIL is rejected', () => {
  const b = k5bSuite('guest is refused on /api/shop/orders :: 401'); const h = k5bSuite('guest is refused on /api/shop/orders :: 403');
  assert.equal(b.evidence.complete, true); assert.equal(h.evidence.complete, true);
  assert.notEqual(b.failures[0], h.failures[0]);
  assert.deepEqual(k5bVerdict('guest is refused on /api/shop/orders :: 401', 'guest is refused on /api/shop/orders :: 403'),
    ['k5b/04-public-codes.cjs: new failure at head: guest is refused on /api/shop/orders :: 403']);
  assert.deepEqual(k5bVerdict('x (no 200) :: 200', 'x (no 200) :: 500'), ['k5b/04-public-codes.cjs: new failure at head: x (no 200) :: 500'], 'expected/actual values');
  assert.deepEqual(k5bVerdict('order 41 visible to @bob', 'order 42 visible to @bob'), ['k5b/04-public-codes.cjs: new failure at head: order 42 visible to @bob'], 'identifiers');
  assert.deepEqual(k5bVerdict('count: expected 3, got 2', 'count: expected 3, got 4'), ['k5b/04-public-codes.cjs: new failure at head: count: expected 3, got 4'], 'assertion diffs');
  assert.notEqual(ev.normTitle('GET /api/x returns 401'), ev.normTitle('GET /api/x returns 403'));
});

test('E13 failure messages that differ only after character 300 stay distinct and are kept in full', () => {
  const prefix = 'detail mismatch '.padEnd(400, 'x');
  const a = `${prefix} expected status 401`; const b = `${prefix} expected status 403`;
  assert.ok(a.length > 300 && a.slice(0, 300) === b.slice(0, 300));
  assert.equal(ev.norm(a), a); assert.equal(ev.normTitle(a), a);
  assert.notEqual(ev.norm(a), ev.norm(b));
  assert.equal(k5bSuite(a).failures[0], a);
  assert.deepEqual(k5bVerdict(a, b), [`k5b/04-public-codes.cjs: new failure at head: ${b}`]);
  const long = 'B1 runtime flow at 390px '.padEnd(500, 'y');
  assert.equal(ev.playwrightEvidence(`  ✘  2 ${long} (2.5s)\n  1 failed\n`).failures[0], long);
});

test('E14 only nondeterministic values are normalised: timings, timestamps, loopback ports, scratch database names, ANSI', () => {
  assert.equal(ev.norm('\x1b[31mfetch failed\x1b[0m after 1532ms'), ev.norm('fetch failed after 87 ms'));
  assert.equal(ev.norm('at 2026-10-13T10:27:58.123Z'), ev.norm('at 2026-10-14T01:02:03Z'));
  assert.equal(ev.norm('connect ECONNREFUSED 127.0.0.1:40741'), ev.norm('connect ECONNREFUSED 127.0.0.1:42121'));
  assert.equal(ev.norm('{ port: 40741 }'), ev.norm('{ port: 42121 }'));
  assert.equal(ev.norm('could not drop howdi_k5b_04_1234_lq3x9a'), ev.norm('could not drop howdi_k5b_04_98_m0ab12'));
  // …and nothing else: same shapes with meaningful numbers still differ
  assert.notEqual(ev.norm('status 401 after 12ms'), ev.norm('status 403 after 12ms'));
  assert.notEqual(ev.norm('ECONNREFUSED 10.0.0.5:5432'), ev.norm('ECONNREFUSED 10.0.0.6:5432'), 'non-loopback addresses are kept');
  assert.notEqual(ev.norm('ECONNREFUSED 10.0.0.5:5432'), ev.norm('ECONNREFUSED 10.0.0.5:5433'), 'non-loopback ports are kept');
  assert.notEqual(ev.norm('expected code:401'), ev.norm('expected code:403'), 'a "word:number" value is not a port');
  assert.notEqual(ev.norm('howdi_k5b_04_1234_lq3x9a'), ev.norm('howdi_k5b_05_1234_lq3x9a'), 'the suite number is kept');
  assert.notEqual(ev.norm('limit 300 exceeded'), ev.norm('limit 301 exceeded'));
});

test('E15 duplicate counts and the complete-evidence requirement still hold with exact identities', () => {
  const two = 'FAIL  04-public-codes.cjs\nFAIL refused :: 401\nFAIL refused :: 401\nk5b 04 x: 5 passed, 2 failed\n';
  const s = ev.parseRunner(two, 'k5b')[0];
  assert.deepEqual(s.failures, ['refused :: 401', 'refused :: 401']); assert.equal(s.evidence.complete, true); assert.equal(s.evidence.expected, 2);
  assert.deepEqual(compare([k5bSuite('refused :: 401')], [s], g2Key), ['k5b/04-public-codes.cjs: new failure at head: refused :: 401 (2× at head, 1× at base)']);
  assert.deepEqual(compare([s], [k5bSuite('refused :: 401')], g2Key), [], 'fewer occurrences at head is accepted');
  const miscounted = ev.parseRunner(two.replace('2 failed', '3 failed'), 'k5b')[0];
  assert.match(evidenceProblem(miscounted), /reports 3 failure\(s\) but 2/);
  const crash = ev.parseRunner('FAIL  07-review-closure.cjs  } | }\nCRASH [TypeError: fetch failed] {\n', 'k5e')[0];
  assert.match(evidenceProblem(crash), /suite aborted \(CRASH\)/, 'CRASH evidence stays incomplete');
});
