// CONNECT-STORY-ADDYOURS-001 "Join the Vibe" story prompts contract tests
import test from "node:test";
import assert from "node:assert/strict";
import {
  PROMPT_TABS,
  PROMPT_SCOPES,
  PROMPT_DURATIONS,
  DEFAULT_PROMPT_DURATION,
  PROMPT_MAX,
  COMMUNITY_PROMPT_ROLES,
  STORY_AUDIENCES,
  restoreCreatedPrompt,
  promptErrorKind,
  timeLeft,
  isEnded,
  count,
  saveDraft,
  loadDraft,
} from "../src/v8/connect/prompts.js";

test("prompts.js exports approved tabs, scopes, and durations", () => {
  assert.deepEqual(
    PROMPT_TABS.map(([k]) => k),
    ["trending", "popular", "near", "communities", "mine"],
    "must match the 5 approved tabs"
  );
  assert.deepEqual(
    PROMPT_SCOPES.map(([k]) => k),
    ["following", "everyone", "near"],
    "must match the 3 approved story scopes"
  );
  assert.deepEqual(
    PROMPT_DURATIONS.map(([k]) => k),
    [24, 72, 168],
    "approved durations are 24h, 3d, 7d"
  );
  assert.equal(DEFAULT_PROMPT_DURATION, 168, "default duration is 7 days (168 hours)");
  assert.equal(PROMPT_MAX, 80, "max prompt character length is 80");
  assert.deepEqual(COMMUNITY_PROMPT_ROLES, ["OWNER", "ADMIN", "MODERATOR"]);
  assert.deepEqual(STORY_AUDIENCES, ["Everyone", "Friends", "Close friends", "Only me"]);
});

test("story drafts preserve the confirmed prompt identity within the same account scope", () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const values = new Map();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      setItem(key, value) { values.set(key, String(value)); },
      getItem(key) { return values.get(key) || null; },
      removeItem(key) { values.delete(key); },
    },
  });
  try {
    const result = saveDraft("account-a", {
      text: "A story",
      audience: "Friends",
      prompt: { id: "prompt-draft", text: "Join the Vibe", draft: true },
      createdPrompt: { id: "prompt-confirmed", text: "Join the Vibe" },
    });
    assert.equal(result.ok, true);
    const draft = loadDraft("account-a");
    assert.deepEqual(draft.createdPrompt, { id: "prompt-confirmed", text: "Join the Vibe" });
    assert.deepEqual(restoreCreatedPrompt(null, draft), draft.createdPrompt);
    assert.deepEqual(restoreCreatedPrompt({ id: "prompt-draft", draft: true }, draft), draft.createdPrompt);
    assert.equal(restoreCreatedPrompt({ id: "other-prompt", draft: true }, draft), null);
    assert.equal(restoreCreatedPrompt({ id: "prompt-draft" }, draft), null);
    assert.equal(loadDraft("account-b"), null);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "localStorage", descriptor);
    else delete globalThis.localStorage;
  }
});

test("promptErrorKind categorizes error codes and status correctly", () => {
  assert.equal(promptErrorKind({ code: "LIMITED_PROMPTS_UNAVAILABLE" }), "limited");
  assert.equal(promptErrorKind({ code: "INVALID_AUDIENCE" }), "audience");
  assert.equal(promptErrorKind({ status: 404 }), "unavailable");
  assert.equal(promptErrorKind({ status: 405 }), "unavailable");
  assert.equal(promptErrorKind({ status: 501 }), "unavailable");
  assert.equal(promptErrorKind({ status: 401 }), "auth");
  assert.equal(promptErrorKind({ status: 403 }), "denied");
  assert.equal(promptErrorKind({ status: 500 }), "network");
  assert.equal(promptErrorKind(new Error("offline")), "network");
});

test("timeLeft and isEnded accurately compute duration and expiration", () => {
  const now = Date.now();
  assert.equal(timeLeft(null), "");
  assert.equal(timeLeft({ status: "ended" }), "ended");
  assert.equal(timeLeft({ status: "expired" }), "ended");

  // 12 hours remaining
  const prompt12h = {
    status: "active",
    ends_at: new Date(now + 12 * 3600 * 1000).toISOString(),
  };
  assert.equal(timeLeft(prompt12h, now), "open for 12 more hours");
  assert.equal(isEnded(prompt12h), false);

  // 3 days remaining
  const prompt3d = {
    status: "active",
    ends_at: new Date(now + 70 * 3600 * 1000).toISOString(),
  };
  assert.equal(timeLeft(prompt3d, now), "open for 3 more days");
  assert.equal(isEnded(prompt3d), false);

  // Expired prompt
  const expiredPrompt = {
    status: "active",
    ends_at: new Date(now - 1000).toISOString(),
  };
  assert.equal(timeLeft(expiredPrompt, now), "ended");
  assert.equal(isEnded(expiredPrompt), true);
});

test("count formats numbers cleanly with k/M suffixes", () => {
  assert.equal(count(0), "0");
  assert.equal(count(42), "42");
  assert.equal(count(1200), "1.2k");
  assert.equal(count(5000), "5k");
  assert.equal(count(1500000), "1.5M");
});

test("backend /api/connect/prompts endpoint contract (live daemon check)", async () => {
  let isBackendLive = false;
  try {
    const ping = await fetch("http://127.0.0.1:5050/api/health");
    isBackendLive = ping.ok;
  } catch {
    isBackendLive = false;
  }

  if (!isBackendLive) {
    // Skip if backend is not running
    return;
  }

  // 1. Trending tab
  const resTrending = await fetch("http://127.0.0.1:5050/api/connect/prompts?tab=trending");
  assert.equal(resTrending.status, 200);
  const dataTrending = await resTrending.json();
  assert.equal(dataTrending.status, "success");
  assert.ok(Array.isArray(dataTrending.prompts));

  // 2. Popular tab
  const resPopular = await fetch("http://127.0.0.1:5050/api/connect/prompts?tab=popular");
  assert.equal(resPopular.status, 200);
  const dataPopular = await resPopular.json();
  assert.equal(dataPopular.status, "success");
  assert.ok(Array.isArray(dataPopular.prompts));

  // 3. Near tab (honestly empty, near_available: false)
  const resNear = await fetch("http://127.0.0.1:5050/api/connect/prompts?tab=near");
  assert.equal(resNear.status, 200);
  const dataNear = await resNear.json();
  assert.equal(dataNear.status, "success");
  assert.deepEqual(dataNear.prompts, []);
  assert.equal(dataNear.near_available, false);

  // 4. Mine tab unauthenticated fails closed with 401
  const resMine = await fetch("http://127.0.0.1:5050/api/connect/prompts?tab=mine");
  assert.equal(resMine.status, 401);
  const dataMine = await resMine.json();
  assert.equal(dataMine.code, "SIGN_IN_REQUIRED");

  // 5. Communities tab unauthenticated fails closed with 401
  const resComm = await fetch("http://127.0.0.1:5050/api/connect/prompts?tab=communities");
  assert.equal(resComm.status, 401);
  const dataComm = await resComm.json();
  assert.equal(dataComm.code, "SIGN_IN_REQUIRED");

  // 6. Invalid tab fails closed with 400
  const resInvalidTab = await fetch("http://127.0.0.1:5050/api/connect/prompts?tab=invalid");
  assert.equal(resInvalidTab.status, 400);
  const dataInvalidTab = await resInvalidTab.json();
  assert.equal(dataInvalidTab.code, "INVALID_TAB");

  // 7. Unsupported query parameter fails closed with 400
  const resInvalidQuery = await fetch("http://127.0.0.1:5050/api/connect/prompts?foo=bar");
  assert.equal(resInvalidQuery.status, 400);
  const dataInvalidQuery = await resInvalidQuery.json();
  assert.equal(dataInvalidQuery.code, "INVALID_QUERY");

  // 8. Missing prompt detail returns 404
  const resMissing = await fetch("http://127.0.0.1:5050/api/connect/prompts/99999999");
  assert.equal(resMissing.status, 404);
  const dataMissing = await resMissing.json();
  assert.equal(dataMissing.code, "PROMPT_UNAVAILABLE");
});
