// SHOP bag — local to the Zen Shop module (the legacy App cart is not reachable from here).
// Lines hold only ids + display copy; prices are re-validated against POST /api/shop/cart/validate on the Bag screen.
import { useSyncExternalStore } from "react";
const KEY = "howdi.zen.shop.bag.v1";
let state = { lines: [], gift: false, giftText: "" };
try { const s = JSON.parse(window.localStorage.getItem(KEY) || "null"); if (s && Array.isArray(s.lines)) state = { gift: false, giftText: "", ...s }; } catch { /* storage unavailable */ }
const subs = new Set();
const emit = (next) => { state = next; try { window.localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ } subs.forEach((f) => f()); };
const keyOf = (l) => `${l.productId}:${l.variantId || ""}`;
export const bag = {
  get: () => state,
  add(line) { const k = keyOf(line); const ex = state.lines.find((l) => keyOf(l) === k);
    emit({ ...state, lines: ex ? state.lines.map((l) => (keyOf(l) === k ? { ...l, ...line, quantity: Math.min(10, l.quantity + (line.quantity || 1)) } : l)) : [...state.lines, { ...line, quantity: line.quantity || 1 }] }); },
  setQty(k, q) { emit({ ...state, lines: q <= 0 ? state.lines.filter((l) => keyOf(l) !== k) : state.lines.map((l) => (keyOf(l) === k ? { ...l, quantity: Math.min(10, q) } : l)) }); },
  setPrice(k, price) { if (state.lines.some((l) => keyOf(l) === k && l.price !== price)) emit({ ...state, lines: state.lines.map((l) => (keyOf(l) === k ? { ...l, price } : l)) }); },
  setGift(patch) { emit({ ...state, ...patch }); },
  key: keyOf,
};
export function useBag() { return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state); }
export const bagCount = (s) => s.lines.reduce((n, l) => n + l.quantity, 0);
export const bagSubtotal = (s) => s.lines.reduce((n, l) => n + (Number(l.price) || 0) * l.quantity, 0);
