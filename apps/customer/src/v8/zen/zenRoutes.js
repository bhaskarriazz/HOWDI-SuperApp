// HOWDI Zen V2 — the routing table (ZEN-Z1). Zen V2 is the ONLY visual authority: every legacy destination (an old pillar landing,
// a V8 sub-path, a My HOWDI account tab, a notification target, a search result, a role shortcut, an application sheet) resolves HERE
// to its approved Zen V2 screen. The App calls these pure functions from the few navigation funnels (openNavigationOSArea,
// openHowdiAccount, openHowdiApplication, openRoleDestination, global search); nothing in this file touches React or the DOM, so
// the whole table is unit-tested (apps/customer/tests/zen-routes.test.mjs), including a check that every screen it names is
// registered in its Zen module.
//
// Result shapes
//   { zen: { area, screen, params } }   open that Zen screen. area = Zen module: home | shop | move | work | learn | spark | roles
//   null                                 nothing to do: the destination is already a native Zen landing, or not a Zen pillar (Connect…)
//
// Default-deny: for the pillars Zen owns (shop, works, learn, move, hpay) an UNKNOWN sub-view never falls through to the old page —
// it lands on that pillar's Zen home.

const Z = (area, screen, params) => ({ zen: { area, screen: screen || null, params: params || {} } });
const low = (v) => String(v == null ? "" : v).trim().toLowerCase();

// ---------------------------------------------------------------------------------------------------------------- Shop
const SHOP_NATIVE = new Set(["", "home", "catalogue", "categories", "discovery"]); // the Zen Shop landing already
function routeShop(raw, v) {
  if (SHOP_NATIVE.has(v)) return null;
  if (v === "cart" || v === "bag") return Z("shop", "SH04");
  if (v === "checkout") return Z("shop", "SH05");
  if (v === "vendor" || v === "sell" || v === "seller" || v === "store") return Z("roles", "BZ02"); // Business OS (offers "Apply to sell" itself)
  if (v === "orders" || v === "order") return Z("shop", "SH06");
  let m = /^orders?\/(.+)$/i.exec(raw); if (m) return Z("shop", "SH06", { orderId: m[1] });
  m = /^products?\/(.+)$/i.exec(raw); if (m) return Z("shop", "SH03", { id: m[1] });
  m = /^(?:stores?|makers?)\/(.+)$/i.exec(raw); if (m) return Z("shop", "SH09", { username: m[1] });
  return Z("shop", "SH01"); // "crochet" (the K5A Handmade entry) and anything unknown
}

// ---------------------------------------------------------------------------------------------------------------- Work
const WORK_NATIVE = new Set(["", "home", "find"]);
function routeWork(raw, v) {
  if (WORK_NATIVE.has(v)) return null;
  if (v === "bookings" || v === "my-bookings") return Z("work", "W01", { tab: "bookings" });
  if (v === "saved") return Z("work", "W01", { tab: "saved" });
  if (v === "classic") return Z("work", "W01", { tab: "home" });
  if (v === "safety") return Z("home", "G23", { topic: "safety" });
  if (v === "become" || v === "join" || v === "apply") return Z("work", "W09");
  if (v === "desk" || v === "my-work") return Z("work", "W10");
  if (v === "earnings") return Z("work", "W12");
  if (/^(tractor|machin(e|ery)|equipment-hire)/.test(v)) return Z("work", "W02", { svcName: "Tractor & machinery hire", q: "tractor" });
  if (/^(farm-labour|farm-worker|labour|field-team)/.test(v)) return Z("work", "W02", { svcName: "Farm labour", q: "farm labour" });
  let m = /^(BKG-[A-Za-z0-9-]+)$/.exec(raw); if (m) return Z("work", "WBK", { code: m[1] });
  m = /^workers?\/(.+)$/i.exec(raw); if (m) return Z("work", "W03", { ref: m[1] });
  return Z("work", "W01");
}

// ---------------------------------------------------------------------------------------------------------------- Learn
const LEARN_NATIVE = new Set(["", "home", "discover"]);
function routeLearn(raw, v) {
  if (LEARN_NATIVE.has(v)) return null;
  switch (v) {
    case "my-learning": case "mine": case "continue": case "access": case "community": return Z("learn", "L01");
    case "journey": case "path": return Z("learn", "L02");
    case "earn": case "opportunities": case "market": return Z("learn", "L07");
    case "live": case "classes": return Z("learn", "L09");
    case "passport": case "passport-shared": return Z("learn", "L06");
    case "course-details": case "course-player": return Z("learn", "L01");
    case "teach": return Z("learn", "LNT01", { tab: "courses" });
    case "apply/teacher": return Z("work", "TA01", { kind: "teacher" });
    case "apply/institute": return Z("learn", "CA09");
    case "apply/startup": return Z("roles", "ST01");
    default: break;
  }
  let m = /^courses\/(.+)$/i.exec(raw); if (m) return Z("learn", "L04", { code: m[1] });
  m = /^lessons\/(.+)$/i.exec(raw); if (m) return Z("learn", "L03", { code: m[1] });
  m = /^certificates\/(.+)$/i.exec(raw); if (m) return Z("learn", "L08", { code: m[1] });
  m = /^teach\/(.+)$/i.exec(raw);
  if (m) {
    const sub = m[1].toLowerCase();
    if (sub === "courses" || sub === "work" || sub === "doubts" || sub === "schedule") {
      return Z("learn", "LNT01", { tab: sub });
    }
    return Z("learn", "LNT02", { code: m[1] });
  }
  return Z("learn", "L01");
}

// ---------------------------------------------------------------------------------------------------------------- Move
function routeMove(raw, v) {
  if (v === "" || v === "home") return null;
  if (/^(partner|driver)\/(join|apply)/.test(v)) return Z("move", "M09");
  if (/^(partner|driver)/.test(v)) return Z("move", "M10");
  if (/^(send|parcel|courier)/.test(v)) return Z("move", "M07");
  if (/^metro/.test(v)) return Z("move", "METRO01");
  if (/^(goods|freight|cargo)/.test(v)) return Z("move", "GOODS01");
  if (/^(crops?|produce|farm-transport)/.test(v)) return Z("move", "CROP01");
  if (/^(machin(e|ery)|tractor-transport)/.test(v)) return Z("move", "MACH01");
  if (/^(ambulance|medical|108|emergency)/.test(v)) return Z("move", "AMB01");
  if (/^(track|active)/.test(v)) return Z("move", "TRACK01");
  let m = /^(?:rides?|trips?)\/(.+)$/i.exec(raw); if (m) return Z("move", "M03", { code: m[1] });
  m = /^([A-Za-z]{2,5}-[0-9A-Za-z]{6,})$/.exec(raw); if (m) return Z("move", "M03", { code: m[1] });
  return Z("move", "M01");
}

// ---------------------------------------------------------------------------------------------------------------- HPay (Zen frames H01–H12; payment actions stay inactive — the payment gateway is not integrated)
function routeHpay(raw, v) {
  switch (v) {
    case "history": case "payments": case "transactions": return Z("spark", "H07");
    case "scan": return Z("spark", "H02");
    case "send": return Z("spark", "H03");
    case "refunds": return Z("spark", "H08");
    case "earnings": return Z("spark", "H09");
    case "security": return Z("spark", "H12");
    default: return Z("spark", "H01");
  }
}

// ---------------------------------------------------------------------------------------------------------------- Spark & SmartView
export function routeSpark(raw, v) {
  const normRaw = String(raw == null ? "" : raw).trim();
  const val = (v !== undefined ? v : normRaw).toLowerCase();
  if (val === "" || val === "home") return null;
  if (val === "smartview" || val === "browser" || /^sv\d+/i.test(val) || /^smartview\b/i.test(normRaw) || /^browser\b/i.test(normRaw)) {
    const parts = normRaw.split(/\s+/);
    let screenToken = "SV01";
    let q = "";
    if (/^sv\d+/i.test(parts[0])) {
      screenToken = parts[0].toUpperCase();
      q = parts.slice(1).join(" ");
    } else if (parts.length > 1) {
      q = parts.slice(1).join(" ");
    }
    return Z("spark", screenToken, screenToken === "SV03" ? { url: q } : { q });
  }
  if (val === "chat" || val === "ask") return Z("spark", "SP02", { q: normRaw });
  return Z("spark", "SP01");
}

/** A legacy navigation request (`openNavigationOSArea(area, subview)`) → its Zen screen, or null when it is already native / not a Zen pillar. */
export function routeLegacyArea(area, subview) {
  const a = low(area), raw = String(subview == null ? "" : subview).trim(), v = low(raw);
  switch (a) {
    case "shop": return routeShop(raw, v);
    case "works": case "work": return routeWork(raw, v);
    case "learn": return routeLearn(raw, v);
    case "move": return routeMove(raw, v);
    case "hpay": return routeHpay(raw, v);
    case "browser": case "smartview": return Z("spark", "SV01", { q: raw });
    default: return null;
  }
}

/**
 * Preserve the Kisan field area when a Zen screen uses the legacy openArea
 * fallback. Only the host-authenticated fromZen call may add this context, and
 * only the existing Work/Move destinations accept it. Other route parameters
 * and callers remain unchanged.
 */
export function withKisanAreaHandoff(route, options) {
  if (!route?.zen || options?.fromZen !== true) return route;
  const target = route.zen.area;
  if (target !== "work" && target !== "move") return route;
  if (typeof options.area !== "string") return route;
  const area = options.area.trim();
  if (!area || area.length > 160 || /[\u0000-\u001f\u007f]/.test(area)) return route;

  const params = { ...(route.zen.params || {}), area };
  if (target === "move") params.from = area;
  return { ...route, zen: { ...route.zen, params } };
}

/** A My HOWDI account-panel tab (`openHowdiAccount(tab)`) → its explicit destination. Unknown tabs never masquerade as Overview. */
export function routeAccountTab(tab) {
  const requested = low(tab) || "overview";
  switch (low(tab) || "overview") {
    case "overview": case "personal": case "dashboard": return Z("home", "G06");
    case "profile": return Z("home", "G05");
    case "roles": case "my-roles": case "role": return Z("home", "G07");
    case "security": return Z("home", "G20");
    case "privacy": return Z("home", "G21");
    case "orders": case "my-orders": return Z("home", "G22", { filter: "Orders" });
    case "payments": case "payment": return Z("home", "G22", { filter: "Payments" });
    case "wallet": case "hpay": case "hpay-wallet": return Z("spark", "H01");
    case "shopping": case "shopping-cart": case "cart": return Z("shop", "SH04");
    case "wishlist": case "saved": case "favourites": return Z("home", "G14");
    case "addresses": case "address": case "address-book": return Z("home", "ADR1");
    case "rewards": case "cashback": case "benefits": return Z("home", "RW01");
    case "subscription": case "subscriptions": case "plus": return Z("spark", "P04");
    case "settings": case "preferences": return Z("home", "G12");
    case "support": case "help": return Z("home", "G15");
    case "notifications": case "notification": return Z("home", "G04");
    case "learning": case "my-learning": return Z("learn", "L01");
    case "activity": case "timeline": return Z("home", "G25");
    // Legacy links retain their intent through a visible bridge to the module that owns them.
    case "connect": case "communities": case "requests": case "classic": return Z("home", "G28", { target: requested });
    default: return Z("home", "G28", { target: requested });
  }
}

/** A global-search result (`parseGlobalSearchDirectRoute` target + the result item) → its Zen screen; null for Connect kinds (post, article, profile, vibe, group, channel). */
export function routeSearchTarget(target, item) {
  if (!target) return null;
  const title = String((item && item.title) || "").slice(0, 80);
  switch (target.kind) {
    case "product": return title ? Z("shop", "SH02", { q: title }) : Z("shop", "SH03", { id: target.key });
    case "worker": return Z("work", "W03", { ref: target.key });
    case "course": return Z("learn", "L04", { code: target.key, title });
    default: return null;
  }
}

/** A My Roles shortcut (`openRoleDestination(code)`); null = stay with the existing Connect destination (Creator). */
export function routeRoleDestination(code) {
  switch (String(code || "").toUpperCase()) {
    case "CREATOR": return null;
    case "LEARNER": return Z("learn", "L01");
    case "WORKER": return Z("work", "W09");
    case "VENDOR": return Z("roles", "BZ02");
    case "TEACHER": return Z("learn", "LNT01", { tab: "courses" });
    default: return Z("home", "G06");
  }
}

/** The old full-page application sheet (`openHowdiApplication(type)`) → the Zen application flow. */
export function routeApplication(type) {
  switch (low(type)) {
    case "worker": return Z("work", "W09");
    case "vendor": case "seller": return Z("roles", "BZ01");
    case "teacher": return Z("work", "TA01", { kind: "teacher" });
    case "institute": return Z("learn", "CA09");
    case "startup": return Z("roles", "ST01");
    default: return Z("home", "G07");
  }
}

// App-area name (navigationOSArea) ⇄ Zen module name.
export const ZEN_AREA_OF_APP = { howdihome: "home", shop: "shop", move: "move", works: "work", learn: "learn", spark: "spark", roles: "roles" };
export const APP_AREA_OF_ZEN = { home: "howdihome", shop: "shop", move: "move", work: "works", learn: "learn", spark: "spark", roles: "roles" };
