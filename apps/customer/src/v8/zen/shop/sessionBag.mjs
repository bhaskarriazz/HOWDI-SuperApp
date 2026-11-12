import { bag, bagOwner } from "./bag.js";
import { moduleSessionReady } from "../sessionRequest.mjs";

// Keep the accepted bag storage/migration policy unchanged. Only bind caller-side mutations.
export function sessionBag(ctx) {
  const owner = bagOwner();
  const allowed = () => moduleSessionReady(ctx) && (!ctx.user || owner !== "guest") && bagOwner() === owner;
  return { key: bag.key, ...Object.fromEntries(["add", "setQty", "setPrice", "setGift"].map((name) => [name, (...args) => {
    if (!allowed()) return false;
    bag[name](...args); return true;
  }])) };
}
