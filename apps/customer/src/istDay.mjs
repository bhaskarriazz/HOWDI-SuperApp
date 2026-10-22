// The HOWDI "day" is the Asia/Kolkata (IST, UTC+05:30, no DST) calendar day — the same boundary the server uses for /api/v8/me/active-day.
// Never use the device's local date for this: a phone in another timezone would dedupe/redo at the wrong midnight.
export const istDayKey = (d = new Date()) => { const t = new Date(d.getTime() + 330 * 60000); return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}-${String(t.getUTCDate()).padStart(2, "0")}`; };
