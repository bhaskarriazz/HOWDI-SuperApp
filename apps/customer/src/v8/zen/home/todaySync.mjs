// X21 account sync for the Today-card settings (GET/PUT /api/v8/me/today-prefs). The account row, once it exists, is authoritative across
// devices; before that the device settings are shown and used. Nothing is imported at sign-in: the FIRST explicit change seeds the account
// with this device's current state (sent as `seed`, which the server ignores if a row already exists).
export const TOPICS = ["connect", "discover", "earn", "grow", "move", "exam", "festival", "baby", "shop", "travel"];
export const MOMENT_KEYS = ["exam", "festival", "baby", "shop", "travel"];
// "baby" implies a family event: it reaches the account only after the person's explicit yes (consent_moments), never via seeding or sign-in.
export const SENSITIVE_MOMENT = "baby";
export function fromServer(d) {
  const p = d?.prefs; if (!p || typeof p.paused !== "boolean" || typeof p.personalised !== "boolean" || !Array.isArray(p.hidden_topics)) return null;
  return { saved: d.saved === true, prefs: { paused: p.paused, personalised: p.personalised, hidden_topics: p.hidden_topics.filter((t) => TOPICS.includes(t)), moments: Array.isArray(p.moments) ? p.moments.filter((t) => MOMENT_KEYS.includes(t)) : [] } };
}
// The settings the screen should use: the account row when it exists, otherwise this device's.
export function viewOf(device, sv) {
  if (sv && sv.status === "ok" && sv.saved) {
    // Moments: the account row is authoritative, except that a device-only "baby" (declined or never synced) stays on this device.
    const moments = Object.fromEntries(sv.prefs.moments.map((k) => [k, true])); if (device.moments?.[SENSITIVE_MOMENT]) moments[SENSITIVE_MOMENT] = true;
    return { ...device, todayPaused: sv.prefs.paused, personalised: sv.prefs.personalised, neverTopics: sv.prefs.hidden_topics, moments };
  }
  return device;
}
// Seeds NEVER include the sensitive moment (it needs its own explicit consent).
export const seedOf = (device) => ({ paused: Boolean(device.todayPaused), personalised: device.personalised !== false, hidden_topics: [...new Set((device.neverTopics || []).filter((t) => TOPICS.includes(t)))],
  moments: Object.keys(device.moments || {}).filter((k) => device.moments[k] === true && MOMENT_KEYS.includes(k) && k !== SENSITIVE_MOMENT).sort() });
// Body for one explicit change; seeds the account only when it has no row yet.
export const bodyFor = (op, device, sv) => (sv && sv.status === "ok" && sv.saved ? op : { ...op, seed: seedOf(device) });
// Why the account couldn't be used: "off" = feature not enabled (quiet, device only); "down" = a real problem (say so).
export const failKind = (e) => (e && (e.code === "TODAY_PREFS_DISABLED" || e.status === 404) ? "off" : "down");
// X24: what a switch press should do. { local } = device only; { account, op } = send this operation; { ask } = show the consent sheet first.
export function momentAction(key, view, sv) {
  const on = Boolean(view.moments?.[key]); const usable = sv && sv.status === "ok";
  if (!usable) return { local: !on };
  const inAccount = sv.saved && sv.prefs.moments.includes(key);
  if (on) {
    if (inAccount) return { account: true, op: { disable_moment: key }, clearDevice: key === SENSITIVE_MOMENT };
    if (key === SENSITIVE_MOMENT) return { local: false }; // a device-only "baby" is switched off locally; nothing is sent
    return { account: true, op: { disable_moment: key } }; // first explicit change with no account row yet: seeds the account, then removes it
  }
  if (key === SENSITIVE_MOMENT) return { ask: true };
  return { account: true, op: { enable_moment: key } };
}
export const consentOp = { enable_moment: SENSITIVE_MOMENT, consent_moments: [SENSITIVE_MOMENT] };
