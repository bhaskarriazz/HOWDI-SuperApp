// My HOWDI account hub — retargeted to the approved Zen V2 My HOWDI screen (G06) and its approved destinations
// (G07 My roles, H01 HPay wallet, ADR1 addresses). Legacy Step 5 V8__28 selectors (.howdi-mh-*, .mh-hub) are replaced by Zen V2 markers.
// A legacy function the approved Zen V2 screens lack is a PRODUCT DEFECT: its assertion stays, aimed at G06, and fails.
//   npm run build && PLAYWRIGHT=/path/to/playwright/index.mjs node apps/customer/tests/howdi-myhowdi.browser.mjs
//   env: DIST=<built app dir> (default apps/customer/dist)  WIDTHS=390,768,1280,1440  MYHOWDI_SHOTS=<dir>
// Mocks only the existing APIs the shell reads: /api/profile/me, /api/orders/me, /api/works/customer/bookings,
// /api/works/customer/history, /api/learning/me/home. Mocks include raw ids, codes and PINs that must never show.
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { preview } from "vite";
const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const SHOTS = process.env.MYHOWDI_SHOTS || process.env.SHELL_SHOTS || "";
const server = process.env.TEST_URL ? null : await preview({ configFile: false, root: fileURLToPath(new URL("..", import.meta.url)), ...(process.env.DIST ? { build: { outDir: path.resolve(process.env.DIST) } } : {}), preview: { host: "127.0.0.1", port: 0 } });
const BASE = process.env.TEST_URL ? process.env.TEST_URL.replace(/\/$/, "") : server.resolvedUrls.local[0].replace(/\/$/, "");
const execPath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || ["C:/Users/Temp/AppData/Local/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-win64/chrome-headless-shell.exe", "C:/Users/Temp/AppData/Local/ms-playwright/chromium-1255/chrome-win64/chrome.exe"].find(p => fs.existsSync(p));
const browser = await chromium.launch({ args: ["--no-sandbox"], ...(execPath ? { executablePath: execPath } : {}) });
const results = []; const consoleErrors = []; const ok = (w, n, c, x = "") => results.push(`${c ? "PASS" : "FAIL"}  [${w}] ${n}${x ? `  — ${x}` : ""}`);
const textOf = async (loc, mode = "innerText") => ((await loc.count()) ? (await loc.first()[mode]()).trim() : "");
const USER = { full_name: "Lakshmi Devi", public_username: "lakshmi" };
const TRAPS = /4182|HOWDI-WORK-991|7319|9848012345|reference_id|\b812\b/;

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
  await page.goto(`${BASE}/`); await page.locator(".howdi-dock-v2, .fhv-dock").first().waitFor({ timeout: 20000 });
  return { ctx, page, errs };
}
const TABS = ["Dashboard", "My roles", "Address", "Payments", "Cart", "Wishlist", "My orders", "Wallet", "Rewards history", "Cashback history", "Subscription", "Settings", "Privacy & security", "Help & support"];
// Zen: the header My HOWDI button opens the approved My HOWDI screen (G06) directly.
const openMyHowdi = async (page) => {
  await page.locator("header .howdi-global-account, header .fhv-account").first().click();
  await page.locator('[data-testid="G06"] h1, [data-testid="G05"] h1').first().waitFor({ timeout: 8000 });
  await page.waitForTimeout(300);
};

for (const width of (process.env.WIDTHS || "390,768,1280,1440").split(",").map(Number)) {
  const { ctx, page, errs } = await open(width);
  await openMyHowdi(page);
  const dash = page.locator('[data-testid="G06"]');
  ok(width, "My HOWDI dashboard renders with title", (await textOf(dash.locator("h1"))) === "My HOWDI");
  // PRODUCT DEFECT LEGACY-MYHOWDI-01: approved G06 identity shows the first name ("Lakshmi") and "Personal space"; the @username is not shown.
  ok(width, "public identity is the @username only", (await textOf(dash.locator(".zh-mh .n"))) === "@lakshmi");
  ok(width, "no ids, codes, PINs or phones on the dashboard", !TRAPS.test(await textOf(dash)));
  // PRODUCT DEFECT LEGACY-MYHOWDI-02: approved G06 has no Wallet · Subscription · Support quick-access row.
  ok(width, "quick access: Wallet · Subscription · Support", (await dash.locator(".howdi-mh-quick-row b").allTextContents()).join("|") === "Wallet|Subscription|Support");
  // PRODUCT DEFECT LEGACY-MYHOWDI-03: approved G06 has no recent-order summary (orders are in Activity & receipts G22 and Shop orders SH06).
  const order = await textOf(dash.locator(".howdi-mh-order"));
  ok(width, "recent order comes from /api/orders/me", order.includes("Crochet tote") && order.includes("Shipped"));
  // PRODUCT DEFECT LEGACY-MYHOWDI-04: approved G06 has no upcoming-booking summary.
  ok(width, "upcoming booking comes from Works/Learn data", (await textOf(dash.locator(".howdi-mh-booking"))).includes("Plumbing"));
  // PRODUCT DEFECT LEGACY-MYHOWDI-05: approved G06 has no account-completion checklist (five steps, two-step marked not available).
  const comp = await dash.locator(".howdi-mh-completion li").count();
  ok(width, "account completion lists the five slide-6 steps (two-step marked not available, never ticked)", comp === 5 && (await dash.locator(".howdi-mh-completion li.is-unavailable", { hasText: "two-step" }).count()) === 1 && (await dash.locator(".howdi-mh-completion li.is-done", { hasText: "two-step" }).count()) === 0, String(comp));
  const geo = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, vw: innerWidth, nav: (() => { const n = document.querySelector("[data-howdi-myhowdi-nav]"); return n && getComputedStyle(n).display !== "none" ? n.getBoundingClientRect().width : 0; })(),
    clipped: [...document.querySelectorAll('[data-testid="G06"] .zk-card')].some((c) => c.scrollWidth > c.clientWidth + 1) }));
  ok(width, "no horizontal overflow and no clipped cards", geo.sw <= geo.vw + 1 && !geo.clipped, JSON.stringify(geo));
  // PRODUCT DEFECT LEGACY-MYHOWDI-06: approved G06 has no in-page account-sections column (14 tabs) at 1100px and wider; each account page is a G06 row or a Zen screen of its own.
  if (width >= 1100) ok(width, "in-page account sections column present (not the global rail)", geo.nav > 0 && (await page.locator("[data-howdi-myhowdi-nav] button").allTextContents()).join("|") === TABS.join("|"));
  else ok(width, "sections column hidden on smaller widths", geo.nav === 0);
  ok(width, "profile route keeps dock state: My HOWDI shows no false pillar", (await page.locator(".howdi-dock-v2 .is-active, .fhv-dock button.active").count()) === 0 || (await page.locator(".howdi-dock-v2 .is-active, .fhv-dock button.active").getAttribute("data-destination")) === "profile");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/myhowdi-${width}.png` });
  // PRODUCT DEFECT LEGACY-MYHOWDI-02 (Wallet): approved G06 has no Wallet row. The approved HPay wallet H01 is reached from the header HPay button, not from My HOWDI.
  const walletRow = dash.locator("button", { hasText: "Wallet" });
  if ((await walletRow.count()) > 0) await walletRow.first().click();
  await page.waitForTimeout(300);
  ok(width, "Wallet quick access opens the approved HPay wallet (H01)", (await page.locator('[data-testid="H01"]').count()) === 1);
  await openMyHowdi(page);
  if (width >= 1100) {
    // Zen: the account sections are G06 rows. "My roles" is the Roles shortcut to G07, and Back returns to the Dashboard (G06).
    await dash.locator(".zh-minibtn", { hasText: "Roles" }).click(); await page.waitForTimeout(300);
    ok(width, "Role Center preserved (My roles tab)", (await page.locator('[data-testid="G07"]').count()) === 1);
    await page.locator('[data-testid="G07"] .zk-ib[aria-label="Back"]').click(); await page.waitForTimeout(300);
    ok(width, "sections column returns to Dashboard (Back from My roles)", (await page.locator('[data-testid="G06"]').count()) === 1);
  }
  // PRODUCT DEFECT LEGACY-MYHOWDI-07: approved G06 has no "Add a shipping address" completion step; the Address Book (ADR1) has no approved Zen V2 frame (proposal pending visual approval).
  const addrStep = dash.locator(".howdi-mh-completion button", { hasText: "Add a shipping address" });
  if ((await addrStep.count()) > 0) await addrStep.first().click();
  await page.waitForTimeout(300);
  ok(width, "completion step opens the existing Address Book", (await page.locator('[data-testid="ADR1"]').count()) === 1);
  ok(width, "no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
  await ctx.close();
}
await browser.close(); if (server) await server.close();
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(results.join("\n")); console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
