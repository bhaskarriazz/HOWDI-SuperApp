import test from "node:test";
import assert from "node:assert/strict";
import { fromAccount, toAccount } from "../src/v8/zen/home/langSync.mjs";
const LANGS = [["en", "English", false], ["hi", "Hindi", false], ["ta", "Tamil", false], ["ur", "Urdu", true]];
test("fromAccount maps names to codes, ignores unknown", () => {
  assert.deepEqual(fromAccount(["Hindi", "English", "Klingon"], LANGS), { read: "hi", write: "en" });
  assert.deepEqual(fromAccount(["Klingon"], LANGS), {}); assert.deepEqual(fromAccount(null, LANGS), {});
});
test("toAccount puts read first, write second, keeps other account languages", () => {
  assert.deepEqual(toAccount({ read: "ta" }, { read: "en", write: "hi" }, ["English", "Hindi", "Marathi"], LANGS), { preferred_languages: ["Tamil", "Hindi", "English", "Marathi"] });
  assert.deepEqual(toAccount({ write: "en" }, { read: "en", write: "hi" }, [], LANGS), { preferred_languages: ["English"] });
});
test("nothing else leaves the device", () => {
  assert.equal(toAccount({ translateChats: false }, { read: "en", write: "en" }, [], LANGS), null);
  assert.equal(toAccount({ read: "xx" }, { read: "en", write: "en" }, [], LANGS), null);
});
