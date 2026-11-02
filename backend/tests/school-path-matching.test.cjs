'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { matchPath } = require('../school/school-routes-v8.cjs');

test('School dynamic path segments decode once when they remain a single segment', () => {
  assert.deepEqual(matchPath('GET', '/students/:no', 'GET', '/students/STU-ABC234'), { no: 'STU-ABC234' });
  assert.deepEqual(matchPath('GET', '/years/:name/activate', 'GET', '/years/2026-27/activate'), { name: '2026-27' });
});

test('School dynamic path segments reject malformed encodings and encoded separators as 400 INVALID_PATH', () => {
  for (const segment of ['%', '%E0%A4%A', 'A%2FB', 'A%2fB', 'A%5CB']) {
    assert.throws(
      () => matchPath('GET', '/students/:no', 'GET', `/students/${segment}`),
      (error) => error.http === 400 && error.code === 'INVALID_PATH',
      segment,
    );
  }
});

test('School path matcher still does not match unsupported methods or segment counts', () => {
  assert.equal(matchPath('GET', '/students/:no', 'POST', '/students/STU-ABC234'), null);
  assert.equal(matchPath('GET', '/students/:no', 'GET', '/students/STU-ABC234/extra'), null);
});
