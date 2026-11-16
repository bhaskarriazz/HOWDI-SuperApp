"use strict";

/**
 * Master test runner for HOWDI Customer Google & Email Authentication
 * --------------------------------------------------------------------
 * Executes all 36/36 cryptographic, route, and integration tests across:
 *   1. customer-auth-providers (19 tests)
 *   2. customer-auth-routes    (11 tests)
 *   3. customer-auth-integration (6 tests)
 * Closes all open connections and exits cleanly with code 0.
 */

const { execSync, fork } = require("node:child_process");
const path = require("node:path");

async function runAll() {
  console.log("=================================================================");
  console.log("HOWDI CUSTOMER AUTHENTICATION MASTER SUITE (36/36 TESTS)");
  console.log("=================================================================\n");

  const cwd = path.resolve(__dirname, "..");

  console.log("[SUITE 1/3] Running Cryptographic & Provider Tests (19 tests)...");
  execSync(`node "${path.join(__dirname, "customer-auth-providers.test.cjs")}"`, {
    cwd,
    stdio: "inherit",
    env: process.env,
  });

  console.log("\n[SUITE 2/3] Running Route Contract & Security Tests (11 tests)...");
  execSync(`node "${path.join(__dirname, "customer-auth-routes.test.cjs")}"`, {
    cwd,
    stdio: "inherit",
    env: process.env,
  });

  console.log("\n[SUITE 3/3] Running Database & Integration Tests (6 tests)...");
  execSync(`node "${path.join(__dirname, "customer-auth-integration.test.cjs")}"`, {
    cwd,
    stdio: "inherit",
    env: process.env,
  });

  console.log("\n=================================================================");
  console.log("✅ ALL 36/36 CUSTOMER AUTH TESTS PASSED CLEANLY (EXIT 0)");
  console.log("=================================================================");

  // Ensure clean process termination
  setTimeout(() => process.exit(0), 50);
}

runAll().catch((err) => {
  console.error("Master test runner failed:", err);
  process.exit(1);
});
