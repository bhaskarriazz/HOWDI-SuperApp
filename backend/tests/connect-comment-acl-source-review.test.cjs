'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const migration = fs.readFileSync(path.join(__dirname, '../migrations/0043_connect_comment_lifecycle.up.sql'), 'utf8');
const server = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');
const review = fs.readFileSync(path.join(__dirname, '../../docs/security/CONNECT-COMMENT-DATABASE-BOUNDARY-REVIEW.md'), 'utf8');

test('0043 comment reactions use the actual likes/mentions tables and record the current runtime grants', () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.howdi_connect_comment_likes/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.howdi_connect_comment_mentions/);
  assert.match(migration, /GRANT SELECT,INSERT,DELETE ON TABLE public\.howdi_connect_comment_likes TO howdi_b0_runtime/);
  assert.match(migration, /GRANT SELECT,INSERT,DELETE ON TABLE public\.howdi_connect_comment_mentions TO howdi_b0_runtime/);
  assert.match(migration, /GRANT INSERT \(post_id,user_id,content,parent_comment_id\), UPDATE \(content,edited_at,deleted_at\)/);
});

test('source review does not mislabel route checks or parent trigger as RLS', () => {
  assert.doesNotMatch(migration, /ENABLE ROW LEVEL SECURITY|FORCE ROW LEVEL SECURITY|CREATE POLICY/i);
  assert.match(review, /These are application authorization checks, not database RLS/);
  assert.match(review, /a shared PostgreSQL login can set a custom setting itself/);
  assert.match(review, /Database remediation: NO-GO pending trusted identity-context design and disposable PostgreSQL evidence/);
});

test('comment actor attribution is taken from the authenticated server session in the implementation', () => {
  const start = server.indexOf('COMMENT_SCHEMA_REQUIRED');
  assert.notEqual(start, -1, 'comment lifecycle route exists');
  const commentCreate = server.slice(start, start + 12000);
  assert.match(commentCreate, /getSessionUserFromRequest\(req\)/);
  assert.match(commentCreate, /const userId\s*=\s*Number\(sessionUser\.id\)/);
  assert.match(commentCreate, /body\.userId!=null&&Number\(body\.userId\)!==userId\)return sendJSON\(res,403/,
    'a legacy caller-supplied actor hint is rejected unless it matches the session');
  assert.match(commentCreate, /INSERT INTO howdi_community_comments\(post_id,user_id,content,parent_comment_id\)/);
  assert.match(commentCreate, /INSERT INTO howdi_connect_comment_mentions\(comment_id,mentioned_user_id,public_username\)/);
  assert.match(commentCreate, /\[postId,userId,content,parentId\]/, 'comment actor bind parameter is the session-derived userId');
});
