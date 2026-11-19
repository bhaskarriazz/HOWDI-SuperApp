import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dashboardMetric } from '../src/screens/dashboard-metric.mjs';

test('dashboard only uses zero when the API returns a zero or an empty queue', () => {
  for (const invalid of [undefined, null, false, '', ' ', -1, Infinity, {}, 'bad']) {
    assert.deepEqual(dashboardMetric(invalid), { value: '—', hint: 'Unavailable' });
  }
  for (const zero of [0, '0', []]) assert.deepEqual(dashboardMetric(zero), { value: 0, hint: '' });
});

test('dashboard shows a saturated queue count as a lower bound', () => {
  assert.deepEqual(dashboardMetric(Array(99).fill({}), 100), { value: 99, hint: '' });
  assert.equal(dashboardMetric(Array(100).fill({}), 100).value, '100+');
});
