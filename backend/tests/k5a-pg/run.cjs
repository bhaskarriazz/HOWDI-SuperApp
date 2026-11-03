#!/usr/bin/env node
'use strict';

// K5A remains disabled until its schema bootstrap is separate from the
// restricted HTTP application role. Validate the approved three-role target
// contract first, then stop before loading pg, spawning server.js, or mutating
// any database. Do not restore execution without a reviewed bootstrap path.
const { validateRunnerTargets } = require('../c4-pg/legacy-runner-guard.cjs');
validateRunnerTargets('K5A', process.env);
throw new Error('C4_SCHEMA_BOOTSTRAP_NOT_AVAILABLE');
