'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { validateOutputTargets, OUTPUT_ROOT_NAME } = require('./legacy-regression-safety.cjs');

function fixture({ rootMode = 'directory', runExists = false, rootPath = null } = {}) {
  const repo = path.resolve(process.cwd(), 'legacy-regression-source-checkout');
  const root = path.resolve(rootPath || path.join(path.dirname(repo), OUTPUT_ROOT_NAME));
  const runDir = path.join(root, 'run-20261103-abcd1234');
  const outPath = path.join(runDir, 'summary.json');
  const logsPath = path.join(runDir, 'logs');
  const effects = { writes: 0, removals: 0 };
  const fsApi = {
    realpathSync(p) { return path.resolve(p); },
    lstatSync(p) {
      if (path.resolve(p) === root) return { isDirectory: () => rootMode === 'directory', isSymbolicLink: () => rootMode === 'symlink' };
      if (path.resolve(p) === runDir && runExists) return { isDirectory: () => true, isSymbolicLink: () => false };
      const e = new Error('missing'); e.code = 'ENOENT'; throw e;
    },
    mkdirSync() { effects.writes += 1; },
    rmSync() { effects.removals += 1; },
  };
  return { repo, root, runDir, outPath, logsPath, effects, fsApi };
}

test('accepts only a new run directory under a dedicated external output root, without writing', () => {
  const f = fixture();
  const result = validateOutputTargets({ repoRoot: f.repo, outputRoot: f.root, outPath: f.outPath, logsPath: f.logsPath, fsApi: f.fsApi });
  assert.equal(result.runDir, f.runDir);
  assert.deepEqual(f.effects, { writes: 0, removals: 0 });
});

test('rejects output inside repo, canonical evidence locations, and an unapproved root', () => {
  const f = fixture();
  const inside = fixture({ rootPath: path.join(f.repo, OUTPUT_ROOT_NAME) });
  assert.throws(() => validateOutputTargets({ repoRoot: inside.repo, outputRoot: inside.root,
    outPath: inside.outPath, logsPath: inside.logsPath, fsApi: inside.fsApi }), /OUTPUT_OVERLAPS_REPOSITORY/);
  const evidence = fixture({ rootPath: path.resolve(path.dirname(f.repo), 'evidence', OUTPUT_ROOT_NAME) });
  assert.throws(() => validateOutputTargets({ repoRoot: evidence.repo, outputRoot: evidence.root,
    outPath: evidence.outPath, logsPath: evidence.logsPath, fsApi: evidence.fsApi }), /OUTPUT_ROOT_IS_EVIDENCE_PATH/);
  const wrongRoot = fixture({ rootPath: path.join(path.dirname(f.root), 'ordinary-temp') });
  assert.throws(() => validateOutputTargets({ repoRoot: wrongRoot.repo, outputRoot: wrongRoot.root,
    outPath: wrongRoot.outPath, logsPath: wrongRoot.logsPath, fsApi: wrongRoot.fsApi }), /OUTPUT_ROOT_NOT_DEDICATED/);
  assert.deepEqual(f.effects, { writes: 0, removals: 0 });
  assert.deepEqual(inside.effects, { writes: 0, removals: 0 });
  assert.deepEqual(evidence.effects, { writes: 0, removals: 0 });
  assert.deepEqual(wrongRoot.effects, { writes: 0, removals: 0 });
});

test('rejects symlink roots, existing run evidence, and mismatched output paths', () => {
  const symlink = fixture({ rootMode: 'symlink' });
  assert.throws(() => validateOutputTargets({ repoRoot: symlink.repo, outputRoot: symlink.root,
    outPath: symlink.outPath, logsPath: symlink.logsPath, fsApi: symlink.fsApi }), /OUTPUT_ROOT_NOT_REAL_DIRECTORY/);
  const exists = fixture({ runExists: true });
  assert.throws(() => validateOutputTargets({ repoRoot: exists.repo, outputRoot: exists.root,
    outPath: exists.outPath, logsPath: exists.logsPath, fsApi: exists.fsApi }), /RUN_DIRECTORY_EXISTS/);
  const mismatch = fixture();
  assert.throws(() => validateOutputTargets({ repoRoot: mismatch.repo, outputRoot: mismatch.root,
    outPath: path.join(mismatch.runDir, 'old-summary.json'), logsPath: mismatch.logsPath, fsApi: mismatch.fsApi }), /OUTPUT_FILE_PATH/);
  assert.deepEqual(symlink.effects, { writes: 0, removals: 0 });
  assert.deepEqual(exists.effects, { writes: 0, removals: 0 });
  assert.deepEqual(mismatch.effects, { writes: 0, removals: 0 });
});

test('legacy driver performs no output writes or repository cleanup', () => {
  const source = fs.readFileSync(path.join(__dirname, 'legacy-regression.cjs'), 'utf8');
  assert.doesNotMatch(source, /rmSync|cpSync/);
  assert.doesNotMatch(source, /writeFileSync|openSync|mkdirSync/);
  assert.doesNotMatch(source, /REGRESSION_NODE_PATH|\.env`/);
});
