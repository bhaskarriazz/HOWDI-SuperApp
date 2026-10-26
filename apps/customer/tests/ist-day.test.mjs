// Run under several device timezones: for z in UTC America/Los_Angeles Pacific/Auckland Asia/Kolkata; do TZ=$z node --test tests/ist-day.test.mjs; done
import test from "node:test";
import assert from "node:assert/strict";
import { istDayKey } from "../src/istDay.mjs";
test(`IST midnight rollover (device TZ ${process.env.TZ || "default"})`, () => {
  assert.equal(istDayKey(new Date("2026-10-21T18:29:59Z")), "2026-10-21"); // 23:59:59 IST
  assert.equal(istDayKey(new Date("2026-10-21T18:30:00Z")), "2026-10-22"); // 00:00:00 IST
  assert.equal(istDayKey(new Date("2026-12-31T18:30:00Z")), "2027-01-01");
});
test("result does not depend on the device's timezone or local date", () => {
  // 20:00 in Los Angeles on 21 Oct (03:00Z 22 Oct) is already 08:30 IST on 22 Oct; 09:00 in Auckland on 23 Oct (20:00Z 22 Oct) is 01:30 IST on 23 Oct.
  assert.equal(istDayKey(new Date("2026-10-22T03:00:00Z")), "2026-10-22");
  assert.equal(istDayKey(new Date("2026-10-22T20:00:00Z")), "2026-10-23");
  assert.notEqual(istDayKey(new Date("2026-10-22T20:00:00Z")), new Date("2026-10-22T20:00:00Z").toISOString().slice(0, 10));
});
