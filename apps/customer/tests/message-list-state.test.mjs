import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  conversationListView,
  listErrorText,
  peopleSearchErrorText,
  peopleSearchView,
  isCurrentRequest,
  sameAuthScope,
  canSearchPeople,
} from "../src/v8/connect/message-list-state.mjs";

test("people search stays pending until a successful response", () => {
  assert.equal(peopleSearchView({ query: "maya", status: "loading", results: [] }), "loading");
});

test("short people searches do not submit or show results", () => {
  assert.equal(peopleSearchView({ query: "m", status: "success", results: [] }), "idle");
  assert.equal(peopleSearchView({ query: "@", status: "loading" }), "idle");
});

test("a successful empty people response is the only empty result state", () => {
  assert.equal(peopleSearchView({ query: "maya", status: "success", results: [] }), "empty");
  assert.equal(peopleSearchView({ query: "maya", status: "loading", results: [] }), "loading");
  assert.equal(peopleSearchView({ query: "maya", status: "error", results: [] }), "error");
});

test("successful search results are shown", () => {
  assert.equal(peopleSearchView({ query: "maya", status: "success", results: [{ public_username: "maya" }] }), "results");
});

test("authentication failures are distinct from empty results", () => {
  assert.equal(peopleSearchView({ query: "maya", status: "error", errorStatus: 401 }), "sign-in-required");
  assert.equal(peopleSearchErrorText(401), "Sign in to search people.");
});

test("permission failures are distinct and do not offer an empty state", () => {
  assert.equal(peopleSearchView({ query: "maya", status: "error", errorStatus: 403 }), "permission-denied");
  assert.equal(peopleSearchErrorText(403), "People search isn’t available for this account.");
});

test("network and server errors retain a retryable error state", () => {
  assert.equal(peopleSearchView({ query: "maya", status: "error", errorStatus: 0 }), "error");
  assert.equal(peopleSearchErrorText(0, "Network unavailable"), "Network unavailable");
  assert.equal(peopleSearchErrorText(500, ""), "People couldn’t be loaded. Try again.");
});

test("conversation list only enters the empty state after a successful load", () => {
  assert.equal(conversationListView({ loaded: false, hasResults: false }), "loading");
  assert.equal(conversationListView({ loaded: true, hasResults: false }), "empty");
  assert.equal(conversationListView({ loaded: true, hasResults: false, hasError: true }), "error");
});

test("an error during refresh does not hide conversations already loaded", () => {
  assert.equal(conversationListView({ loaded: true, hasResults: true, hasError: true }), "results");
});

test("conversation permission errors are explicit", () => {
  assert.equal(listErrorText(401), "Sign in to view your conversations.");
  assert.equal(listErrorText(403), "You don’t have permission to view these conversations.");
  assert.equal(listErrorText(0, "Network unavailable"), "Network unavailable");
});


test("retry starts a new pending search state before the next response", () => {
  assert.equal(peopleSearchView({ query: "maya", status: "error", errorStatus: 503 }), "error");
  assert.equal(peopleSearchView({ query: "maya", status: "loading" }), "loading");
  assert.equal(peopleSearchView({ query: "maya", status: "success", results: [] }), "empty");
});


const messagesSource = readFileSync(new URL("../src/v8/connect/MessagesV2.jsx", import.meta.url), "utf8");

test("people search keeps the documented authenticated endpoint", () => {
  assert.match(messagesSource, /\/api\/search\?q=.*type=people&limit=5/);
});

test("people results open by public username and never use an internal row id", () => {
  assert.match(messagesSource, /startWith\(p\.public_username\)/);
  assert.match(messagesSource, /key=\{p\.public_username\}/);
  assert.doesNotMatch(messagesSource.match(/people\.map\(\(p\) => \([\s\S]*?\)\)\}/)?.[0] || "", /user_id|master_id|uuid|email|phone/i);
});

test("loading and failures announce accessibly and expose retry only after failure", () => {
  assert.match(messagesSource, /role="status" aria-live="polite"[^>]*>Searching people/);
  assert.match(messagesSource, /role="alert"/);
  assert.match(messagesSource, /onClick=\{\(\) => setPeopleRetry/);
  assert.match(messagesSource, /visibleListErrorStatus === 401/);
  assert.match(messagesSource, /visibleListErrorStatus === 403/);
});

test("HTTP authorization failures clear cached conversation results", () => {
  assert.match(messagesSource, /if \(status === 401 \|\| status === 403\) \{ setConvs\(\[\]\); setConvsScope\(null\); \}/);
  assert.match(messagesSource, /if \(status === 401\) setGroups\(\[\]\)/);
});

test("sign-out clears cached private conversation and group rows", () => {
  assert.match(messagesSource, /if \(!user\) \{[\s\S]*?setConvs\(\[\]\);[\s\S]*?setGroups\(\[\]\);/);
});

test("only the latest request for the active signed-in account may update list state", () => {
  assert.equal(isCurrentRequest(8, 8, "@maya", "@maya"), true);
  assert.equal(isCurrentRequest(7, 8, "@maya", "@maya"), false);
  assert.equal(isCurrentRequest(8, 8, "@maya", "@lee"), false);
  assert.equal(isCurrentRequest(8, 8, "@maya", null), false);
});

test("account-scoped cached rows are not reusable across auth sessions", () => {
  assert.equal(sameAuthScope("@maya", "@maya"), true);
  assert.equal(sameAuthScope("@maya", "@lee"), false);
  assert.equal(sameAuthScope({}, {}), false);
});

test("people search requires an authenticated user and at least two normalized characters", () => {
  assert.equal(canSearchPeople(null, "maya"), false);
  assert.equal(canSearchPeople({ public_username: "maya" }, "m"), false);
  assert.equal(canSearchPeople({ public_username: "maya" }, "maya"), true);
});

test("list and people data are gated by current account scope and unauthenticated search is skipped", () => {
  assert.match(messagesSource, /const visibleConvs = convsScope === authScope \? convs : \[\]/);
  assert.match(messagesSource, /const visiblePeople = peopleScope === authScope \? people : \[\]/);
  assert.match(messagesSource, /if \(!canSearchPeople\(user, term\)\)/);
  assert.match(messagesSource, /isCurrentRequest\(requestId, listRequestId\.current, requestScope, authScopeRef\.current\)/);
  assert.match(messagesSource, /sameAuthScope\(authScope, authScopeRef\.current\)/);
});
