'use strict';

const fs = require('node:fs');
const path = require('node:path');

const OUTPUT_ROOT_NAME = 'howdi-q012c-legacy-regression-disposable';
function reject(code) { const e = new Error(`LEGACY_REGRESSION_REJECTED:${code}`); e.code = code; throw e; }
function normalized(p) { const value = path.resolve(p); return process.platform === 'win32' ? value.toLowerCase() : value; }
function within(child, parent) {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

// Read-only: validates all paths and existence constraints but creates no files.
function validateOutputTargets({ repoRoot, outputRoot, outPath, logsPath, fsApi = fs }) {
  for (const [key, value] of Object.entries({ repoRoot, outputRoot, outPath, logsPath })) {
    if (typeof value !== 'string' || !value.trim() || !path.isAbsolute(value)) reject(`INVALID_${key.toUpperCase()}`);
  }

  let repo; let root; let rootStat;
  try {
    repo = fsApi.realpathSync(repoRoot);
    rootStat = fsApi.lstatSync(outputRoot);
    root = fsApi.realpathSync(outputRoot);
  } catch { reject('OUTPUT_ROOT_UNAVAILABLE'); }
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) reject('OUTPUT_ROOT_NOT_REAL_DIRECTORY');
  if (normalized(root) !== normalized(outputRoot)) reject('OUTPUT_ROOT_NOT_CANONICAL');
  if (path.basename(root) !== OUTPUT_ROOT_NAME) reject('OUTPUT_ROOT_NOT_DEDICATED');
  if (within(normalized(root), normalized(repo)) || within(normalized(repo), normalized(root))) reject('OUTPUT_OVERLAPS_REPOSITORY');
  const forbiddenSegments = new Set(['evidence', 'handoffs', 'outputs', 'artifacts', 'playwright-report', 'test-results']);
  if (root.split(/[\\/]+/).some((part) => forbiddenSegments.has(part.toLowerCase()))) reject('OUTPUT_ROOT_IS_EVIDENCE_PATH');

  const out = path.resolve(outPath); const logs = path.resolve(logsPath);
  const runDir = path.dirname(out);
  if (path.dirname(runDir) !== root || path.basename(out) !== 'summary.json') reject('OUTPUT_FILE_PATH');
  if (path.dirname(logs) !== runDir || path.basename(logs) !== 'logs') reject('LOG_PATH');
  if (!/^run-[A-Za-z0-9][A-Za-z0-9._-]{7,63}$/.test(path.basename(runDir))) reject('RUN_DIRECTORY_NAME');
  try {
    fsApi.lstatSync(runDir);
    reject('RUN_DIRECTORY_EXISTS');
  } catch (error) {
    if (error && error.code === 'RUN_DIRECTORY_EXISTS') throw error;
    if (!error || error.code !== 'ENOENT') reject('RUN_DIRECTORY_NOT_VERIFIABLY_ABSENT');
  }
  return Object.freeze({ repoRoot: repo, outputRoot: root, runDir, outPath: out, logsPath: logs });
}

function createOutputTargets(targets, fsApi = fs) {
  fsApi.mkdirSync(targets.runDir, { recursive: false });
  fsApi.mkdirSync(targets.logsPath, { recursive: false });
}

module.exports = { OUTPUT_ROOT_NAME, validateOutputTargets, createOutputTargets };
