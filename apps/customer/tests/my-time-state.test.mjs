import test from "node:test";
import assert from "node:assert/strict";
import {
  emptyMyTimeRecord, formatMyTime, myTimeStorageKey, normalizeMyTimeRecord,
  readMyTimeRecord, weekDateKeys, weeklyMyTime, withActiveSecond, writeMyTimeRecord,
} from "../src/v8/zen/myTime.mjs";

const memoryStorage = () => {
  const values = new Map();
  return {
    getItem: (key) => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
    values,
  };
};

test("My Time begins disabled and scopes the local record to a private account key", () => {
  assert.deepEqual(emptyMyTimeRecord(), { version: 1, enabled: false, goalMinutes: null, days: {} });
  assert.equal(myTimeStorageKey(null), null);
  assert.equal(myTimeStorageKey("account A/42"), "howdi.my-time.v1:account%20A%2F42");
  assert.notEqual(myTimeStorageKey("account-a"), myTimeStorageKey("account-b"));
});

test("normalization rejects unknown schema and drops invalid day values", () => {
  assert.throws(() => normalizeMyTimeRecord({ version: 2 }), /unsupported format/i);
  assert.deepEqual(normalizeMyTimeRecord({ version: 1, enabled: true, goalMinutes: 30, days: {
    "2026-11-25": 61, "bad-date": 20, "2026-11-24": -1, "2026-11-23": "30",
  } }), { version: 1, enabled: true, goalMinutes: 30, days: { "2026-11-25": 61 } });
});

test("week keys start Monday and include the supplied day", () => {
  assert.deepEqual(weekDateKeys("2026-11-25"), ["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29"]);
  assert.deepEqual(weekDateKeys("2026-11-29"), weekDateKeys("2026-11-25"));
  assert.deepEqual(weeklyMyTime({ version: 1, enabled: true, goalMinutes: null, days: { "2026-11-23": 60, "2026-11-26": 120 } }, "2026-11-25"), [60, 0, 0, 120, 0, 0, 0]);
});

test("active seconds require opt-in, keep a rolling seven-day window and exclude future dates", () => {
  const off = withActiveSecond({ ...emptyMyTimeRecord(), days: { "2026-11-25": 8 } }, "2026-11-25");
  assert.equal(off.days["2026-11-25"], 8);
  const on = withActiveSecond({ version: 1, enabled: true, goalMinutes: null, days: {
    "2026-11-17": 10, "2026-11-19": 20, "2026-11-25": 30, "2026-11-26": 50,
  } }, "2026-11-25");
  assert.deepEqual(on.days, { "2026-11-19": 20, "2026-11-25": 31 });
});

test("local storage writes and reads only the normalized account record", () => {
  const storage = memoryStorage();
  const key = myTimeStorageKey("user-123");
  const saved = writeMyTimeRecord(storage, key, { version: 1, enabled: true, goalMinutes: 30, days: { "2026-11-25": 65 } });
  assert.deepEqual(readMyTimeRecord(storage, key, "2026-11-25"), saved);
  assert.deepEqual(readMyTimeRecord(storage, myTimeStorageKey("user-456")), emptyMyTimeRecord());
});

test("reading an opted-out record also removes entries outside the seven-day local window", () => {
  const storage = memoryStorage();
  const key = myTimeStorageKey("user-123");
  writeMyTimeRecord(storage, key, { version: 1, enabled: false, goalMinutes: 30, days: {
    "2026-11-17": 10, "2026-11-19": 20, "2026-11-25": 30, "2026-11-26": 50,
  } });
  const read = readMyTimeRecord(storage, key, "2026-11-25");
  assert.deepEqual(read.days, { "2026-11-19": 20, "2026-11-25": 30 });
  assert.deepEqual(JSON.parse(storage.getItem(key)), read);
});

test("duration labels stay estimate-sized and human readable", () => {
  assert.equal(formatMyTime(0), "Less than 1 min");
  assert.equal(formatMyTime(3599), "59 min");
  assert.equal(formatMyTime(3661), "1 hr 1 min");
});
