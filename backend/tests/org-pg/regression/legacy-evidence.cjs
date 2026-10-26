'use strict';
// Failure-evidence extraction for the G1/G2 legacy-regression driver (pure functions, no I/O).
//
// Every failing check gets `failures` (ordered, duplicates kept) and an `evidence` record:
//   { complete: boolean, expected: number|null, counted: number, reason: string }
// `complete` is true ONLY when the log itself states how many failures there were (`expected`) and exactly that many
// failure lines were extracted (`counted`). Anything else — no count line, a crash, a runner that truncated its
// output, a step that only reports an exit code — is recorded as incomplete with the reason, and g1g2-compare.cjs
// refuses to treat an incomplete failure as "unchanged". The pass/fail status always comes from the exit code.

// Failure identities are compared exactly, so normalisation is limited to values that are nondeterministic by
// construction in these runners. Everything else — HTTP statuses, expected/actual values, identifiers, counts and
// assertion diffs — is kept verbatim, and nothing is truncated. Each rule below names what it hides:
const NONDETERMINISTIC = [
  [/\x1b\[[0-9;]*m/g, ''], // ANSI colour codes
  [/\b\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:?\d\d)?\b/g, '<timestamp>'], // ISO-8601 wall-clock times
  [/\b\d+(?:\.\d+)?\s?ms\b/g, '<ms>'], // elapsed milliseconds
  [/\b(127\.0\.0\.1|localhost|\[::1\]):\d{2,5}\b/g, '$1:<port>'], // loopback ports (the runners pick a free port per run)
  [/\bport: \d{2,5}\b/g, 'port: <port>'], // Node connection errors: "port: 40741"
  [/\bhowdi_(k5[ab])_(\d\d)_\d+_[0-9a-z]+\b/g, 'howdi_$1_$2_<pid>_<time>'], // k5a/k5b scratch DBs: howdi_k5b_04_<pid>_<base36 time>
];
const norm = (s) => NONDETERMINISTIC.reduce((t, [re, to]) => t.replace(re, to), String(s)).replace(/\s+/g, ' ').trim();
// Test titles are fixed strings: only ANSI and whitespace are normalised (390px / 768px / 1440px stay distinct).
const normTitle = (s) => String(s).replace(/\x1b\[[0-9;]*m/g, '').replace(/\s+/g, ' ').trim();
const stripAnsi = (s) => String(s).replace(/\x1b\[[0-9;]*m/g, '');

const evidence = (complete, expected, counted, reason) => ({ complete, expected, counted, reason });
const incomplete = (reason, counted = 0) => evidence(false, null, counted, reason);
// complete only if the log's own count is known, positive and equals what was extracted.
function counted(expected, n, what) {
  if (expected === null || expected === undefined) return incomplete(`no failure count in the output (${what})`, n);
  if (expected === 0) return incomplete(`the output reports 0 failures but the check failed (${what})`, n);
  if (n !== expected) return incomplete(`output reports ${expected} failure(s) but ${n} failure line(s) were found (${what})`, n);
  return evidence(true, expected, n, `${what}: ${n} of ${expected} failure(s) recorded`);
}

// The k5a/k5b/k5e runners print one header per suite: `PASS  NN-name.cjs  <tail>` (two spaces).
const HEADER = /^(PASS|FAIL|SKIP) {2}(\d\d-\S+\.cjs)\s*(.*)$/;
const K5E_FILTER_CAP = 30; // backend/tests/k5e-pg/run.cjs prints at most 30 FAIL|CRASH|5xx|LEAK lines per suite
const K5AB_TAIL_CAP = 40; // backend/tests/k5a-pg|k5b-pg/run.cjs print the last 40 output lines of a failing suite

// k5a/k5b: the block is the suite's last 40 lines; assertions print `FAIL <name>[ :: detail]`, the suite ends with
// `<label>: P passed, F failed`. No final count line means the suite aborted (or the 40 lines did not reach it).
function k5abSuiteEvidence(block) {
  const lines = block.map(stripAnsi).filter((l) => l.trim() !== '');
  const fails = lines.filter((l) => /^FAIL /.test(l)).map((l) => norm(l.slice(5)));
  const last = lines.length ? lines[lines.length - 1] : '';
  const m = last.match(/(\d+) passed, (\d+) failed\s*$/);
  if (!m) return { failures: fails, evidence: incomplete(`suite did not reach its final "passed, failed" line (aborted, or output beyond the runner's last ${K5AB_TAIL_CAP} lines)`, fails.length) };
  return { failures: fails, evidence: counted(Number(m[2]), fails.length, 'final "passed, failed" line') };
}

// k5e: the header tail is the suite's last 3 lines joined by " | " (normally ending `PASS p  FAIL f`), followed by
// up to 30 filtered lines (FAIL|CRASH|5xx|LEAK). Assertions print `  FAIL <message>`; a crash prints `CRASH <error>`.
function k5eSuiteEvidence(tail, block) {
  const lines = block.map(stripAnsi).filter((l) => l.trim() !== '');
  const isCount = (l) => /^\s*PASS \d+\s+FAIL \d+\s*$/.test(l);
  const fails = lines.filter((l) => /^\s*FAIL /.test(l) && !isCount(l)).map((l) => norm(l.replace(/^\s*FAIL /, '')));
  const crashes = lines.filter((l) => /^\s*CRASH\b/.test(l)).map((l) => norm(l.trim()));
  const signals = lines.filter((l) => /^\s*(5xx|LEAK)/.test(l)).map((l) => norm(l.trim()));
  const failures = [...fails, ...crashes, ...signals];
  if (crashes.length) return { failures, evidence: incomplete('suite aborted (CRASH): the assertions it did not reach and the point of failure are not recorded', fails.length) };
  if (lines.length >= K5E_FILTER_CAP) return { failures, evidence: incomplete(`runner printed its maximum of ${K5E_FILTER_CAP} failure lines; more may exist`, fails.length) };
  const m = stripAnsi(tail).match(/PASS (\d+)\s+FAIL (\d+)\s*$/);
  return { failures, evidence: counted(m ? Number(m[2]) : null, fails.length, 'final "PASS p FAIL f" line') };
}

function parseRunner(text, group) {
  const suites = [];
  const lines = String(text).split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const m = stripAnsi(lines[i]).match(HEADER);
    if (!m) continue;
    const s = { group, file: m[2], status: m[1].toLowerCase(), summary: norm(m[3]), summary_raw: stripAnsi(m[3]).trim().slice(0, 300), failures: [] };
    if (s.status === 'fail') {
      const block = [];
      for (let j = i + 1; j < lines.length && !HEADER.test(stripAnsi(lines[j])); j += 1) block.push(lines[j]);
      const ev = group === 'k5e' ? k5eSuiteEvidence(m[3], block) : k5abSuiteEvidence(block);
      s.failures = ev.failures; s.evidence = ev.evidence;
      if (!s.summary_raw) { const c = block.map(stripAnsi).find((l) => /\d+ passed, \d+ failed|PASS \d+\s+FAIL \d+/.test(l)); if (c) s.summary_raw = c.trim().slice(0, 300); }
    }
    suites.push(s);
  }
  return suites;
}

// G1 k5e-06 crawl (run through backend/tests/k5e-pg/run.cjs with K5E_ONLY=06). The leak list is visible only in the
// header tail (the suite's last 3 lines); it is complete only if that tail shows the start of the list (`LEAKS [`).
function crawlEvidence(text) {
  const lines = String(text).split('\n').map(stripAnsi);
  const header = lines.find((l) => /^(PASS|FAIL) {2}06-route-crawl-leak-scan\.cjs/.test(l));
  if (!header) return { failures: [], evidence: incomplete('crawl suite did not run (no 06 result line)') };
  const tail = header.replace(/^(PASS|FAIL) {2}06-route-crawl-leak-scan\.cjs\s*/, '');
  const leaks = [...tail.matchAll(/"(\w+ \w+ [^"]+?) \.[^"]*?id\(person\)=[^"]*"/g)].map((m) => norm(m[1]));
  const block = lines.slice(lines.indexOf(header) + 1).filter((l) => l.trim() !== '' && !HEADER.test(l));
  const signals = block.filter((l) => /^\s*(5xx|CRASH)/.test(l)).map((l) => norm(l.trim()));
  const failures = [...leaks, ...signals];
  if (signals.some((s) => s.startsWith('CRASH'))) return { failures, evidence: incomplete('crawl suite aborted (CRASH)', leaks.length) };
  if (block.length >= K5E_FILTER_CAP) return { failures, evidence: incomplete(`runner printed its maximum of ${K5E_FILTER_CAP} lines; more may exist`, leaks.length) };
  const segs = tail.split(' | ').map((x) => x.trim());
  const start = segs.findIndex((x) => /^LEAKS \[/.test(x));
  if (start === -1) return { failures, evidence: incomplete('the k5e runner shows only the last 3 output lines and they do not include the start of the leak list; earlier leaks may be hidden', leaks.length) };
  const expected = segs.slice(start).filter((x) => /id\(person\)/.test(x)).length + signals.length;
  if (expected === 0) return { failures, evidence: incomplete('crawl failed but no leak or 5xx line was recorded', 0) };
  return { failures, evidence: counted(expected, failures.length, 'complete leak list and 5xx lines') };
}

// Playwright list reporter (retries: 0 in scripts/ci/playwright.config.cjs): one `✘ n title (time)` per failed test
// and a final `N failed` line. Flaky, interrupted or not-run tests make the result incomplete.
function playwrightEvidence(text) {
  const t = stripAnsi(text);
  const failed = [...t.matchAll(/^\s*✘\s+\d+\s+(.+?)\s+\(\d[\d.]*(?:ms|s|m)\)\s*$/gm)].map((m) => normTitle(m[1]));
  const passed = [...t.matchAll(/^\s*✓\s+\d+\s+/gm)].length;
  if (/No tests found/.test(t)) return { failures: ['No tests found'], counts: { passed, failed: 0 }, evidence: incomplete('Playwright found no tests') };
  const odd = t.match(/^\s*\d+ (flaky|interrupted|did not run)\b/m);
  const m = t.match(/^\s*(\d+) failed\s*$/m);
  const ev = odd ? incomplete(`Playwright reports tests that are ${odd[1]}`, failed.length) : counted(m ? Number(m[1]) : null, failed.length, 'Playwright "N failed" line');
  return { failures: failed, counts: { passed, failed: failed.length }, evidence: ev };
}

// node --test spec output: failing tests are `✖ name (time)` before the `✖ failing tests:` recap; `ℹ fail N` counts them.
function nodeTestEvidence(text) {
  const t = stripAnsi(text);
  const recap = t.search(/^✖ failing tests:/m);
  const body = recap > -1 ? t.slice(0, recap) : t;
  const failures = [...body.matchAll(/^\s*✖ (.+?)(?: \(\d[\d.]*ms\))?$/gm)].map((m) => normTitle(m[1]));
  const m = t.match(/^[ℹ#] fail (\d+)/m);
  return { failures, evidence: counted(m ? Number(m[1]) : null, failures.length, 'node:test "fail N" line') };
}

// Steps that only report an exit code or their first error line cannot prove a failure is unchanged.
const exitOnly = (what) => incomplete(`only ${what} is recorded`);

module.exports = { norm, normTitle, parseRunner, k5abSuiteEvidence, k5eSuiteEvidence, crawlEvidence, playwrightEvidence, nodeTestEvidence, exitOnly, incomplete, counted, K5E_FILTER_CAP, K5AB_TAIL_CAP };
