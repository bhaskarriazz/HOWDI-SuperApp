import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const shared = readFileSync(new URL("../src/v8/founder-flow/FounderVibeCommentsLayout.jsx", import.meta.url), "utf8");
const styles = readFileSync(new URL("../src/v8/founder-flow/founder-vibe-comments.css", import.meta.url), "utf8");
const stories = readFileSync(new URL("../src/components/HowdiStoriesV8.jsx", import.meta.url), "utf8");
const server = readFileSync(new URL("../../../backend/server.js", import.meta.url), "utf8");

test("legacy Connect post discussions use the session-scoped shared comments panel and existing API", () => {
  assert.match(app, /FounderVibeCommentsPanel\s+vibe=\{connectCommentPost\}[\s\S]*?contentLabel="CONNECT DISCUSSION"/);
  assert.match(app, /connectCommentDraftsRef\.current\.clear\(\)[\s\S]*?\}, \[connectSessionBoundary\]\)/);
  assert.match(app, /maxCommentLength: 1000/);
  assert.match(app, /loadComments: async \(\{ vibe, cursor \}\) => \{[\s\S]*?request\(`\/api\/connect\/posts\/\$\{encodeURIComponent\(vibe\.id\)\}\/comments\?/);
  assert.match(app, /parentCommentId: parentCommentId \|\| null/);
  assert.match(app, /\/api\/connect\/comments\/\$\{encodeURIComponent\(row\.id\)\}\/like/);
  assert.match(app, /\/api\/connect\/profile\/username\/\$\{encodeURIComponent/);
  assert.doesNotMatch(app, /reportComment\s*:/);
});

test("shared comment controls are controller-gated and fail closed when comment permission is off", () => {
  assert.match(shared, /controller\?\.commentsAllowed === true/);
  assert.match(shared, /result\?\.allowComments === "boolean"/);
  assert.match(shared, /canReply=\{canCreate\}/);
  assert.match(shared, /controller\?\.reportComment === "function"/);
  assert.match(shared, /data-edited|fvc-edited/);
  assert.match(shared, /maxLength=\{maxCommentLength\}/);
  assert.match(shared, /setDraftValue\(event\.target\.value/);
});

test("the standalone Connect panel receives its requested theme and Story actions stay session-bound", () => {
  assert.match(shared, /function CommentsPanel\(\{[^}]*theme = "light"/);
  assert.match(shared, /className=\{`fvc-panel is-\$\{theme === "dark" \? "dark" : "light"\}/);
  assert.match(styles, /\.fvc-panel\.is-dark\{--fvc-panel:#101d2c/);
  assert.match(styles, /\.fvc-panel\.is-light\{--fvc-panel:#fff/);
  assert.match(app, /if\(!currentUser\|\|!connectSessionBoundary\)\{setConnectNotice\("Please login to react to stories\."\)/);
  assert.match(app, /if\(connectFeedBoundaryRef\.current!==boundary\)return;\s*updateConnectStoryLocal\(story\.id,\{viewer_reaction/);
  assert.match(app, /if\(connectFeedBoundaryRef\.current!==boundary\)return;\s*updateConnectStoryLocal\(story\.id,\{reply_count/);
});

test("Story reaction controls match the four reactions accepted by the backend", () => {
  assert.match(server, /!\['❤️','👏','🔥','✨'\]\.includes\(reaction\)/);
  for (const reaction of ["❤️", "👏", "🔥", "✨"]) assert.match(stories, new RegExp(reaction));
  assert.match(stories, /const compact = \(n\) => \{ if \(n == null \|\| n === "" \|\| !Number\.isFinite\(Number\(n\)\)\) return null/);
  assert.match(stories, /compact\(current\.reaction_count\) != null/);
  assert.match(stories, /const result = await onReply\(current, text\); if \(result !== false\) setReply\(""\)/);
  assert.match(app, /connectStoryReactionPendingRef/);
  assert.match(app, /viewer_reaction:d\.reaction\|\|null,reaction_count:Number\(d\.reaction_count\|\|0\)/);
});

test("Story public comments, floating public activity and direct DM delivery remain unclaimed without contracts", () => {
  assert.doesNotMatch(server, /\/api\/connect\/stories\/[^\n]*\/comments/);
  assert.doesNotMatch(server, /\/api\/connect\/stories\/[^\n]*\/activity/);
  const replyInsert = server.indexOf("howdi_connect_story_replies");
  assert.ok(replyInsert > 0, "Story replies are stored by the current story-reply handler");
  const replyRoute = server.slice(replyInsert - 1800, replyInsert + 1000);
  assert.doesNotMatch(replyRoute, /INSERT INTO howdi_connect_messages|INSERT INTO howdi_connect_conversations/);
});
