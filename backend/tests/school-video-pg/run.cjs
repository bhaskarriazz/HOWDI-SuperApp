#!/usr/bin/env node
// Runs the School video MVP suite in order. Each database-backed file resets the Organisation schema, so files run one at a time.
//   SCHOOL_VIDEO_TEST_APP_URL=... SCHOOL_VIDEO_TEST_MIGRATOR_URL=... node tests/school-video-pg/run.cjs
'use strict';
const { spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const dir = __dirname;
const files = fs.readdirSync(dir).filter((f) => /^\d{2}-.*\.test\.cjs$/.test(f)).sort().map((f) => path.join(dir, f));
const r = spawnSync(process.execPath, ['--test', '--test-concurrency=1', '--test-reporter=spec', ...files],
  { stdio: 'inherit', env: process.env });
process.exit(r.status === null ? 1 : r.status);
