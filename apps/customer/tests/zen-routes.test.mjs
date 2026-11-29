// ZEN-Z1 — the legacy→Zen routing table (src/v8/zen/zenRoutes.js). Pure unit test, no browser, no network:  node apps/customer/tests/zen-routes.test.mjs
// 1. every legacy sub-view the old app could open maps to a Zen screen (never to an old page), 2. native Zen landings stay untouched,
// 3. default-deny: unknown sub-views land on the pillar's Zen home, 4. every screen the table names is REGISTERED in its Zen module.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { routeLegacyArea, withKisanAreaHandoff, routeAccountTab, routeSearchTarget, routeRoleDestination, routeApplication } from "../src/v8/zen/zenRoutes.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const ZEN = path.resolve(here, "../src/v8/zen");
const APP = fs.readFileSync(path.resolve(here, "../src/App.jsx"), "utf8");
let n = 0; const fails = [];
const t = (name, fn) => { try { fn(); n += 1; } catch (e) { fails.push(`${name}: ${e.message.split("\n")[0]}`); } };
const z = (r) => (r && r.zen ? `${r.zen.area}:${r.zen.screen || ""}` : String(r));
const eq = (r, want, what) => assert.equal(z(r), want, what);

// ---- Shop
t("shop native landings", () => { for (const v of ["", "home", "catalogue", "categories", "discovery"]) eq(routeLegacyArea("shop", v), "null", `shop/${v}`); });
t("shop cart/checkout", () => { eq(routeLegacyArea("shop", "cart"), "shop:SH04"); eq(routeLegacyArea("shop", "checkout"), "shop:SH05"); });
t("shop vendor → Business OS", () => { eq(routeLegacyArea("shop", "vendor"), "roles:BZ02"); });
t("shop orders & codes", () => { eq(routeLegacyArea("shop", "orders"), "shop:SH06"); const r = routeLegacyArea("shop", "orders/ORD-1"); eq(r, "shop:SH06"); assert.equal(r.zen.params.orderId, "ORD-1"); });
t("shop crochet/unknown → Zen Shop home", () => { eq(routeLegacyArea("shop", "crochet"), "shop:SH01"); eq(routeLegacyArea("shop", "whatever"), "shop:SH01"); });
// ---- Work
t("works native", () => { for (const v of ["", "home", "find"]) eq(routeLegacyArea("works", v), "null"); });
t("works tabs", () => {
  assert.deepEqual(routeLegacyArea("works", "bookings").zen, { area: "work", screen: "W01", params: { tab: "bookings" } });
  assert.deepEqual(routeLegacyArea("works", "saved").zen, { area: "work", screen: "W01", params: { tab: "saved" } });
  eq(routeLegacyArea("works", "classic"), "work:W01"); eq(routeLegacyArea("works", "become"), "work:W09"); eq(routeLegacyArea("works", "safety"), "home:G23");
});
t("works booking code / worker ref", () => {
  assert.deepEqual(routeLegacyArea("works", "BKG-AB12CD34").zen, { area: "work", screen: "WBK", params: { code: "BKG-AB12CD34" } });
  assert.deepEqual(routeLegacyArea("works", "workers/WRK-9F").zen, { area: "work", screen: "W03", params: { ref: "WRK-9F" } });
  eq(routeLegacyArea("work", "bookings"), "work:W01"); // the Zen spelling of the area works too
});
t("works unknown → Zen Work home", () => { eq(routeLegacyArea("works", "zzz"), "work:W01"); });
// ---- Learn
t("learn native", () => { for (const v of ["", "home", "discover"]) eq(routeLegacyArea("learn", v), "null"); });
t("learn views", () => {
  const want = { "my-learning": "learn:L01", journey: "learn:L02", earn: "learn:L07", opportunities: "learn:L07", live: "learn:L09", passport: "learn:L06", "passport-shared": "learn:L06", access: "learn:L01", community: "learn:L01", "course-details": "learn:L01", "course-player": "learn:L01", teach: "learn:LNT01", "apply/teacher": "work:TA01", "apply/institute": "learn:CA09", "apply/startup": "roles:ST01", market: "learn:L07" };
  for (const [v, w] of Object.entries(want)) eq(routeLegacyArea("learn", v), w, `learn/${v}`);
});
t("learn codes", () => {
  assert.deepEqual(routeLegacyArea("learn", "courses/CRS-0123456789AB").zen, { area: "learn", screen: "L04", params: { code: "CRS-0123456789AB" } });
  assert.deepEqual(routeLegacyArea("learn", "lessons/LSN-0123456789AB").zen, { area: "learn", screen: "L03", params: { code: "LSN-0123456789AB" } });
  assert.deepEqual(routeLegacyArea("learn", "certificates/CERT-12-3456").zen, { area: "learn", screen: "L08", params: { code: "CERT-12-3456" } });
  assert.deepEqual(routeLegacyArea("learn", "teach/CRS-0123456789AB").zen, { area: "learn", screen: "LNT02", params: { code: "CRS-0123456789AB" } });
});
t("learn unknown → Zen Learn home", () => { eq(routeLegacyArea("learn", "market-signals-x"), "learn:L01"); });
// ---- Move
t("move", () => {
  eq(routeLegacyArea("move", ""), "null"); eq(routeLegacyArea("move", "home"), "null");
  eq(routeLegacyArea("move", "partner"), "move:M10"); eq(routeLegacyArea("move", "partner/join"), "move:M09");
  eq(routeLegacyArea("move", "send"), "move:M07"); eq(routeLegacyArea("move", "parcel"), "move:M07");
  eq(routeLegacyArea("move", "metro"), "move:METRO01");
  eq(routeLegacyArea("move", "goods"), "move:GOODS01");
  eq(routeLegacyArea("move", "crops"), "move:CROP01");
  eq(routeLegacyArea("move", "machinery"), "move:MACH01");
  eq(routeLegacyArea("move", "ambulance"), "move:AMB01");
  eq(routeLegacyArea("move", "active"), "move:TRACK01");
  assert.deepEqual(routeLegacyArea("move", "rides/RDE-ABCDEF12").zen, { area: "move", screen: "M03", params: { code: "RDE-ABCDEF12" } });
  assert.deepEqual(routeLegacyArea("move", "RDE-ABCDEF12").zen, { area: "move", screen: "M03", params: { code: "RDE-ABCDEF12" } });
  eq(routeLegacyArea("move", "x/y/z"), "move:M01");
});
// ---- HPay
t("hpay → Zen HPay frames", () => {
  for (const v of ["", "home", "wallet"]) eq(routeLegacyArea("hpay", v), "spark:H01");
  eq(routeLegacyArea("hpay", "payments"), "spark:H07"); eq(routeLegacyArea("hpay", "scan"), "spark:H02"); eq(routeLegacyArea("hpay", "send"), "spark:H03"); eq(routeLegacyArea("hpay", "refunds"), "spark:H08");
  eq(routeLegacyArea("hpay", "earnings"), "spark:H09"); eq(routeLegacyArea("hpay", "security"), "spark:H12"); eq(routeLegacyArea("hpay", "anything"), "spark:H01");
});
// ---- areas that are not Zen pillars stay untouched
t("connect/howdihome/home/spark/roles untouched", () => { for (const a of ["connect", "howdihome", "home", "spark", "roles", "myhowdi", ""]) eq(routeLegacyArea(a, "whatever"), "null", a); });

t("Kisan legacy Work handoff carries the caller's selected area", () => {
  const route = routeLegacyArea("work", "tractor");
  const result = withKisanAreaHandoff(route, { fromZen: true, area: "Khammam" });
  assert.deepEqual(result.zen, { area: "work", screen: "W02", params: { svcName: "Tractor & machinery hire", q: "tractor", area: "Khammam" } });
});
t("Kisan legacy Move handoff carries area as origin", () => {
  const route = routeLegacyArea("move", "machinery");
  const result = withKisanAreaHandoff(route, { fromZen: true, area: "Khammam" });
  assert.deepEqual(result.zen, { area: "move", screen: "MACH01", params: { area: "Khammam", from: "Khammam" } });
});
t("legacy callers cannot inject Kisan area without fromZen host context", () => {
  const route = routeLegacyArea("work", "tractor");
  assert.equal(withKisanAreaHandoff(route, { area: "Other" }), route);
  assert.equal(withKisanAreaHandoff(route, { fromZen: true, area: "x".repeat(161) }), route);
  assert.equal(withKisanAreaHandoff(route, { fromZen: true, area: "bad\narea" }), route);
});
t("Zen host forwards only the Kisan area option and stamps fromZen", () => {
  assert.ok(APP.includes('openArea:(a,sub,options)=>openNavigationOSArea(a,sub,{fromZen:true,...(typeof options?.area==="string"?{area:options.area}:{})})'));
  assert.ok(APP.includes("withKisanAreaHandoff(zr,navOpts)"));
});
// ---- account tabs never null
t("account tabs", () => {
  const want = { overview: "home:G06", personal: "home:G06", profile: "home:G05", roles: "home:G07", security: "home:G20", privacy: "home:G21", orders: "home:G22", "my-orders": "home:G22", payments: "home:G22", wallet: "spark:H01", shopping: "shop:SH04", "shopping-cart": "shop:SH04", wishlist: "home:G14", saved: "home:G14", addresses: "home:ADR1", rewards: "home:RW01", cashback: "home:RW01", subscription: "spark:P04", subscriptions: "spark:P04", plus: "spark:P04", settings: "home:G12", support: "home:G15", help: "home:G15", notifications: "home:G04", learning: "learn:L01", "my-learning": "learn:L01", activity: "home:G25", connect: "home:G28", communities: "home:G28", requests: "home:G28", classic: "home:G28", "": "home:G06", nonsense: "home:G28" };
  for (const [v, w] of Object.entries(want)) eq(routeAccountTab(v), w, `account/${v}`);
  assert.equal(routeAccountTab("orders").zen.params.filter, "Orders"); assert.equal(routeAccountTab("payments").zen.params.filter, "Payments");
  for (const v of ["connect", "communities", "requests", "classic"]) assert.equal(routeAccountTab(v).zen.params.target, v, `account legacy/${v} retains intent`);
  assert.equal(routeAccountTab("nonsense").zen.params.target, "nonsense", "unknown account destination is explicit");
});
// ---- search / roles / applications
t("search targets", () => {
  assert.deepEqual(routeSearchTarget({ kind: "product", key: "PRD-1" }, { title: "Crochet tote" }).zen, { area: "shop", screen: "SH02", params: { q: "Crochet tote" } });
  eq(routeSearchTarget({ kind: "product", key: "PRD-1" }, null), "shop:SH03");
  assert.deepEqual(routeSearchTarget({ kind: "worker", key: "WRK-1" }, {}).zen, { area: "work", screen: "W03", params: { ref: "WRK-1" } });
  eq(routeSearchTarget({ kind: "course", key: "CRS-1" }, { title: "Crochet" }), "learn:L04");
  for (const k of ["post", "article", "profile", "vibe", "group", "channel"]) eq(routeSearchTarget({ kind: k, key: "x" }, {}), "null", k);
  eq(routeSearchTarget(null, null), "null");
});
t("roles + applications", () => {
  eq(routeRoleDestination("creator"), "null"); eq(routeRoleDestination("LEARNER"), "learn:L01"); eq(routeRoleDestination("worker"), "work:W09"); eq(routeRoleDestination("vendor"), "roles:BZ02"); eq(routeRoleDestination("teacher"), "learn:LNT01"); eq(routeRoleDestination("x"), "home:G06");
  eq(routeApplication("worker"), "work:W09"); eq(routeApplication("vendor"), "roles:BZ01"); eq(routeApplication("teacher"), "work:TA01"); eq(routeApplication("institute"), "learn:CA09"); eq(routeApplication("startup"), "roles:ST01");
});

// ---- every screen the table can produce is registered in its Zen module ------------------------------------------------------------
// Screens whose patches are still to be merged (owner list). The list must be EMPTY when the program is complete.
const PENDING = new Set((process.env.ZEN_ROUTES_PENDING || "").split(",").map((s) => s.trim()).filter(Boolean));
// comments are stripped: an id that is only MENTIONED in a comment is not registered
const read = (p) => { try { return fs.readFileSync(path.join(ZEN, p), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1"); } catch { return ""; } };
const registryText = {
  home: ["home/ZenHome.jsx", "home/extra/index.js", "home/extra/account.jsx", "home/extra/activity.jsx", "home/extra/quick.jsx"],
  shop: ["shop/ZenShop.jsx", "shop/states.jsx"], move: ["move/ZenMove.jsx", "move/states.jsx"], work: ["work/ZenWork.jsx", "work/states.jsx"], learn: ["learn/ZenLearn.jsx", "learn/states.jsx"],
  spark: ["spark/ZenSpark.jsx", "spark/states.jsx", "spark/smartview/index.js"], roles: ["roles/ZenRoles.jsx"],
};
const registered = (area, id) => (registryText[area] || []).some((f) => new RegExp(`\\b${id}\\b`).test(read(f)));
const produced = new Set();
const note = (r) => { if (r && r.zen) produced.add(`${r.zen.area}:${r.zen.screen}`); };
for (const [a, vs] of Object.entries({ shop: ["cart", "checkout", "vendor", "orders", "orders/X", "products/X", "stores/x", "crochet"], works: ["bookings", "saved", "classic", "safety", "become", "desk", "earnings", "BKG-AAAAAA", "workers/x", "zzz"], learn: ["my-learning", "journey", "earn", "live", "passport", "teach", "apply/teacher", "apply/institute", "apply/startup", "courses/CRS-X", "lessons/LSN-X", "certificates/ABCDEF", "teach/CRS-X", "zzz"], move: ["partner", "partner/join", "send", "parcel", "metro", "goods", "crops", "machinery", "ambulance", "active", "rides/X", "zzz"], hpay: ["", "payments", "scan", "send", "refunds", "earnings", "security"] })) for (const v of vs) note(routeLegacyArea(a, v));
for (const v of ["overview", "profile", "roles", "security", "privacy", "orders", "payments", "wallet", "shopping", "wishlist", "addresses", "rewards", "subscription", "settings", "support", "notifications", "learning", "activity", "x"]) note(routeAccountTab(v));
for (const c of ["LEARNER", "WORKER", "VENDOR", "TEACHER", "X"]) note(routeRoleDestination(c));
for (const ty of ["worker", "vendor", "teacher", "institute", "startup", "x"]) note(routeApplication(ty));
note(routeSearchTarget({ kind: "product", key: "a" }, {})); note(routeSearchTarget({ kind: "worker", key: "a" }, {})); note(routeSearchTarget({ kind: "course", key: "a" }, {}));
t("every produced screen is registered", () => {
  const missing = [...produced].filter((k) => { const [a, id] = k.split(":"); return !PENDING.has(id) && !registered(a, id); });
  assert.deepEqual(missing, [], `not registered in their Zen module: ${missing.join(", ")}`);
});
t("table size sanity", () => assert.ok(produced.size >= 40, `only ${produced.size} distinct screens produced`));

console.log(fails.length ? fails.map((f) => `FAIL  ${f}`).join("\n") : "");
console.log(`zen-routes: ${n}/${n + fails.length} passed${PENDING.size ? ` (pending registration allowed for: ${[...PENDING].join(", ")})` : ""}`);
process.exit(fails.length ? 1 : 0);
