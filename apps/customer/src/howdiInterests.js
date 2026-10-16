// "One identity. Many opportunities." — optional interests (device-local until Codex provides a preference route).
// Interests only personalise discovery. They never restrict navigation, never create capabilities and never change permissions.
// Capabilities (selling, teaching, hiring, driving…) are enabled later through their own verification / activation flows.
export const INTEREST_KEY = "howdiInterestPref"; // key kept so the existing account-cache clearing still covers it

export const INTERESTS = [
  { key: "connect", label: "Connect", desc: "People & communities" },
  { key: "discover", label: "Discover", desc: "Products & services" },
  { key: "earn", label: "Earn", desc: "Work & business" },
  { key: "grow", label: "Grow", desc: "Skills & learning" },
  { key: "move", label: "Move", desc: "Rides & mobility" },
  { key: "all", label: "Explore All", desc: "Everything HOWDI offers" },
];
const KEYS = INTERESTS.map((i) => i.key);
// Values written by the earlier one-step picker.
const LEGACY = { shopping: "discover", local_help: "discover", learning: "grow", connecting: "connect" };

/** Normalise any stored/legacy/array value to a clean list. ["all"] or [] both mean "no restrictive interest filter". */
export function normalizeInterests(value) {
  const raw = Array.isArray(value) ? value : String(value ?? "").split(",");
  const out = [];
  for (const v of raw.map((x) => String(x).trim()).filter(Boolean)) {
    const k = LEGACY[v] || v;
    if (KEYS.includes(k) && !out.includes(k)) out.push(k);
  }
  return out.includes("all") ? ["all"] : out;
}

/** Toggle one choice. "Explore All" is exclusive; picking a specific one clears it. */
export function toggleInterest(current, key) {
  const cur = normalizeInterests(current);
  if (key === "all") return cur.includes("all") ? [] : ["all"];
  const base = cur.filter((k) => k !== "all");
  return base.includes(key) ? base.filter((k) => k !== key) : [...base, key];
}

/** True when discovery should NOT be narrowed (nothing picked, or Explore All). */
export const isUnfiltered = (list) => { const n = normalizeInterests(list); return n.length === 0 || n.includes("all"); };

export function loadInterests(storage = typeof localStorage !== "undefined" ? localStorage : null) {
  try { return normalizeInterests(storage?.getItem(INTEREST_KEY)); } catch { return []; }
}
/** Empty list clears the stored preference (same as never having chosen). */
export function saveInterests(list, storage = typeof localStorage !== "undefined" ? localStorage : null) {
  const n = normalizeInterests(list);
  try { if (!storage) return n; if (n.length) storage.setItem(INTEREST_KEY, n.join(",")); else storage.removeItem(INTEREST_KEY); } catch {}
  return n;
}
