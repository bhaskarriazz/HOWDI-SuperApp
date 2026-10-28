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

// ---- R4 P2-01: accurate messaging, storage failure, logout and account switch ----
const { muteDeviceSaved, muteResultMessage } = await import("../src/v8/connect/prompts.js");
const withFailingStorage = (fn) => { const real = globalThis.localStorage; globalThis.localStorage = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem: () => { throw new Error("blocked"); } }; try { return fn(); } finally { globalThis.localStorage = real; } };

test("mute messages mirror what persisted: account, device-only, or failure", () => {
  assert.match(muteResultMessage("Mallory Q", "account", false), /Saved to your account/);
  assert.match(muteResultMessage("Mallory Q", "account", true), /Saved to your account/);
  assert.match(muteResultMessage("Mallory Q", "device", true), /on this device/);
  assert.match(muteResultMessage("Mallory Q", "device", false), /Couldn't save this mute/);
  assert.doesNotMatch(muteResultMessage("Mallory Q", "device", false), /on this device|Saved/);
});

test("server failure with no scope: nothing is saved on the device and the message says so", async () => {
  reset(); setMuted("", "mallory", "Mallory", true);
  const saved = muteDeviceSaved("", "mallory"); const r = await syncMute(failing, "mallory", true, "");
  assert.equal(saved, false); assert.equal(r, "device");
  assert.match(muteResultMessage("Mallory", r, saved), /Couldn't save this mute/);
});

test("server failure with a scope: device fallback is saved under that scope and the message says so", async () => {
  reset(); setMuted(A, "mallory", "Mallory", true);
  const saved = muteDeviceSaved(A, "mallory"); const r = await syncMute(failing, "mallory", true, A);
  assert.equal(saved, true); assert.match(muteResultMessage("Mallory", r, saved), /on this device/);
});

test("unavailable device storage never yields a device-saved claim", async () => {
  reset();
  withFailingStorage(() => { setMuted(A, "mallory", "Mallory", true); assert.equal(muteDeviceSaved(A, "mallory"), false); });
  const r = await syncMute(failing, "mallory", true, A);
  assert.match(muteResultMessage("Mallory", r, false), /Couldn't save this mute/);
});

test("server success with storage unavailable still reports the account save only", async () => {
  reset(); const r = await syncMute(accepted, "mallory", true, A);
  assert.equal(r, "account"); assert.match(muteResultMessage("Mallory", r, false), /Saved to your account/);
});

test("logout and account switch: B never sees A's device mute or pending write", async () => {
  reset(); setMuted(A, "mallory", "Mallory", true); await syncMute(failing, "mallory", true, A);
  assert.equal(muteDeviceSaved(B, "mallory"), false); assert.equal(muteDeviceSaved(null, "mallory"), false); assert.equal(muteDeviceSaved("", "mallory"), false);
  assert.deepEqual(loadMuted(B), []);
});
