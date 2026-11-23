import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { vibeFeedViewState } from "../src/v8/connect/vibe-feed-state.mjs";

let viteServer;
let VibeFeed;
async function renderFeed(props = {}) {
  if (!viteServer) {
    viteServer = await createServer({
      root: fileURLToPath(new URL("..", import.meta.url)),
      configFile: fileURLToPath(new URL("../vite.config.js", import.meta.url)),
      server: { middlewareMode: true },
      appType: "custom",
      logLevel: "error",
    });
    VibeFeed = (await viteServer.ssrLoadModule("/src/v8/connect/VibeFeedV2.jsx")).default;
  }
  return renderToStaticMarkup(React.createElement(VibeFeed, {
    items: [], feed: "for-you", onFeed() {}, onCreate() {}, ...props,
  }));
}

test("C05 initial request stays in loading state", () => {
  assert.equal(vibeFeedViewState({ loading: true }), "loading");
});

test("C05 failed feed request never becomes the empty-feed prompt", () => {
  assert.equal(vibeFeedViewState({ error: "Vibe feed unavailable" }), "error");
  assert.equal(vibeFeedViewState({ error: "Explore is not available on HOWDI yet." }), "error");
});

test("C05 successful empty response shows the approved empty state", () => {
  assert.equal(vibeFeedViewState(), "empty");
});

test("C05 keeps available content visible when an action reports an error", () => {
  assert.equal(vibeFeedViewState({ error: "Unable to comment", hasItems: true }), "content");
});

test("C05 loading takes precedence during a new feed request", () => {
  assert.equal(vibeFeedViewState({ loading: true, error: "Previous error", hasItems: true }), "loading");
});

test("C05 rendered failed first load exposes an error and retry, never the empty prompt", async (t) => {
  t.after(async () => { await viteServer?.close(); viteServer = null; VibeFeed = null; });
  const html = await renderFeed({ error: "Vibe feed unavailable" });
  assert.match(html, /<p role="alert">Vibe feed unavailable<\/p>/);
  assert.doesNotMatch(html, /No Vibes to show yet/);
  assert.match(html, /class="vf2-cta">Retry Vibes<\/button>/);
});

test("C05 rendered successful empty response retains the approved create prompt", async (t) => {
  t.after(async () => { await viteServer?.close(); viteServer = null; VibeFeed = null; });
  const html = await renderFeed();
  assert.match(html, /No Vibes to show yet/);
  assert.match(html, /class="vf2-cta"/);
  assert.doesNotMatch(html, /role="alert"/);
});

test("C05 content remains available alongside an action error", async (t) => {
  t.after(async () => { await viteServer?.close(); viteServer = null; VibeFeed = null; });
  const html = await renderFeed({
    items: [{ id: "VB-1", creator: { name: "Aanya", username: "aanya" }, stats: {}, viewerState: {}, media: [] }],
    error: "Unable to comment",
  });
  assert.match(html, /Unable to comment/);
  assert.match(html, /class="vf2-viewer"/);
  assert.doesNotMatch(html, /No Vibes to show yet/);
});
