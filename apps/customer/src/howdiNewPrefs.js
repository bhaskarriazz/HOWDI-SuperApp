// Device-local preferences for the Zen V2 "more" screens (notifications, data & storage, auto-download, accessibility extras,
// language & translation, blocked/muted, Today card, growth checklists). Everything here lives on THIS device only until Codex
// publishes account routes; the screens say so. No network, no secrets. Storage access is guarded (private mode / blocked storage).

export const PREFS_KEY = "howdi.prefs.v1";

export const DEFAULTS = Object.freeze({
  notif: { push: true, messages: true, mentions: true, followers: true, likes: false, orders: true, rides: true, offers: false, quiet: true, quietFrom: "22:00", quietTo: "07:00", email: false },
  data: { saver: false, lowCalls: true, photoQ: "standard", videoQ: "standard" },
  // [wifi, mobile, roaming] per media kind
  auto: { photos: [true, true, false], videos: [true, false, false], audio: [true, true, false], docs: [true, false, false] },
  a11y: { bold: false, colourblind: false, largeTargets: false, vibration: true, captions: true, describe: true },
  lang: { read: "en", write: "en", translateChats: true, translateListings: true, readAloud: false },
  blocked: [],
  muted: [],
  moments: {},
  neverTopics: [],
  personalised: true,
  todayPaused: false,
  firstSale: [false, false, false, false],
  skills: [],
  activeDays: [],
});

export const AUTO_PRESETS = Object.freeze({
  balanced: DEFAULTS.auto,
  wifi: { photos: [true, false, false], videos: [true, false, false], audio: [true, false, false], docs: [true, false, false] },
  never: { photos: [false, false, false], videos: [false, false, false], audio: [false, false, false], docs: [false, false, false] },
});

export const LANGS = Object.freeze([
  ["en", "English", false], ["hi", "Hindi", false], ["bn", "Bengali", false], ["ta", "Tamil", false], ["te", "Telugu", false],
  ["mr", "Marathi", false], ["gu", "Gujarati", false], ["kn", "Kannada", false], ["ml", "Malayalam", false], ["pa", "Punjabi", false],
  ["ur", "Urdu", true], ["ar", "Arabic", true], ["fa", "Persian", true], ["he", "Hebrew", true],
  ["es", "Spanish", false], ["fr", "French", false], ["pt", "Portuguese", false], ["id", "Indonesian", false],
]);
export const isRtl = (code) => LANGS.some((l) => l[0] === code && l[2]);

// Moments that are safe to offer. Sensitive life events (grief, illness, money trouble) are deliberately NOT offered, and the
// Today card never infers a moment: a moment only exists when the person turns it on themselves.
export const MOMENTS = Object.freeze([
  ["exam", "Exam week", "Study plans and quiet mode"],
  ["festival", "Festival", "Gifts, recipes and local shops"],
  ["baby", "New baby", "Care tips and essentials"],
  ["shop", "Starting a shop", "Listing and selling steps"],
  ["travel", "Travelling", "Rides, translation, offline"],
]);

function store() { try { return typeof window !== "undefined" ? window.localStorage : null; } catch { return null; } }

const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);

// Merge saved values over defaults one level deep, keeping only keys we know and values of the right type.
export function normalizePrefs(raw) {
  const out = {};
  for (const [k, def] of Object.entries(DEFAULTS)) {
    const v = raw ? raw[k] : undefined;
    if (isObj(def)) {
      out[k] = { ...def };
      if (isObj(v)) for (const [kk, dv] of Object.entries(def)) {
        if (Array.isArray(dv)) { if (Array.isArray(v[kk]) && v[kk].length === dv.length && v[kk].every((x) => typeof x === "boolean")) out[k][kk] = v[kk].slice(); }
        else if (typeof v[kk] === typeof dv) out[k][kk] = v[kk];
      }
    } else if (Array.isArray(def)) {
      out[k] = Array.isArray(v) ? v.slice(0, 200) : def.slice();
      if (k === "firstSale") out[k] = Array.isArray(v) && v.length === 4 && v.every((x) => typeof x === "boolean") ? v.slice() : def.slice();
    } else if (typeof def === "boolean") out[k] = typeof v === "boolean" ? v : def;
    else out[k] = v === undefined ? def : v;
  }
  out.moments = isObj(raw?.moments) ? Object.fromEntries(Object.entries(raw.moments).filter(([k, x]) => MOMENTS.some((m) => m[0] === k) && x === true)) : {};
  return out;
}

export function loadPrefs() {
  const s = store(); if (!s) return normalizePrefs(null);
  try { return normalizePrefs(JSON.parse(s.getItem(PREFS_KEY))); } catch { return normalizePrefs(null); }
}

export function savePrefs(p) {
  const n = normalizePrefs(p); const s = store();
  if (s) { try { s.setItem(PREFS_KEY, JSON.stringify(n)); } catch { /* blocked: keep working in memory */ } }
  applyPrefs(n);
  return n;
}

// Update one section (object sections merge, array sections replace).
export function setPref(section, patch) {
  const cur = loadPrefs(); const def = DEFAULTS[section];
  const next = { ...cur, [section]: isObj(def) ? { ...cur[section], ...patch } : patch };
  return savePrefs(next);
}

// Reflect accessibility and language prefs on <html> so CSS (home-more.css) and the browser pick them up.
export function applyPrefs(p = loadPrefs()) {
  if (typeof document === "undefined") return;
  const r = document.documentElement; const a = p.a11y;
  const flag = (name, on) => { if (on) r.setAttribute(name, "on"); else r.removeAttribute(name); };
  flag("data-z-bold", a.bold); flag("data-z-cb", a.colourblind); flag("data-z-large", a.largeTargets);
  flag("data-z-datasaver", p.data.saver); flag("data-z-describe", a.describe);
  r.setAttribute("lang", p.lang.read || "en");
  r.setAttribute("dir", isRtl(p.lang.read) ? "rtl" : "ltr");
}

// ---- weekly activity: which days this device opened HOWDI (counts only; no content, no screen names) ----
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export function recordActiveDay(now = new Date()) {
  const p = loadPrefs(); const k = dayKey(now);
  if (p.activeDays.includes(k)) return p;
  return savePrefs({ ...p, activeDays: [...p.activeDays, k].slice(-60) });
}
// Days (Mon..Sun of the current week) on which HOWDI was opened.
export function weekActivity(p = loadPrefs(), now = new Date()) {
  const dow = (now.getDay() + 6) % 7; // Monday = 0
  return Array.from({ length: 7 }, (_, i) => { const d = new Date(now); d.setDate(now.getDate() - dow + i); return p.activeDays.includes(dayKey(d)); });
}

// ---- Today card (device-only): one useful card a day from a small built-in set, shaped by interests + moments ----
export const TODAY_SETS = Object.freeze({
  connect: [["Reach out", "Message someone you haven't spoken to in a while."], ["Join in", "Add a thoughtful comment on a post you liked."]],
  discover: [["Look around", "Browse something you've never searched for before."], ["Support local", "Find a small shop near you."]],
  earn: [["Small step", "Write down one thing you could sell or teach."], ["Make a sample", "Make one piece today and take a photo."]],
  grow: [["Three minutes", "Finish one short lesson today."], ["Revisit", "Pick up the lesson you left halfway."]],
  move: [["Plan ahead", "Check your usual route before you leave."], ["Share a ride", "See if a trip you take often can be shared."]],
});
export const MOMENT_CARDS = Object.freeze({
  exam: ["Exam week", "Plan short study blocks and turn on quiet hours."],
  festival: ["Festival", "Find gifts and treats from local sellers."],
  baby: ["New baby", "Save the essentials list for later."],
  shop: ["Starting a shop", "Add your first product with a clear photo."],
  travel: ["Travelling", "Turn on offline lessons before you go."],
});
// Deterministic pick for a given day so the card doesn't change on every open.
export function todayCard(p = loadPrefs(), interests = [], now = new Date()) {
  if (p.todayPaused) return null;
  const day = Math.floor(new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() / 864e5);
  const mom = Object.keys(p.moments).filter((k) => MOMENT_CARDS[k] && !p.neverTopics.includes(k));
  if (mom.length) { const k = mom[day % mom.length]; return { key: `moment:${k}`, topic: k, title: MOMENT_CARDS[k][0], body: MOMENT_CARDS[k][1], why: `You turned on the "${MOMENT_CARDS[k][0]}" moment.`, general: false }; }
  const all = Object.keys(TODAY_SETS);
  const pool = !p.personalised || !interests.length || interests.includes("all") ? all : interests.filter((i) => TODAY_SETS[i]);
  const topics = (pool.length ? pool : all).filter((t) => !p.neverTopics.includes(t));
  const use = topics.length ? topics : all;
  const t = use[day % use.length]; const set = TODAY_SETS[t]; const c = set[day % set.length];
  const personal = p.personalised && interests.length && !interests.includes("all") && interests.includes(t);
  return { key: `${t}:${day}`, topic: t, title: c[0], body: c[1], why: personal ? `You chose "${t[0].toUpperCase() + t.slice(1)}" as something to explore.` : "A general suggestion. Personalised cards are off or you haven't picked interests.", general: !personal };
}
