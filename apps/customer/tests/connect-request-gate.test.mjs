// Connect consumer correction: request gate, fail-closed host boundary, stale-response dropping, cross-account isolation.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { REQUEST_GATE, boundaryOf, gateError, mayStartRequest, settleIfCurrent } from "../src/v8/connect/connect-request-gate.mjs";
import { sameAuthScope, visibleForSession } from "../src/v8/connect/message-list-state.mjs";

const A = "session-aaaaaaaa-0000-4000-8000-000000000001";
const B = "session-bbbbbbbb-0000-4000-8000-000000000002";
const here = dirname(fileURLToPath(import.meta.url));
const read = (rel) => readFileSync(join(here, "..", "src", "v8", "connect", rel), "utf8");

// Resolves to "pending" if the promise has not settled after one macrotask turn.
const SETTLED_OR_PENDING = (p) => Promise.race([p.then((v) => ({ ok: true, v }), (e) => ({ ok: false, e })), new Promise((r) => setTimeout(() => r("pending"), 5))]);

test("boundaryOf accepts only a valid opaque session id; anything else is no scope", () => {
  assert.equal(boundaryOf(A), A);
  for (const bad of [undefined, null, "", "alice", "session-short", `${A}x`, 42]) assert.equal(boundaryOf(bad), null);
});

test("signed-in account without a valid boundary may not start a request (unvalidated session fails closed)", () => {
  assert.equal(mayStartRequest({ signedIn: true, boundary: null }), false);
  assert.equal(mayStartRequest({ signedIn: true, boundary: "alice" }), false);
  assert.equal(mayStartRequest({ signedIn: true, boundary: A }), true);
});

test("signed-out browsing starts public requests only", () => {
  assert.equal(mayStartRequest({ signedIn: false, boundary: null }), true);
});

test("gate errors carry a code the consumers can branch on", () => {
  assert.equal(gateError(REQUEST_GATE.NO_SESSION).code, "NO_SESSION");
  assert.equal(gateError(REQUEST_GATE.NO_SESSION).status, 401);
  assert.equal(gateError(REQUEST_GATE.STALE).status, 409);
});

test("a response for the current boundary is delivered unchanged", async () => {
  const out = await settleIfCurrent(A, () => A, Promise.resolve({ posts: [1] }));
  assert.deepEqual(out, { posts: [1] });
});

test("a failed response for the current boundary is delivered as an error", async () => {
  await assert.rejects(settleIfCurrent(A, () => A, Promise.reject(new Error("server"))), /server/);
});

test("LOGOUT: a response issued under the signed-in boundary is dropped once the boundary is null", async () => {
  let current = A; // boundary when the request started
  const pending = settleIfCurrent(A, () => current, new Promise((r) => setTimeout(() => r({ secret: "a-only" }), 1)));
  current = null; // host reports sign-out
  assert.equal(await SETTLED_OR_PENDING(pending), "pending");
  assert.equal(current, null);
});

test("LOGOUT: an error from the old boundary is also dropped, so no sign-in prompt leaks into a signed-out view", async () => {
  let current = A;
  const pending = settleIfCurrent(A, () => current, Promise.reject(new Error("401")));
  current = null;
  assert.equal(await SETTLED_OR_PENDING(pending), "pending");
});

test("ACCOUNT SWITCH: the previous account's response is dropped; the new account's response is delivered", async () => {
  let current = A;
  const oldAccount = settleIfCurrent(A, () => current, new Promise((r) => setTimeout(() => r({ who: "alice" }), 1)));
  current = B; // host reports a different account
  const newAccount = settleIfCurrent(B, () => current, Promise.resolve({ who: "bob" }));
  assert.equal(await SETTLED_OR_PENDING(oldAccount), "pending");
  assert.deepEqual(await newAccount, { who: "bob" });
});

test("STALE: a response issued before a re-authentication with a new boundary never reaches state", async () => {
  let current = A;
  const stale = settleIfCurrent(A, () => current, Promise.resolve({ items: ["old"] }));
  current = B; // fresh authentication rotates the boundary even for the same username
  assert.equal(await SETTLED_OR_PENDING(stale), "pending");
});

test("CROSS-ACCOUNT ISOLATION: values stamped with the previous boundary are invisible under the new one", () => {
  assert.equal(sameAuthScope(A, B), false);
  assert.equal(visibleForSession({ name: "alice" }, A, B, null), null);
  assert.deepEqual(visibleForSession({ name: "bob" }, B, B, null), { name: "bob" });
  assert.equal(visibleForSession({ name: "alice" }, A, null, null), null, "signed-out view shows nothing from a signed-in account");
});

test("MessagesV2: no local boundary fallback; the host boundary is the only scope", () => {
  const src = read("MessagesV2.jsx");
  assert.equal(src.includes("localSessionBoundary"), false, "local fallback must not exist");
  assert.equal(src.includes("createSessionBoundary"), false, "local generator must not be imported");
  assert.ok(src.includes("const authScope = boundaryOf(hostSessionBoundary);"), "scope comes from the host boundary only");
});

test("MessagesV2: every network call goes through the gated api (no direct fetch)", () => {
  const src = read("MessagesV2.jsx");
  assert.equal((src.match(/\bfetch\(/g) || []).length, 1, "only the gated api helper may call fetch");
});

test("ConnectHomeV2: consumes the host sessionBoundary and gates every network call", () => {
  const src = read("ConnectHomeV2.jsx");
  assert.ok(src.includes("sessionBoundary, user, me,"), "accepts sessionBoundary in the component props");
  assert.ok(src.includes("const boundary = boundaryOf(sessionBoundary);"), "boundary is read from the host prop");
  const apiStart = src.indexOf("const api = useCallback(");
  const apiEnd = src.indexOf("}, [apiBase]);", apiStart);
  assert.ok(apiStart >= 0 && apiEnd > apiStart, "the gated api helper is present");
  const apiSource = src.slice(apiStart, apiEnd);
  const outsideApi = src.slice(0, apiStart) + src.slice(apiEnd);
  assert.equal((apiSource.match(/\bfetch\(/g) || []).length, 2, "anonymous and authenticated GETs use the gated helper branches");
  assert.doesNotMatch(outsideApi, /\bfetch\(/, "no component request bypasses the gated api helper");
  assert.ok(src.includes("settleIfCurrent(scope, () => boundaryRef.current"), "responses are checked against the boundary at arrival time");
});

test("ConnectHomeV2: resets loaded data and reloads when the boundary changes", () => {
  const src = read("ConnectHomeV2.jsx");
  assert.ok(src.includes("}, [boundary]);"), "reset effect is keyed on the boundary");
  assert.ok(src.includes("[load, loadSide, checkNew, boundary]"), "first-load effect reruns on boundary change");
  assert.ok(/flight\.current\.clear\(\)/.test(src), "in-flight single-flight entries are dropped on change");
});
