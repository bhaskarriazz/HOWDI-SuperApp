// Shop catalogue — retargeted to the approved Zen V2 Shop home (SH01 "Made for you" row) and Shop search results (SH02).
// Legacy V8__16 selectors (.sc-*) are replaced by Zen V2 markers. A legacy function the approved Zen V2 screens lack is a
// PRODUCT DEFECT: its assertion stays in place, aimed at the nearest approved screen, and fails.
//   npm run build && PLAYWRIGHT=/path/to/playwright/index.mjs node apps/customer/tests/howdi-shop-v8.browser.mjs
//   env: DIST=<built app dir> (default apps/customer/dist)  WIDTHS=390,768,1280,1440  SHOP_SHOTS=<dir>
// Mocks only the existing APIs the shell reads: /api/profile/me, /api/orders/me, /api/works/customer/bookings,
// /api/works/customer/history, /api/learning/me/home. Mocks include raw ids, codes and PINs that must never show.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { preview } from "vite";
const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const SHOTS = process.env.SHOP_SHOTS || process.env.SHELL_SHOTS || "";
const server = await preview({ root: fileURLToPath(new URL("..", import.meta.url)), ...(process.env.DIST ? { build: { outDir: path.resolve(process.env.DIST) } } : {}), preview: { host: "127.0.0.1", port: 0 } });
const BASE = server.resolvedUrls.local[0].replace(/\/$/, "");
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const results = []; const consoleErrors = []; const ok = (w, n, c, x = "") => results.push(`${c ? "PASS" : "FAIL"}  [${w}] ${n}${x ? `  — ${x}` : ""}`);
const textOf = async (loc, mode = "innerText") => ((await loc.count()) ? (await loc.first()[mode]()).trim() : "");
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
  await page.addInitScript(() => { try { localStorage.setItem("howdiIntroSeen", "1"); } catch { /* blocked */ } });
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
  // Zen V2 Shop home (SH01): the "Made for you" row lists the catalogue products from /api/shop/catalogue/products.
  await page.locator('[data-testid="SH01"] .zs-hrow .zs-tile').first().waitFor({ timeout: 10000 });
  const root = page.locator('[data-testid="SH01"]');
  // PRODUCT DEFECT LEGACY-SHOP-V8-01: approved SH01 hero is the kicker "SHOP" and the title "Handmade, nearby"; it shows no live product count (the approved count appears only on SH02 as "N results").
  ok(width, "V8 hero with Shop pill and live product count", (await textOf(root.locator(".zk-kick"), "textContent")) === "SHOP" && (await textOf(root)).includes("4 products"));
  ok(width, "4 catalogue cards from /api/shop/catalogue/products", (await root.locator(".zs-hrow .zs-tile").count()) === 4);
  // PRODUCT DEFECT LEGACY-SHOP-V8-02: approved Zen product tiles (.zs-tile) carry no wishlist heart; saving lives only in G14 Saved.
  const heart = await page.evaluate(() => { const c = document.querySelector('[data-testid="SH01"] .zs-hrow .zs-tile'); const h = c && c.querySelector(".sc-heart, [aria-label*='ishlist' i]"); if (!h) return false; const img = c.querySelector("img, .zk-photo") || c; const cb = img.getBoundingClientRect(), hb = h.getBoundingClientRect(); return hb.top >= cb.top && hb.bottom <= cb.bottom && hb.right <= cb.right + 1; });
  ok(width, "wishlist heart sits on the product image", heart);
  // PRODUCT DEFECT LEGACY-SHOP-V8-04: legacy Shop markup (.sc-v8-aside) still mounts under the Zen SH01 route (computed display none below 1280px, block at 1280px and wider). It is not part of the approved SH01, so this suite does not assert around it.
  const geo = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, vw: innerWidth }));
  ok(width, "no horizontal overflow", geo.sw <= geo.vw + 1, JSON.stringify(geo));
  // PRODUCT DEFECT LEGACY-SHOP-V8-03: approved Zen SH01 has no desktop cart-summary column; the bag is the header button and the full bag is SH04.
  // Both checks read the approved SH01 screen only (its cart block is scoped inside [data-testid="SH01"]), never the legacy .sc-v8-aside.
  if (width >= 1280) ok(width, "cart summary column shown on desktop", (await textOf(page.locator('[data-testid="SH01"] .sc-v8-cart h3'))).startsWith("Your cart (0)"));
  else ok(width, "cart summary column hidden below 1280px", (await page.locator('[data-testid="SH01"] .sc-v8-cart').count()) === 0);
  ok(width, "no ids, codes, PINs or phones", !TRAPS.test(await textOf(root)));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/shop-${width}.png` });
  // Behaviour preserved: a category chip selects that category and opens its retitled results screen (SH02).
  await root.locator(".zk-chips button", { hasText: /^Crochet$/ }).click(); await page.waitForTimeout(300);
  ok(width, "category chip selects and retitles the hero", (await textOf(page.locator('[data-testid="SH02"] h1'))) === "“Crochet”");
  ok(width, "Shop stays the active dock pillar", (await page.locator(".howdi-dock-v2 .is-active").getAttribute("data-destination", { timeout: 3000 }).catch(() => null)) === "shop");
  ok(width, "no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
  await ctx.close();
}
await browser.close(); await server.close();
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(results.join("\n")); console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
