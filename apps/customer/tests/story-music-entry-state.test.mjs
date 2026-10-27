import test from "node:test";
import assert from "node:assert/strict";
import { getStoryMusicEntryState, isCurrentStoryRequest, storiesForScope } from "../src/v8/connect/story-music-entry-state.mjs";

const ownStory = { id: 1, mine: true };
const otherStory = { id: 2, mine: false };
const state = (overrides = {}) => getStoryMusicEntryState({
  authenticated: true,
  status: "ready",
  stories: [],
  ...overrides,
});

test("shows the approved prompt only after a successful empty story response", () => {
  assert.equal(state(), "prompt");
  assert.equal(state({ stories: [otherStory] }), "prompt");
});

test("does not show the first-story prompt when an active own story exists", () => {
  assert.equal(state({ stories: [ownStory] }), "hidden");
  assert.equal(state({ stories: [otherStory, ownStory] }), "hidden");
});

test("keeps the prompt hidden while loading and after an unauthenticated response", () => {
  assert.equal(state({ status: "loading" }), "loading");
  assert.equal(state({ authenticated: false }), "hidden");
});

test("does not turn 401, 403 or network failures into an empty state", () => {
  assert.equal(state({ status: "login" }), "login");
  assert.equal(state({ status: "denied" }), "denied");
  assert.equal(state({ status: "error" }), "error");
});

test("fails closed for malformed payloads and unknown loading states", () => {
  assert.equal(state({ stories: null }), "hidden");
  assert.equal(state({ stories: [{ id: 3 }] }), "hidden");
  assert.equal(state({ status: "refreshing" }), "hidden");
  assert.equal(state({ status: "unknown" }), "hidden");
});

test("ignores delayed responses from an old request or account scope", () => {
  assert.equal(isCurrentStoryRequest({ requestId: 2, currentRequestId: 2, requestedScope: "member:@ada", currentScope: "member:@ada" }), true);
  assert.equal(isCurrentStoryRequest({ requestId: 1, currentRequestId: 2, requestedScope: "member:@ada", currentScope: "member:@ada" }), false);
  assert.equal(isCurrentStoryRequest({ requestId: 1, currentRequestId: 1, requestedScope: "member:@ada", currentScope: "member:@bea" }), false);
});

test("does not expose a prior account's story data after a scope change", () => {
  assert.deepEqual(storiesForScope({ currentScope: "member:@bea", dataScope: "member:@ada", stories: [ownStory] }), []);
  assert.deepEqual(storiesForScope({ currentScope: "member:@ada", dataScope: "member:@ada", stories: [ownStory] }), [ownStory]);
});
