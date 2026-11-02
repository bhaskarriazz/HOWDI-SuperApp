#!/usr/bin/env node
// Runs the Organisation OS Slice 0 acceptance suite in order (one file at a time; each file resets the org schema).
//   ORG_TEST_APP_URL=... ORG_TEST_MIGRATOR_URL=... [ORG_TEST_SUPERUSER_URL=...] node backend/tests/org-pg/run.cjs
'use strict';
const { spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const c4Guard = require('../c4-pg/target-guard.cjs');
const targets = c4Guard.validateOrganisationTargets(process.env);
const testEnv = c4Guard.isolatedServerEnv({ NODE_ENV: 'test', ORG_TEST_APP_URL: targets.appUrl,
  ORG_TEST_MIGRATOR_URL: targets.migratorUrl,
  ...(targets.setupUrl ? { ORG_TEST_SUPERUSER_URL: process.env.ORG_TEST_SUPERUSER_URL } : {}),
  ...(process.env.ORG_TEST_INCLUDE_MIGRATIONS ? { ORG_TEST_INCLUDE_MIGRATIONS: process.env.ORG_TEST_INCLUDE_MIGRATIONS } : {}) });

const dir = __dirname;
const files = fs.readdirSync(dir).filter((f) => /^\d{2}-.*\.test\.cjs$/.test(f)).sort().map((f) => path.join(dir, f));
const args = ['--test', '--test-concurrency=1', '--test-reporter=spec', ...files];
if (process.env.ORG_TEST_REPORT) args.splice(2, 1, '--test-reporter=spec', '--test-reporter-destination=stdout', '--test-reporter=junit', `--test-reporter-destination=${process.env.ORG_TEST_REPORT}`);
const r = spawnSync(process.execPath, args, { stdio: 'inherit', env: testEnv });
process.exit(r.status === null ? 1 : r.status);
