import test from "node:test";
import assert from "node:assert/strict";
import { getStoryMusicEntryState, isCurrentStoryRequest, isOpaqueSessionBoundary, storiesForScope } from "../src/v8/connect/story-music-entry-state.mjs";

const ownStory = { id: 1, mine: true };
const otherStory = { id: 2, mine: false };
const sessionA = "session-0123456789abcdef0123456789abcdef";
const sessionB = "session-abcdef0123456789abcdef0123456789";
const accountA = "@ada";
const state = (overrides = {}) => getStoryMusicEntryState({
  authenticated: true,
  sessionBoundary: sessionA,
  dataScope: sessionA,
  currentAccount: accountA,
  dataAccount: accountA,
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

test("fails closed unless the PR #55 opaque session-boundary format is supplied", () => {
  assert.equal(isOpaqueSessionBoundary(sessionA), true);
  assert.equal(isOpaqueSessionBoundary("session-123e4567-e89b-12d3-a456-426614174000"), true);
  assert.equal(isOpaqueSessionBoundary("@ada"), false);
  assert.equal(isOpaqueSessionBoundary("bearer-secret"), false);
  assert.equal(state({ sessionBoundary: null, dataScope: null }), "boundary-unavailable");
  assert.equal(state({ sessionBoundary: accountA, dataScope: accountA }), "boundary-unavailable");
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
  assert.equal(isCurrentStoryRequest({ requestId: 2, currentRequestId: 2, requestedScope: sessionA, currentScope: sessionA, requestedAccount: accountA, currentAccount: accountA }), true);
  assert.equal(isCurrentStoryRequest({ requestId: 1, currentRequestId: 2, requestedScope: sessionA, currentScope: sessionA, requestedAccount: accountA, currentAccount: accountA }), false);
  assert.equal(isCurrentStoryRequest({ requestId: 1, currentRequestId: 1, requestedScope: sessionA, currentScope: sessionB, requestedAccount: accountA, currentAccount: accountA }), false);
  assert.equal(isCurrentStoryRequest({ requestId: 1, currentRequestId: 1, requestedScope: sessionA, currentScope: sessionA, requestedAccount: accountA, currentAccount: "@bea" }), false);
});

test("does not expose a prior account's story data after a scope change", () => {
  assert.deepEqual(storiesForScope({ currentScope: sessionB, dataScope: sessionA, currentAccount: "@bea", dataAccount: accountA, stories: [ownStory] }), []);
  assert.deepEqual(storiesForScope({ currentScope: sessionA, dataScope: sessionA, currentAccount: accountA, dataAccount: accountA, stories: [ownStory] }), [ownStory]);
});

test("same-username reauthentication with a new opaque boundary hides prior session data", () => {
  assert.deepEqual(storiesForScope({ currentScope: sessionB, dataScope: sessionA, currentAccount: accountA, dataAccount: accountA, stories: [ownStory] }), []);
  assert.equal(state({ sessionBoundary: sessionB, dataScope: sessionA, stories: [] }), "loading");
});

test("unauthorized and forbidden results from the current session remain explicit", () => {
  assert.equal(state({ status: "login" }), "login");
  assert.equal(state({ status: "denied" }), "denied");
  assert.notEqual(state({ status: "login" }), "prompt");
  assert.notEqual(state({ status: "denied" }), "prompt");
});
