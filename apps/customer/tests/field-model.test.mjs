import test from "node:test"; import assert from "node:assert/strict";
import { BOOKING_OPEN, SERVICES, BASES, service, ownerOf, basesFor, unitFor, plural, emptyDraft, validate, summary, sampleEstimate, FORBIDDEN_CLAIMS } from "../src/v8/zen/work/field/fieldModel.mjs";
const NOW = Date.parse("2026-10-27T05:00:00Z"); const good = () => ({ ...emptyDraft(), service: "tractor", village: "Near the temple", acres: "4", crop: "Paddy", basis: "work", qty: 1, start: "2026-10-28T07:00" });
test("booking is closed: nothing can claim a request was made", () => assert.equal(BOOKING_OPEN, false));
test("FD-A1 ownership: field services & machinery = Work, transport = Move", () => {
  for (const id of ["tractor", "rotavator", "harvester", "sprayer", "drone", "operator", "labour"]) assert.equal(ownerOf(id), "work", id);
  for (const id of ["crop_transport", "machine_transport"]) assert.equal(ownerOf(id), "move", id);
  assert.equal(ownerOf("ambulance"), null); assert.equal(SERVICES.some((s) => /ambulance/i.test(s.id + s.label)), false);
});
test("every service offers only defined time bases; units are plain", () => {
  for (const s of SERVICES) { assert.ok(s.bases.length > 0); for (const b of s.bases) assert.ok(BASES[b], `${s.id}:${b}`); }
  assert.equal(unitFor("tractor", "hour"), "hour"); assert.equal(unitFor("tractor", "work"), "acre"); assert.equal(unitFor("crop_transport", "work"), "trip"); assert.equal(unitFor("labour", "work"), "job"); assert.equal(unitFor("x", "hour"), "");
  assert.deepEqual(basesFor("drone"), ["hour", "work"]); assert.deepEqual(basesFor("nope"), []);
});
test("season text never promises supply", () => { assert.match(BASES.season.plain, /no promise that anyone will be free/); for (const b of Object.values(BASES)) for (const re of FORBIDDEN_CLAIMS) assert.doesNotMatch(b.plain, re); });
test("a complete request validates; each missing/odd field is reported in plain words", () => {
  assert.equal(validate(good(), NOW).ok, true);
  const bad = (p) => validate({ ...good(), ...p }, NOW).errors;
  assert.ok(bad({ service: "" }).service); assert.ok(bad({ village: "  " }).village); assert.ok(bad({ village: "x".repeat(81) }).village);
  assert.ok(bad({ acres: "" }).acres); assert.ok(bad({ acres: "0" }).acres); assert.ok(bad({ acres: "900" }).acres);
  assert.ok(bad({ basis: "" }).basis); assert.ok(bad({ service: "drone", basis: "day" }).basis);
  assert.ok(bad({ qty: 0 }).qty); assert.ok(bad({ qty: 1.5 }).qty); assert.ok(bad({ qty: 400 }).qty);
  assert.ok(bad({ start: "" }).start); assert.ok(bad({ start: "2026-10-01T07:00" }).start); assert.ok(bad({ start: "garbage" }).start);
});
test("acres are required only for per-acre work jobs", () => { assert.equal(validate({ ...good(), basis: "hour", acres: "" }, NOW).ok, true); assert.equal(validate({ ...good(), service: "labour", basis: "work", acres: "" }, NOW).ok, true); });
test("season needs an end after the start", () => {
  const s = { ...good(), basis: "season", acres: "" };
  assert.ok(validate(s, NOW).errors.seasonEnd); assert.ok(validate({ ...s, seasonEnd: "2026-10-27T07:00" }, NOW).errors.seasonEnd); assert.equal(validate({ ...s, seasonEnd: "2026-12-01T07:00" }, NOW).ok, true);
});
test("summary shows what was typed and never a price", () => {
  const rows = summary(good()); const txt = JSON.stringify(rows);
  assert.ok(rows.some(([k]) => k === "Price")); assert.doesNotMatch(txt, /₹|\d+ ?(per|\/)/); assert.match(txt, /Shown when verified owners are connected/); for (const re of FORBIDDEN_CLAIMS) assert.doesNotMatch(txt, re);
  assert.deepEqual(summary(emptyDraft()).at(-1), ["Price", "Shown when verified owners are connected"]);
});
test("sample estimate is arithmetic on the printed sample rate only", () => { assert.equal(sampleEstimate(900, 3), 2700); assert.equal(sampleEstimate(900, 0), null); assert.equal(sampleEstimate(NaN, 2), null); assert.equal(sampleEstimate(900, 1.5), null); });
test("plural", () => { assert.equal(plural(1, "day"), "1 day"); assert.equal(plural(3, "day"), "3 days"); assert.equal(service("tractor").label, "Tractor"); });
