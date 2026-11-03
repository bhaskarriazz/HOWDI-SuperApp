#!/usr/bin/env node
'use strict';

// K5B remains disabled until its schema bootstrap is separate from the
// restricted HTTP application role. This runner deliberately does not load
// dotenv, pg, or child_process; it validates the approved C4 three-role
// contract and then fails closed pending a reviewed bootstrap path.
const { validateRunnerTargets } = require('../c4-pg/legacy-runner-guard.cjs');
validateRunnerTargets('K5B', process.env);
throw new Error('C4_SCHEMA_BOOTSTRAP_NOT_AVAILABLE');
