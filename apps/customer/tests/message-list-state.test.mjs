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
  visibleForSession,
  canSearchPeople,
  createSessionBoundary,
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
  assert.match(messagesSource, /if \(!user \|\| !requestScope\) \{[\s\S]*?setConvs\(\[\]\);[\s\S]*?setGroups\(\[\]\);/);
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

test("session boundary is stable within one auth session and rotates across account and session changes", () => {
  let nextId = 0;
  const boundary = createSessionBoundary(() => `session-${String(++nextId).padStart(32, "0")}`);
  const accountA = { public_username: "maya", id: "private-a" };
  const accountB = { public_username: "lee", id: "private-b" };
  const sameUsernameFreshSignIn = { public_username: "maya", id: "private-c" };

  const firstSession = boundary(accountA);
  assert.match(firstSession, /^session-[a-f0-9-]{32,36}$/);
  assert.equal(boundary({ public_username: "maya", id: "refreshed-profile" }), firstSession,
    "profile object refreshes retain the same authenticated-session boundary");
  assert.notEqual(boundary(accountB), firstSession, "switching accounts rotates the boundary");
  assert.equal(boundary(null), null, "logout clears the current boundary");
  const nextSession = boundary(sameUsernameFreshSignIn);
  assert.notEqual(nextSession, firstSession, "same public username after fresh sign-in gets a new boundary");
  assert.equal(boundary(sameUsernameFreshSignIn), nextSession);
  assert.equal(nextId, 3);
});

test("session boundary uses no bearer token, private identifier, storage, or weak randomness", () => {
  const user = { public_username: "maya", id: "private-do-not-use" };
  let generated = 0;
  const boundary = createSessionBoundary(() => {
    generated += 1;
    return `session-${"a".repeat(32)}`;
  });
  const scope = boundary(user);
  assert.equal(scope, `session-${"a".repeat(32)}`);
  assert.equal(scope.includes(user.id), false);
  assert.equal(scope.includes("Bearer"), false);
  assert.equal(generated, 1);
  assert.equal(boundary(user), scope);
  assert.equal(generated, 1);
});

test("invalid or unavailable random identifiers fail closed", () => {
  for (const createId of [() => null, () => "private-user-id", () => { throw new Error("unavailable"); }]) {
    const boundary = createSessionBoundary(createId);
    assert.equal(boundary({ public_username: "maya" }), null);
  }
});

test("default boundary uses cryptographic randomness and rotates after same-account sign-in", () => {
  const boundary = createSessionBoundary();
  const user = { public_username: "maya" };
  const first = boundary(user);
  assert.match(first, /^session-[a-f0-9-]{32,36}$/);
  assert.equal(boundary({ public_username: "maya" }), first);
  boundary(null);
  const next = boundary({ public_username: "maya" });
  assert.match(next, /^session-[a-f0-9-]{32,36}$/);
  assert.notEqual(next, first);
});

test("previous-session conversation, group, thread, pending and search data fail closed", () => {
  const previousSession = "session-2-old";
  const currentSession = "session-4-new";
  const privateRows = [{ public_username: "private-peer" }];
  assert.deepEqual(visibleForSession(privateRows, previousSession, currentSession, []), []);
  assert.deepEqual(visibleForSession(privateRows, previousSession, currentSession, []), []);
  assert.equal(visibleForSession({ body: "private message" }, previousSession, currentSession, null), null);
});

test("late thread and search replies from a prior session or older request are rejected", () => {
  assert.equal(isCurrentRequest(4, 5, "session-old", "session-new"), false);
  assert.equal(isCurrentRequest(4, 5, "session-new", "session-new"), false);
  assert.equal(isCurrentRequest(5, 5, "session-old", "session-new"), false);
  assert.equal(isCurrentRequest(5, 5, "session-new", "session-new"), true);
});

test("delayed response from an earlier same-username session cannot update current state", () => {
  let nextId = 0;
  const boundary = createSessionBoundary(() => `session-${String(++nextId).padStart(32, "0")}`);
  const firstSignIn = { public_username: "maya" };
  const firstScope = boundary(firstSignIn);
  const requestId = 12;

  boundary(null);
  const sameUsernameReauth = { public_username: "maya" };
  const currentScope = boundary(sameUsernameReauth);
  assert.notEqual(currentScope, firstScope);
  assert.equal(isCurrentRequest(requestId, requestId, firstScope, currentScope), false);
});

test("people search requires an authenticated user and at least two normalized characters", () => {
  assert.equal(canSearchPeople(null, "maya"), false);
  assert.equal(canSearchPeople("session-1", "m"), false);
  assert.equal(canSearchPeople("session-1", "maya"), true);
});

test("list and people data are gated by current account scope and unauthenticated search is skipped", () => {
  assert.match(messagesSource, /const visibleConvs = visibleForSession\(convs, convsScope, authScope, \[\]\)/);
  assert.match(messagesSource, /const visiblePeople = visibleForSession\(people, peopleScope, authScope, \[\]\)/);
  assert.match(messagesSource, /const visibleMsgs = visibleForSession\(msgs, activeScope, authScope, \[\]\)/);
  assert.match(messagesSource, /const visiblePending = visibleForSession\(pending, activeScope, authScope, \[\]\)/);
  assert.match(messagesSource, /if \(!canSearchPeople\(authScope, term\)\)/);
  assert.match(messagesSource, /isCurrentRequest\(requestId, listRequestId\.current, requestScope, authScopeRef\.current\)/);
  assert.match(messagesSource, /sameAuthScope\(authScope, authScopeRef\.current\)/);
  assert.match(messagesSource, /if \(visibleActive\)/);
  assert.match(messagesSource, /activeRef\.current = null; threadRequestId\.current \+= 1/);
  assert.match(messagesSource, /lastSessionScope\.current = authScope/);
  // Fail-closed contract (correction): the host boundary is the only scope; no local generator fallback.
  assert.doesNotMatch(messagesSource, /localSessionBoundary|createSessionBoundary\(\)/);
  assert.match(messagesSource, /const authScope = boundaryOf\(hostSessionBoundary\)/);
  assert.match(messagesSource, /peopleRequestId\.current/);
});

test("401, 403 and 404 thread responses clear private content and disable composition", () => {
  assert.match(messagesSource, /if \(\[401, 403, 404\]\.includes\(status\)\)/);
  assert.match(messagesSource, /setMsgs\(\[\]\); setPending\(\[\]\); setDraft\(""\); setEditing\(null\)/);
  assert.match(messagesSource, /!items\.length && !threadUnavailable/);
  assert.match(messagesSource, /!threadUnavailable && <form className="mv2-compose"/);
});
