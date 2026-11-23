import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { mediaAspectRatio, mediaAspectRatioFromPost } from "../src/v8/connect/connect-media-layout.mjs";
import { canAutoplayVibe, shouldPlayVibe } from "../src/v8/connect/vibe-playback-policy.mjs";

const source = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("feed media keeps common and unusual intrinsic ratios", () => {
  for (const [width, height, expected] of [[9, 16, 0.5625], [4, 5, 0.8], [1, 1, 1], [16, 9, 1.7778], [37, 100, 0.37]]) {
    assert.equal(mediaAspectRatio(width, height), expected);
  }
  assert.equal(mediaAspectRatio(0, 10), null);
  assert.equal(mediaAspectRatio(10, Infinity), null);
  assert.equal(mediaAspectRatio(32769, 1), null);
});

test("feed uses validated server metadata first and browser metadata for older DTOs", () => {
  assert.equal(mediaAspectRatioFromPost({ media_width: 1920, media_height: 1080 }), 1.7778);
  assert.equal(mediaAspectRatioFromPost({ media_metadata: { width: 1080, height: 1350 } }), 0.8);
  assert.equal(mediaAspectRatioFromPost({}), null);
  const feed = source("../src/v8/connect/ConnectHomeV2.jsx");
  assert.match(feed, /mediaAspectRatio\(element\?\.naturalWidth \|\| element\?\.videoWidth/);
  assert.match(feed, /onLoadedMetadata=\{\(e\) => \{ measure\(e\.currentTarget\)/);
});

test("Feed and Vibe media default to contain instead of crop", () => {
  const feedCss = source("../src/v8/connect/connect-home-v2.css");
  const vibeCss = source("../src/v8/connect/vibe-feed-v2.css");
  assert.match(feedCss, /\.ch \.ch-media img, \.ch \.ch-media video \{[^}]*object-fit: contain/s);
  assert.doesNotMatch(feedCss, /\.ch \.ch-media img, \.ch \.ch-media video \{[^}]*object-fit: cover/s);
  assert.match(vibeCss, /\.vf2 \.vf2-media img, \.vf2 \.vf2-media video \{[^}]*object-fit: contain/s);
  assert.doesNotMatch(vibeCss, /\.vf2 \.vf2-media img, \.vf2 \.vf2-media video \{[^}]*object-fit: cover/s);
});

test("Vibe autoplay respects reduced-motion, data-saver and background state; manual play remains possible", () => {
  assert.equal(canAutoplayVibe(), true);
  assert.equal(canAutoplayVibe({ reducedMotion: true }), false);
  assert.equal(canAutoplayVibe({ saveData: true }), false);
  assert.equal(canAutoplayVibe({ hidden: true }), false);
  assert.equal(shouldPlayVibe({ active: true, paused: false, autoplayAllowed: false }), false);
  assert.equal(shouldPlayVibe({ active: true, paused: false, autoplayAllowed: false, manuallyStarted: true }), true);
  assert.equal(shouldPlayVibe({ active: false, paused: false, autoplayAllowed: true }), false);
  assert.equal(shouldPlayVibe({ active: true, paused: true, autoplayAllowed: true }), false);
  const app = source("../src/App.jsx");
  assert.match(app, /videoRefs\.current\[activeIndex\]\?\.pause\(\); setPaused\(true\)/);
  assert.match(app, /paused\|\|!currentVibeShouldPlay/);
});

test("Story camera-first entries use the real existing media selection and publish flow", () => {
  const story = source("../src/v8/connect/StoryCreateV2.jsx");
  assert.match(story, /Capture a story/);
  assert.match(story, /capture="environment"[^>]*data-testid="story-camera-photo"/);
  assert.match(story, /capture="environment"[^>]*data-testid="story-camera-video"/);
  assert.match(story, /pick\(e\.target\.files\?\.\[0\]\)/);
  assert.match(story, /api\("\/api\/connect\/stories", \{ method: "POST"/);
  assert.match(story, /aria-disabled="true" className="off" onClick=\{\(\) => soon\("Mentions"\)\}/);
  assert.match(story, /aria-disabled="true" className="off" onClick=\{\(\) => soon\("Links"\)\}/);
});
