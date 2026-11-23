import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const home = read("../src/v8/connect/ConnectHomeV2.jsx");
const css = read("../src/v8/connect/connect-home-v2.css");
const server = read("../../../backend/server.js");
const connectHome = home.slice(0, home.indexOf("export function PostV2"));
const post = home.slice(home.indexOf("export function PostV2"));

test("feed comments use the focused sheet only at mobile/tablet widths and preserve the mounted feed", () => {
  assert.match(connectHome, /commentsOnly: typeof window !== "undefined" && window\.matchMedia\("\(max-width: 820px\)"\)\.matches/);
  assert.match(connectHome, /onClose=\{\(\) => setView\(null\)\}/);
  assert.match(connectHome, /view\?\.kind === "post" && <PostV2/);
  assert.match(post, /data-connect-comments-sheet=\{commentsOnly \? "true" : undefined\}/);
  assert.match(post, /aria-modal="true"/);
});

test("comments overlay supports close, escape, focus return and visual viewport cleanup", () => {
  assert.match(post, /aria-label=\{commentsOnly \? "Close comments" : "Back"\}/);
  assert.match(post, /if \(e\.key === "Escape"\) onClose\?\.\(\)/);
  assert.match(post, /closeButtonRef\.current\?\.focus\(\{ preventScroll: true \}\)/);
  assert.match(post, /opener\.focus\(\{ preventScroll: true \}\)/);
  assert.match(post, /vv\?\.addEventListener\("resize", update\)/);
  assert.match(post, /vv\?\.removeEventListener\("scroll", update\)/);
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

test("sheet uses the existing theme tokens and keeps its comment list and composer keyboard-safe", () => {
  assert.match(css, /\.ch\.ch-comments-sheet[\s\S]*?--ch-vv-height/);
  assert.match(css, /env\(safe-area-inset-bottom\)/);
  assert.match(css, /\.ch\.ch-comments-sheet \.ch-comments \{[^}]*overflow: auto/s);
  assert.match(css, /\.ch\.ch-comments-sheet \.ch-compose \{ flex: none; \}/);
  assert.doesNotMatch(css, /--teal\s*:|--spark\s*:/i);
});
