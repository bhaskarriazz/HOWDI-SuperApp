'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseQueueQuery, statusCounts, pagination } = require('../admin-application-queue-query.cjs');

test('queue query defaults, status all, bounded pagination and allowlisted sorting', () => {
  const base = (q) => new URLSearchParams(q);
  assert.deepEqual(parseQueueQuery(base(''), { statuses: ['submitted'], defaultStatus: 'submitted' }), {
    ok: true, status: 'submitted', statusFilter: 'submitted', search: '', sort: 'createdAt', order: 'DESC', page: 1, pageSize: 25, offset: 0,
  });
  assert.equal(parseQueueQuery(base('status=all&q=%20Asha%20&page=2&pageSize=10&sort=name&order=asc'), {
    statuses: ['submitted'], sorts: ['createdAt', 'name'],
  }).offset, 10);
  assert.equal(parseQueueQuery(base('page=0'), {}).ok, false);
  assert.equal(parseQueueQuery(base('pageSize=101'), {}).code, 'INVALID_PAGINATION');
  assert.equal(parseQueueQuery(base('sort=created_at;drop%20table'), { sorts: ['createdAt'] }).code, 'INVALID_SORT');
  assert.equal(parseQueueQuery(base('order=sideways'), {}).code, 'INVALID_ORDER');
  assert.equal(parseQueueQuery(base('status=suspended'), { statuses: ['submitted'] }).code, 'INVALID_STATUS');
  assert.equal(parseQueueQuery(base(`q=${'x'.repeat(101)}`), {}).code, 'INVALID_SEARCH');
});

test('status counts preserve zero states and ignore malformed count rows', () => {
  assert.deepEqual(statusCounts([{ s: 'submitted', n: '3' }, { s: 'approved', n: 1 }, { s: 'ignored', n: -2 }], ['submitted', 'approved', 'rejected']), {
    submitted: 3, approved: 1, rejected: 0,
  });
  assert.deepEqual(pagination({ page: 2, pageSize: 10 }, 21), { page: 2, pageSize: 10, total: 21, totalPages: 3 });
});
