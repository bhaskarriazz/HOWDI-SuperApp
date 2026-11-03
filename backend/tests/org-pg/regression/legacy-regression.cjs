#!/usr/bin/env node
'use strict';

// Safety preflight for the legacy base/head regression driver.
// The historical G1 child tools write fixed repository artifacts; the G2
// child runners currently use one connection identity for both database
// creation and application access. Neither path is safe to execute until its
// output and restricted-role boundaries have been independently corrected.
// This entrypoint therefore validates a proposed disposable target and output
// location, then fails closed without loading `pg`, spawning children, or
// creating files. Do not restore execution without a separately reviewed fix.

const fs = require('node:fs');
const path = require('node:path');
const c4 = require('../../c4-pg/target-guard.cjs');
const safety = require('./legacy-regression-safety.cjs');

function arg(name) {
  const flag = `--${name}`;
  const indexes = process.argv.reduce((all, value, index) => value === flag ? [...all, index] : all, []);
  if (indexes.length !== 1 || !process.argv[indexes[0] + 1] || process.argv[indexes[0] + 1].startsWith('--')) {
    throw new Error(`LEGACY_REGRESSION_ARGUMENT_${name.toUpperCase()}`);
  }
  return process.argv[indexes[0] + 1];
}

function main() {
  const repoRoot = path.resolve(arg('repo'));
  const label = arg('label');
  const outPath = arg('out');
  const logsPath = arg('logs');
  const groups = arg('groups');
  if (!['base', 'head'].includes(label)) throw new Error('LEGACY_REGRESSION_LABEL');
  if (groups !== 'g2') throw new Error('LEGACY_G1_OUTPUTS_NOT_ISOLATED');

  // Validate every caller-controlled target before any dependency that can
  // connect, spawn, create a directory, or mutate evidence is loaded.
  c4.validateLegacyRegressionTarget(process.env);
  const output = safety.validateOutputTargets({ repoRoot,
    outputRoot: process.env.C4_REGRESSION_OUTPUT_ROOT, outPath, logsPath });
  if (fs.existsSync(path.join(output.repoRoot, 'backend', '.env'))) throw new Error('LEGACY_REGRESSION_DOTENV_FORBIDDEN');

  // The old children are not yet independently safe: K5A/K5B can drop a DB
  // even when CREATE failed, and K5B loads repository .env. No child execution
  // is permitted until those runners gain separate setup/runtime roles,
  // collision-safe cleanup, and their own mandatory target guards.
  throw new Error('LEGACY_REGRESSION_CHILD_RUNNERS_NOT_ISOLATED');
}

try {
  main();
} catch (error) {
  // Codes contain no URL, credential, filesystem contents, or caller input.
  console.error(error && error.code && /^C4_TARGET_REJECTED:/.test(error.message)
    ? error.message
    : error && /^LEGACY_[A-Z0-9_]+$/.test(error.message) ? error.message : 'LEGACY_REGRESSION_REJECTED');
  process.exitCode = 1;
}
