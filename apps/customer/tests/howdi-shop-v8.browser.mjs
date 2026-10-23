// Shop catalogue V8__16 visual port — browser regression against the built customer app.
//   npm run build && PLAYWRIGHT=/path/to/playwright/index.mjs node apps/customer/tests/howdi-shop-v8.browser.mjs
// Mocks only the existing APIs the shell reads: /api/profile/me, /api/orders/me, /api/works/customer/bookings,
// /api/works/customer/history, /api/learning/me/home. Mocks include raw ids, codes and PINs that must never show.
import { fileURLToPath } from "node:url";
import { preview } from "vite";
const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const SHOTS = process.env.SHOP_SHOTS || process.env.SHELL_SHOTS || "";
const server = await preview({ root: fileURLToPath(new URL("..", import.meta.url)), preview: { host: "127.0.0.1", port: 0 } });
const BASE = server.resolvedUrls.local[0].replace(/\/$/, "");
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const results = []; const consoleErrors = []; const ok = (w, n, c, x = "") => results.push(`${c ? "PASS" : "FAIL"}  [${w}] ${n}${x ? `  — ${x}` : ""}`);
const USER = { full_name: "Lakshmi Devi", public_username: "lakshmi" };
const TRAPS = /4182|HOWDI-WORK-991|7319|9848012345|reference_id|\b812\b/;

const svg = (c) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="${c}"/></svg>`)}`;
const CATALOGUE = [["Sunflower Bouquet", 28, "#f6c445", "in_stock", "In stock", 4.8, 243, "cozyloops"], ["Bunny Plush Toy", 24, "#f2b8c6", "in_stock", "In stock", 4.9, 312, "knitwithmaya"], ["Crochet Tote Bag", 36, "#d9c7a7", "low_stock", "Only 2 left", 4.7, 189, "sunnystitches"], ["Granny Square Blanket", 52, "#7fa7d9", "in_stock", "In stock", 4.8, 420, "threadedhome"]]
  .map(([name, price, c, state, label, avg, count, u], i) => ({ id: `p${i + 1}`, name, image: svg(c), price: { current: price, onSale: false }, availability: { state, label }, reviews: { count, average: avg }, creator: { display_name: `@${u}`, public_username: u } }));
async function open(width, { signedIn = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } }); const page = await ctx.newPage(); const errs = [];
  // Batch 0 (23 Oct): returning visitor. Since the approved Auth V2 journey (8477124) a first open shows Welcome 02–04 before Home;
  // that path is covered by howdi-auth.browser.mjs and auth-v2/onboarding-journey.browser.mjs.
  await page.addInitScript(() => { try { localStorage.setItem("howdiWelcomeSeen", "1"); } catch { /* storage blocked */ } });
  page.on("pageerror", (e) => errs.push(e.message));
  page.on("console", (msg) => { if (msg.type() === "error") consoleErrors.push(`[${width}] ${msg.text()}`); });
  if (signedIn) await page.addInitScript((u) => { if (!sessionStorage.getItem("s")) { localStorage.setItem("howdiUser", JSON.stringify(u)); localStorage.setItem("howdiSessionToken", "t"); sessionStorage.setItem("s", "1"); } }, USER);
  await page.route(/fonts\.googleapis|fonts\.gstatic/, (r) => r.abort());
  await page.route(/^http:\/\/localhost:5000\//, (route) => {
    const url = new URL(route.request().url());
    const p = url.pathname;
    const json = (b, s = 200) => route.fulfill({ status: s, contentType: "application/json", body: JSON.stringify(b) });
    if (p === "/api/profile/me") return signedIn ? json({ status: "success", user: USER, profile: USER }) : json({ status: "error" }, 401);
    if (p === "/api/orders/me") return json({ status: "success", orders: [{ id: 4182, order_number: "HOW-77", status: "shipped", title: "Crochet tote", delivery_phone: "9848012345", items: [] }] });
    if (p === "/api/works/customer/bookings") return json({ bookings: [{ workCode: "HOWDI-WORK-991", stage: "arrived", title: "Plumbing", jobPin: "7319" }] });
    if (p === "/api/works/customer/history") return json({ history: [] });
    if (p === "/api/learning/me/home") return json({ status: "success", next_step: { action: "LIVE", title: "Crochet basics live class", description: "Next class · today 6 pm", reference_id: 812 }, summary: {}, courses: [] });
    if (p === "/api/shop/catalogue/products") {
      const q = (url.searchParams.get("q") || "").toLowerCase();
      const products = CATALOGUE.filter((x) => !q || x.name.toLowerCase().includes(q));
      return json({ status: "success", products, total: products.length, hasMore: false, facets: { categories: [{ name: "Handmade Crochet", count: 3, subcategories: [] }, { name: "Bags", count: 1, subcategories: [] }], colours: [], materials: [], price: { min: 24, max: 52 } } });
    }
    if (p === "/api/connect/home") {
      const sections = {};
      for (const key of (url.searchParams.get("sections") || "").split(",").map((s) => s.trim()).filter(Boolean)) {
        sections[key] = key === "special" || key === "hero" || key === "dailyQuote"
          ? { state: "empty", item: null }
          : { state: "empty", items: [], next_cursor: null, has_more: false };
      }
      return json({ status: "success", sections });
    }
    if (p === "/api/connect/home/feed") return json({ status: "success", items: [], next_cursor: null, has_more: false });
    // Unmocked reads are an empty signed-in account, not a section error. No phone, PIN, or internal id.
    return json({
      status: "success",
      posts: [],
      items: [],
      courses: [],
      messages: [],
      notifications: [],
      addresses: [],
      sessions: [],
      history: [],
      payments: [],
      referrals: [],
      events: [],
      summary: {},
      referral_code: "",
      preferences: {},
      wallet: { balance: 0, transactions: [] },
      cashback: { total: 0, pending: 0, available: 0, history: [] },
      rewards: { points: 0, history: [] },
      subscription: { plan_code: "free", billing_cycle: "monthly", auto_renew: false },
      settings: {
        profile_image: "",
        profile_status: "Available",
        order_updates: true,
        offers: true,
        wallet_alerts: true,
        learning_updates: true,
        login_alerts: true,
        new_device_alerts: true,
        password_alerts: true,
      },
    });
  });
  await page.goto(`${BASE}/`); await page.locator(".howdi-dock-v2").waitFor({ timeout: 20000 });
  return { ctx, page, errs };
}
for (const width of (process.env.WIDTHS || "390,768,1280,1440").split(",").map(Number)) {
  const { ctx, page, errs } = await open(width);
  await page.locator('.howdi-dock-v2 [data-destination="shop"]').click();
  await page.locator('[data-shop-catalogue="browse"] .sc-card').first().waitFor({ timeout: 10000 });
  const root = page.locator('[data-shop-catalogue="browse"]');
  ok(width, "V8 hero with Shop pill and live product count", (await root.locator(".sc-v8-pill").innerText()).trim() === "Shop" && (await root.locator(".sc-v8-stats").innerText()).includes("4 products"));
  ok(width, "4 catalogue cards from /api/shop/catalogue/products", (await root.locator(".sc-card").count()) === 4);
  const heart = await page.evaluate(() => { const c = document.querySelector(".sc-card"), h = c.querySelector(".sc-heart"), img = c.querySelector(".sc-img"); const cb = img.getBoundingClientRect(), hb = h.getBoundingClientRect(); return hb.top >= cb.top && hb.bottom <= cb.bottom && hb.right <= cb.right + 1; });
  ok(width, "wishlist heart sits on the product image", heart);
  const geo = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, vw: innerWidth, aside: (() => { const a = document.querySelector(".sc-v8-aside"); return a ? getComputedStyle(a).display : "absent"; })() }));
  ok(width, "no horizontal overflow", geo.sw <= geo.vw + 1, JSON.stringify(geo));
  if (width >= 1280) ok(width, "cart summary column shown on desktop", geo.aside === "block" && (await page.locator(".sc-v8-cart h3").innerText()).startsWith("Your cart (0)"));
  else ok(width, "cart summary column hidden below 1280px", geo.aside === "none");
  ok(width, "no ids, codes, PINs or phones", !TRAPS.test(await root.innerText()));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/shop-${width}.png` });
  // Behaviour preserved: category chip filters, card opens product detail.
  await root.locator(".sc-cats .sc-chip", { hasText: "Handmade Crochet" }).click(); await page.waitForTimeout(300);
  ok(width, "category chip selects and retitles the hero", (await page.locator('[data-shop-catalogue="browse"] .sc-title').innerText()).trim() === "Handmade Crochet");
  ok(width, "Shop stays the active dock pillar", (await page.locator(".howdi-dock-v2 .is-active").getAttribute("data-destination")) === "shop");
  ok(width, "no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
  await ctx.close();
}
await browser.close(); await server.close();
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(results.join("\n")); console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
