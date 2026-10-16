// "One identity. Many opportunities." — interests are optional, never restrict, and can be changed later.
import assert from "node:assert/strict";
import { INTERESTS, normalizeInterests, toggleInterest, isUnfiltered, loadInterests, saveInterests, INTEREST_KEY } from "../src/howdiInterests.js";

function mem(init = {}) { const m = new Map(Object.entries(init)); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), has: (k) => m.has(k) }; }
let pass = 0; const t = (n, f) => { f(); pass += 1; console.log("ok -", n); };

t("exactly the six approved choices, in order", () => assert.deepEqual(INTERESTS.map((i) => i.label), ["Connect", "Discover", "Earn", "Grow", "Move", "Explore All"]));
t("no role keys (neighbour / vendor / worker / teacher) exist", () => assert.ok(!INTERESTS.some((i) => /neighbo|vendor|shop.?owner|worker|teacher/i.test(i.key + i.label))));
t("nothing selected is valid and unfiltered", () => { assert.deepEqual(normalizeInterests([]), []); assert.equal(isUnfiltered([]), true); });
t("multiple interests can be picked", () => assert.deepEqual(toggleInterest(toggleInterest([], "connect"), "earn"), ["connect", "earn"]));
t("toggling again removes", () => assert.deepEqual(toggleInterest(["connect", "earn"], "connect"), ["earn"]));
t("Explore All is exclusive and means no filter", () => { const a = toggleInterest(["connect", "earn"], "all"); assert.deepEqual(a, ["all"]); assert.equal(isUnfiltered(a), true); });
t("picking a specific one clears Explore All", () => assert.deepEqual(toggleInterest(["all"], "move"), ["move"]));
t("a specific selection is filtered, not unfiltered", () => assert.equal(isUnfiltered(["grow"]), false));
t("legacy values from the old picker are migrated", () => assert.deepEqual(normalizeInterests("shopping"), ["discover"]));
t("unknown values are dropped", () => assert.deepEqual(normalizeInterests("admin,superuser,grow"), ["grow"]));
t("save / load round trip", () => { const s = mem(); saveInterests(["connect", "grow"], s); assert.deepEqual(loadInterests(s), ["connect", "grow"]); });
t("saving nothing clears the stored preference (Skip)", () => { const s = mem({ [INTEREST_KEY]: "earn" }); saveInterests([], s); assert.equal(s.has(INTEREST_KEY), false); assert.deepEqual(loadInterests(s), []); });
t("unavailable storage never throws", () => { const bad = { getItem() { throw new Error("x"); }, setItem() { throw new Error("x"); }, removeItem() { throw new Error("x"); } }; assert.deepEqual(loadInterests(bad), []); saveInterests(["earn"], bad); });
console.log(`${pass} passed`);
