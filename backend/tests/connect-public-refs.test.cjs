'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { attachTypedPublicKeys } = require('../connect-public-refs.cjs');
const fs = require('node:fs');
const path = require('node:path');

test('public post and Article rows receive only matching validated typed keys', async () => {
  const calls = [];
  const result = await attachTypedPublicKeys([
    { id: 1, post_type: 'POST' }, { id: 2, post_type: 'ARTICLE' }, { id: 3, post_type: 'POST' },
  ], async (type, keys) => {
    calls.push({ type, keys });
    return type === 'POST'
      ? new Map([['1', 'PST-ABCDEF123456'], ['3', 'ART-AAAAAA111111']])
      : new Map([['2', 'ART-123456ABCDEF']]);
  });
  assert.deepEqual(calls, [
    { type: 'POST', keys: ['1', '3'] }, { type: 'ARTICLE', keys: ['2'] },
  ]);
  assert.deepEqual(result.map((row) => row.public_key), ['PST-ABCDEF123456', 'ART-123456ABCDEF', null]);
  assert.equal(result[0].id, 1);
});

test('reference store failure does not take the projection offline or fabricate a key from a numeric row ID', async () => {
  const result = await attachTypedPublicKeys([{ id: 42, post_type: 'POST' }], async () => { throw new Error('store unavailable'); });
  assert.equal(result[0].public_key, null);
});

test('feed and public/own profile post projections use the typed reference issuer', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(source, /attachTypedPublicKeys\(result\.rows, connectHomeK5A\._internal\.issueRefs\)/);
  assert.match(source, /attachTypedPublicKeys\(recentPostRows,connectHomeK5A\._internal\.issueRefs\)/);
  assert.match(source, /attachTypedPublicKeys\(articleRows,connectHomeK5A\._internal\.issueRefs,\(\)=>"ARTICLE"\)/);
  assert.match(source, /attachTypedPublicKeys\(postRows,connectHomeK5A\._internal\.issueRefs\)/);
  assert.match(source, /attachTypedPublicKeys\(savedRows,connectHomeK5A\._internal\.issueRefs\)/);
});
