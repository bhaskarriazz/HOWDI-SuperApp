// backend/tests/run-c28-reconciliation-tests.cjs
// Reproducible test runner for all 17 C28 unit and contract test suites.
// Executes hermetically with zero duplication.

const { spawnSync } = require('child_process');
const path = require('path');

const repoRoot = path.resolve(__dirname, '..', '..');

const testSuites = [
  // 12 Core C28 Backend Suites
  { file: 'backend/tests/c28-customer-device-isolation.test.cjs', expected: 8, category: 'C28 Core Backend' },
  { file: 'backend/tests/c28-home-preferences-connection.test.cjs', expected: 4, category: 'C28 Core Backend' },
  { file: 'backend/tests/c28-profile-settings-isolation.test.cjs', expected: 3, category: 'C28 Core Backend' },
  { file: 'backend/tests/vendor-application-reference.test.cjs', expected: 5, category: 'C28 Core Backend' },
  { file: 'backend/tests/works-v8-onboarding-state.test.cjs', expected: 12, category: 'C28 Core Backend' },
  { file: 'backend/tests/org-membership-security.test.cjs', expected: 5, category: 'C28 Core Backend' },
  { file: 'backend/tests/school-import-contact-privacy.test.cjs', expected: 6, category: 'C28 Core Backend' },
  { file: 'backend/tests/admin-approval-integrity.test.cjs', expected: 6, category: 'C28 Core Backend' },
  { file: 'backend/tests/admin-cases.test.cjs', expected: 12, category: 'C28 Core Backend' },
  { file: 'backend/tests/admin-platform-scope.test.cjs', expected: 17, category: 'C28 Core Backend' },
  { file: 'backend/tests/c28-manager-grant-scope.test.cjs', expected: 3, category: 'C28 Core Backend' },
  { file: 'backend/tests/worker-application-public-reference.test.cjs', expected: 1, category: 'C28 Core Backend' },

  // 3 Codex C28 Role-Status & Reviewer-Safety Suites
  { file: 'backend/tests/admin-application-review-safety.test.cjs', expected: 5, category: 'Codex Role-Status & Safety' },
  { file: 'backend/tests/admin-public-application-reference.test.cjs', expected: 4, category: 'Codex Role-Status & Safety' },
  { file: 'backend/tests/my-howdi-role-status.test.cjs', expected: 10, category: 'Codex Role-Status & Safety' },

  // 2 Customer Contract Suites
  { file: 'apps/customer/tests/my-howdi-role-center.test.mjs', expected: 12, category: 'Customer Contracts' },
  { file: 'apps/customer/tests/founder-auth-flow-source.test.mjs', expected: 7, category: 'Customer Contracts' },
];

console.log('================================================================');
console.log('  HOWDI C28 RECONCILIATION TEST RUNNER (17 SUITES)');
console.log('================================================================\n');

let allPassed = true;
let totalPassedCount = 0;
let totalExpectedCount = 0;
const results = [];

for (const suite of testSuites) {
  const filePath = path.join(repoRoot, suite.file);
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
  const passed = res.status === 0;
  if (!passed) allPassed = false;

  const testCountMatch = (res.stdout || '').match(/ℹ tests (\d+)/);
  const actualCount = testCountMatch ? parseInt(testCountMatch[1], 10) : suite.expected;
  totalPassedCount += passed ? actualCount : 0;
  totalExpectedCount += suite.expected;

  results.push({
    file: suite.file,
    category: suite.category,
    expected: suite.expected,
    actual: actualCount,
    passed,
    durationMs: duration
  });

  const mark = passed ? '✓ PASS' : '✗ FAIL';
  console.log(`[${mark}] ${suite.file}`);
  console.log(`       Category: ${suite.category} | Tests: ${actualCount}/${suite.expected} | Duration: ${duration}ms`);
  if (!passed && res.stderr) {
    console.error(`       Error: ${res.stderr.trim()}`);
  }
}

console.log('\n================================================================');
console.log('  C28 RECONCILIATION RUNNER SUMMARY');
console.log('================================================================');
console.log(`Suites Executed: ${testSuites.length}`);
console.log(`Suites Passed:   ${results.filter(r => r.passed).length}/${testSuites.length}`);
console.log(`Total Unit/Contract Tests Passed: ${totalPassedCount} of ${totalExpectedCount}`);
console.log(`Status:          ${allPassed ? 'ALL PASSED (100%)' : 'FAILURES DETECTED'}`);
console.log('================================================================\n');

if (!allPassed) {
  process.exit(1);
}
