// Shared-device privacy: browser caches that hold one account's data.
// Cleared on sign-out, on session expiry and before a different account signs in,
// so the next person on the device never sees the previous account's messages,
// payment methods, wallet, orders or settings.

import { LEGACY_ROLE_DRAFT_KEY, NATIVE_ROLE_DRAFT_KEY } from "./components/nativeRoleDraft.mjs";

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
  "howdiProfile",
  "howdi_connect_profile",
  "howdiConnectViewerKey",
  "howdiPendingRole",
  LEGACY_ROLE_DRAFT_KEY,
  "howdiAuthToken",
  "howdiSignupToken",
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
export const ACCOUNT_CACHE_PREFIXES = ["howdiOrders_", "howdiWishlist_", "howdiSecurityAlerts_", "howdiSecuritySessions_", "howdi_recently_viewed_v1:", "howdiAddresses_", "howdi.learn.path-choice.v1:", "howdi.sandbox.provider.intent.v1:"];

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

export function claimAccountCaches(handle, { storage } = {}) {
  let store = storage;
  try { if (!store && typeof localStorage !== "undefined") store = localStorage; } catch { store = null; }
  if (!store) return false;
  const next = String(handle || "").trim().toLowerCase();
  try {
    const prev = store.getItem(OWNER_KEY) || "";
    // A different account (or an unknown previous owner) → drop every account cache,
    // keeping only the guest cart so a guest who signs in keeps their basket.
    // No signed-in account → nothing account-scoped may stay (covers caches written before ownership existed).
    if (prev !== next || !next) clearAccountCaches({ keepGuest: !prev, storage: store });
    if (next) store.setItem(OWNER_KEY, next); else store.removeItem(OWNER_KEY);
    return prev !== next;
  } catch { return false; }
}

export function releaseAccountCaches({ storage } = {}) {
  let store = storage;
  try { if (!store && typeof localStorage !== "undefined") store = localStorage; } catch { store = null; }
  const removed = clearAccountCaches({ keepGuest: false, storage: store });
  try {
    const all = [];
    for (let i = 0; i < (store?.length || 0); i += 1) all.push(store.key(i));
    for (const key of all) if (key && RELEASE_ONLY_PREFIXES.some((p) => key.startsWith(p))) { store.removeItem(key); removed.push(key); }
  } catch {}
  try { store?.removeItem(OWNER_KEY); } catch {}
  try {
    store?.removeItem("howdiConnectViewerKey");
  } catch {}
  try {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.removeItem("howdi.work.bookdraft.v1");
      sessionStorage.removeItem(NATIVE_ROLE_DRAFT_KEY);
      sessionStorage.removeItem("howdiSignupToken");
      sessionStorage.removeItem("howdiAuthToken");
    }
  } catch {}
  return removed;
}
