import assert from "node:assert/strict";
import test from "node:test";
import {
  fetchAccountStorageScope,
  isValidStorageScope,
  STORAGE_SCOPE_FORMAT,
  STORAGE_SCOPE_ROUTE,
} from "../src/v8/account/accountStorageScope.mjs";

test("validates hs1 base64url storage scope format", () => {
  const valid = "hs1." + "A".repeat(43);
  assert.equal(isValidStorageScope(valid), true);
  assert.equal(STORAGE_SCOPE_FORMAT.test(valid), true);

  assert.equal(isValidStorageScope(null), false);
  assert.equal(isValidStorageScope(undefined), false);
  assert.equal(isValidStorageScope(""), false);
  assert.equal(isValidStorageScope("hs1." + "A".repeat(42)), false); // too short
  assert.equal(isValidStorageScope("hs1." + "A".repeat(44)), false); // too long
  assert.equal(isValidStorageScope("hs2." + "A".repeat(43)), false); // wrong prefix
  assert.equal(isValidStorageScope("hs1." + "A".repeat(42) + "+"), false); // '+' is not base64url
  assert.equal(isValidStorageScope("hs1." + "A".repeat(42) + "/"), false); // '/' is not base64url
});

test("fetchAccountStorageScope fetches scope with no-store and validates response", async () => {
  const validScope = "hs1." + "B".repeat(43);
  let calledUrl = null;
  let calledOpts = null;

  const mockApi = async (url, opts) => {
    calledUrl = url;
    calledOpts = opts;
    return { status: "success", storage_scope: validScope };
  };

  const scope = await fetchAccountStorageScope(mockApi, { isCurrentSession: () => true });
  assert.equal(calledUrl, STORAGE_SCOPE_ROUTE);
  assert.equal(calledOpts.method, "GET");
  assert.equal(calledOpts.cache, "no-store");
  assert.equal(scope, validScope);
});

test("fetchAccountStorageScope fails closed on error, 503, or invalid format", async () => {
  const failApi = async () => ({ status: "error", code: "ACCOUNT_STORAGE_SCOPE_UNAVAILABLE" });
  assert.equal(await fetchAccountStorageScope(failApi, { isCurrentSession: () => true }), null);

  const badFormatApi = async () => ({ status: "success", storage_scope: "invalid-scope" });
  assert.equal(await fetchAccountStorageScope(badFormatApi, { isCurrentSession: () => true }), null);

  const throwApi = async () => { throw new Error("network down"); };
  assert.equal(await fetchAccountStorageScope(throwApi, { isCurrentSession: () => true }), null);
});

test("fetchAccountStorageScope aborts and returns null if session changes during fetch", async () => {
  let sessionValid = true;
  const slowApi = async () => {
    sessionValid = false; // session expired or switched during in-flight request
    return { status: "success", storage_scope: "hs1." + "C".repeat(43) };
  };

  const scope = await fetchAccountStorageScope(slowApi, { isCurrentSession: () => sessionValid });
  assert.equal(scope, null);
});
