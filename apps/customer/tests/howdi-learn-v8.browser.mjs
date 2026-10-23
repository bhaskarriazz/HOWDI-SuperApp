// Learn learner workspace (tracker V8-LEARN, slide 9 = V8__26) — browser regression against the built customer app.
//   npm run build && PLAYWRIGHT=/path/to/playwright/index.mjs node apps/customer/tests/howdi-learn-v8.browser.mjs
// Mocks only the existing APIs the shell reads: /api/profile/me, /api/orders/me, /api/works/customer/bookings,
// /api/works/customer/history, /api/learning/me/home. Mocks include raw ids, codes and PINs that must never show.
import { fileURLToPath } from "node:url";
import { preview } from "vite";
const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const SHOTS = process.env.LEARN_SHOTS || process.env.SHELL_SHOTS || "";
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
    if (p === "/api/learning/me/home") return json({ status: "success", next_step: { action: "LIVE", title: "Crochet basics live class", description: "Next class · today 6 pm", reference_id: 812 },
      summary: { enrolled_courses: 2, in_progress_courses: 1, completed_courses: 1, active_batches: 1, upcoming_classes: 1 },
      next_direct_class: { course_title: "Amigurumi Bunny", teacher_name: "@anaya.crochet", scheduled_start: "2026-10-24T12:30:00Z", session_status: "SCHEDULED", session_type: "CLASS", id: 812 },
      courses: [{ course_id: 77, title: "Amigurumi Bunny", teacher_name: "@anaya.crochet", lesson_count: 12, progress: 68 }, { course_id: 78, title: "Granny Squares", teacher_name: "@threadedhome", lesson_count: 8, progress: 100 }] });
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
  await page.locator('.howdi-dock-v2 [data-destination="learn"]').click(); await page.waitForTimeout(500);
  // Batch L: dock Learn opens Discover = the V8 Learn catalogue (repaired); its "My learning" opens this slide-9 learner home.
  await page.locator(".v8l .v8s-top button", { hasText: "My learning" }).waitFor({ timeout: 10000 });
  await page.locator(".v8l .v8s-top button", { hasText: "My learning" }).click(); await page.waitForTimeout(500);
  const lh = page.locator("[data-howdi-learner-home]");
  await lh.waitFor({ timeout: 10000 });
  ok(width, "learner workspace title uses first name", (await lh.locator("h1").innerText()).trim() === "Lakshmi — My learning");
  const kpis = await lh.locator(".howdi-lh-kpi small").allTextContents();
  ok(width, "KPI row: Active course · Next live class · Course progress · Completed", kpis.join("|") === "Active course|Next live class|Course progress|Completed", kpis.join("|"));
  ok(width, "active course + 68% progress from /api/learning/me/home", (await lh.locator(".howdi-lh-journey h3").innerText()).trim() === "Amigurumi Bunny" && (await lh.locator(".howdi-lh-kpi").nth(2).innerText()).includes("68% complete"));
  ok(width, "Join class shown only because a class is scheduled", (await lh.locator(".howdi-lh-journey button", { hasText: "Join class" }).count()) === 1);
  ok(width, "no ids, codes, PINs or phones", !TRAPS.test(await lh.innerText()));
  const geo = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, vw: innerWidth, clipped: [...document.querySelectorAll("[data-howdi-learner-home] .howdi-lh-card, [data-howdi-learner-home] .howdi-lh-kpi")].some((c) => c.scrollWidth > c.clientWidth + 1) }));
  ok(width, "no horizontal overflow or clipped cards", geo.sw <= geo.vw + 1 && !geo.clipped, JSON.stringify(geo));
  ok(width, "Learn stays the active dock pillar", (await page.locator(".howdi-dock-v2 .is-active").getAttribute("data-destination")) === "learn");
  if (SHOTS) { await lh.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${SHOTS}/learn-${width}.png` }); }
  await lh.locator(".howdi-lh-journey button", { hasText: "Continue learning" }).click(); await page.waitForTimeout(400);
  ok(width, "Continue learning opens the existing My Learning view", (await page.locator(".hle-my-learning-v2").count()) === 1);
  ok(width, "no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
  await ctx.close();
}
await browser.close(); await server.close();
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(results.join("\n")); console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
