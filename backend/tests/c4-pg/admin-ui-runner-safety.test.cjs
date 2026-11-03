'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { validateAdminUiRunner } = require('./admin-ui-runner-safety.cjs');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'howdi-admin-ui-guard-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const source = path.join(root, 'source');
  const checkout = path.join(root, 'disposable');
  const backend = path.join(checkout, 'backend');
  const runner = path.join(backend, 'tests', 'admin-ui-pg', 'org-review-e2e.cjs');
  const dist = path.join(checkout, 'dist');
  for (const dir of [path.join(source, '.git'), path.join(checkout, '.git'), path.dirname(runner), dist]) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(runner, '// synthetic fixture runner\n');
  const env = {
    ADMIN_UI_DATABASE: 'howdi_adminui_0123456789ab_preview',
    ADMIN_UI_TEST_PG_URL: 'postgres://howdi_c4_test_runner:synthetic@127.0.0.1:55433/howdi_adminui_0123456789ab_preview',
    ADMIN_UI_APP_PG_URL: 'postgres://howdi_c4_app:synthetic@127.0.0.1:55433/howdi_adminui_0123456789ab_preview',
    BASE: 'http://127.0.0.1:55123',
    C4_SOURCE_CHECKOUT_ROOT: source,
    C4_DISPOSABLE_CHECKOUT_ROOT: checkout,
    C4_DISPOSABLE_BACKEND_ROOT: backend,
    OTP_LOG: path.join(backend, '.dev-otp-log.jsonl'),
    DIST: dist,
    OUT: path.join(checkout, '.c4-output', 'admin-ui-org-review'),
  };
  return { root, source, checkout, backend, runner, dist, env };
}

test('Admin UI runner stays disabled after validating the approved disposable shape', (t) => {
  const f = fixture(t);
  assert.throws(() => validateAdminUiRunner(f.env, { runnerFile: f.runner, backendRoot: f.backend }),
    { code: 'SCHEMA_BOOTSTRAP_AND_SERVER_IDENTITY_UNVERIFIED' });
  assert.equal(fs.existsSync(f.env.OTP_LOG), false);
  assert.equal(fs.existsSync(f.env.OUT), false);
});

test('unsafe database and local HTTP targets fail before filesystem output is created', (t) => {
  const f = fixture(t);
  const badDb = { ...f.env, ADMIN_UI_TEST_PG_URL: 'postgres://postgres@db.example:5432/customer' };
  assert.throws(() => validateAdminUiRunner(badDb, { runnerFile: f.runner, backendRoot: f.backend }), /C4_TARGET_REJECTED/);
  const badHttp = { ...f.env, BASE: 'https://example.com' };
  assert.throws(() => validateAdminUiRunner(badHttp, { runnerFile: f.runner, backendRoot: f.backend }), /C4_TARGET_REJECTED/);
  assert.equal(fs.existsSync(f.env.OUT), false);
});

test('existing OTP evidence and pre-existing output are preserved and rejected', (t) => {
  const f = fixture(t);
  const priorOtp = Buffer.from('{"phone":"synthetic","code":"0000"}\n');
  fs.writeFileSync(f.env.OTP_LOG, priorOtp);
  assert.throws(() => validateAdminUiRunner(f.env, { runnerFile: f.runner, backendRoot: f.backend }), /C4_OTP_TARGET_REJECTED/);
  assert.deepEqual(fs.readFileSync(f.env.OTP_LOG), priorOtp);
  fs.unlinkSync(f.env.OTP_LOG);

  fs.mkdirSync(f.env.OUT, { recursive: true });
  const sentinel = path.join(f.env.OUT, 'preserve.txt'); fs.writeFileSync(sentinel, 'evidence');
  assert.throws(() => validateAdminUiRunner(f.env, { runnerFile: f.runner, backendRoot: f.backend }), { code: 'OUTPUT_ALREADY_EXISTS' });
  assert.equal(fs.readFileSync(sentinel, 'utf8'), 'evidence');
});

test('legacy runner rejects before loading pg, Playwright, or creating its output directory', (t) => {
  const repo = path.resolve(__dirname, '../../..');
  const runner = path.join(repo, 'backend/tests/admin-ui-pg/org-review-e2e.cjs');
  const probe = [
    "const Module=require('node:module'); const old=Module._load;",
    "Module._load=function(id,...args){if(id==='pg'||id==='playwright')throw new Error('UNSAFE_IMPORT:'+id);return old.call(this,id,...args)};",
    `try{require(${JSON.stringify(runner)});process.exit(9)}catch(e){if(String(e.code||'').startsWith('MISSING_'))process.exit(0);console.error(e.stack||e);process.exit(1)}`,
  ].join('');
  const run = spawnSync(process.execPath, ['-e', probe], { encoding: 'utf8', env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot } });
  assert.equal(run.status, 0, run.stderr || run.stdout);
});

test('source places safety gate before database/browser imports and output writes', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../admin-ui-pg/org-review-e2e.cjs'), 'utf8');
  const gate = source.indexOf('validateAdminUiRunner');
  assert.ok(gate >= 0);
  for (const marker of ["require('pg')", "require('playwright')", 'new Pool(', 'mkdirSync(OUT']) {
    assert.ok(source.indexOf(marker) > gate, `${marker} must follow preflight`);
  }
});
