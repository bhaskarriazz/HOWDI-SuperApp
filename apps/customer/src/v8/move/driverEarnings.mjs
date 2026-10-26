// M12 Earnings — derived ONLY from the driver's own completed rides returned by GET /api/v8/rides.
// Figures are the fare value of completed rides (paise). There is no payout/driver-share contract yet, so nothing here is
// presented as money received; settlement state is shown exactly as the server reports it.
const DAY = 86400000;
export const completedDriverRides = (rides) => (Array.isArray(rides) ? rides : []).filter((r) => r && r.side === "driver" && r.state === "completed");
const fareOf = (r) => { const n = Number(r?.quote?.fare?.total); return Number.isFinite(n) && n > 0 ? n : 0; };
const doneAt = (r) => { const l = (Array.isArray(r?.ledger) ? r.ledger : []).find((x) => x && x.kind === "collection" && x.created_at); const t = l ? Date.parse(l.created_at) : NaN; return Number.isFinite(t) ? t : null; };
export function summarise(rides, now = Date.now()) {
  const done = completedDriverRides(rides);
  const startOfDay = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const today0 = startOfDay(now);
  const days = Array.from({ length: 7 }, (_, i) => { const s = today0 - (6 - i) * DAY; return { start: s, label: ["S", "M", "T", "W", "T", "F", "S"][new Date(s).getDay()], total: 0, count: 0 }; });
  let total = 0; const settle = { held: 0, released: 0, other: 0 };
  for (const r of done) {
    const f = fareOf(r); total += f;
    const k = r.payout_state === "held" ? "held" : r.payout_state === "released" ? "released" : "other"; settle[k] += 1;
    const t = doneAt(r); if (t == null) continue;
    const d = days.find((x) => t >= x.start && t < x.start + DAY); if (d) { d.total += f; d.count += 1; }
  }
  const week = days.reduce((a, d) => a + d.total, 0);
  return { count: done.length, total, week, weekCount: days.reduce((a, d) => a + d.count, 0), days, settle, hasDated: days.some((d) => d.count > 0) };
}
