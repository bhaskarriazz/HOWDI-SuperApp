// HOWDI Zen V2 — shared notification logic (NOTIF-PHASE1). Pure and deterministic: no React, no fetch, no storage, no state.
// Builds on the existing model in components/howdiNotifications.js (one centre over the four EXISTING sources, Root Map §33;
// no parallel notification system) and adds what the Zen centre (G04) and the header bell both need from one place:
//   mergeSources        normalise + de-duplicate the four source payloads (same source + id → one entry, read wins)
//   unreadSummary       one unread count from that list (bell and G04 read the same number)
//   resolveDestination  where a tap goes, honouring the Connect target ({ kind, … }) the legacy centre used
//   planMarkOne/All     the existing per-source read routes to call — returned as plain data, never executed here
//   toDisplay           the user-facing fields only; source ids, raw rows and targets never reach rendered text
// Not wired into the app yet (Phase 2); nothing in the running UI changes because this file exists.
import { normalizeAll, safeText } from "../../components/howdiNotifications.js";

export const SOURCES = ["general", "orders", "works", "connect"];

const NUMERIC_ID = /^\d{1,18}$/; // the per-item routes for general, Works and Connect all take a numeric id (\d+ in server.js)
const ts = (v) => { const t = Date.parse(v || ""); return Number.isFinite(t) ? t : 0; };
const arr = (v) => (Array.isArray(v) ? v : Array.isArray(v?.notifications) ? v.notifications : []);

/**
 * The four existing payloads (arrays, or the `{ notifications: [...] }` bodies the routes return) → one sorted list.
 * A notification that appears more than once (repeated page, overlapping refresh) is kept once; if any copy is read
 * the entry is read, and the newest timestamp wins. Order: newest first, then by key, so equal inputs give equal output.
 */
export function mergeSources({ general, orders, works, connect } = {}) {
  const items = normalizeAll({ general: arr(general), orders: arr(orders), works: arr(works), connect: arr(connect) });
  const byKey = new Map();
  for (const it of items) {
    const prev = byKey.get(it.key);
    if (!prev) { byKey.set(it.key, it); continue; }
    const newer = ts(it.at) > ts(prev.at) ? it : prev;
    byKey.set(it.key, { ...newer, unread: prev.unread && it.unread });
  }
  return [...byKey.values()].sort((a, b) => ts(b.at) - ts(a.at) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

/** Unread counts from normalised items: `total` is the one number both the bell and the centre show. */
export function unreadSummary(items = []) {
  const bySource = Object.fromEntries(SOURCES.map((s) => [s, 0]));
  const byCategory = {};
  let total = 0;
  for (const it of items) {
    if (!it?.unread) continue;
    total += 1;
    if (it.source in bySource) bySource[it.source] += 1;
    byCategory[it.category] = (byCategory[it.category] || 0) + 1;
  }
  return { total, bySource, byCategory };
}

// Connect target kinds the existing App handler (openConnectNotification) knows, and the field each one needs.
const CONNECT_KINDS = {
  PROFILE: "username", SPACE: "id", ARTICLE: "id", GROUP: "id", CHANNEL: "id", GROUP_CHANNEL: "id",
  LIVE: null, VIBE: null, POST: null, STORY: null, CALL: null,
};
const USERNAME = /^[a-z0-9._]{1,30}$/i;

/** A server Connect target → a clean copy the app can act on, or null when it is missing, unknown or malformed. */
export function cleanConnectTarget(t) {
  if (!t || typeof t !== "object") return null;
  const kind = String(t.kind || "").toUpperCase();
  if (!(kind in CONNECT_KINDS)) return null;
  const need = CONNECT_KINDS[kind];
  if (need === "username") { const u = String(t.username || "").replace(/^@/, ""); return USERNAME.test(u) ? { kind, username: u } : null; }
  if (need === "id") { const id = String(t.id ?? ""); return NUMERIC_ID.test(id) ? { kind, id } : null; }
  return { kind };
}

// Area keys the Zen centre already accepts (same table as HomeMain.jsx AREA).
const AREA = { shop: "shop", works: "works", work: "works", learn: "learn", learning: "learn", hpay: "hpay", connect: "connect", move: "move", spark: "spark" };

/**
 * Where a tap on a normalised item should go:
 *   { kind: "connect", target }   open that Connect object (profile, space, article, …) — the target the legacy centre honoured
 *   { kind: "area", area, view }  open that pillar view
 *   { kind: "none" }              read in place (System notices have no owning page and never reopen Notifications)
 */
export function resolveDestination(item) {
  const t = item?.target;
  if (!t) return { kind: "none" };
  if (item.source === "connect" || t.area === "connect") {
    const target = cleanConnectTarget(t.connectTarget);
    if (target) return { kind: "connect", target };
  }
  const area = AREA[String(t.area || "").toLowerCase()];
  if (!area) return { kind: "none" };
  return t.view ? { kind: "area", area, view: String(t.view) } : { kind: "area", area };
}

// Existing session-derived read routes, per source (backend/server.js; no new API).
const ONE = {
  general: (id) => ({ method: "POST", path: `/api/notifications/${id}/read`, body: {} }),
  works: (id) => ({ method: "PATCH", path: `/api/works/customer/notifications/${id}/read` }),
  connect: (id) => ({ method: "PATCH", path: `/api/connect/notifications/${id}/read` }),
};
const ALL = {
  orders: { method: "POST", path: "/api/notifications/read-all", body: {} },
  works: { method: "PATCH", path: "/api/works/customer/notifications/read-all" },
  connect: { method: "PATCH", path: "/api/connect/notifications/read-all" },
};

/** The request that marks one item read, or null (already read, a source with no per-item route, or an unsafe id). */
export function planMarkOne(item) {
  if (!item?.unread || !ONE[item.source]) return null;
  const id = String(item.sourceId ?? "");
  if (!NUMERIC_ID.test(id)) return null;
  return { source: item.source, key: item.key, ...ONE[item.source](encodeURIComponent(id)) };
}

/**
 * The requests that persist "Mark all read" for every source that has unread items. Returned, not sent.
 * General notices have no session-safe bulk route (POST /api/notifications/read-all updates a different table), so each
 * unread general item gets its own existing per-item request — the gap behind defect D-3. Orders, Works and Connect use
 * their existing bulk routes. `keys` lists the items the caller may show as read once it has sent the requests.
 */
export function planMarkAll(items = []) {
  const unread = items.filter((i) => i?.unread);
  const operations = [];
  for (const it of unread) {
    if (it.source !== "general") continue;
    const op = planMarkOne(it);
    if (op) operations.push(op);
  }
  for (const source of ["orders", "works", "connect"]) {
    if (unread.some((i) => i.source === source)) operations.push({ source, ...ALL[source] });
  }
  const covered = new Set(operations.map((op) => op.key).filter(Boolean));
  const bulk = new Set(operations.filter((op) => !op.key).map((op) => op.source));
  const keys = unread.filter((i) => covered.has(i.key) || bulk.has(i.source)).map((i) => i.key);
  return { operations, keys };
}

// Patterns that must never appear in user-facing notification text.
const INTERNAL = [
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
  /\b(?:HOWDI|HPAY|WRK|PAY|ORDER|ORD|REF|TXN)[-_][A-Z0-9-]*\d[A-Z0-9-]*\b/i,
  /\b(?:PIN|OTP)\s*[:#]?\s*\d{4,6}\b/i,
  /#\s*\d{3,}\b/,
  /\b\d{5,}\b/,
];
/** True when the text still carries something that looks like an internal id, code, PIN or long number. */
export const hasInternalId = (text) => INTERNAL.some((re) => re.test(String(text ?? "")));

/**
 * The fields a row may render. Source ids, raw server rows and navigation targets are left out; title and message are
 * re-cleaned so a value that slipped past normalisation cannot reach the screen. `key` stays for React list identity only.
 */
export function toDisplay(item) {
  const isHandle = item?.source === "connect" && /^@[a-z0-9._]{1,30}$/i.test(item?.title || "");
  const title = isHandle ? item.title : safeText(item?.title, 90);
  return {
    key: String(item?.key ?? ""),
    category: item?.category || "system",
    title: title || "HOWDI update",
    message: safeText(item?.message),
    unread: Boolean(item?.unread),
    at: item?.at || null,
  };
}
