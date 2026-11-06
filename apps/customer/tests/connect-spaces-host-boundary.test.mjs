// FE-3 host wiring: the protected Spaces mount in App.jsx receives the host session boundary, and the consumer
// renders account data only after a valid boundary is present. Source-contract check plus one render check.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createServer } from "vite";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const app = readFileSync(join(root, "src", "App.jsx"), "utf8");

// The Spaces mount is a single JSX element gated on connectView; it must carry the host boundary.
const mount = app.match(/\{connectView==="spaces-v2" && <SpacesV2[^>]*>/g) || [];
test("App.jsx mounts SpacesV2 exactly once", () => {
  assert.equal(mount.length, 1, `expected one Spaces mount, found ${mount.length}`);
});

test("the Spaces mount receives the host session boundary", () => {
  assert.match(mount[0], /<SpacesV2 sessionBoundary=\{connectSessionBoundary\}/);
});

test("the boundary passed to Spaces is the same selector used by the other Connect screens", () => {
  assert.match(app, /const connectSessionBoundary = selectBoundary\(connectAuth\);/);
});

const vite = await createServer({ root, server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
test.after(() => vite.close());
const { default: SpacesV2 } = await vite.ssrLoadModule("/src/v8/connect/SpacesV2.jsx");
const VALID_A = "session-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

test("with a valid host boundary, a signed-in account proceeds past the session gate", () => {
  const markup = renderToStaticMarkup(React.createElement(SpacesV2, { user: { public_username: "ada" }, sessionBoundary: VALID_A, onBack() {}, onRequireLogin() {} }));
  assert.doesNotMatch(markup, /Checking your session before loading Spaces/);
  assert.match(markup, /Loading Spaces/);
});
