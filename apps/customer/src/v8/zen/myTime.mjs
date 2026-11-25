export const MY_TIME_RETENTION_DAYS = 7;
export const MY_TIME_IDLE_MS = 60_000;
export const MY_TIME_STORAGE_VERSION = 1;

const EMPTY = Object.freeze({ version: MY_TIME_STORAGE_VERSION, enabled: false, goalMinutes: null, days: {} });
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

export function emptyMyTimeRecord() {
  return { ...EMPTY, days: {} };
}

export function localDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function weekDateKeys(dateKey = localDateKey()) {
  if (!DATE_KEY.test(dateKey)) throw new TypeError("Expected a local YYYY-MM-DD date key.");
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const mondayOffset = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - mondayOffset);
  return Array.from({ length: 7 }, (_, index) => {
    const next = new Date(date);
    next.setUTCDate(date.getUTCDate() + index);
    return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(next.getUTCDate()).padStart(2, "0")}`;
  });
}

export function normalizeMyTimeRecord(value) {
  if (value == null) return emptyMyTimeRecord();
  if (typeof value !== "object" || Array.isArray(value) || value.version !== MY_TIME_STORAGE_VERSION) {
    throw new TypeError("This My Time record has an unsupported format.");
  }
  const goal = value.goalMinutes;
  const goalMinutes = Number.isInteger(goal) && goal >= 1 && goal <= 1440 ? goal : null;
  const days = {};
  if (value.days != null && (typeof value.days !== "object" || Array.isArray(value.days))) {
    throw new TypeError("This My Time record has invalid day data.");
  }
  for (const [date, seconds] of Object.entries(value.days || {})) {
    if (!DATE_KEY.test(date) || !Number.isInteger(seconds) || seconds < 0 || seconds > 86_400) continue;
    days[date] = seconds;
  }
  return { version: MY_TIME_STORAGE_VERSION, enabled: value.enabled === true, goalMinutes, days };
}

export function pruneMyTimeRecord(value, dateKey = localDateKey()) {
  const current = normalizeMyTimeRecord(value);
  if (!DATE_KEY.test(dateKey)) throw new TypeError("Expected a local YYYY-MM-DD date key.");
  const [year, month, day] = dateKey.split("-").map(Number);
  const todayUtc = Date.UTC(year, month - 1, day);
  const cutoff = todayUtc - (MY_TIME_RETENTION_DAYS - 1) * 86_400_000;
  const days = Object.fromEntries(Object.entries(current.days).filter(([key]) => {
    if (!DATE_KEY.test(key)) return false;
    const [y, m, d] = key.split("-").map(Number);
    const stamp = Date.UTC(y, m - 1, d);
    return stamp >= cutoff && stamp <= todayUtc;
  }));
  return { ...current, days };
}

export function readMyTimeRecord(storage, key, dateKey = localDateKey()) {
  const raw = storage.getItem(key);
  if (raw == null) return emptyMyTimeRecord();
  const parsed = JSON.parse(raw);
  const safe = pruneMyTimeRecord(parsed, dateKey);
  if (JSON.stringify(parsed) !== JSON.stringify(safe)) storage.setItem(key, JSON.stringify(safe));
  return safe;
}

export function writeMyTimeRecord(storage, key, value) {
  const safe = normalizeMyTimeRecord(value);
  storage.setItem(key, JSON.stringify(safe));
  return safe;
}

export function myTimeStorageKey(accountKey) {
  if (typeof accountKey !== "string" || !accountKey.trim()) return null;
  return `howdi.my-time.v1:${encodeURIComponent(accountKey.trim())}`;
}

export function withActiveSecond(record, dateKey = localDateKey()) {
  const current = pruneMyTimeRecord(record, dateKey);
  if (!current.enabled) return current;
  const days = { ...current.days };
  days[dateKey] = Math.min(86_400, (days[dateKey] || 0) + 1);
  return { ...current, days };
}

export function formatMyTime(seconds) {
  const value = Math.max(0, Math.floor(Number(seconds) || 0));
  const hours = Math.floor(value / 3600);
  const minutes = Math.floor((value % 3600) / 60);
  if (hours && minutes) return `${hours} hr ${minutes} min`;
  if (hours) return `${hours} hr`;
  if (minutes) return `${minutes} min`;
  return "Less than 1 min";
}

export function secondsForDay(record, dateKey) {
  return normalizeMyTimeRecord(record).days[dateKey] || 0;
}

export function weeklyMyTime(record, dateKey = localDateKey()) {
  const safe = normalizeMyTimeRecord(record);
  return weekDateKeys(dateKey).map((date) => safe.days[date] || 0);
}
