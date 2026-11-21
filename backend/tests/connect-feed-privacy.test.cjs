'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const commentPolicy = require('../connect-comment-policy.cjs');

const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8').replace(/\r\n/g, '\n');
const publicColumnsStart = source.indexOf('const K5E_POST_PUBLIC_COLUMNS = [');
const publicColumnsEnd = source.indexOf('function connectPostPublicColumns', publicColumnsStart);
assert.notEqual(publicColumnsStart, -1, 'post public projection exists');
assert.notEqual(publicColumnsEnd, -1, 'post public projection ends');
const publicColumns = source.slice(publicColumnsStart, publicColumnsEnd);
const feedStart = source.indexOf('if (req.method === "GET" && pathname === "/api/connect/feed")');
const feedEnd = source.indexOf('if (req.method === "POST" && pathname === "/api/connect/posts")', feedStart);
assert.notEqual(feedStart, -1, 'feed route exists');
assert.notEqual(feedEnd, -1, 'feed route ends');
const feed = source.slice(feedStart, feedEnd);

test('Connect public post projections omit internal user identities and collaborator ids', () => {
  assert.doesNotMatch(publicColumns, /"(?:user_id|collaborator_user_id|howdi_id|identity_uuid|master_id)"/);
  const mainSelectStart = feed.indexOf('SELECT\n');
  const mainSelectEnd = feed.indexOf('FROM howdi_community_posts p\n', mainSelectStart);
  assert.notEqual(mainSelectStart, -1);
  assert.notEqual(mainSelectEnd, -1);
  const selectList = feed.slice(mainSelectStart, mainSelectEnd).replace(/--.*$/gm, "");
  assert.doesNotMatch(selectList, /^\s*p\.(?:user_id|collaborator_user_id)\s*,?$/m);
  assert.doesNotMatch(selectList, /\bp\.(?:quiz_correct_index|quiz_explanation|best_answer_comment_id)\b/);
  assert.match(feed, /AS is_mine/, 'the server-projected ownership flag replaces browser identity comparison');
  assert.match(feed, /public_username/, 'public author handles remain available');
});

test('session-bound App feed is render-gated and stale requests cannot write after a boundary switch', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', '..', 'apps', 'customer', 'src', 'App.jsx'), 'utf8');
  assert.match(app, /connectPostsBoundary === connectSessionBoundary \? connectPosts : \[\]/);
  assert.match(app, /connectFeedBoundaryRef\.current === requestBoundary/);
  assert.match(app, /if \(!isCurrentRequest\(\)\) return;\s*setConnectPosts\(data\.posts \|\| \[\]\);\s*setConnectPostsBoundary\(requestBoundary\);/);
  assert.match(app, /inFlight\.controller\?\.abort\(\)/);
  assert.match(app, /legacyPosts=\{connectPostsForSession\}/);
});

test('quote retries preserve the same operation and payload only within their session boundary', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', '..', 'apps', 'customer', 'src', 'App.jsx'), 'utf8');
  assert.match(app, /connectQuoteOperations=useRef\(new Map\(\)\)/);
  assert.match(app, /connectQuoteOperationKey=\(boundary,postId\)=>/);
  assert.match(app, /connectQuoteOperations\.current\.clear\(\)/);
  assert.match(app, /connectQuotePostBoundary===connectSessionBoundary/);
  assert.match(app, /connectQuoteOperations\.current\.set\(key,operation\)/);
  assert.match(app, /quoteText:operation\.text,client_operation_id:operation\.id/);
  assert.match(app, /disabled=\{Boolean\(activeConnectQuoteOperation\?\.submitted\)\}/);
});

test('comment mentions are bounded to avoid unbounded per-comment lookup work', () => {
  const accepted = Array.from({ length: commentPolicy.MAX_COMMENT_MENTIONS }, (_, i) => `@member${String(i).padStart(2, '0')}`).join(' ');
  const rejected = `${accepted} @member10`;
  assert.equal(commentPolicy.validateMentionCount(accepted).ok, true);
  assert.equal(commentPolicy.validateMentionCount(rejected).ok, false);
  assert.equal(commentPolicy.validateMentionCount(rejected).count, commentPolicy.MAX_COMMENT_MENTIONS + 1);
});

test('password-change failures log only a sanitized database error code', () => {
  const start = source.indexOf('Change password error:');
  assert.notEqual(start, -1);
  const window = source.slice(start, start + 180);
  assert.match(window, /\{ code: error\?\.code \|\| "UNKNOWN" \}/);
  assert.doesNotMatch(window, /console\.error\([^\n]*,\s*error\s*\)/);
});

test('Profile Studio reads and writes are bound to the authenticated account and omit account ids', () => {
  const start = source.indexOf('if(req.method==="GET"&&pathname==="/api/connect/profile-studio")');
  const end = source.indexOf('if(req.method==="POST"&&pathname==="/api/connect/profile-featured")', start);
  const writeStart = source.indexOf('if(req.method==="POST"&&pathname==="/api/connect/profile-projects")');
  const writeEnd = source.indexOf('if(req.method==="GET"&&pathname==="/api/connect/follow-requests")', writeStart);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  assert.notEqual(writeStart, -1);
  assert.notEqual(writeEnd, -1);
  const routes = source.slice(start, end);
  const writes = source.slice(writeStart, writeEnd);
  assert.match(routes, /const sessionUser=await getSessionUserFromRequest\(req\)/);
  assert.match(routes, /const uid=Number\(sessionUser\.id\),requestedUserId=url\.searchParams\.get\("userId"\)/);
  assert.match(routes, /requestedUserId&&Number\(requestedUserId\)!==uid/);
  assert.doesNotMatch(routes, /SELECT\s+(?:fr|v)\.\*/);
  assert.match(routes, /SELECT u\.full_name,cp\.public_username[^`]+v\.visit_count FROM/);
  assert.match(routes, /SELECT u\.full_name,cp\.public_username[^`]+fr\.created_at FROM/);
  assert.match(routes, /k5eOmit\([^\n]+"blocked_user_id"\)/);
  assert.match(routes, /k5eOmit\([^\n]+"friend_user_id"\)/);
  assert.match(writes, /getSessionUserFromRequest\(req\)/);
  assert.match(writes, /RETURNING id,title,description,project_url,media_data,created_at/);
  assert.match(writes, /RETURNING id,role_title,organization,start_date,end_date,is_current,description,created_at/);
  assert.match(writes, /RETURNING id,institution,program,field_of_study,start_year,end_year,is_current,created_at/);
  assert.match(writes, /RETURNING id,skill_name,created_at/);
  const app = fs.readFileSync(path.join(__dirname, '..', '..', 'apps', 'customer', 'src', 'App.jsx'), 'utf8');
  assert.doesNotMatch(app, /openConnectPublicProfile\(\{id:v\.viewer_user_id\}\)/);
  assert.match(app, /openConnectPublicProfile\(\{public_username:v\.public_username\}\)/);
  assert.match(app, /connectProfileStudioBoundary===connectSessionBoundary/);
  assert.match(app, /connectProfileStudioRequestRef\.current\.controller\?\.abort\(\)/);
  assert.match(app, /connectFeedBoundaryRef\.current===boundary/);
});

test('Profile Safety self-read ignores another account and enforces its active session', () => {
  const start = source.indexOf('if(req.method==="GET"&&pathname==="/api/connect/profile-safety")');
  const end = source.indexOf('if(req.method==="POST"&&/^\\/api\\/connect\\/live', start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const route = source.slice(start, end);
  assert.match(route, /getSessionUserFromRequest\(req\)/);
  assert.match(route, /const uid=Number\(sessionUser\.id\)/);
  assert.match(route, /requestedUserId&&Number\(requestedUserId\)!==uid/);
});
