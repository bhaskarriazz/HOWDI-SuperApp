// My HOWDI account workspace (Step 5 · V8__28) — browser regression against the built customer app.
//   npm run build && PLAYWRIGHT=/path/to/playwright/index.mjs node apps/customer/tests/howdi-myhowdi.browser.mjs
// Mocks only the existing APIs the shell reads: /api/profile/me, /api/orders/me, /api/works/customer/bookings,
// /api/works/customer/history, /api/learning/me/home. Mocks include raw ids, codes and PINs that must never show.
import { fileURLToPath } from "node:url";
import { preview } from "vite";
const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const SHOTS = process.env.MYHOWDI_SHOTS || process.env.SHELL_SHOTS || "";
const server = await preview({ root: fileURLToPath(new URL("..", import.meta.url)), preview: { host: "127.0.0.1", port: 0 } });
const BASE = server.resolvedUrls.local[0].replace(/\/$/, "");
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const results = []; const consoleErrors = []; const ok = (w, n, c, x = "") => results.push(`${c ? "PASS" : "FAIL"}  [${w}] ${n}${x ? `  — ${x}` : ""}`);
const USER = { full_name: "Lakshmi Devi", public_username: "lakshmi" };
const TRAPS = /4182|HOWDI-WORK-991|7319|9848012345|reference_id|\b812\b/;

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
const TABS = ["Dashboard", "My roles", "Address", "Payments", "Cart", "Wishlist", "My orders", "Wallet", "Rewards history", "Cashback history", "Subscription", "Settings", "Privacy & security", "Help & support"];
const openMyHowdi = async (page) => {
  await page.locator("header .howdi-global-account").click();
  await page.locator(".mh-hub button", { hasText: "Dashboard" }).first().click();
  await page.locator("[data-howdi-myhowdi]").waitFor({ timeout: 8000 });
};

for (const width of (process.env.WIDTHS || "390,768,1280,1440").split(",").map(Number)) {
  const { ctx, page, errs } = await open(width);
  await openMyHowdi(page);
  const dash = page.locator("[data-howdi-myhowdi]");
  ok(width, "My HOWDI dashboard renders with title", (await dash.locator("h1").innerText()).trim() === "My HOWDI");
  ok(width, "public identity is the @username only", (await dash.locator(".howdi-mh-handle").innerText()).trim() === "@lakshmi");
  ok(width, "no ids, codes, PINs or phones on the dashboard", !TRAPS.test(await dash.innerText()));
  ok(width, "quick access: Wallet · Subscription · Support", (await dash.locator(".howdi-mh-quick-row b").allTextContents()).join("|") === "Wallet|Subscription|Support");
  ok(width, "recent order comes from /api/orders/me", (await dash.locator(".howdi-mh-order").innerText()).includes("Crochet tote") && (await dash.locator(".howdi-mh-order").innerText()).includes("Shipped"));
  ok(width, "upcoming booking comes from Works/Learn data", (await dash.locator(".howdi-mh-booking").innerText()).includes("Plumbing"));
  const comp = await dash.locator(".howdi-mh-completion li").count();
  ok(width, "account completion lists the five slide-6 steps (two-step marked not available, never ticked)", comp === 5 && (await dash.locator(".howdi-mh-completion li.is-unavailable", { hasText: "two-step" }).count()) === 1 && (await dash.locator(".howdi-mh-completion li.is-done", { hasText: "two-step" }).count()) === 0, String(comp));
  const geo = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, vw: innerWidth, nav: (() => { const n = document.querySelector("[data-howdi-myhowdi-nav]"); return n && getComputedStyle(n).display !== "none" ? n.getBoundingClientRect().width : 0; })(),
    clipped: [...document.querySelectorAll("[data-howdi-myhowdi] .howdi-mh-card")].some((c) => c.scrollWidth > c.clientWidth + 1) }));
  ok(width, "no horizontal overflow and no clipped cards", geo.sw <= geo.vw + 1 && !geo.clipped, JSON.stringify(geo));
  if (width >= 1100) ok(width, "in-page account sections column present (not the global rail)", geo.nav > 0 && (await page.locator("[data-howdi-myhowdi-nav] button").allTextContents()).join("|") === TABS.join("|"));
  else ok(width, "sections column hidden on smaller widths", geo.nav === 0);
  ok(width, "profile route keeps dock state: My HOWDI shows no false pillar", (await page.locator(".howdi-dock-v2 .is-active").count()) === 0 || (await page.locator(".howdi-dock-v2 .is-active").getAttribute("data-destination")) === "profile");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/myhowdi-${width}.png` });
  // Actions open the existing My HOWDI screens
  await dash.locator(".howdi-mh-quick-row button", { hasText: "Wallet" }).click(); await page.waitForTimeout(300);
  ok(width, "Wallet quick access opens the approved Wallet & benefits (Batch H)", (await page.locator("[data-howdi-wallet-v8]").count()) === 1);
  await page.locator("header .howdi-global-account").click(); await page.locator(".mh-hub button", { hasText: "Dashboard" }).first().click(); await page.waitForTimeout(300);
  if (width >= 1100) {
    await page.locator("[data-howdi-myhowdi-nav] button", { hasText: "Dashboard" }).click(); await page.waitForTimeout(300);
    ok(width, "sections column returns to Dashboard", (await page.locator("[data-howdi-myhowdi]").count()) === 1);
    await page.locator("[data-howdi-myhowdi-nav] button", { hasText: "My roles" }).click(); await page.waitForTimeout(300);
    ok(width, "Role Center preserved (My roles tab)", (await page.locator(".howdi-role-center").count()) === 1);
    await page.locator("[data-howdi-myhowdi-nav] button", { hasText: "Dashboard" }).click(); await page.waitForTimeout(300);
  } else {
    await openMyHowdi(page);
  }
  await page.locator("[data-howdi-myhowdi] .howdi-mh-completion button", { hasText: "Add a shipping address" }).click(); await page.waitForTimeout(300);
  ok(width, "completion step opens the existing Address Book", (await page.locator(".howdi-premium-profile-content.howdi-tab-addresses").count()) === 1);
  ok(width, "no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
  await ctx.close();
}
await browser.close(); await server.close();
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(results.join("\n")); console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
