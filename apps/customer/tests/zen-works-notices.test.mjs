// node --test apps/customer/tests/zen-works-notices.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { normalizeAll } from "../src/components/howdiNotifications.js";
const BK = "BKG-0123456789AB";
const n = (o) => ({ kind: "works_reschedule", title: "Reschedule request", message: "The customer asked to move this booking.", at: "2026-10-22T05:00:00Z", unread: true, booking: BK, as: "worker", ...o });
test("worker notice opens W11 with the booking code; customer notice opens W04", () => {
  const [w] = normalizeAll({ v8works: [n()] }); assert.deepEqual(w.target.zen, { area: "work", screen: "W11", params: { code: BK } });
  assert.equal(w.category, "works"); assert.equal(w.source, "v8works"); assert.equal(w.sourceId, BK); assert.equal(w.unread, true);
  const [c] = normalizeAll({ v8works: [n({ as: "customer", kind: "works_accepted" })] }); assert.equal(c.target.zen.screen, "W04");
});
test("notices without a valid booking code or title are dropped; nothing renders the code", () => {
  const out = normalizeAll({ v8works: [n({ booking: null }), n({ booking: "123" }), n({ title: "" }), null, n({ kind: "works_x" })] });
  assert.equal(out.length, 1);
  assert.ok(!JSON.stringify([out[0].title, out[0].message]).includes("BKG-"));
});
test("existing sources unaffected and sorted together", () => {
  const out = normalizeAll({ works: [{ id: 5, title: "Legacy", message: "m", isRead: false, createdAt: "2026-10-22T04:00:00Z" }], v8works: [n()] });
  assert.deepEqual(out.map((i) => i.source), ["v8works", "works"]);
});
