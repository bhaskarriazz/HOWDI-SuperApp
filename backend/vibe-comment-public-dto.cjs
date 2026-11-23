'use strict';

const SAFE_COMMENT_FIELDS = Object.freeze([
  'id', 'parent_comment_id', 'comment_text', 'edited_at', 'created_at',
]);

/** Build the public Vibe-comment response without database identity columns. */
function toPublicVibeComment(row, { creator = null, canDelete = false } = {}) {
  const comment = {};
  for (const field of SAFE_COMMENT_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(row || {}, field)) comment[field] = row[field];
  }
  const likes = Number(row?.like_count ?? 0);
  const replies = Number(row?.reply_count ?? 0);
  comment.like_count = Number.isFinite(likes) ? Math.max(0, likes) : 0;
  comment.reply_count = Number.isFinite(replies) ? Math.max(0, replies) : 0;
  comment.viewer_liked = row?.viewer_liked === true;
  // Project creator identity independently too: callers may pass a joined row
  // containing internal IDs, which must never leak through a nested object.
  if (creator && typeof creator === 'object') {
    comment.creator = {
      name: String(creator.name || 'HOWDI Creator'),
      username: String(creator.username || ''),
      avatar: String(creator.avatar || ''),
      verified: creator.verified === true,
      ...(creator.verifiedLabel ? { verifiedLabel: String(creator.verifiedLabel) } : {}),
      isSelf: creator.isSelf === true,
    };
  } else comment.creator = null;
  comment.canDelete = canDelete === true;
  return comment;
}

module.exports = { toPublicVibeComment, SAFE_COMMENT_FIELDS };
