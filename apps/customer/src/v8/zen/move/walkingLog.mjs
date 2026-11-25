import { localDateKey } from "../myTime.mjs";

export function walkingLogKey(accountKey) {
  return typeof accountKey === "string" && accountKey.trim()
    ? `howdi.walking-log.v1:${encodeURIComponent(accountKey)}`
    : null;
}

function validDate(date) {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const utc = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(+utc) && utc.toISOString().slice(0, 10) === date;
}

export function walkingEntry({ date, kind, minutes, steps }, today = localDateKey()) {
  if (!validDate(date) || date > today) throw new Error("Choose a valid date up to today.");
  if (kind === "rest") return { date, kind };
  if (kind !== "walk") throw new Error("Choose walking or a rest day.");
  const duration = minutes === "" || minutes == null ? null : Number(minutes);
  const count = steps === "" || steps == null ? null : Number(steps);
  if (duration == null && count == null) throw new Error("Enter walking minutes, steps, or both.");
  if (duration != null && (!Number.isInteger(duration) || duration < 1 || duration > 1440)) {
    throw new Error("Enter whole walking minutes from 1 to 1,440.");
  }
  if (count != null && (!Number.isSafeInteger(count) || count < 1)) {
    throw new Error("Enter a positive whole number of steps.");
  }
  return { date, kind, minutes: duration, steps: count };
}

export function readWalkingLog(storage, key) {
  const raw = storage.getItem(key);
  if (raw == null) return { raw, entries: [] };
  const data = JSON.parse(raw);
  if (data?.version !== 1 || !Array.isArray(data.entries)) throw new Error("Unsupported walking history.");
  const dates = new Set();
  const entries = data.entries.map((entry) => {
    // Stored dates may appear ahead of today after a device timezone change.
    const safe = walkingEntry(entry, "9999-12-31");
    if (dates.has(safe.date)) throw new Error("Duplicate walking dates.");
    dates.add(safe.date);
    return safe;
  });
  return { raw, entries: entries.sort((a, b) => b.date.localeCompare(a.date)) };
}

export function updateWalkingLog(storage, key, previous, entries) {
  if (storage.getItem(key) !== previous) return false;
  if (entries.length) storage.setItem(key, JSON.stringify({ version: 1, entries }));
  else storage.removeItem(key);
  return true;
}
