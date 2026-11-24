import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const appRoot = new URL('../src/', import.meta.url);
const app = readFileSync(new URL('App.jsx', appRoot), 'utf8');
const comments = readFileSync(new URL('v8/founder-flow/FounderVibeCommentsLayout.jsx', appRoot), 'utf8');
const css = readFileSync(new URL('v8/founder-flow/founder-vibe-comments.css', appRoot), 'utf8');

test('Vibe comment panel is mounted by the real Customer host with the current authenticated controller', () => {
  assert.match(app, /FounderVibeCommentsPanel vibe=\{commentsVibe\} controller=\{vibeCommentController\}/);
  assert.match(app, /requestVibeComment\(`\/api\/v1\/vibes\/\$\{encodeURIComponent\(vibe\.id\)\}\/comments/);
  assert.match(app, /setCommentsOpen\(false\);setCommentsVibe\(null\)/);
});

test('translation results remain visible and reversible when an approved translation controller exists', () => {
  assert.match(comments, /const \[translation, setTranslation\]/);
  assert.match(comments, /setTranslation\(translated\.trim\(\)\); setShowTranslation\(true\)/);
  assert.match(comments, /showTranslation && translation \? translation : row\.content/);
  assert.match(comments, /Show original/);
  assert.match(comments, /fvc-translation-result/);
});

test('desktop, mobile and TV layouts remain available with a themed standalone panel', () => {
  assert.match(comments, /standalone = false, theme = "light"/);
  assert.match(comments, /export function FounderVibeCommentsPanel\(props\).*standalone/);
  assert.match(css, /\.fvc-panel\.standalone\{/);
  assert.match(css, /\.fvc-panel\.standalone\.mobile\{/);
  assert.match(css, /\.fvc-panel\.standalone\.is-dark/);
  assert.match(css, /\.fvc-root\.is-tv/);
});
