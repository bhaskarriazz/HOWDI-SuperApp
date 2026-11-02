// XA01 account sync: maps the on-screen notification choices to the account API (/api/notifications/preferences/me).
// Only fields the account API really has are synced; the rest stay on this device and the screen says so.
export const SYNCED = ["push", "messages", "orders", "offers", "email", "quiet", "quietFrom", "quietTo"];
const hhmm = (v, d) => (typeof v === "string" && /^\d{2}:\d{2}/.test(v) ? v.slice(0, 5) : d);

export function fromAccount(p) {
  if (!p || typeof p !== "object") return {};
  const out = {};
  const b = (k, a) => { if (typeof p[a] === "boolean") out[k] = p[a]; };
  b("push", "push_enabled"); b("messages", "messages_enabled"); b("orders", "orders_enabled"); b("offers", "offers_enabled"); b("email", "email_enabled"); b("quiet", "quiet_hours_enabled");
  if (p.quiet_hours_start) out.quietFrom = hhmm(p.quiet_hours_start, "22:00");
  if (p.quiet_hours_end) out.quietTo = hhmm(p.quiet_hours_end, "07:00");
  return out;
}

// Returns the request body for a changed patch, or null when nothing in it is account-level.
export function toAccount(patch) {
  const m = { push: "push_enabled", messages: "messages_enabled", orders: "orders_enabled", offers: "offers_enabled", email: "email_enabled", quiet: "quiet_hours_enabled" };
  const body = {};
  for (const [k, a] of Object.entries(m)) if (typeof patch[k] === "boolean") body[a] = patch[k];
  if (typeof patch.quietFrom === "string" && /^\d{2}:\d{2}$/.test(patch.quietFrom)) body.quiet_hours_start = patch.quietFrom;
  if (typeof patch.quietTo === "string" && /^\d{2}:\d{2}$/.test(patch.quietTo)) body.quiet_hours_end = patch.quietTo;
  return Object.keys(body).length ? body : null;
}
