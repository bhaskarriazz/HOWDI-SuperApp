import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const home = read("../src/v8/connect/ConnectHomeV2.jsx");
const css = read("../src/v8/connect/connect-home-v2.css");
const actions = read("../src/v8/connect/PostActions.jsx");
const create = read("../src/v8/connect/CreateV2.jsx");
const server = read("../../../backend/server.js");
const connectHome = home.slice(0, home.indexOf("export function PostV2"));
const post = home.slice(home.indexOf("export function PostV2"));

test("V5 mounts the comment composer and thread directly inside the same feed post on all widths", () => {
  assert.match(connectHome, /onComment=\{\(\) => toggleContext\("comments", p.id\)\}/);
  assert.match(connectHome, /<article[\s\S]+?context\?\.kind === "comments" && context\.id === p.id && <PostV2 inlineComments[\s\S]+?<\/article>/);
  assert.match(post, /if \(inlineComments\) \{\s+return <PostInlinePanel title="Comments and replies"[\s\S]+?\}\s+return <PostInlinePanel title="Post"/);
  assert.doesNotMatch(post, /createPortal/);
  assert.doesNotMatch(home, /ch-comments-sheet|aria-modal="true"/);
});

test("inline panels support Escape, focus transfer and focus return without scrolling the Feed", () => {
  assert.match(actions, /event\.key !== "Escape" \|\| event\.nativeEvent\.isComposing/);
  assert.match(actions, /closeButton\?\.focus\(\{ preventScroll: true \}\)/);
  assert.match(actions, /opener\.focus\(\{ preventScroll: true \}\)/);
  assert.match(connectHome, /scrollMem\.current\[tab\] = rootRef\.current\?\.scrollTop/);
});

test("initial loading and failed comment requests never masquerade as an empty thread", () => {
  assert.match(post, /setCommentsLoadError\(e\.message \|\| "Comments could not load\."\)/);
  assert.match(post, /comments === null \? commentsLoadError[\s\S]*?role="alert"/);
  assert.match(post, /comments === null \?[\s\S]*?Preparing comments…/);
  assert.match(post, /comments !== null/);
  assert.match(post, /onClick=\{\(\) => loadC\(\)\}>\{page\.loading \? "Retrying…" : "Retry"\}/);
  assert.match(post, /page\.more && !commentsLoadError/);
});

test("reply and like actions reuse existing authenticated comment contracts", () => {
  assert.match(post, /\/api\/connect\/posts\/\$\{post\.id\}\/comments/);
  assert.match(post, /parent_comment_id: replyTo\.id/);
  assert.match(post, /!rootId && <button type="button" aria-label=\{`Reply to \$\{handle\}`\}[^>]*onClick=\{\(\) => beginReply\(c\)\}/);
  assert.match(post, /\/api\/connect\/comments\/\$\{encodeURIComponent\(id\)\}\/like/);
  assert.doesNotMatch(post, /\/api\/connect\/comments\/[^`]*emoji|quick-reaction/i);
});

test("UI reply controls match the backend's current one-level parent-comment contract", () => {
  const parentStart = server.indexOf("const parentRaw = body.parentCommentId ?? body.parent_comment_id;");
  assert.ok(parentStart >= 0, "comment-create route is present");
  const route = server.slice(parentStart, parentStart + 4000);
  assert.match(route, /c\.parent_comment_id IS NULL/, "reply parent must be a top-level comment");
  assert.match(route, /parent_comment_id\) VALUES\(\$1,\$2,\$3,\$4\)/, "reply persists its top-level parent relationship");
  assert.match(post, /!rootId && <button type="button" aria-label=\{`Reply to \$\{handle\}`\}/, "nested replies do not imply unsupported direct-to-reply threading");
});

test("inline panel uses the existing theme tokens and accounts for the dock and safe area", () => {
  assert.match(css, /\.ch \.ch-inline-panel\s*\{[^}]*background: var\(--z-page\)/s);
  assert.match(css, /\.ch \.ch-inline-panel \.ch-compose \{[^}]*env\(safe-area-inset-bottom\)/);
  assert.match(css, /\.ch \.ch-inline-panel \.ch-comments \{[^}]*overflow-y: auto/s);
  assert.doesNotMatch(css, /--teal\s*:|--spark\s*:/i);
});

test("author profiles, creation, repost, quote and share use the existing APIs within contextual panels", () => {
  assert.match(connectHome, /toggleContext\("profile", p.id\)/);
  assert.match(connectHome, /\/api\/connect\/public-profile\/username\//);
  assert.match(connectHome, /\/api\/connect\/profile\/username\/\$\{encodeURIComponent\(p.public_username\)\}\/follow/);
  assert.match(connectHome, /<CreateV2 inline sessionScope=\{sessionScope\} api=\{api\}/);
  assert.match(create, /const api = useCustomerApi\(sessionScope, send\)/);
  assert.match(create, /api\("\/api\/connect\/posts"/);
  assert.match(actions, /const Panel = inline \? PostInlinePanel : Sheet/);
  assert.match(actions, /sheet === "quote" && <Panel/);
  assert.match(actions, /p.audience_scope === "EVERYONE" && p.subscribers_only !== true/);
  assert.match(actions, /await navigator.share\(inline \? \{ title: "HOWDI", url \}/);
  assert.match(connectHome, /\/api\/connect\/posts\/\$\{p\.id\}\/save/);
  assert.doesNotMatch(connectHome, /post-collections|padStart\(12/);
});

test("Broadcast is presented as proposed and never substitutes populated For You rows", () => {
  assert.match(connectHome, /if \(tab === "broadcast"\) return \[\]/);
  assert.match(connectHome, /"Broadcast · proposed"/);
  assert.match(connectHome, /Broadcast posts and delivery are unavailable/);
});
