'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createWorksV8Support } = require('../works-v8-support.cjs');

test('Works preview schema creates the ledger required by worker earnings', async () => {
  const statements = [];
  const support = createWorksV8Support({
    pool: { query: async (sql) => { statements.push(String(sql)); return { rows: [], rowCount: 0 }; } },
    sendJSON() {},
    getBody() {},
    getSessionUserFromRequest() {},
    rateLimit() {},
    mediaDir: path.join(__dirname, '.tmp'),
    sandboxEnabled: () => true,
  });
  await support.ensureSchema();
  const sql = statements.join('\n');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS howdi_v8_ledger/);
  assert.match(sql, /txn_code VARCHAR\(40\) NOT NULL UNIQUE/);
  assert.match(sql, /user_id BIGINT NOT NULL/);
  assert.match(sql, /CREATE INDEX IF NOT EXISTS howdi_v8_ledger_user_idx ON howdi_v8_ledger\(user_id, created_at DESC\)/);
});

test('worker availability is changed by POST and read through the worker profile', () => {
  const source = fs.readFileSync(path.join(__dirname, '../works-v8.cjs'), 'utf8');
  assert.match(source, /p === '\/api\/v8\/works\/worker\/me' && req\.method === 'GET'/);
  assert.match(source, /p === '\/api\/v8\/works\/worker\/status' && req\.method === 'POST'/);
  assert.match(source, /UPDATE works_workers SET availability_status=\$2, availability=\$2/);
  assert.doesNotMatch(source, /p === '\/api\/v8\/works\/worker\/status' && req\.method === 'GET'/);
});
