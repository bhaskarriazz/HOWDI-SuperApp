// backend/tests/run-c28-reconciliation-tests.cjs
// Hardened reproducible test runner for all 17 C28 unit and contract test suites.
// Strictly fails closed if actual counts cannot be read or do not match expected counts.

const { spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const repoRoot = path.resolve(__dirname, '..', '..');

const testSuites = [
  // 12 Core C28 Backend Suites (84 tests)
  { file: 'backend/tests/c28-customer-device-isolation.test.cjs', expected: 8, category: 'C28 Core Backend' },
  { file: 'backend/tests/c28-home-preferences-connection.test.cjs', expected: 4, category: 'C28 Core Backend' },
  { file: 'backend/tests/c28-profile-settings-isolation.test.cjs', expected: 3, category: 'C28 Core Backend' },
  { file: 'backend/tests/vendor-application-reference.test.cjs', expected: 5, category: 'C28 Core Backend' },
  { file: 'backend/tests/works-v8-onboarding-state.test.cjs', expected: 12, category: 'C28 Core Backend' },
  { file: 'backend/tests/org-membership-security.test.cjs', expected: 5, category: 'C28 Core Backend' },
  { file: 'backend/tests/school-import-contact-privacy.test.cjs', expected: 6, category: 'C28 Core Backend' },
  { file: 'backend/tests/admin-approval-integrity.test.cjs', expected: 6, category: 'C28 Core Backend' },
  { file: 'backend/tests/admin-cases.test.cjs', expected: 12, category: 'C28 Core Backend' },
  { file: 'backend/tests/admin-platform-scope.test.cjs', expected: 19, category: 'C28 Core Backend' },
  { file: 'backend/tests/c28-manager-grant-scope.test.cjs', expected: 3, category: 'C28 Core Backend' },
  { file: 'backend/tests/worker-application-public-reference.test.cjs', expected: 1, category: 'C28 Core Backend' },

  // 3 Codex C28 Role-Status & Reviewer-Safety Suites (21 tests)
  { file: 'backend/tests/admin-application-review-safety.test.cjs', expected: 5, category: 'Codex Role-Status & Safety' },
  { file: 'backend/tests/admin-public-application-reference.test.cjs', expected: 6, category: 'Codex Role-Status & Safety' },
  { file: 'backend/tests/my-howdi-role-status.test.cjs', expected: 10, category: 'Codex Role-Status & Safety' },

  // 3 Codex C28 Admin Review Queue Suites (9 tests)
  { file: 'backend/tests/admin-application-queue-query.test.cjs', expected: 2, category: 'Codex Admin Review Queues' },
  { file: 'backend/tests/admin-application-review-queue-contract.test.cjs', expected: 5, category: 'Codex Admin Review Queues' },
  { file: 'backend/tests/admin-application-review-queues.mock.test.cjs', expected: 2, category: 'Codex Admin Review Queues' },

  // 2 Customer Contract Suites (19 tests)
  { file: 'apps/customer/tests/my-howdi-role-center.test.mjs', expected: 12, category: 'Customer Contracts' },
  { file: 'apps/customer/tests/founder-auth-flow-source.test.mjs', expected: 7, category: 'Customer Contracts' },

  // 1 CW2 Admin Role Review Contract Suite (4 tests)
  { file: 'apps/admin/tests/role-review-contract.test.mjs', expected: 4, category: 'CW2 Admin Role Review Contract' },
];

console.log('================================================================');
console.log('  HOWDI C28 HARDENED RECONCILIATION RUNNER (21 SUITES / 137 TESTS)');
console.log('================================================================\n');

let allPassed = true;
let totalPassedCount = 0;
let totalExpectedCount = 0;
const results = [];
const rawLogs = [];

for (const suite of testSuites) {
  const filePath = path.join(repoRoot, suite.file);
  totalExpectedCount += suite.expected;
  rawLogs.push(`=== SUITE: ${suite.file} ===`);

  const start = Date.now();
  const res = spawnSync(process.execPath, [filePath], {
    cwd: repoRoot,
    encoding: 'utf8',
    env: {
      ...process.env,
      DATABASE_URL: process.env.DATABASE_URL || 'postgresql://howdi_local_owner@127.0.0.1:55439/howdi_customer_preview'
    }
  });
  const duration = Date.now() - start;
  rawLogs.push(res.stdout || '');
  if (res.stderr) rawLogs.push(`STDERR:\n${res.stderr}`);

  // Hard assertion: Process exit code must be 0
  const processOk = res.status === 0;

  // Hard assertion: Machine-readable test count MUST be present in stdout
  const totalMatch = (res.stdout || '').match(/ℹ tests (\d+)/);
  const passMatch = (res.stdout || '').match(/ℹ pass (\d+)/);
  const failMatch = (res.stdout || '').match(/ℹ fail (\d+)/);

  let parseError = null;
  let actualTotal = null;
  let actualPass = null;
  let actualFail = null;

  if (!totalMatch || !passMatch) {
    parseError = 'FATAL: Machine-readable test count summary (/ℹ tests (\\d+)/) was missing from runner output.';
  } else {
    actualTotal = parseInt(totalMatch[1], 10);
    actualPass = parseInt(passMatch[1], 10);
    actualFail = failMatch ? parseInt(failMatch[1], 10) : 0;

    if (actualTotal !== suite.expected) {
      parseError = `FATAL: Actual test count (${actualTotal}) does not match expected count (${suite.expected}).`;
    } else if (actualPass !== suite.expected) {
      parseError = `FATAL: Passed test count (${actualPass}) does not match expected count (${suite.expected}).`;
    } else if (actualFail > 0) {
      parseError = `FATAL: Suite reported ${actualFail} failure(s).`;
    }
  }

  const passed = processOk && !parseError;
  if (!passed) allPassed = false;
  if (passed) totalPassedCount += actualPass;

  results.push({
    file: suite.file,
    category: suite.category,
    expected: suite.expected,
    actualTotal,
    actualPass,
    passed,
    parseError,
    durationMs: duration
  });

  const mark = passed ? '✓ PASS' : '✗ FAIL';
  console.log(`[${mark}] ${suite.file}`);
  console.log(`       Category: ${suite.category} | Passed: ${actualPass ?? 0}/${suite.expected} | Duration: ${duration}ms`);
  if (!passed) {
    console.error(`       REASON FOR FAILURE: ${parseError || `Process exited with code ${res.status}`}`);
    if (res.stderr && res.stderr.trim()) console.error(`       STDERR: ${res.stderr.trim()}`);
  }
}

const summaryText = [
  '',
  '================================================================',
  '  HARDENED C28 RUNNER AUDIT SUMMARY',
  '================================================================',
  `Suites Executed:               ${testSuites.length}`,
  `Suites Fully Passing:          ${results.filter(r => r.passed).length}/${testSuites.length}`,
  `Expected Unique Tests:         ${totalExpectedCount}`,
  `Machine-Verified Passes:       ${totalPassedCount}`,
  `Overall Reconciliation Status: ${allPassed && totalPassedCount === totalExpectedCount ? `ALL ${totalExpectedCount} TESTS PASS (VERIFIED 100%)` : 'AUDIT FAILED'}`,
  '================================================================\n'
].join('\n');

console.log(summaryText);
rawLogs.push(summaryText);

// Save raw machine evidence to disk
const evidencePath = path.join(repoRoot, 'evidence', 'c28-runner-raw-execution.log');
try {
  fs.mkdirSync(path.dirname(evidencePath), { recursive: true });
  fs.writeFileSync(evidencePath, rawLogs.join('\n'), 'utf8');
  console.log(`Raw execution log saved to: ${evidencePath}`);
} catch (e) {
  console.error(`Failed to save raw execution log: ${e.message}`);
}

if (!allPassed || totalPassedCount !== totalExpectedCount) {
  process.exit(1);
}
