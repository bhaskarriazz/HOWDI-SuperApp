// WRK-DRAFT-001 draft store: sessionStorage only, expiry, per-worker, clear.  node --test apps/customer/tests/zen-work-draft.test.mjs
import test from "node:test"; import assert from "node:assert/strict";
const mem = new Map(); globalThis.sessionStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const { saveDraft, loadDraft, clearDraft, DRAFT_KEY, DRAFT_TTL_MS } = await import("../src/v8/zen/work/bookDraft.mjs");
test("save/load round trip for the same worker only", () => { clearDraft(); assert.ok(saveDraft("HW-1", { address: "12 Lane", summary: "tap", key: "SECRET", token: "x" }, 1000)); const d = loadDraft("HW-1", 2000); assert.equal(d.address, "12 Lane"); assert.equal(d.key, undefined); assert.equal(d.token, undefined); assert.equal(loadDraft("HW-2", 2000), null); assert.equal(loadDraft(undefined, 2000).ref, "HW-1"); });
test("expires after 30 minutes and is removed", () => { clearDraft(); saveDraft("HW-1", { address: "a" }, 1000); assert.equal(loadDraft("HW-1", 1000 + DRAFT_TTL_MS + 1), null); assert.equal(mem.has(DRAFT_KEY), false); });
test("clear removes it; corrupt data is dropped", () => { saveDraft("HW-1", { address: "a" }, 5); clearDraft(); assert.equal(loadDraft("HW-1", 6), null); mem.set(DRAFT_KEY, "{bad"); assert.equal(loadDraft("HW-1"), null); assert.equal(mem.has(DRAFT_KEY), false); });
test("long values are capped", () => { clearDraft(); saveDraft("HW-1", { address: "x".repeat(5000) }, 1); assert.equal(loadDraft("HW-1", 2).address.length, 600); });
