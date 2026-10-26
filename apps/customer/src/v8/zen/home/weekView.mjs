// X26 — what "Your week" shows. The signed-in count comes from the server (POST /api/v8/me/active-day, GET /api/v8/me/active-week);
// when it can't be had (signed out, feature off, error) the on-device count is used and says so. The two are never merged.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const prettyDay = (ymd) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || "")); return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}` : ""; };
export function fromServer(d) {
  const w = d?.week; if (!w || !Array.isArray(w.days) || w.days.length !== 7) return null;
  const days = w.days.map(Boolean); return { days, count: days.filter(Boolean).length, todayIndex: Number.isInteger(w.today_index) ? w.today_index : -1, since: w.since || null };
}
export const banner = (v) => v
  ? (v.since ? `Counts the days you opened HOWDI since ${prettyDay(v.since)}, saved to your account. Learning time, earnings and helpful actions appear when those services are connected.`
    : "Counting starts today and is saved to your account. Learning time, earnings and helpful actions appear when those services are connected.")
  : "Counts the days you opened HOWDI on this device. Learning time, earnings and helpful actions appear when those services are connected.";
