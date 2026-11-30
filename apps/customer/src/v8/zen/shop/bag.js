// SHOP bag — local to the Zen Shop module (the legacy App cart is not reachable from here).
// Lines hold only ids + display copy; prices are re-validated against POST /api/shop/cart/validate on the Bag screen.
//
// Account isolation (D1): the bag is stored per account — howdi.zen.shop.bag.v2:<owner> — and the in-memory copy is re-bound
// to the signed-in account on every read and write, so one account's bag can never be shown or written under another account
// on the same device (switch, sign-out, sign-in, reload, expired session). Sign-out and session expiry also remove the bag keys
// (howdiAccountCache.releaseAccountCaches); that is defence in depth, isolation does not depend on it.
// Guest bag policy (founder, 30 Oct 2026): a guest's bag moves to an account only on an explicit guest sign-in — this page has
// seen no signed-in account since it loaded — and only when that account has no bag of its own. It is never merged into an
// existing account bag and never moved during an authenticated account switch. Otherwise the guest bag is discarded at sign-in.
// Nothing is ever moved between two accounts' bags.
import { useSyncExternalStore } from "react";

export const BAG_KEY_PREFIX = "howdi.zen.shop.bag.";
const KEY_V2 = `${BAG_KEY_PREFIX}v2:`;
const LEGACY_KEY = `${BAG_KEY_PREFIX}v1`; // device-wide, owner unknown → never adopted by any account
const GUEST = "guest";
const EMPTY = () => ({ lines: [], gift: false, giftText: "" });

const store = () => { try { return window.localStorage; } catch { return null; } };
const read = (k) => { try { const s = JSON.parse(store()?.getItem(k) || "null"); return s && Array.isArray(s.lines) ? { gift: false, giftText: "", ...s } : null; } catch { return null; } };
const write = (k, v) => { try { if (v && (v.lines.length || v.gift || v.giftText)) store()?.setItem(k, JSON.stringify(v)); else store()?.removeItem(k); } catch { /* storage unavailable */ } };

// Short, stable tag for accounts without a public @handle, so storage keys do not show the phone number in plain text.
// It is a hash of a short identifier, not a secret: isolation comes from the key being per account, not from hiding it.
const tag = (s) => { let a = 0x811c9dc5, b = 0x01000193 ^ 0x5bd1e995; for (let i = 0; i < s.length; i += 1) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193) >>> 0; b = Math.imul(b ^ c, 0x5bd1e995) >>> 0; } return a.toString(36) + b.toString(36); };

/** The account that owns the bag right now: the signed-in account (session token + stored user), otherwise the guest. */
export function bagOwner() {
  const s = store(); if (!s) return GUEST;
  try {
    if (!s.getItem("howdiSessionToken")) return GUEST;
    const u = JSON.parse(s.getItem("howdiUser") || "null");
    if (!u) return GUEST;
    const handle = String(u.public_username || u.username || "").trim().toLowerCase();
    if (handle) return `h:${handle}`;
    const anchor = String(u.phone || u.email || "").trim().toLowerCase();
    return anchor ? `a:${tag(anchor)}` : GUEST;
  } catch { return GUEST; }
}
export const bagKeyFor = (owner) => `${KEY_V2}${owner}`;

try { store()?.removeItem(LEGACY_KEY); } catch { /* storage unavailable */ }

let owner = null;
let state = EMPTY();
let seenAccount = false; // a signed-in account has owned the bag at some point since this page loaded
// Re-bind the in-memory bag to whoever owns it now. Returns the current state (same object while the owner is unchanged).
function sync() {
  const next = bagOwner();
  if (next === owner) return state;
  const prev = owner; owner = next;
  let mine = read(bagKeyFor(next)) || EMPTY();
  if (prev === GUEST && next !== GUEST) {
    const guest = read(bagKeyFor(GUEST));
    if (guest && guest.lines.length) {
      if (!seenAccount && !mine.lines.length) { mine = { ...guest }; write(bagKeyFor(next), mine); } // explicit guest sign-in, empty account bag
      write(bagKeyFor(GUEST), null); // transferred or not, the guest bag ends at sign-in — never merged, never kept for someone else
    }
  }
  if (next !== GUEST) seenAccount = true;
  state = mine;
  return state;
}
const subs = new Set();
const notify = () => subs.forEach((f) => f());
const emit = (fn) => { const cur = sync(); state = fn(cur); write(bagKeyFor(owner), state); notify(); };
const keyOf = (l) => `${l.productId}:${l.variantId || ""}`;
// Another tab signing in/out or changing this account's bag.
try { window.addEventListener("storage", (e) => { if (!e.key || e.key === "howdiSessionToken" || e.key === "howdiUser" || e.key.startsWith(BAG_KEY_PREFIX)) { if (!e.key || e.key === bagKeyFor(owner)) owner = null; sync(); notify(); } }); } catch { /* no window */ }

export const bag = {
  get: () => sync(),
  add(line) {
    const increment = Number(line?.quantity ?? 1);
    if (!Number.isSafeInteger(increment) || increment < 1) return;
    emit((s) => {
      const k = keyOf(line), ex = s.lines.find((l) => keyOf(l) === k);
      if (!ex) return { ...s, lines: [...s.lines, { ...line, quantity: increment }] };
      return { ...s, lines: s.lines.map((l) => {
        if (keyOf(l) !== k) return l;
        const quantity = Number(l.quantity) + increment;
        return Number.isSafeInteger(quantity) && quantity > 0 ? { ...l, ...line, quantity } : l;
      }) };
    });
  },
  setQty(k, q) {
    const quantity = Number(q);
    if (!Number.isSafeInteger(quantity)) return;
    emit((s) => ({ ...s, lines: quantity <= 0 ? s.lines.filter((l) => keyOf(l) !== k) : s.lines.map((l) => (keyOf(l) === k ? { ...l, quantity } : l)) }));
  },
  setPrice(k, price) { const s = sync(); if (s.lines.some((l) => keyOf(l) === k && l.price !== price)) emit((c) => ({ ...c, lines: c.lines.map((l) => (keyOf(l) === k ? { ...l, price } : l)) })); },
  setGift(patch) { emit((s) => ({ ...s, ...patch })); },
  // Replace only the current owner's server-authoritative lines. This is intentionally
  // narrower than add/setQty: it cannot rebind a bag to a different account and it
  // preserves the local gift-note preview because that field is not persisted by CB-01.
  replaceLines(lines) {
    const next = Array.isArray(lines) ? lines.map((line) => ({
      productId: String(line?.productId ?? ""),
      variantId: line?.variantId == null ? null : String(line.variantId),
      quantity: Number(line?.quantity),
      name: String(line?.name || ""),
      image: String(line?.image || ""),
      maker: String(line?.creator?.public_username || line?.maker || ""),
      option: String(line?.variantLabel || line?.option || ""),
      price: Number.isFinite(Number(line?.unitPrice)) ? Number(line.unitPrice) : Number(line?.price) || 0,
    })).filter((line) => line.productId && Number.isSafeInteger(line.quantity) && line.quantity > 0) : [];
    const current = sync();
    state = { ...current, lines: next };
    write(bagKeyFor(owner), state);
    notify();
    return state;
  },
  key: keyOf,
};
export function useBag() { return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => sync()); }
export const bagCount = (s) => s.lines.reduce((n, l) => n + l.quantity, 0);
export const bagSubtotal = (s) => s.lines.reduce((n, l) => n + (Number(l.price) || 0) * l.quantity, 0);
