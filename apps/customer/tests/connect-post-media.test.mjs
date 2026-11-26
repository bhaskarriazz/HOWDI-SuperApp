import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { connectPostMediaItems } from "../src/v8/connect/connect-post-media.mjs";

const PNG_A = "data:image/png;base64,AAAA";
const PNG_B = "data:image/jpeg;base64,BBBB";
const VIDEO = "data:video/mp4;base64,CCCC";
const source = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("standard Connect post media is ordered primary-first and includes its existing image gallery", () => {
  assert.deepEqual(connectPostMediaItems({
    media_data: PNG_A,
    media_type: "image/png",
    media_gallery: [PNG_A, PNG_B, "data:image/webp;base64,DDDD"],
  }), [
    { src: PNG_A, type: "image" },
    { src: PNG_B, type: "image" },
    { src: "data:image/webp;base64,DDDD", type: "image" },
  ]);
});

test("media ordering retains a video's source type before the post's still gallery images", () => {
  assert.deepEqual(connectPostMediaItems({ media_data: VIDEO, media_gallery: [PNG_A] }), [
    { src: VIDEO, type: "video" },
    { src: PNG_A, type: "image" },
  ]);
  assert.deepEqual(connectPostMediaItems({ media_data: "https://cdn.example.test/clip.mp4", media_type: "video/mp4" }), [
    { src: "https://cdn.example.test/clip.mp4", type: "video" },
  ]);
});

test("Connect media rejects executable, insecure, credentialed, and unsupported data sources", () => {
  for (const media_data of [
    "javascript:alert(1)",
    "http://cdn.example.test/photo.png",
    "https://user:secret@cdn.example.test/photo.png",
    "data:text/html;base64,PGgxPk5vPC9oMT4=",
    "data:image/svg+xml;base64,PHN2Zz4=",
  ]) {
    assert.deepEqual(connectPostMediaItems({ media_data, media_type: "video/mp4" }), [], media_data);
  }
  assert.deepEqual(connectPostMediaItems({ media_gallery: ["https://cdn.example.test/photo.png", "data:image/svg+xml;base64,AA==", PNG_A] }), [
    { src: PNG_A, type: "image" },
  ]);
});

test("gallery normalization deduplicates and honors the six-image backend limit", () => {
  const gallery = Array.from({ length: 9 }, (_, i) => `data:image/png;base64,IMAGE${i}`);
  const items = connectPostMediaItems({ media_data: PNG_A, media_gallery: [PNG_A, ...gallery] });
  assert.equal(items.length, 7); // primary media plus the contract's six gallery images
  assert.equal(new Set(items.map((item) => item.src)).size, items.length);
  assert.deepEqual(connectPostMediaItems({ media_gallery: gallery }).map((item) => item.src), gallery.slice(0, 6));
});

test("Connect places post media in the existing card while Story and Vibe keep separate viewers", () => {
  const home = source("../src/v8/connect/ConnectHomeV2.jsx");
  const card = home.slice(home.indexOf('className="ch-body"'), home.indexOf("<PostBar p={p}"));
  assert.ok(card.indexOf("<ConnectPostMedia post={p} compact />") < card.indexOf("{p.content && <p className=\"ch-text\">") );
  assert.match(home, /media_gallery/);
  assert.doesNotMatch(source("../src/v8/connect/VibeFeedV2.jsx"), /connectPostMediaItems/);
  assert.doesNotMatch(source("../src/v8/connect/ProfileV2.jsx"), /connectPostMediaItems/);
});

test("gallery navigation has accessible focus controls and media failures have an explicit state", () => {
  const home = source("../src/v8/connect/ConnectHomeV2.jsx");
  const css = source("../src/v8/connect/connect-home-v2.css");
  assert.match(home, /aria-label="Previous post media item"/);
  assert.match(home, /aria-label="Next post media item"/);
  assert.match(home, /aria-busy=\{mediaState === "loading"\}/);
  assert.match(home, /Loading media…/);
  assert.match(home, /onError=\{\(\) => setMediaState\("error"\)\}/);
  assert.match(home, /Media unavailable/);
  assert.match(css, /\.ch \.ch-media-nav:focus-visible/);
  assert.match(css, /\.ch \.ch-media-loading/);
  assert.match(css, /\.ch \.ch-media-error/);
});
