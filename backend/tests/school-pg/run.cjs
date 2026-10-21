#!/usr/bin/env node
// Runs the School OS acceptance suite in order (one file at a time; each file resets the schema and migrates from scratch).
//   . /tmp/howdi-school-rt/env.sh && node backend/tests/school-pg/run.cjs
'use strict';
const { spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const dir = __dirname;
const files = fs.readdirSync(dir).filter((f) => /^\d{2}-.*\.test\.cjs$/.test(f)).sort().map((f) => path.join(dir, f));
if (!files.length) { console.error('no School OS test files found'); process.exit(2); }
const args = ['--test', '--test-concurrency=1', '--test-reporter=spec', ...files];
if (process.env.SCHOOL_TEST_REPORT) args.splice(2, 1, '--test-reporter=spec', '--test-reporter-destination=stdout', '--test-reporter=junit', `--test-reporter-destination=${process.env.SCHOOL_TEST_REPORT}`);
const r = spawnSync(process.execPath, args, { stdio: 'inherit', env: process.env });
process.exit(r.status === null ? 1 : r.status);
