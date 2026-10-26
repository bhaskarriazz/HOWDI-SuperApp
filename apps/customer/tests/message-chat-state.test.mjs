import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  conversationThreadView,
  groupListErrorKind,
  groupListErrorText,
  groupListView,
} from "../src/v8/connect/message-chat-state.mjs";

test("group list distinguishes first load from a successful empty result", () => {
  assert.equal(groupListView({ status: "loading", count: 0 }), "loading");
  assert.equal(groupListView({ status: "ready", count: 0 }), "empty");
});

test("group list errors do not become empty states", () => {
  assert.equal(groupListView({ status: "error", count: 0 }), "error");
  assert.equal(groupListErrorKind(0), "error");
  assert.equal(groupListErrorText(0, "Network unavailable"), "Network unavailable");
  assert.equal(groupListErrorText(500, ""), "Group chats couldn’t load. Try again.");
});

test("group list handles authentication and permission denial explicitly", () => {
  assert.equal(groupListErrorKind(401), "sign-in-required");
  assert.equal(groupListErrorText(401), "Sign in to view group chats.");
  assert.equal(groupListErrorKind(403), "permission-denied");
  assert.equal(groupListErrorText(403), "Group chats aren’t available for this account.");
});

test("existing group rows remain visible during refresh failure", () => {
  assert.equal(groupListView({ status: "error", count: 2 }), "results");
});

test("conversation thread does not show its empty prompt while loading", () => {
  assert.equal(conversationThreadView({ status: "idle" }), "loading");
  assert.equal(conversationThreadView({ status: "loading" }), "loading");
});

test("conversation thread empty prompt requires a successful empty response", () => {
  assert.equal(conversationThreadView({ status: "ready", messageCount: 0 }), "empty");
  assert.equal(conversationThreadView({ status: "error", messageCount: 0 }), "error");
});

test("conversation thread auth and unavailable states are explicit", () => {
  assert.equal(conversationThreadView({ status: "sign-in-required" }), "sign-in-required");
  assert.equal(conversationThreadView({ status: "unavailable" }), "unavailable");
});

test("message and pending-send content stays visible through background refresh", () => {
  assert.equal(conversationThreadView({ status: "error", messageCount: 1 }), "messages");
  assert.equal(conversationThreadView({ status: "loading", pendingCount: 1 }), "messages");
});

const source = readFileSync(new URL("../src/v8/connect/MessagesV2.jsx", import.meta.url), "utf8");

test("group loading uses only the existing authenticated group endpoint", () => {
  assert.match(source, /\/api\/connect\/groups-channels\?type=GROUP/);
  assert.match(source, /loadGroups\(true\)/);
});

test("thread loading uses only the existing conversation and group message endpoints", () => {
  assert.match(source, /\/api\/connect\/conversations\/\$\{c\.id\}\/messages/);
  assert.match(source, /\/api\/connect\/groups-channels\/\$\{c\.gid\}\/messages/);
});

test("thread state announcements and retry are accessible", () => {
  assert.match(source, /role="status" aria-live="polite"><span className="ic">\{Ico\.chat\}<\/span><b>Loading messages/);
  assert.match(source, /role="alert"/);
  assert.match(source, /loadThread\(active, true\)/);
});

test("late results from an earlier conversation cannot replace the open thread", () => {
  assert.match(source, /if \(activeRef\.current !== c\) return;/);
  assert.match(source, /activeRef\.current = null; setActive\(null\)/);
});

test("group privacy and auth failures clear cached group rows", () => {
  assert.match(source, /if \(status === 401 \|\| status === 403\) setGroups\(\[\]\)/);
});
