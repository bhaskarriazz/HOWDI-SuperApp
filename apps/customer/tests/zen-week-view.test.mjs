import test from "node:test";
import assert from "node:assert/strict";
import { fromServer, banner, prettyDay } from "../src/v8/zen/home/weekView.mjs";
const W = (o = {}) => ({ week: { days: [true, false, true, false, false, false, false], count: 2, today_index: 2, week_start: "2026-10-19", since: "2026-10-19", ...o } });
test("server week becomes the view; count is derived from the 7 days, not trusted", () => {
  const v = fromServer(W({ count: 7 })); assert.equal(v.count, 2); assert.equal(v.todayIndex, 2); assert.equal(v.since, "2026-10-19");
});
test("malformed or missing server data falls back (null → on-device count)", () => {
  assert.equal(fromServer(null), null); assert.equal(fromServer({}), null); assert.equal(fromServer({ week: { days: [true] } }), null);
});
test("empty state: counting starts today; banner never claims history", () => {
  const v = fromServer(W({ days: Array(7).fill(false), since: null })); assert.equal(v.count, 0); assert.match(banner(v), /Counting starts today/);
  assert.match(banner(null), /on this device/); assert.match(banner(fromServer(W())), /since 19 Oct, saved to your account/);
});
test("prettyDay is safe", () => { assert.equal(prettyDay("2026-01-05"), "5 Jan"); assert.equal(prettyDay("x"), ""); assert.equal(prettyDay(null), ""); });
