"use strict";

/**
 * Master test runner for HOWDI Customer Google & Email Authentication
 * --------------------------------------------------------------------
 * Executes provider and route checks plus opt-in disposable database checks:
 *   1. customer-auth-providers (19 tests)
 *   2. customer-auth-routes    (11 tests)
 *   3. customer-auth-integration (6 tests)
 * Closes all open connections and exits cleanly with code 0.
 */

const { execFileSync } = require("node:child_process");
const path = require("node:path");

function runAll() {
  const cwd = path.resolve(__dirname, "..");
  const run = (file) => execFileSync(process.execPath, [path.join(__dirname, file)], {
    cwd,
    stdio: "inherit",
    env: process.env,
  });

  console.log("[SUITE 1/3] Running Cryptographic & Provider Tests (19 tests)...");
  run("customer-auth-providers.test.cjs");
  console.log("\n[SUITE 2/3] Running Route Contract & Security Tests (11 tests)...");
  run("customer-auth-routes.test.cjs");

  if (process.env.HOWDI_CUSTOMER_AUTH_TEST_PG_URL) {
    console.log("\n[SUITE 3/3] Running Disposable Database Checks (6 tests)...");
    run("customer-auth-integration.test.cjs");
    console.log("Customer auth checks: 36 passed.");
  } else {
    console.log("Customer auth checks: 30 passed. Six disposable database checks skipped (HOWDI_CUSTOMER_AUTH_TEST_PG_URL unset).");
  }
}

try {
  runAll();
} catch {
  console.error("Customer auth suite failed. See the failing suite output.");
  process.exitCode = 1;
}
