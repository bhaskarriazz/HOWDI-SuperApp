import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const source = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("comment failures remain visible and retryable without masquerading as an empty thread", () => {
  const home = source("../src/v8/connect/ConnectHomeV2.jsx");
  const post = home.slice(home.indexOf("export function PostV2"));
  assert.match(post, /setCommentsLoadError\(e\.message \|\| "Comments could not load\."\)/);
  assert.match(post, /comments === null \? commentsLoadError[\s\S]*?role="alert"/);
  assert.match(post, /commentsLoadError && comments !== null && <div className="ch-comment-load-error" role="alert"/);
  assert.match(post, /onClick=\{\(\) => loadC\(\{ append: true \}\)\}/);
  assert.doesNotMatch(post, /if \(!append\) setComments\(\[\]\)/);
});

test("post navigation preserves the mounted feed and returns keyboard focus", () => {
  const home = source("../src/v8/connect/ConnectHomeV2.jsx");
  assert.match(home, /className="ch-body" onClick=\{\(e\) => \{ if \(e\.target\.closest\?\.\("button, a, video"\)\) return; setView\(\{ kind: "post", post: p, opener: e\.currentTarget \}\); \}\}/);
  assert.match(home, /onKeyDown=\{\(e\) => e\.key === "Enter" && e\.target === e\.currentTarget && setView\(\{ kind: "post", post: p, opener: e\.currentTarget \}\)\}/);
  assert.match(home, /window\.requestAnimationFrame\(\(\) => \{ if \(opener\?\.isConnected\) opener\.focus\?\.\(\{ preventScroll: true \}\); \}\)/);
  const post = home.slice(home.indexOf("export function PostV2"));
  assert.match(post, /if \(e\.key === "Escape"\) onClose\?\.\(\)/);
  assert.match(post, /closeButtonRef\.current\?\.focus\?\.\(\{ preventScroll: true \}\)/);
  assert.match(post, /role="dialog" aria-modal="true"/);
  assert.doesNotMatch(home, /ch-comments-sheet|commentsOnly/);
});
