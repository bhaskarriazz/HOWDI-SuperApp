'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { createScheduledPostEdit } = require('../connect-scheduled-post-edit.cjs');

const REF = 'PST-TESTPOST1234';
const NOW = new Date('2026-11-25T12:00:00Z');
const FUTURE = '2026-11-26T12:00:00.000Z';
const owner = { session: { id: '7' } };
const command = (action, revision = 3, key = `synthetic-${action}`, date = FUTURE) => ({
  action, postRef: REF, idempotencyKey: key, body: {
    expected_revision: revision, ...(action === 'reschedule' ? { scheduled_for: date } : {}),
  },
});

function fixture(overrides = {}) {
  const model = {
    post: {
      id: '41', schedule_revision: 3, post_status: 'SCHEDULED', schedule_managed: true,
      schedule_published_at: null, scheduled_for: new Date('2026-11-25T11:00:00Z'),
      content: 'A synthetic post that is preserved on cancel', ...overrides,
    },
    receipts: new Map(), queries: [], failFinalization: false,
  };
  let tail = Promise.resolve();
  async function takeRowLock() {
    const previous = tail;
    let unlock;
    tail = new Promise((resolve) => { unlock = resolve; });
    await previous;
    return unlock;
  }
  async function workerCommit({ onLock, beforeCommit = Promise.resolve() } = {}) {
    const unlock = await takeRowLock();
    try {
      onLock?.();
      await beforeCommit;
      if (model.post.post_status !== 'SCHEDULED' || new Date(model.post.scheduled_for) > NOW) return false;
      Object.assign(model.post, { post_status: 'PUBLISHED', schedule_published_at: NOW,
        schedule_revision: model.post.schedule_revision + 1 });
      return true;
    } finally { unlock(); }
  }
  const service = createScheduledPostEdit({
    getSessionUserFromRequest: async (req) => req.session,
    pool: { async connect() {
      let release;
      let post;
      let receipts;
      return {
        async query(sql, args = []) {
          model.queries.push(sql);
          if (sql === 'BEGIN' || sql.startsWith('SET LOCAL')) return {};
          if (sql.includes('FOR UPDATE OF p')) {
            model.onOwnerLockAttempt?.();
            release = await takeRowLock();
            post = { ...model.post };
            receipts = new Map([...model.receipts].map(([key, value]) => [key, { ...value }]));
            assert.match(sql, /p\.user_id = \$2::bigint/);
            return { rows: args[0] === REF && args[1] === '7' ? [post] : [] };
          }
          if (sql.includes('SELECT payload_sha256')) {
            const value = receipts.get(args[1]);
            return { rows: value ? [value] : [] };
          }
          if (sql.includes('INSERT INTO public.howdi_connect_schedule_operations')) {
            if (receipts.has(args[1])) return { rowCount: 0 };
            receipts.set(args[1], { payload_sha256: args[2] });
            return { rowCount: 1 };
          }
          if (sql === 'SELECT pg_catalog.clock_timestamp() AS now') return { rows: [{ now: NOW }] };
          if (sql.includes('UPDATE public.howdi_community_posts')) {
            assert.match(sql, /post_status = 'SCHEDULED'/);
            assert.match(sql, /schedule_published_at IS NULL/);
            assert.match(sql, /schedule_revision = \$3::integer/);
            assert.match(sql, /WHEN \$4::timestamptz IS NULL THEN 'DRAFT'/);
            assert.doesNotMatch(sql, /\bDELETE\b|\bcontent\b/i);
            assert.equal(post.id, args[0]);
            assert.equal(args[1], '7');
            assert.equal(post.schedule_revision, args[2]);
            post.post_status = args[3] == null ? 'DRAFT' : 'SCHEDULED';
            post.schedule_revision++;
            post.scheduled_for = args[3];
            return { rows: [{
              result_status: post.post_status, result_revision: post.schedule_revision,
              result_scheduled_for: post.scheduled_for,
            }] };
          }
          if (sql.includes('UPDATE public.howdi_connect_schedule_operations')) {
            await model.beforeFinalize?.();
            if (model.failFinalization) return { rowCount: 0 };
            Object.assign(receipts.get(args[1]), {
              result_status: args[3], result_revision: args[4], result_scheduled_for: args[5], completed_at: NOW,
            });
            return { rowCount: 1 };
          }
          if (sql === 'COMMIT') {
            model.post = post;
            model.receipts = receipts;
            release();
            return {};
          }
          if (sql === 'ROLLBACK') {
            release?.();
            return {};
          }
          throw new Error('Unexpected query');
        },
        release() {},
      };
    } },
  });
  return { apply: service.apply, model, workerCommit };
}

test('cancellation keeps the post as a draft, clears only its schedule and returns the same receipt on retry', async () => {
  const { apply, model } = fixture();
  const before = model.post.content;
  const result = await apply(owner, command('cancel'));
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.post, { public_key: REF, post_status: 'DRAFT', revision: 4, scheduled_for: null, published_at: null });
  assert.equal(model.post.content, before);
  assert.equal((await apply(owner, command('cancel'))).body.replayed, true);
  assert.equal((await apply(owner, command('reschedule', 3, 'synthetic-cancel'))).body.code, 'IDEMPOTENCY_KEY_COLLISION');
  assert.equal(model.post.schedule_revision, 4);
  assert.equal(model.receipts.size, 1);
});

test('published and previously published rows return conflict without an update or receipt claim', async () => {
  for (const post of [
    { post_status: 'PUBLISHED', schedule_managed: false },
    { post_status: 'SCHEDULED', schedule_published_at: NOW },
  ]) {
    const { apply, model } = fixture(post);
    assert.deepEqual(await apply(owner, command('cancel')), { status: 409, body: { status: 'error', code: 'POST_ALREADY_PUBLISHED' } });
    assert.equal(model.receipts.size, 0);
    assert.ok(model.queries.every((sql) => !/^\s*(UPDATE|INSERT)\b/.test(sql)));
  }
});

test('when publication holds the row first, a concurrent cancel returns a publication conflict', async () => {
  const { apply, model, workerCommit } = fixture();
  let allowPublish;
  const commitGate = new Promise((resolve) => { allowPublish = resolve; });
  let worker;
  await new Promise((onLock) => { worker = workerCommit({ onLock, beforeCommit: commitGate }); });
  let cancellation;
  await new Promise((onAttempt) => {
    model.onOwnerLockAttempt = onAttempt;
    cancellation = apply(owner, command('cancel'));
  });
  allowPublish();
  assert.equal(await worker, true);
  assert.equal((await cancellation).body.code, 'POST_ALREADY_PUBLISHED');
  assert.equal(model.post.post_status, 'PUBLISHED');
  assert.equal(model.post.schedule_published_at, NOW);
});

test('cancellation or rescheduling ahead of a waiting worker prevents publication at the old instant', async () => {
  for (const action of ['cancel', 'reschedule']) {
    const { apply, model, workerCommit } = fixture();
    let allowEdit;
    const editGate = new Promise((resolve) => { allowEdit = resolve; });
    let edit;
    await new Promise((finalizing) => {
      model.beforeFinalize = async () => { finalizing(); await editGate; };
      edit = apply(owner, command(action));
    });
    const worker = workerCommit();
    allowEdit();
    const result = await edit;
    assert.equal(result.status, 200);
    assert.equal(await worker, false);
    assert.equal(model.post.schedule_revision, 4);
    assert.equal(model.post.schedule_published_at, null);
    assert.equal(model.post.scheduled_for, action === 'cancel' ? null : FUTURE);
    assert.equal((await apply(owner, command('reschedule', 3, 'different-operation'))).status, 409);
  }
});

test('receipt finalization failure rolls back the post edit and permits retry using the original key', async () => {
  const { apply, model } = fixture();
  model.failFinalization = true;
  assert.equal((await apply(owner, command('cancel'))).body.code, 'SCHEDULE_RECEIPT_UNAVAILABLE');
  assert.equal(model.post.post_status, 'SCHEDULED');
  assert.equal(model.post.schedule_revision, 3);
  assert.equal(model.receipts.size, 0);
  model.failFinalization = false;
  assert.equal((await apply(owner, command('cancel'))).status, 200);
});

test('signed-out, other-account, legacy, stale and past-date requests fail without durable effects', async () => {
  const cases = [
    [{}, {}, command('cancel'), 401, 'SIGN_IN_REQUIRED'],
    [{}, { session: { id: '8' } }, command('cancel'), 404, 'POST_NOT_FOUND'],
    [{ schedule_managed: false }, owner, command('cancel'), 409, 'SCHEDULE_NOT_MANAGED'],
    [{}, owner, command('cancel', 2), 409, 'SCHEDULE_VERSION_CONFLICT'],
    [{}, owner, command('reschedule', 3, 'past-time', NOW.toISOString()), 400, 'INVALID_SCHEDULE_TIME'],
  ];
  for (const [row, actor, input, status, code] of cases) {
    const { apply, model } = fixture(row);
    const result = await apply(actor, input);
    assert.equal(result.status, status);
    assert.equal(result.body.code, code);
    assert.equal(model.post.schedule_revision, 3);
    assert.equal(model.receipts.size, 0);
  }
});
