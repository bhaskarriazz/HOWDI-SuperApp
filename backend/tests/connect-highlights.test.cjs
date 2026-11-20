'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const highlights = require('../connect-highlights.cjs');

const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const migration = fs.readFileSync(path.join(__dirname, '..', 'migrations', '0042_connect_highlight_audience_management.up.sql'), 'utf8');

test('highlight title is bounded and control characters are removed', () => {
  assert.deepEqual(highlights.normalizeHighlightTitle('  My\n story\u0000  '), { ok: true, title: 'My story' });
  assert.equal(highlights.normalizeHighlightTitle('x'.repeat(200)).title.length, 120);
  assert.deepEqual(highlights.normalizeHighlightTitle('', ''), { ok: false, code: 'INVALID_HIGHLIGHT_TITLE' });
});

test('highlight patch accepts only explicit title and bounded non-negative order', () => {
  assert.deepEqual(highlights.normalizeHighlightPatch({ title: ' Summer ', sort_order: 2 }), { ok: true, title: 'Summer', sortOrder: 2 });
  assert.equal(highlights.normalizeHighlightPatch({ sort_order: -1 }).code, 'INVALID_HIGHLIGHT_ORDER');
  assert.equal(highlights.normalizeHighlightPatch({ user_id: 42 }).code, 'EMPTY_HIGHLIGHT_PATCH');
  assert.equal(highlights.normalizeHighlightPatch({}).code, 'EMPTY_HIGHLIGHT_PATCH');
});

test('highlight PATCH accepts K5E session context but still rejects unknown fields', () => {
  assert.equal(highlights.normalizeHighlightPatch({ title: 'Summer', userId: 7, user_id: 7 }).ok, true);
  assert.equal(highlights.normalizeHighlightPatch({ title: 'Summer', role: 'admin' }).code, 'INVALID_HIGHLIGHT_FIELDS');
});

test('highlight audience is allowlisted and defaults closed', () => {
  for (const audience of ['Everyone', 'Friends', 'Close friends', 'Only me']) assert.equal(highlights.normalizeHighlightAudience(audience), audience);
  assert.equal(highlights.normalizeHighlightAudience('public'), 'Only me');
});

test('highlight writes derive identity from session and enforce story ownership', () => {
  const route = source.slice(source.indexOf('if(req.method==="POST"&&pathname==="/api/connect/highlights")'), source.indexOf('// HOWDI CONNECT V6 — ENGAGEMENT + CREATOR GROWTH'));
  assert.match(route, /getSessionUserFromRequest\(req\)/);
  assert.match(route, /userId=Number\(sessionUser\.id\)/);
  assert.match(route, /body\.userId!=null&&Number\(body\.userId\)!==userId/);
  assert.match(route, /WHERE id=\$1 AND user_id=\$2/);
  assert.match(route, /source_audience/);
  assert.match(route, /ON CONFLICT/);
});

test('public profile highlights apply persisted audience, block and private-profile gates', () => {
  assert.match(source, /let highlights=\[\];[\s\S]{0,2500}source_audience='Everyone'/);
  assert.match(source, /source_audience='Friends'/);
  assert.match(source, /source_audience='Close friends'/);
  assert.match(source, /hs\.audience='Everyone'[\s\S]*hs\.audience='Friends'[\s\S]*hs\.audience='Close friends'/);
  assert.match(source, /k5ePrivateProfileOkSql\("h\.user_id","\$2::bigint"\)/);
  assert.match(source, /highlights,featured:[\s\S]{0,120}communities/);
});

test('migration refuses duplicate source-story highlights before adding idempotency index', () => {
  assert.match(migration, /GROUP BY user_id,source_story_id[\s\S]*COUNT\(\*\)>1/);
  assert.match(migration, /CREATE UNIQUE INDEX IF NOT EXISTS howdi_connect_highlights_source_story_uidx/);
});
