import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { mediaAspectRatio, mediaAspectRatioFromPost } from "../src/v8/connect/connect-media-layout.mjs";
import { canAutoplayVibe, shouldPlayVibe } from "../src/v8/connect/vibe-playback-policy.mjs";

const source = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("Connect media preserves safe intrinsic ratios including story and landscape formats", () => {
  for (const [w, h, expected] of [[9, 16, 0.5625], [4, 5, 0.8], [1, 1, 1], [16, 9, 1.7778]]) assert.equal(mediaAspectRatio(w, h), expected);
  assert.equal(mediaAspectRatio(0, 1), null);
  assert.equal(mediaAspectRatio(32769, 1), null);
  assert.equal(mediaAspectRatioFromPost({ media_width: 1920, media_height: 1080 }), 1.7778);
  assert.equal(mediaAspectRatioFromPost({ media_metadata: { width: 1080, height: 1350 } }), 0.8);
  const feed = source("../src/v8/connect/ConnectHomeV2.jsx");
  assert.match(feed, /mediaAspectRatio\(element\?\.naturalWidth \|\| element\?\.videoWidth/);
  assert.match(feed, /onLoadedMetadata=\{\(e\) => \{ measure\(e\.currentTarget\)/);
});

test("Feed and Vibe keep media contained rather than cropping a mixed-aspect source", () => {
  const feedCss = source("../src/v8/connect/connect-home-v2.css");
  const vibeCss = source("../src/v8/connect/vibe-feed-v2.css");
  assert.match(feedCss, /\.ch \.ch-media img, \.ch \.ch-media video \{[^}]*object-fit: contain/s);
  assert.match(vibeCss, /\.vf2 \.vf2-media img, \.vf2 \.vf2-media video \{[^}]*object-fit: contain/s);
  const app = source("../src/App.jsx");
  assert.match(app, /paused\|\|!currentVibeShouldPlay/);
  assert.ok(app.includes("...(currentVibeShouldPlay?[{vibeId:current.id,eventType:'play'"), "play telemetry is not emitted when playback is policy-blocked");
  assert.match(app, /videoRefs\.current\[activeIndex\]\?\.pause\(\);setPaused\(true\)/);
});

test("Vibe autoplay respects reduced-motion, data saver and hidden pages while allowing explicit play", () => {
  assert.equal(canAutoplayVibe(), true);
  assert.equal(canAutoplayVibe({ reducedMotion: true }), false);
  assert.equal(canAutoplayVibe({ saveData: true }), false);
  assert.equal(canAutoplayVibe({ hidden: true }), false);
  assert.equal(shouldPlayVibe({ active: true, paused: false, autoplayAllowed: false }), false);
  assert.equal(shouldPlayVibe({ active: true, paused: false, autoplayAllowed: false, manuallyStarted: true }), true);
  assert.equal(shouldPlayVibe({ active: false, paused: false, autoplayAllowed: true }), false);
  const app = source("../src/App.jsx");
  assert.ok(app.includes("const requestedId=String(items[activeIndex]?.id??'');"), "manual playback is bound to the active item");
  assert.ok(app.includes("promise.then(recordResume).catch(()=>{if(activePlaybackIdRef.current===requestedId)"), "rejected manual playback is fenced to the active item");
});

test("Story camera buttons use the existing picker and publish pipeline", () => {
  const story = source("../src/v8/connect/StoryCreateV2.jsx");
  assert.match(story, /Capture a story/);
  assert.match(story, /capture="environment" hidden data-testid="story-camera-photo"/);
  assert.match(story, /capture="environment" hidden data-testid="story-camera-video"/);
  assert.match(story, /pick\(e\.target\.files\?\.\[0\]\)/);
  assert.match(story, /api\("\/api\/connect\/stories", \{ method: "POST"/);
});
