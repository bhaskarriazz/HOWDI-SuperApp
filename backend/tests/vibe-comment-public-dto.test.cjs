'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { toPublicVibeComment, SAFE_COMMENT_FIELDS } = require('../vibe-comment-public-dto.cjs');

test('public Vibe comment contains supported interaction fields but no internal account identity', () => {
  const dto = toPublicVibeComment({
    id: 'comment-1', user_id: 'private-user-id', vibe_id: 'vibe-1', status: 'active',
    comment_text: 'Hello', parent_comment_id: null, edited_at: null, created_at: '2026-11-24T00:00:00Z',
    like_count: '2', reply_count: 1, viewer_liked: true,
  }, { creator: { username: 'sample', userId: 'private-user-id' }, canDelete: true });

  assert.deepEqual(Object.keys(dto), [...SAFE_COMMENT_FIELDS, 'like_count', 'reply_count', 'viewer_liked', 'creator', 'canDelete']);
  assert.equal(dto.id, 'comment-1');
  assert.equal(dto.creator.username, 'sample');
  assert.equal(dto.canDelete, true);
  for (const key of ['user_id', 'vibe_id', 'status', 'owner_user_id', 'internal_user_id']) {
    assert.equal(Object.hasOwn(dto, key), false, `${key} must not be exposed`);
  }
  assert.equal(Object.hasOwn(dto.creator, 'userId'), false, 'public creator identity must not contain an internal user id');
});

test('public Vibe comment DTO normalizes counts and permissions conservatively', () => {
  const dto = toPublicVibeComment({ id: 'comment-2', like_count: -1, reply_count: 'invalid', viewer_liked: 1 }, { canDelete: 1 });
  assert.equal(dto.like_count, 0);
  assert.equal(dto.reply_count, 0);
  assert.equal(dto.viewer_liked, false);
  assert.equal(dto.canDelete, false);
});
