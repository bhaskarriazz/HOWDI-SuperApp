// R4 P1-02: Story drafts are owned by the verified account id. No owner means no draft (fail closed).
import test from "node:test";
import assert from "node:assert/strict";

const store = new Map(); let failWrites = false;
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { if (failWrites) throw new Error("QuotaExceededError"); store.set(k, String(v)); },
  removeItem: (k) => { store.delete(k); },
};
const { draftOwnerOf, saveDraft, loadDraft, clearDraft } = await import("../src/v8/connect/prompts.js");
const reset = () => { store.clear(); failWrites = false; };
const alice = { id: "101", public_username: "alice" }; const bob = { id: "202", public_username: "bob" };
const draft = (text) => ({ text, media: null, track: null, audience: "Everyone", prompt: null });

test("draftOwnerOf accepts only a non-empty string or finite numeric id", () => {
  assert.equal(draftOwnerOf(alice), "101"); assert.equal(draftOwnerOf({ id: 7 }), "7");
  for (const bad of [null, undefined, {}, { id: "" }, { id: "  " }, { id: NaN }, { id: null }, { public_username: "alice" }, { id: {} }]) assert.equal(draftOwnerOf(bad), null);
});

test("same-account draft restoration still works", () => {
  reset(); const o = draftOwnerOf(alice);
  assert.deepEqual(saveDraft(o, draft("hello")), { ok: true, mediaDropped: false });
  assert.equal(loadDraft(o).text, "hello");
  clearDraft(o); assert.equal(loadDraft(o), null);
});

test("another account never reads or overwrites this account's draft", () => {
  reset(); saveDraft(draftOwnerOf(alice), draft("ALICE-PRIVATE"));
  assert.equal(loadDraft(draftOwnerOf(bob)), null);
  saveDraft(draftOwnerOf(bob), draft("BOB"));
  assert.equal(loadDraft(draftOwnerOf(alice)).text, "ALICE-PRIVATE", "Bob's save did not overwrite Alice");
  clearDraft(draftOwnerOf(bob)); assert.equal(loadDraft(draftOwnerOf(alice)).text, "ALICE-PRIVATE", "Bob's clear did not delete Alice");
});

test("missing or invalid owner fails closed on save, load and clear; no generic key is ever written", () => {
  reset();
  for (const owner of [null, undefined, "", 0, false]) {
    assert.deepEqual(saveDraft(owner, draft("x")), { ok: false, mediaDropped: false });
    assert.equal(loadDraft(owner), null); clearDraft(owner);
  }
  assert.equal(store.size, 0, `found keys: ${[...store.keys()].join(", ")}`);
});

test("legacy v1 records (username or generic 'me') are never returned", () => {
  reset();
  store.set("howdiStoryDraft:v1:me", JSON.stringify({ text: "LEGACY-ME" }));
  store.set("howdiStoryDraft:v1:alice", JSON.stringify({ text: "LEGACY-ALICE" }));
  assert.equal(loadDraft("101"), null); assert.equal(loadDraft("me"), null); assert.equal(loadDraft(null), null);
});

test("a record whose owner field does not match is rejected even under the right key", () => {
  reset(); store.set("howdiStoryDraft:v2:101", JSON.stringify({ text: "PLANTED", owner: "202" }));
  assert.equal(loadDraft("101"), null);
  store.set("howdiStoryDraft:v2:101", JSON.stringify({ text: "NO-OWNER" }));
  assert.equal(loadDraft("101"), null);
});

test("device storage failure reports ok:false so the UI cannot claim a save", () => {
  reset(); failWrites = true;
  assert.equal(saveDraft("101", draft("x")).ok, false);
  assert.equal(loadDraft("101"), null);
});

test("named private audience and retry key persist only in the matching account draft", () => {
  reset();
  const privateDraft = { ...draft("private story"), audience: "Named list", audienceListCode: "aud_" + "a".repeat(32),
    audienceListSummary: { name: "Family", emoji: "💙", memberCount: 2, version: 3 }, publishRequestKey: "b5d077e8-f095-42de-9c36-88b1a8aaf71e" };
  assert.equal(saveDraft(draftOwnerOf(alice), privateDraft).ok, true);
  assert.equal(loadDraft(draftOwnerOf(alice)).audience, "Named list");
  assert.equal(loadDraft(draftOwnerOf(alice)).audienceListCode, privateDraft.audienceListCode);
  assert.equal(loadDraft(draftOwnerOf(alice)).audienceListSummary.version, 3);
  assert.equal(loadDraft(draftOwnerOf(alice)).publishRequestKey, privateDraft.publishRequestKey);
  assert.equal(loadDraft(draftOwnerOf(bob)), null, "another account cannot read the private audience selection or retry key");
});
