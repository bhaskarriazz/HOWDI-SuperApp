'use strict';

const assert = require('node:assert/strict');
const { bestEffortAuditWrite, safeErrorCode } = require('../audit-write-contract.cjs');

async function main() {
  const tests = [];
  const check = (name, fn) => tests.push([name, fn]);
  let writes = 0;
  check('success', async () => {
  const ok = await bestEffortAuditWrite({
    label: 'identity-audit',
    write: async () => { writes += 1; },
    logger: { error() { throw new Error('logger must not be needed on success'); } }
  });
  assert.deepEqual(ok, { ok: true });
  assert.equal(writes, 1);
  });

  const diagnostics = [];
  check('failure-redaction', async () => {
  const failure = await bestEffortAuditWrite({
    label: 'vibe-safety-preferences',
    write: async () => { throw Object.assign(new Error('secret-token-should-not-leak'), { code: '23505', detail: 'token=secret-token-should-not-leak' }); },
    logger: { error(...args) { diagnostics.push(args); } }
  });
  assert.deepEqual(failure, { ok: false, code: 'CONSTRAINT' });
  assert.equal(diagnostics.length, 1);
  assert.deepEqual(diagnostics[0], ['[audit-write-best-effort-failed] vibe-safety-preferences', 'CONSTRAINT']);
  assert.doesNotMatch(JSON.stringify(diagnostics), /secret-token|token=/i);
  });

  check('unknown-code', async () => {
  const unknown = await bestEffortAuditWrite({
    label: 'identity-audit',
    write: async () => { throw new Error('raw database details'); },
    logger: { error(...args) { diagnostics.push(args); } }
  });
  assert.deepEqual(unknown, { ok: false, code: 'DB_ERROR' });
  });
  check('logger-failure', async () => {
  const loggerFailure = await bestEffortAuditWrite({
    label: 'vibe-safety-preferences',
    write: async () => { throw new Error('db down'); },
    logger: { error() { throw new Error('logger down'); } }
  });
  assert.deepEqual(loggerFailure, { ok: false, code: 'DB_ERROR' });
  });
  check('validation', async () => {
  assert.equal(safeErrorCode({ code: 'secret-token-shaped-code' }), 'DB_ERROR');
  assert.equal(safeErrorCode({ code: '42P01' }), 'SCHEMA_MISSING');
  await assert.rejects(() => bestEffortAuditWrite({ label: 'x' }), /write must be a function/);
  });

  let passed = 0;
  for (const [, test] of tests) { await test(); passed += 1; }
  console.log(`audit-write-contract: ${passed}/${tests.length} PASS`);
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
