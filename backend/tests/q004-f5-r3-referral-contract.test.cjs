'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');

test('referral bootstrap repairs missing pending_referrals and status columns', () => {
  assert.match(source, /ADD COLUMN pending_referrals INTEGER NOT NULL DEFAULT 0/);
  assert.match(source, /ADD COLUMN status VARCHAR\(30\) NOT NULL DEFAULT 'INVITED'/);
  assert.match(source, /ALTER COLUMN pending_referrals TYPE INTEGER/);
});

test('referral invite handlers use explicit transactions', () => {
  const firstStart = source.indexOf('if(req.method==="POST" && pathname==="/api/referrals/invite")');
  const secondStart = source.indexOf('if(req.method==="POST" && pathname==="/api/referrals/invites")');
  const firstEnd = source.indexOf('if(req.method==="POST" && /^\\/api\\/referrals\\/\\d+\\/complete', firstStart);
  const secondEnd = source.indexOf('// =====================================================', secondStart + 1);
  assert.ok(firstStart >= 0 && secondStart > firstStart && firstEnd > firstStart && secondEnd > secondStart);
  const first = source.slice(firstStart, firstEnd);
  const second = source.slice(secondStart, secondEnd);
  for (const route of [first, second]) {
    assert.equal((route.match(/await client\.query\('BEGIN'\)/g) || []).length, 1);
    assert.equal((route.match(/await client\.query\('COMMIT'\)/g) || []).length, 1);
    assert.ok((route.match(/await client\.query\('ROLLBACK'\)/g) || []).length >= 1);
    assert.equal((route.match(/client\.release\(\)/g) || []).length, 1);
  }
  assert.match(first, /Referral invite is temporarily unavailable/);
  assert.match(second, /Referral invitation is temporarily unavailable/);
});

test('referral failures expose only bounded diagnostics', () => {
  assert.match(source, /\[REFERRAL_INVITE_FAILED\]/);
  assert.match(source, /\[REFERRAL_INVITES_FAILED\]/);
});
