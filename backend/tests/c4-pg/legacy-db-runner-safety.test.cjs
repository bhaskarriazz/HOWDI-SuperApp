'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const fs = require('node:fs');
const path = require('node:path');
const gate = require('./legacy-db-runner-gate.cjs');
const G = require('./target-guard.cjs');

const setupUrl = (host = G.TARGET.host, port = G.TARGET.port, role = 'howdi_c4_cluster_admin', database = 'postgres') =>
  `postgresql://${role}:synthetic%40password@${host}:${port}/${database}`;

test('legacy database-create/drop runners require approved maintenance target then fail closed', () => {
  for (const [suite, key] of [['AUTHZ', 'AUTHZ_SETUP_PG_URL'], ['WORKER', 'WORKER_SETUP_PG_URL'], ['LEARN', 'LEARN_SETUP_PG_URL']]) {
    assert.throws(() => gate.rejectUntilMigrated(suite, { [key]: setupUrl() }), /C4_SCHEMA_BOOTSTRAP_NOT_AVAILABLE/);
    assert.throws(() => gate.rejectUntilMigrated(suite, { [key]: setupUrl('remote.invalid') }), /HOST_REGRESSION_PG_URL/);
    assert.throws(() => gate.rejectUntilMigrated(suite, { [key]: setupUrl(G.TARGET.host, 5432) }), /PORT_REGRESSION_PG_URL/);
    assert.throws(() => gate.rejectUntilMigrated(suite, { [key]: setupUrl(G.TARGET.host, G.TARGET.port, 'postgres') }), /ROLE_REGRESSION_PG_URL/);
    assert.throws(() => gate.rejectUntilMigrated(suite, { [key]: setupUrl(), PGHOST: 'remote.invalid' }), /AMBIENT_PGHOST/);
  }
});

test('named database-create/drop runners and direct helpers stop before pg and child-process modules load', () => {
  const fixtures = [
    ['../adm-authz-pg/run.cjs', 'AUTHZ_SETUP_PG_URL'],
    ['../worker-pg/run.cjs', 'WORKER_SETUP_PG_URL'],
    ['../worker-pg/lib.cjs', 'WORKER_SETUP_PG_URL'],
    ['../learn-e2e/run.cjs', 'LEARN_SETUP_PG_URL'],
    ['../learn-e2e/lib.cjs', 'LEARN_SETUP_PG_URL'],
  ];
  const envKeys = [...new Set(fixtures.map(([, key]) => key).concat(G.AMBIENT_LIBPQ))];
  const oldEnv = new Map(envKeys.map((key) => [key, process.env[key]]));
  const originalLoad = Module._load;
  const blocked = [];
  for (const key of envKeys) delete process.env[key];
  try {
    for (const [file, envKey] of fixtures) {
      process.env[envKey] = setupUrl();
      Module._load = function (request, parent, isMain) {
        if (['pg', 'node:child_process', 'child_process'].includes(request)) {
          blocked.push(request);
          throw new Error(`FORBIDDEN_MODULE:${request}`);
        }
        return originalLoad.call(this, request, parent, isMain);
      };
      const resolved = require.resolve(file); delete require.cache[resolved];
      assert.throws(() => require(resolved), /C4_SCHEMA_BOOTSTRAP_NOT_AVAILABLE/);
      delete require.cache[resolved];
      delete process.env[envKey];
    }
    assert.deepEqual(blocked, []);
  } finally {
    Module._load = originalLoad;
    for (const [key, value] of oldEnv) if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});

test('legacy runner guards appear before database and destructive operations in source', () => {
  const files = ['../adm-authz-pg/run.cjs', '../worker-pg/run.cjs', '../worker-pg/lib.cjs',
    '../learn-e2e/run.cjs', '../learn-e2e/lib.cjs'];
  for (const file of files) {
    const source = fs.readFileSync(path.join(__dirname, file), 'utf8');
    const guardAt = source.indexOf('rejectUntilMigrated(');
    assert.ok(guardAt >= 0, `${file}: missing fail-closed guard`);
    for (const operation of ["require('pg')", 'new Pool', 'CREATE DATABASE', 'DROP DATABASE', 'spawn(']) {
      const at = source.indexOf(operation);
      if (at >= 0) assert.ok(guardAt < at, `${file}: guard must precede ${operation}`);
    }
  }
});
