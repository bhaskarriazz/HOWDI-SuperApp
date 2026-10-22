// X21 account sync for the Today-card settings (GET/PUT /api/v8/me/today-prefs). The account row, once it exists, is authoritative across
// devices; before that the device settings are shown and used. Nothing is imported at sign-in: the FIRST explicit change seeds the account
// with this device's current state (sent as `seed`, which the server ignores if a row already exists).
export const TOPICS = ["connect", "discover", "earn", "grow", "move", "exam", "festival", "baby", "shop", "travel"];
export function fromServer(d) {
  const p = d?.prefs; if (!p || typeof p.paused !== "boolean" || typeof p.personalised !== "boolean" || !Array.isArray(p.hidden_topics)) return null;
  return { saved: d.saved === true, prefs: { paused: p.paused, personalised: p.personalised, hidden_topics: p.hidden_topics.filter((t) => TOPICS.includes(t)) } };
}
// The settings the screen should use: the account row when it exists, otherwise this device's.
export function viewOf(device, sv) {
  if (sv && sv.status === "ok" && sv.saved) return { ...device, todayPaused: sv.prefs.paused, personalised: sv.prefs.personalised, neverTopics: sv.prefs.hidden_topics };
  return device;
}
export const seedOf = (device) => ({ paused: Boolean(device.todayPaused), personalised: device.personalised !== false, hidden_topics: [...new Set((device.neverTopics || []).filter((t) => TOPICS.includes(t)))] });
// Body for one explicit change; seeds the account only when it has no row yet.
export const bodyFor = (op, device, sv) => (sv && sv.status === "ok" && sv.saved ? op : { ...op, seed: seedOf(device) });
// Why the account couldn't be used: "off" = feature not enabled (quiet, device only); "down" = a real problem (say so).
export const failKind = (e) => (e && (e.code === "TODAY_PREFS_DISABLED" || e.status === 404) ? "off" : "down");
