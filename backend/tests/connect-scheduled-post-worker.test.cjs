'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { createScheduledPostWorker } = require('../connect-scheduled-post-worker.cjs');

const database = 'howdi_schedule_isolated_test_preview';
const role = 'howdi_connect_schedule_worker';
const config = {
  NODE_ENV: 'test',
  HOWDI_CONNECT_SCHEDULE_WORKER: '1',
  HOWDI_PREVIEW_SANDBOX: '1',
  HOWDI_PREVIEW_DB_ALLOWLIST: database,
  HOWDI_CONNECT_SCHEDULE_WORKER_DATABASE: database,
  HOWDI_CONNECT_SCHEDULE_WORKER_DATABASE_OID: '10001',
};
const target = {
  database, database_oid: '10001', login_role: role, runtime_role: role,
  restricted: true, server_host: '127.0.0.1', server_port: 55433,
};
const source = (path) => readFileSync(join(__dirname, '..', path), 'utf8');
const storage = source('schema-proposals/connect-scheduled-posts-v1.sql');
const worker = source('schema-proposals/connect-scheduled-post-worker-v1.sql');

function fixture({ env = config, actual = target, publish = async () => 2, failCommit = false } = {}) {
  const events = [];
  const pool = { async connect() {
    events.push('connect');
    return {
      async query(sql, params) {
        if (sql.includes('FROM pg_catalog.pg_database')) {
          events.push('probe');
          return { rows: [actual] };
        }
        if (sql.includes('public.howdi_connect_publish_due_v1')) {
          assert.equal(sql, 'SELECT public.howdi_connect_publish_due_v1($1::integer) AS published');
          events.push(['publish', params[0]]);
          return { rows: [{ published: await publish() }] };
        }
        events.push(sql);
        if (sql === 'COMMIT' && failCommit) throw new Error('synthetic lost commit acknowledgment');
        return {};
      },
      release() { events.push('release'); },
    };
  } };
  return { events, worker: createScheduledPostWorker({ pool, env }) };
}

test('import and disabled, production, unapproved, or protected configuration never open a pool connection', async () => {
  for (const env of [{}, { ...config, NODE_ENV: 'production' },
    { ...config, HOWDI_CONNECT_SCHEDULE_WORKER: '0' }, { ...config, HOWDI_PREVIEW_DB_ALLOWLIST: '' },
    ...['howdi_b0_preview', 'howdi_org_q004_preview', 'cw2_q004_wave5_20261115_preview'].map((name) => ({
      ...config, HOWDI_PREVIEW_DB_ALLOWLIST: name, HOWDI_CONNECT_SCHEDULE_WORKER_DATABASE: name,
    }))]) {
    const f = fixture({ env });
    assert.deepEqual(await f.worker.runOnce(), { status: 'disabled', code: 'SCHEDULE_WORKER_DISABLED' });
    assert.deepEqual(f.events, []);
  }
});

test('wrong live database, login, OID, privilege, or port stops before mutation', async () => {
  for (const change of [
    { database: 'howdi_b0_preview' }, { database_oid: '10002' },
    { login_role: 'howdi_b0_dba' }, { runtime_role: 'howdi_b0_runtime' },
    { restricted: false }, { server_port: 5432 }, { server_host: '192.0.2.8' },
  ]) {
    const f = fixture({ actual: { ...target, ...change } });
    assert.equal((await f.worker.runOnce()).code, 'SCHEDULE_WORKER_TARGET_MISMATCH');
    assert.deepEqual(f.events, ['connect', 'probe', 'release']);
  }
});

test('only bounded ticks reach the function and a successful result requires commit', async () => {
  const f = fixture();
  const denied = await f.worker.runOnce({ limit: 26 });
  assert.equal(denied.code, 'SCHEDULE_WORKER_CONFIGURATION_INVALID');
  assert.deepEqual(f.events, []);
  assert.deepEqual(await f.worker.runOnce({ limit: 5 }), { status: 'ok', published: 2 });
  assert.deepEqual(f.events, ['connect', 'probe', 'BEGIN ISOLATION LEVEL READ COMMITTED',
    "SET LOCAL statement_timeout = '15s'", "SET LOCAL lock_timeout = '2s'", ['publish', 5], 'COMMIT', 'release']);
});

test('SQL failure, invalid receipt or uncertain commit returns no success and rolls back or releases', async () => {
  for (const f of [
    fixture({ publish: async () => { const error = Error('private diagnostic'); error.code = '42501'; throw error; } }),
    fixture({ publish: async () => 51 }),
    fixture({ failCommit: true }),
  ]) {
    const result = await f.worker.runOnce();
    assert.equal(result.status, 'blocked');
    assert.doesNotMatch(JSON.stringify(result), /private diagnostic|synthetic lost/);
    assert.deepEqual(f.events.slice(-2), ['ROLLBACK', 'release']);
  }
});

test('overlapping calls on one instance do not start another tick', async () => {
  let finish;
  let first;
  await new Promise((start) => {
    const f = fixture({ publish: () => new Promise((resolve) => { finish = resolve; start(f); }) });
    first = f.worker.runOnce();
  }).then(async (f) => {
    assert.equal((await f.worker.runOnce()).code, 'SCHEDULE_WORKER_BUSY');
    finish(0);
  });
  assert.deepEqual(await first, { status: 'ok', published: 0 });
});

test('proposal locks the same post as cancel, verifies current authority, and commits one publication transition', () => {
  const edit = source('connect-scheduled-post-edit.cjs');
  assert.match(edit, /FOR UPDATE OF p FOR SHARE OF u/);
  assert.match(edit, /schedule_published_at IS NULL/);
  assert.match(worker, /ORDER BY p\.scheduled_for, p\.id LIMIT p_limit FOR UPDATE OF p SKIP LOCKED/);
  assert.match(worker, /FOR SHARE OF u SKIP LOCKED[\s\S]+FOR SHARE OF e SKIP LOCKED[\s\S]+UPDATE public\.howdi_community_posts/);
  assert.match(worker, /e\.revision = picked\.schedule_revision[\s\S]+publish_authority IS TRUE AND e\.revoked_at IS NULL/);
  assert.match(worker, /SET post_status = 'PUBLISHED', scheduled_for = NULL, schedule_published_at = released_at/);
  assert.match(worker, /p\.schedule_revision = picked\.schedule_revision[\s\S]+released_at < approval_deadline/);
  assert.match(worker, /session_user <> 'howdi_connect_schedule_worker'/);
  assert.match(worker, /SECURITY DEFINER SET search_path = pg_catalog, pg_temp/);
  assert.match(worker, /REVOKE ALL ON FUNCTION public\.howdi_connect_publish_due_v1\(integer\) FROM PUBLIC;/);
  assert.doesNotMatch(source('server.js'), /connect-scheduled-post-worker|howdi_connect_publish_due_v1/);
});

test('unapplied storage defaults old rows out, keeps approval revision-bound and fences unsupported poll changes', () => {
  assert.match(storage, /schedule_managed boolean NOT NULL DEFAULT false/);
  assert.match(storage, /PRIMARY KEY \(post_id, revision\)/);
  assert.match(storage, /PRIMARY KEY \(owner_user_id, key_sha256\)/);
  assert.match(storage, /NEW\.schedule_revision := OLD\.schedule_revision \+ 1/);
  assert.match(storage, /WHERE p\.id = NEW\.post_id FOR UPDATE/);
  assert.doesNotMatch(storage, /CREATE ROLE|GRANT\s|UPDATE public\.howdi_community_posts/);
  for (const sql of [storage, worker]) {
    assert.match(sql, /howdi_b0_preview/);
    assert.match(sql, /howdi\.schedule_proposal_database_oid/);
    assert.match(sql, /pg_control_system/);
  }
});
