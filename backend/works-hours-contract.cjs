'use strict';

// The existing availability table stores one interval per worker and weekday.
// Keep that contract explicit: a repeated weekday is rejected instead of being
// silently discarded by the database primary key.
function normalizeHoursPayload(body = {}) {
  const rawHours = body.hours === undefined ? [] : body.hours;
  if (!Array.isArray(rawHours)) return { error: 'Working hours must be a list.' };

  const hours = [];
  const weekdays = new Set();
  for (const h of rawHours) {
    if (!h || !Number.isInteger(h.weekday) || h.weekday < 0 || h.weekday > 6 ||
        !Number.isInteger(h.start_min) || !Number.isInteger(h.end_min) ||
        h.start_min < 0 || h.start_min >= 1440 || h.end_min <= 0 || h.end_min > 1440 ||
        h.end_min - h.start_min < 60) {
      return { error: 'Each working day needs one valid interval of at least 60 minutes.' };
    }
    if (weekdays.has(h.weekday)) return { error: 'Only one working interval per weekday is supported.' };
    weekdays.add(h.weekday);
    hours.push({ weekday: h.weekday, start_min: h.start_min, end_min: h.end_min });
  }
  hours.sort((a, b) => a.weekday - b.weekday || a.start_min - b.start_min);

  const rawTimeoff = body.timeoff === undefined ? [] : body.timeoff;
  if (!Array.isArray(rawTimeoff)) return { error: 'Time off must be a list.' };
  const timeoff = [...new Set(rawTimeoff.filter((d) => {
    if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
    const date = new Date(`${d}T00:00:00.000Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === d;
  }))].sort().slice(0, 60);

  return { hours, timeoff };
}

module.exports = { normalizeHoursPayload };
