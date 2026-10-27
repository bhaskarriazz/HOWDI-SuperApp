// Mute cache scope (P2-01): device mute caches and pending writes are keyed only by the authoritative session boundary.
// API-failure fallback and account-switch isolation are verified against the real prompts.js helpers.
import test from "node:test";
import assert from "node:assert/strict";

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)); },
  removeItem: (k) => { store.delete(k); },
};
const { loadMuted, setMuted, syncMute, pullMuted } = await import("../src/v8/connect/prompts.js");

const A = "session-aaaaaaaa-0000-4000-8000-000000000001";
const B = "session-bbbbbbbb-0000-4000-8000-000000000002";
const reset = () => store.clear();
const failing = async () => { throw new Error("server unavailable"); };
const accepted = async () => ({ status: "success" });
const serverList = (muted) => async () => ({ muted });

test("no session boundary: nothing is read or written and no generic key is created", async () => {
  reset();
  assert.deepEqual(setMuted(null, "mallory", "Mallory", true), []);
  assert.deepEqual(setMuted(undefined, "mallory", "Mallory", true), []);
  assert.deepEqual(loadMuted(null), []);
  assert.equal(await pullMuted(serverList([{ handle: "mallory" }]), null), null);
  assert.equal(await syncMute(failing, "mallory", true, null), "device");
  assert.equal(store.size, 0, `no key may be written without a boundary; found ${[...store.keys()].join(", ")}`);
});

test("account switch: A's device mute is invisible under B", () => {
  reset();
  setMuted(A, "mallory", "Mallory", true);
  assert.equal(loadMuted(A).length, 1);
  assert.deepEqual(loadMuted(B), []);
});

test("API failure fallback: syncMute reports 'device' and records the pending write under the same boundary only", async () => {
  reset();
  assert.equal(await syncMute(failing, "mallory", true, A), "device");
  const pending = JSON.parse(store.get(`howdiStoryMutePending:v1:${A}`));
  assert.equal(pending.mallory, "on");
  assert.equal(store.has(`howdiStoryMutePending:v1:${B}`), false, "B must not inherit A's pending write");
});

test("API success clears the pending write and reports 'account'", async () => {
  reset();
  await syncMute(failing, "mallory", true, A);
  assert.equal(await syncMute(accepted, "mallory", true, A), "account");
  assert.equal(JSON.parse(store.get(`howdiStoryMutePending:v1:${A}`)).mallory, undefined);
});

test("pullMuted under B never returns A's device mute", async () => {
  reset();
  setMuted(A, "mallory", "Mallory", true);
  assert.deepEqual(await pullMuted(serverList([]), B), []);
  assert.equal(loadMuted(A).length, 1, "A's own cache is untouched by B's read");
});

test("pullMuted with an unreachable server returns null and leaves the cache as it was", async () => {
  reset();
  setMuted(A, "mallory", "Mallory", true);
  assert.equal(await pullMuted(failing, A), null);
  assert.equal(loadMuted(A).length, 1);
});
