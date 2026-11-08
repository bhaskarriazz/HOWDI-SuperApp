// Unit tests for the pure Zen Work booking helpers (slot windows and labels, service pick, request body, error mapping, no-show timing).
//   node --test apps/customer/tests/zen-work.logic.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import * as L from "../src/v8/zen/work/bookLogic.mjs";

// Mon 12 Oct 2026, 09:15 IST  (= 03:45 UTC)
const NOW = Date.parse("2026-10-12T03:45:00Z");
const ist = (day, h, m = 0) => Date.parse(`2026-10-${String(day).padStart(2, "0")}T00:00:00Z`) + (h * 60 + m - 330) * 60000; // Oct <day>, h:m IST
const resp = { timezone: "Asia/Kolkata (IST)", days: [
  { date: "2026-10-12", slots: [{ starts_at: new Date(ist(12, 9)).toISOString(), state: "past" }, { starts_at: new Date(ist(12, 11)).toISOString(), state: "available" }, { starts_at: new Date(ist(12, 16)).toISOString(), state: "booked" }, { starts_at: new Date(ist(12, 17)).toISOString(), state: "available" }] },
  { date: "2026-10-13", slots: [{ starts_at: new Date(ist(13, 9)).toISOString(), state: "booked" }, { starts_at: new Date(ist(13, 10)).toISOString(), state: "available" }, { starts_at: new Date(ist(13, 11)).toISOString(), state: "available" }, { starts_at: new Date(ist(13, 15)).toISOString(), state: "available" }] },
] };

test("slotRange writes the hour range the way the frames do", () => {
  assert.equal(L.slotRange(ist(13, 10)), "10–11 am");
  assert.equal(L.slotRange(ist(13, 11)), "11 am–12 pm");
  assert.equal(L.slotRange(ist(13, 9)), "9–10 am");
  assert.equal(L.slotRange(ist(13, 12)), "12–1 pm");
  assert.equal(L.slotRange(ist(13, 17)), "5–6 pm");
  assert.equal(L.slotRange(ist(13, 9, 30)), "9:30–10:30 am");
  assert.equal(L.slotRange(ist(13, 23, 30)), "11:30 pm–12:30 am");
});

test("day words and labels are relative to India today, not the device zone", () => {
  assert.equal(L.dayWord(ist(12, 20), NOW), "today");
  assert.equal(L.dayWord(ist(13, 10), NOW), "tomorrow");
  assert.equal(L.dayWord(ist(11, 10), NOW), "yesterday");
  assert.equal(L.dayWord(ist(17, 10), NOW), "Sat 17 Oct");
  assert.equal(L.slotLabel(ist(13, 10), NOW), "Tomorrow, 10–11 am");
  assert.equal(L.slotInline(ist(13, 11), NOW), "tomorrow 11 am–12 pm");
  // 23:50 IST on the 12th is still "today" even though it is already the 13th in UTC+5:30 terms only after midnight
  assert.equal(L.dayWord(ist(12, 23, 50), ist(12, 0, 10)), "today");
  assert.equal(L.dayWord(ist(13, 0, 10), ist(12, 23, 50)), "tomorrow");
});

test("clockText", () => {
  assert.equal(L.clockText(ist(12, 9, 41)), "9:41 am");
  assert.equal(L.clockText(ist(12, 12, 0)), "12 pm");
  assert.equal(L.clockText(ist(12, 0, 5)), "12:05 am");
  assert.equal(L.clockText(NaN), "");
});

test("open slots: only 'available' and in the future, earliest first", () => {
  const o = L.openSlots(resp, NOW);
  assert.deepEqual(o.map((s) => s.iso), [new Date(ist(12, 11)).toISOString(), new Date(ist(12, 17)).toISOString(), new Date(ist(13, 10)).toISOString(), new Date(ist(13, 11)).toISOString(), new Date(ist(13, 15)).toISOString()]);
  assert.deepEqual(L.openSlots(resp, ist(13, 10, 30)).map((s) => s.iso), [new Date(ist(13, 11)).toISOString(), new Date(ist(13, 15)).toISOString()]);
  assert.deepEqual(L.openSlots(null, NOW), []);
  assert.deepEqual(L.openSlots({ days: [{ slots: [{ starts_at: "nope", state: "available" }] }] }, NOW), []);
});

test("pickSlots follows the W02 'When' choice and says when the window is empty", () => {
  const morning = L.pickSlots(resp, "morning", NOW); // tomorrow 06:00–12:00
  assert.equal(morning.exact, true); assert.deepEqual(morning.inWindow.map((s) => s.ms), [ist(13, 10), ist(13, 11)]); assert.equal(morning.chosen.ms, ist(13, 10));
  const evening = L.pickSlots(resp, "evening", NOW); // today 16:00–21:00
  assert.equal(evening.exact, true); assert.equal(evening.chosen.ms, ist(12, 17)); assert.equal(evening.inWindow.length, 1);
  const now = L.pickSlots(resp, "now", NOW);
  assert.equal(now.exact, true); assert.equal(now.chosen.ms, ist(12, 11)); assert.equal(now.inWindow.length, 5);
  const late = L.pickSlots(resp, "evening", ist(12, 18)); // today evening has passed -> next open time, flagged inexact
  assert.equal(late.exact, false); assert.equal(late.chosen.ms, ist(13, 10));
  const none = L.pickSlots({ days: [] }, "morning", NOW);
  assert.equal(none.chosen, null); assert.equal(none.exact, false);
});

test("service code: matches the chosen service, else the worker's primary service", () => {
  const w = { services: [{ code: "SVC-PLUMBER", name: "Plumber" }, { code: "SVC-AC", name: "AC Service" }] };
  assert.equal(L.pickServiceCode(w, "Plumber"), "SVC-PLUMBER");
  assert.equal(L.pickServiceCode(w, "plumbing"), "SVC-PLUMBER");
  assert.equal(L.pickServiceCode(w, "Electrician"), "SVC-PLUMBER"); // not offered -> primary (the sheet shows which one)
  assert.equal(L.pickServiceCode(w, ""), "SVC-PLUMBER");
  assert.equal(L.pickServiceCode({ services: [] }, "Plumber"), "");
  const svc = [{ code: "SVC-ELECTRICIAN", name: "Electrician" }, { code: "SVC-PLUMBER", name: "Plumber" }, { code: "SVC-CLEANING", name: "Cleaning" }];
  assert.equal(L.serviceCodeFor(svc, "Plumber"), "SVC-PLUMBER");
  assert.equal(L.serviceCodeFor(svc, "electrical"), "SVC-ELECTRICIAN");
  assert.equal(L.serviceCodeFor(svc, "Mason"), "");
  assert.equal(L.serviceCodeFor(svc, "Tent & catering"), "");
});

test("a problem description is never used as a search term", () => {
  assert.equal(L.searchTerm("plumber"), "plumber");
  assert.equal(L.searchTerm("  AC repair "), "AC repair");
  assert.equal(L.searchTerm("Kitchen tap is leaking at the base, drips all night."), "");
  assert.equal(L.searchTerm(""), "");
  assert.equal(L.lastSegment("Nayeem Nagar, Hanamkonda"), "Hanamkonda");
  assert.equal(L.lastSegment(""), "");
});

test("saved address -> public area and private address", () => {
  const home = { id: 1, label: "Home", address_line1: "12-3-45, Road 4", address_line2: "Nayeem Nagar", landmark: "Near temple", city: "Hanamkonda", state: "Telangana", pincode: "506001", is_default: true };
  assert.equal(L.areaFromAddress(home), "Nayeem Nagar, Hanamkonda");
  assert.equal(L.areaFromAddress({ city: "Warangal" }), "Warangal");
  assert.equal(L.areaFromAddress({ landmark: "Near temple", city: "Warangal" }), "Near temple, Warangal");
  assert.equal(L.areaFromAddress(null), "");
  assert.equal(L.addressText(home), "12-3-45, Road 4, Nayeem Nagar, Hanamkonda, Telangana");
  assert.equal(L.pickHome([{ id: 2 }, home]).id, 1);
  assert.equal(L.pickHome([{ id: 2 }]).id, 2);
  assert.equal(L.pickHome([]), null);
});

test("idempotency key matches the backend format and is unique", () => {
  const a = L.newKey(), b = L.newKey();
  assert.match(a, /^[A-Za-z0-9_-]{8,64}$/); assert.notEqual(a, b);
});

test("booking body: pay after the job, private details only under private", () => {
  const body = L.buildBookingBody({ worker: { ref: "HW-SUR001" }, service: "SVC-PLUMBER", startsAt: "2026-10-13T04:30:00.000Z", area: " Nayeem Nagar, Hanamkonda ", summary: " Tap leak ", address: " 12-3-45, Road 4 ", landmark: "Near temple", pincode: "506001", key: "zw-abcdefgh" });
  assert.deepEqual(body, { worker: "HW-SUR001", service: "SVC-PLUMBER", starts_at: "2026-10-13T04:30:00.000Z", area: "Nayeem Nagar, Hanamkonda", summary: "Tap leak", method: "after_job", private: { address: "12-3-45, Road 4", landmark: "Near temple", pincode: "506001" }, idempotency_key: "zw-abcdefgh" });
  assert.equal(body.method, "after_job"); // HPay stays off until the payment gateway is connected
  const min = L.buildBookingBody({ worker: { ref: "W" }, service: "S", startsAt: "x", area: "ab c", summary: "", address: "a long address", pincode: "12", key: "k" });
  assert.deepEqual(min.private, { address: "a long address" });
  assert.ok(!("pin" in body) && !("pin" in body.private) && !("phone" in body.private)); // no payment PIN, no phone number is ever sent
});

test("requestProblem mirrors the server checks in plain words", () => {
  const ok = { area: "Nayeem Nagar", summary: "Tap leak", address: "12-3-45, Road 4", startsAt: "x", service: "S" };
  assert.equal(L.requestProblem(ok), "");
  assert.match(L.requestProblem({ ...ok, service: "" }), /service/i);
  assert.match(L.requestProblem({ ...ok, startsAt: "" }), /time/i);
  assert.match(L.requestProblem({ ...ok, area: "ab" }), /area/i);
  assert.match(L.requestProblem({ ...ok, summary: "call 9876543210 now" }), /phone number/i);
  assert.match(L.requestProblem({ ...ok, area: "Near 9876543210" }), /phone number/i);
  assert.match(L.requestProblem({ ...ok, address: "short" }), /exact address/i);
  assert.match(L.requestProblem({ ...ok, summary: "" }), /describe the problem/i);
  assert.match(L.requestProblem({ ...ok, summary: "  a " }), /describe the problem/i);
});

test("booking errors: offline / unconfirmed / server codes", () => {
  assert.equal(L.bookingError({ offlineBeforeSend: true, sent: false }).kind, "offline");
  assert.equal(L.bookingError({ sent: true }).kind, "unconfirmed");
  assert.match(L.bookingError({ sent: true }).text, /will not create a second booking/);
  assert.equal(L.bookingError({ timedOut: true }).kind, "unconfirmed");
  assert.equal(L.bookingError({ status: 409, code: "SLOT_TAKEN", message: "x" }).kind, "slot");
  assert.equal(L.bookingError({ status: 401, code: "SIGN_IN_REQUIRED" }).kind, "signin");
  assert.match(L.bookingError({ status: 409, code: "NO_PRICE" }, "Suresh").text, /Suresh hasn't set a price/);
  assert.equal(L.bookingError({ status: 400, code: "VALIDATION", message: "Add the exact address." }).text, "Add the exact address.");
  assert.match(L.bookingError({ status: 503, code: "PAYMENT_PROVIDER_REQUIRED" }).text, /isn't connected/);
  assert.match(L.cancelError({ offlineBeforeSend: true }), /not cancelled/);
  assert.match(L.cancelError({ sent: true }), /couldn't confirm/);
  assert.equal(L.cancelError({ status: 409, message: "Too late." }), "Too late.");
});

test("no-show: only a confirmed / on-the-way booking, only 15 minutes after its start", () => {
  const start = ist(12, 10);
  const b = (state) => ({ state, starts_at: new Date(start).toISOString(), timeline: [{ event: "worker_en_route", at: new Date(ist(12, 9, 41)).toISOString() }, { event: "consented", at: new Date(ist(12, 8)).toISOString() }] });
  assert.equal(L.lateMinutes(b("en_route"), ist(12, 10, 15)), 15);
  assert.equal(L.lateMinutes(b("en_route"), ist(12, 9, 50)), 0);
  assert.equal(L.isNoShow(b("en_route"), ist(12, 10, 14)), false);
  assert.equal(L.isNoShow(b("en_route"), ist(12, 10, 15)), true);
  assert.equal(L.isNoShow(b("confirmed"), ist(12, 10, 40)), true);
  for (const s of ["requested", "accepted", "arrived", "in_progress", "completed", "closed", "cancelled", "declined"]) assert.equal(L.isNoShow(b(s), ist(12, 12)), false, s);
  assert.equal(L.isNoShow({ state: "confirmed" }, NOW), false); // no start time -> never claim lateness
  assert.equal(L.eventTime(b("en_route"), "en_route"), ist(12, 9, 41));
  assert.equal(L.eventTime(b("en_route"), "consent", "confirm"), ist(12, 8));
  assert.ok(Number.isNaN(L.eventTime({ timeline: [] }, "en_route")));
  assert.equal(L.lateText(15), "15 min late"); assert.equal(L.lateText(65), "1 h 5 min late"); assert.equal(L.lateText(120), "2 h late");
});

test("rescheduleNote reports only what the backend says", () => {
  const rq = { requested_starts_at: new Date(ist(15, 11)).toISOString(), original_starts_at: new Date(ist(13, 10)).toISOString() };
  assert.equal(L.rescheduleNote(null, "Ravi", NOW), null);
  assert.equal(L.rescheduleNote({ pending: null, last: null }, "Ravi", NOW), null);
  const p = L.rescheduleNote({ pending: { ...rq, status: "pending" } }, "Ravi", NOW);
  assert.equal(p.kind, "info"); assert.match(p.text, /stays at .* until Ravi accepts/);
  assert.match(L.rescheduleNote({ last: { ...rq, status: "accepted" } }, "Ravi", NOW).text, /accepted — your booking moved to/);
  const d = L.rescheduleNote({ last: { ...rq, status: "declined", response_note: "Booked" } }, "Ravi", NOW); assert.equal(d.kind, "err"); assert.match(d.text, /couldn't move it: Booked/);
  assert.match(L.rescheduleNote({ last: { ...rq, status: "expired" } }, "Ravi", NOW).text, /wasn't answered in time/);
  assert.equal(L.rescheduleNote({ last: { ...rq, status: "cancelled" } }, "Ravi", NOW), null);
});

test("workerRescheduleCard: null without a pending request; expiry wording; expired disables", () => {
  assert.equal(L.workerRescheduleCard(null, NOW), null); assert.equal(L.workerRescheduleCard({ pending: null }, NOW), null);
  const mk = (expMs) => ({ pending: { status: "pending", reason: "Meeting", original_starts_at: new Date(ist(14, 10)).toISOString(), requested_starts_at: new Date(ist(15, 11)).toISOString(), expires_at: new Date(expMs).toISOString() } });
  const a = L.workerRescheduleCard(mk(NOW + 90 * 60000), NOW); assert.equal(a.expiry, "Reply within 2 h."); assert.equal(a.expired, false); assert.equal(a.reason, "Meeting"); assert.match(a.proposed, /11 am/);
  assert.equal(L.workerRescheduleCard(mk(NOW + 20 * 60000), NOW).expiry, "Reply within 20 min.");
  const e = L.workerRescheduleCard(mk(NOW - 1000), NOW); assert.equal(e.expired, true); assert.equal(e.expiry, "This request has expired.");
});
