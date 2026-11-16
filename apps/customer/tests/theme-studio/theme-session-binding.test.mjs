import test from "node:test";
import assert from "node:assert/strict";
import { resolveThemeAccountRef, themeSessionIsCurrent } from "../../src/v8/zen/theme-studio/themeSessionBinding.mjs";

test("theme storage is bound only to the immutable current account and live session", () => {
  const liveA = { phase: "signed_in", accountId: "acct-a", boundary: "session-a", handle: "@renamable", isCurrent: () => true };
  assert.equal(resolveThemeAccountRef("acct-a", liveA), "account-acct-a");
  assert.equal(themeSessionIsCurrent("account-acct-a", "acct-a", liveA), true);
  assert.equal(resolveThemeAccountRef("acct-a", { ...liveA, handle: "@renamed" }), "account-acct-a");
  assert.equal(resolveThemeAccountRef("acct-b", liveA), null);
  assert.equal(resolveThemeAccountRef("acct-a", { ...liveA, phase: "signed_out" }), null);
  assert.equal(resolveThemeAccountRef("acct-a", { ...liveA, phase: "hydrating" }), null);
  assert.equal(resolveThemeAccountRef(null, liveA), null);
  assert.equal(resolveThemeAccountRef("acct-a", { ...liveA, isCurrent: () => false }), null);
  assert.equal(resolveThemeAccountRef("acct-a", { ...liveA, isCurrent: () => { throw new Error("revoked"); } }), null);
  assert.equal(themeSessionIsCurrent("account-acct-a", "acct-a", { ...liveA, boundary: "session-b", isCurrent: () => false }), false);
});
