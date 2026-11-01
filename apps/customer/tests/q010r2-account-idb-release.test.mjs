// Q-010-R2 N3 — account-specific IndexedDB data (Vibe drafts with media) and per-owner drafts are released for the
// DEPARTING account at every session boundary — sign-out, session expiry, missing token, account switch, password change and
// account close — and another account's records on the same device are never deleted.
//   node --test apps/customer/tests/q010r2-account-idb-release.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { releaseAccountCaches, claimAccountCaches, accountReleaseSettled, releaseAccountOwnedData } from "../src/howdiAccountCache.js";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");

// ---- in-memory Storage + IndexedDB (only what the code under test uses) ----
function memStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return { get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), dump: () => Object.fromEntries(m) };
}
function memIdb({ hang = false } = {}) {
  const dbs = new Map(); // name -> Map(store -> Map(key -> value))
  const later = (f) => setTimeout(f, 0);
  const factory = {
    created: [],
    open(name) {
      const req = { result: null, transaction: null, onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null };
      if (hang) return req; // never answers (tab closed mid-release)
      later(() => {
        if (!dbs.has(name)) {
          let aborted = false;
          req.transaction = { abort: () => { aborted = true; } };
          req.result = { objectStoreNames: { contains: () => false }, close() {} };
          req.onupgradeneeded?.();
          if (aborted) { req.error = new Error("AbortError"); req.onerror?.(); return; }
          dbs.set(name, new Map()); factory.created.push(name);
        }
        const stores = dbs.get(name);
        req.result = {
          objectStoreNames: { contains: (s) => stores.has(s) },
          close() {},
          transaction(s) {
            const tx = { oncomplete: null, onerror: null, onabort: null, objectStore: () => ({ delete: (k) => stores.get(s).delete(k) }) };
            later(() => tx.oncomplete?.());
            return tx;
          },
        };
        req.onsuccess?.();
      });
      return req;
    },
    seed(name, store, entries) { if (!dbs.has(name)) dbs.set(name, new Map()); dbs.get(name).set(store, new Map(Object.entries(entries))); },
    keys(name, store) { return [...(dbs.get(name)?.get(store)?.keys() || [])].sort(); },
    has: (name) => dbs.has(name),
  };
  return factory;
}
const A = { id: 7, public_username: "asha" }, B = { id: 9, public_username: "bob" };
const seedDevice = (idb) => idb.seed("howdi-vibe-drafts", "drafts", {
  "draft:v2:7": { owner: "7", media: { dataUrl: "data:A" } }, "draft:asha": { media: {} }, "draft:me": { media: {} },
  "draft:v2:9": { owner: "9", media: { dataUrl: "data:B" } }, "draft:bob": { media: {} },
});
const signedIn = (u, extra = {}) => memStorage({ howdiCacheOwner: u.public_username, howdiUser: JSON.stringify(u), howdiSessionToken: "t", "howdiStoryDraft:v2:7": "{}", "howdiStoryDraft:v2:9": "{}", ...extra });
const B_KEYS = ["draft:bob", "draft:v2:9"];

test("sign-out / session expiry / missing token: the departing account's IndexedDB drafts and story draft are removed; the other account's stay", async () => {
  const idb = memIdb(); seedDevice(idb); const store = signedIn(A);
  releaseAccountCaches({ storage: store, indexedDB: idb });
  await accountReleaseSettled(2000);
  assert.deepEqual(idb.keys("howdi-vibe-drafts", "drafts"), B_KEYS, "only A's v2 + legacy keys and the unattributable shared draft:me are gone");
  assert.equal(store.getItem("howdiStoryDraft:v2:7"), null, "A's story draft removed");
  assert.equal(store.getItem("howdiStoryDraft:v2:9"), "{}", "B's story draft kept");
  assert.equal(store.getItem("howdiCachePendingRelease"), null, "completed release leaves no marker");
  assert.equal(store.getItem("howdiCacheOwner"), null);
});

test("account switch (A → B without sign-out): A's records go, B's records are untouched", async () => {
  const idb = memIdb(); seedDevice(idb); const store = signedIn(A);
  assert.equal(claimAccountCaches("bob", { storage: store, indexedDB: idb }), true);
  await accountReleaseSettled(2000);
  assert.deepEqual(idb.keys("howdi-vibe-drafts", "drafts"), B_KEYS);
  assert.equal(store.getItem("howdiCacheOwner"), "bob");
});

test("same account signing in again (boot / token refresh) deletes nothing", async () => {
  const idb = memIdb(); seedDevice(idb); const store = signedIn(A);
  claimAccountCaches("asha", { storage: store, indexedDB: idb });
  await accountReleaseSettled(200);
  assert.equal(idb.keys("howdi-vibe-drafts", "drafts").length, 5);
});

test("a stored profile that does not match the departing owner is not trusted for id-keyed deletion", async () => {
  const idb = memIdb(); seedDevice(idb); const store = signedIn(A, { howdiUser: JSON.stringify(B) }); // owner asha, profile says bob
  releaseAccountCaches({ storage: store, indexedDB: idb });
  await accountReleaseSettled(2000);
  const left = idb.keys("howdi-vibe-drafts", "drafts");
  assert.ok(left.includes("draft:v2:9") && left.includes("draft:bob"), "B's records survive a mismatched profile");
  assert.ok(!left.includes("draft:asha"), "A's handle-keyed legacy draft still goes");
});

test("cleanup never creates the draft database on a device that has none", async () => {
  const idb = memIdb(); const store = signedIn(A);
  releaseAccountCaches({ storage: store, indexedDB: idb });
  await accountReleaseSettled(2000);
  assert.equal(idb.has("howdi-vibe-drafts"), false);
  assert.deepEqual(idb.created, []);
});

test("interrupted release (tab closed before IndexedDB answered) is completed by the next app start for the departed account only", async () => {
  const hung = memIdb({ hang: true }); const store = signedIn(A);
  releaseAccountCaches({ storage: store, indexedDB: hung });
  store.removeItem("howdiUser"); store.removeItem("howdiSessionToken");
  assert.ok(store.getItem("howdiCachePendingRelease"), "marker kept while IndexedDB has not finished");
  const idb = memIdb(); seedDevice(idb); // next page load: same device data
  claimAccountCaches("", { storage: store, indexedDB: idb }); // boot with no session
  await accountReleaseSettled(2000);
  assert.deepEqual(idb.keys("howdi-vibe-drafts", "drafts"), B_KEYS);
  assert.equal(store.getItem("howdiCachePendingRelease"), null);
});

test("no IndexedDB (private window) never throws and still clears the story draft", async () => {
  const store = signedIn(A);
  assert.doesNotThrow(() => releaseAccountCaches({ storage: store, indexedDB: null }));
  await releaseAccountOwnedData({ ref: "7" }, { storage: store, indexedDB: null });
  assert.equal(store.getItem("howdiStoryDraft:v2:7"), null);
  assert.equal(store.getItem("howdiCachePendingRelease"), null);
});

// ---- every boundary in the app releases BEFORE the stored profile that identifies the departing account is removed ----
const app = readFileSync(join(SRC, "App.jsx"), "utf8");
const releasedBeforeProfileRemoved = (code) => {
  const out = []; let i = -1;
  while ((i = code.indexOf('localStorage.removeItem("howdiUser")', i + 1)) !== -1) {
    const before = code.slice(Math.max(0, i - 400), i);
    out.push(before.includes("releaseAccountCaches(") );
  }
  return out;
};
test("App.jsx: logout, session expiry and missing-token paths call releaseAccountCaches before removing howdiUser", () => {
  const r = releasedBeforeProfileRemoved(app);
  assert.equal(r.length, 3, "three sign-out paths in App.jsx");
  assert.deepEqual(r, [true, true, true]);
});
test("password change and account close release first and wait (bounded) for IndexedDB before reloading", () => {
  for (const f of ["v8/zen/home/extra/changePassword.jsx", "v8/zen/home/extra/accountClose.jsx"]) {
    const s = readFileSync(join(SRC, f), "utf8");
    assert.deepEqual(releasedBeforeProfileRemoved(s), [true], f);
    assert.match(s, /accountReleaseSettled\(\)\.finally\(\(\) => window\.location\.assign\("\/"\)\)/, f);
  }
});
test("Zen R01 reads only the signed-in account's owner-checked composer draft (no shared draft:me fallback)", () => {
  const s = readFileSync(join(SRC, "v8/zen/home/extra/states.jsx"), "utf8");
  assert.match(s, /draft:v2:\$\{o\}/);
  assert.doesNotMatch(s, /\|\| "me"/);
  assert.match(s, /d\.owner === owner/);
});
