import test from "node:test"; import assert from "node:assert/strict";
import { summarise, completedDriverRides } from "../src/v8/move/driverEarnings.mjs";
const now = Date.parse("2026-10-21T12:00:00");
const ride = (code, o = {}) => ({ code, side: "driver", state: "completed", quote: { fare: { total: 12000 } }, payout_state: "held", ledger: [{ kind: "collection", created_at: "2026-10-21T09:00:00" }], ...o });
test("no rides: zeros, never sample numbers", () => { const s = summarise([], now); assert.equal(s.count, 0); assert.equal(s.total, 0); assert.equal(s.week, 0); assert.equal(s.hasDated, false); assert.equal(s.days.length, 7); });
test("only the driver's completed rides count", () => {
  const rs = [ride("HR-1"), ride("HR-2", { side: "customer" }), ride("HR-3", { state: "accepted" }), ride("HR-4", { state: "cancelled" })];
  assert.deepEqual(completedDriverRides(rs).map((r) => r.code), ["HR-1"]);
  assert.equal(summarise(rs, now).total, 12000);
});
test("weekly bars use the ride's own completion date; old rides count in total only", () => {
  const rs = [ride("HR-1"), ride("HR-2", { ledger: [{ kind: "collection", created_at: "2026-10-18T09:00:00" }], quote: { fare: { total: 5000 } } }), ride("HR-3", { ledger: [{ kind: "collection", created_at: "2026-09-01T09:00:00" }] }), ride("HR-4", { ledger: [] })];
  const s = summarise(rs, now);
  assert.equal(s.total, 12000 + 5000 + 12000 + 12000); assert.equal(s.week, 17000); assert.equal(s.weekCount, 2); assert.equal(s.days[6].total, 12000);
});
test("settlement states are reported as given; bad fares are ignored", () => {
  const s = summarise([ride("a"), ride("b", { payout_state: "released" }), ride("c", { payout_state: null }), ride("d", { quote: { fare: { total: "x" } } })], now);
  assert.deepEqual(s.settle, { held: 2, released: 1, other: 1 }); assert.equal(s.total, 36000);
});
test("tolerates junk input", () => { assert.equal(summarise(null, now).count, 0); assert.equal(summarise([null, {}], now).count, 0); });
