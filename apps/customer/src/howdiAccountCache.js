// Shared-device privacy: browser caches that hold one account's data.
// Cleared on sign-out, on session expiry and before a different account signs in,
// so the next person on the device never sees the previous account's messages,
// payment methods, wallet, orders or settings.

// Exact keys written by the customer app that carry account data.
export const ACCOUNT_CACHE_KEYS = [
  "howdiMessages",
  "howdiNotifications",
  "howdiPaymentMethods",
  "howdiWalletBalance",
  "howdiWalletTransactions",
  "howdiCashbackStats",
  "howdiRewardPoints",
  "howdiRewardHistory",
  "howdiLearningCourses",
  "howdiSubscriptionHistory",
  "howdiProfilePreferences",
  "howdiProfileMedia",
  "howdiSecuritySessions",
  "howdiSecurityAlerts",
  "howdiLikedCommentIds",
  "howdiInterestPref",
  "howdiWorksSavedWorkers",
  "howdi_vibe_cart_session",
  "howdi_vibe_checkout_session",
  "howdiVibeAdminToken",
  "howdiStoryMusicSaved",
  "howdi_taste_events_v1",
];

// Keys suffixed with the account handle (howdiOrders_<handle>, …).
// howdiAddresses_<handle|"account"> holds delivery addresses (handle-less accounts all share "_account"), so it is account data too.
export const ACCOUNT_CACHE_PREFIXES = ["howdiOrders_", "howdiWishlist_", "howdiSecurityAlerts_", "howdiSecuritySessions_", "howdi_recently_viewed_v1:", "howdiAddresses_"];

// Zen Shop bag (howdi.zen.shop.bag.v2:<owner>). Already account-scoped by key; removed on sign-out and session expiry so nothing
// of the departing account (or a guest bag) stays on the device. Not cleared on an account claim: a returning account keeps its bag.
export const RELEASE_ONLY_PREFIXES = ["howdi.zen.shop.bag."];

// Guest shopping state: kept when a guest signs in (their cart follows them),
// cleared on sign-out so it does not carry over to the next person.
export const GUEST_CACHE_KEYS = [
  "howdiCart",
  "howdiSavedForLater",
  "howdiProductLikes",
  "howdiRecentlyViewed",
  "howdiProductComments",
  "howdi_recently_viewed_v1",
];

export function clearAccountCaches({ keepGuest = false, storage } = {}) {
  let store = storage;
  try { if (!store && typeof localStorage !== "undefined") store = localStorage; } catch { store = null; }
  if (!store) return [];
  const removed = [];
  const exact = keepGuest ? ACCOUNT_CACHE_KEYS : [...ACCOUNT_CACHE_KEYS, ...GUEST_CACHE_KEYS];
  try {
    const all = [];
    for (let i = 0; i < store.length; i += 1) all.push(store.key(i));
    for (const key of all) {
      if (!key) continue;
      if (exact.includes(key) || ACCOUNT_CACHE_PREFIXES.some((p) => key.startsWith(p))) {
        store.removeItem(key);
        removed.push(key);
      }
    }
  } catch {}
  return removed;
}

// Signed-in identity that owns the current caches; used to detect an account switch.
const OWNER_KEY = "howdiCacheOwner";

// Q-010-R2 N3: account-specific data outside the exact/prefix lists above — IndexedDB records and per-owner localStorage
// drafts keyed by the account's client id (draftOwnerOf in v8/connect/prompts.js). They are released ONLY for the departing
// account: its own keys are computed from its stored identity, so another account's records on the device are never touched.
//   howdi-vibe-drafts / drafts: draft:v2:<id> (Vibe composer, media included), legacy draft:<handle>, legacy shared draft:me
//   localStorage: howdiStoryDraft:v2:<id> (story composer, media included when small enough)
export const ACCOUNT_IDB_STORES = Object.freeze([
  { db: "howdi-vibe-drafts", store: "drafts", keys: ({ ref, handle }) => [ref && `draft:v2:${ref}`, handle && `draft:${handle}`, "draft:me"] },
]);
export const ACCOUNT_OWNER_STORAGE_KEYS = Object.freeze([({ ref }) => ref && `howdiStoryDraft:v2:${ref}`]);

// The departing account as the app stored it (howdiUser is written at sign-in and removed after release).
function departingOwner(store, handle) {
  let u = null;
  try { u = JSON.parse(store?.getItem("howdiUser") || "null"); } catch { u = null; }
  const id = u && u.id;
  const ref = typeof id === "string" && id.trim() ? id.trim() : (typeof id === "number" && Number.isFinite(id) ? String(id) : null);
  const storedHandle = String((u && (u.public_username || u.username)) || "").trim().toLowerCase();
  const h = String(handle || "").trim().toLowerCase();
  // Only trust the stored record when it is the same account as the departing owner (or no owner was recorded).
  if (h && storedHandle && storedHandle !== h) return { ref: null, handle: h };
  return { ref, handle: h || storedHandle || null };
}

// Deletes the given keys from one object store without ever creating the database (an empty database created here would
// stop the composer's own versioned open from creating its store). Resolves to the list of keys requested; never throws.
function deleteIdbKeys(idbFactory, { db, store }, keys) {
  return new Promise((resolve) => {
    if (!idbFactory || !keys.length) { resolve([]); return; }
    let req;
    try { req = idbFactory.open(db); } catch { resolve([]); return; }
    req.onupgradeneeded = () => { try { req.transaction.abort(); } catch { /* aborting is the point */ } }; // database did not exist
    req.onerror = () => resolve([]);
    req.onblocked = () => resolve([]);
    req.onsuccess = () => {
      const conn = req.result;
      try {
        if (!conn.objectStoreNames.contains(store)) { conn.close(); resolve([]); return; }
        const tx = conn.transaction(store, "readwrite");
        for (const k of keys) tx.objectStore(store).delete(k);
        tx.oncomplete = () => { conn.close(); resolve(keys); };
        tx.onerror = tx.onabort = () => { conn.close(); resolve([]); };
      } catch { try { conn.close(); } catch { /* ignore */ } resolve([]); }
    };
  });
}

// Removes the departing account's IndexedDB records and per-owner drafts. Synchronous part (localStorage) happens now; the
// returned promise settles when IndexedDB is done. Never throws.
// A release whose IndexedDB part has not finished yet (tab closed, page navigated). Retried by the next claimAccountCaches —
// which runs on every app start and sign-in — so an interrupted release still completes for the account that left.
const PENDING_KEY = "howdiCachePendingRelease";
let lastRelease = Promise.resolve([]);
export function releaseAccountOwnedData(owner, { storage, indexedDB: idbFactory } = {}) {
  let store = storage;
  try { if (!store && typeof localStorage !== "undefined") store = localStorage; } catch { store = null; }
  let idb = idbFactory;
  try { if (idb === undefined && typeof indexedDB !== "undefined") idb = indexedDB; } catch { idb = null; }
  const o = { ref: owner?.ref || null, handle: owner?.handle || null };
  for (const keyOf of ACCOUNT_OWNER_STORAGE_KEYS) { const k = keyOf(o); if (k) { try { store?.removeItem(k); } catch { /* ignore */ } } }
  if (!idb) return (lastRelease = Promise.resolve([]));
  try { store?.setItem(PENDING_KEY, JSON.stringify(o)); } catch { /* storage blocked: best effort */ }
  lastRelease = Promise.all(ACCOUNT_IDB_STORES.map((s) => deleteIdbKeys(idb, s, s.keys(o).filter(Boolean))))
    .then((r) => { try { if (store?.getItem(PENDING_KEY) === JSON.stringify(o)) store.removeItem(PENDING_KEY); } catch { /* ignore */ } return r.flat(); })
    .catch(() => []);
  return lastRelease;
}
// Resolves when the latest release's IndexedDB work has finished, or after timeoutMs — for screens that reload right after
// signing out. Never rejects.
export function accountReleaseSettled(timeoutMs = 1500) {
  return Promise.race([lastRelease.catch(() => []), new Promise((r) => setTimeout(r, timeoutMs))]);
}

export function claimAccountCaches(handle, { storage, indexedDB: idbFactory } = {}) {
  let store = storage;
  try { if (!store && typeof localStorage !== "undefined") store = localStorage; } catch { store = null; }
  if (!store) return false;
  const next = String(handle || "").trim().toLowerCase();
  try {
    // Finish a release that was interrupted before its IndexedDB part completed (only ever the departed account's own keys).
    try { const pend = JSON.parse(store.getItem(PENDING_KEY) || "null"); if (pend && (pend.ref || pend.handle)) releaseAccountOwnedData(pend, { storage: store, indexedDB: idbFactory }); } catch { try { store.removeItem(PENDING_KEY); } catch { /* ignore */ } }
    const prev = store.getItem(OWNER_KEY) || "";
    // A different account (or an unknown previous owner) → drop every account cache,
    // keeping only the guest cart so a guest who signs in keeps their basket.
    // No signed-in account → nothing account-scoped may stay (covers caches written before ownership existed).
    if (prev !== next || !next) clearAccountCaches({ keepGuest: !prev, storage: store });
    // Account switch: the previous owner's IndexedDB records and drafts go with it (never the incoming account's).
    if (prev && prev !== next) releaseAccountOwnedData(departingOwner(store, prev), { storage: store, indexedDB: idbFactory });
    if (next) store.setItem(OWNER_KEY, next); else store.removeItem(OWNER_KEY);
    return prev !== next;
  } catch { return false; }
}

// Call BEFORE removing "howdiUser": the departing account's own IndexedDB records are identified from it.
export function releaseAccountCaches({ storage, indexedDB: idbFactory } = {}) {
  let store = storage;
  try { if (!store && typeof localStorage !== "undefined") store = localStorage; } catch { store = null; }
  let owner = null;
  try { owner = departingOwner(store, store?.getItem(OWNER_KEY) || ""); } catch { owner = null; }
  const removed = clearAccountCaches({ keepGuest: false, storage: store });
  try {
    const all = [];
    for (let i = 0; i < (store?.length || 0); i += 1) all.push(store.key(i));
    for (const key of all) if (key && RELEASE_ONLY_PREFIXES.some((p) => key.startsWith(p))) { store.removeItem(key); removed.push(key); }
  } catch {}
  if (owner && (owner.ref || owner.handle)) releaseAccountOwnedData(owner, { storage: store, indexedDB: idbFactory });
  try { store?.removeItem(OWNER_KEY); } catch {}
  return removed;
}
