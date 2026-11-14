// HOWDI dock v2 + shell (Batch 1) — browser regression against the built customer app, retargeted to the approved Zen V2 shell (ZEN-Z1 routing).
//   npm run build && PLAYWRIGHT=/path/to/playwright/index.mjs DIST=<built app dir> node apps/customer/tests/howdi-shell.browser.mjs
// Zen V2 routing: the HOWDI logo opens the Zen Home screen G01 (the legacy HowdiHome page no longer mounts). Continue is the G01 CONTINUE block.
// Mocks only the existing APIs the shell reads: /api/profile/me, /api/orders/me, /api/works/customer/bookings,
// /api/works/customer/history, /api/learning/me/home, /api/connect/home (the G01 sections). Mocks include raw ids, codes and PINs that must never show.
// A missing element is a FAIL result recorded by its assertion, never a crash: the helpers below return false / "" and the assertion decides.
// PRODUCT DEFECT comments name approved Zen V2 features that the current screens lack; those assertions are kept and are expected to fail.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { preview } from "vite";
const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const SHOTS = process.env.SHELL_SHOTS || "";
const server = await preview({ root: fileURLToPath(new URL("..", import.meta.url)), ...(process.env.DIST ? { build: { outDir: path.resolve(process.env.DIST) } } : {}), preview: { host: "127.0.0.1", port: 0 } });
const BASE = server.resolvedUrls.local[0].replace(/\/$/, "");
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const results = []; const consoleErrors = []; const ok = (w, n, c, x = "") => results.push(`${c ? "PASS" : "FAIL"}  [${w}] ${n}${x ? `  — ${x}` : ""}`);
const USER = { full_name: "Lakshmi Devi", public_username: "lakshmi" };
const TRAPS = /4182|HOWDI-WORK-991|7319|9848012345|reference_id|\b812\b/;
const ready = (loc, ms = 8000) => loc.first().waitFor({ state: "visible", timeout: ms }).then(() => true, () => false);
const txt = (loc) => loc.first().innerText({ timeout: 2000 }).then((t) => t.trim(), () => "");
// Returns whether the click landed; a missing or blocked element is reported by the calling assertion, not thrown.
const clickIf = (loc, ms = 3000) => loc.first().click({ timeout: ms }).then(() => true, () => false);

async function open(width, { signedIn = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } }); const page = await ctx.newPage(); const errs = [];
  // Batch 0 (23 Oct): returning visitor. Since the approved Auth V2 journey (8477124) a first open shows Welcome 02–04 before Home;
  // that path is covered by howdi-auth.browser.mjs and auth-v2/onboarding-journey.browser.mjs.
  await page.addInitScript(() => { try { localStorage.setItem("howdiWelcomeSeen", "1"); localStorage.setItem("howdiIntroSeen", "1"); } catch { /* storage blocked */ } });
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
        // G01 CONTINUE reads the learner's current course from continueYourJourney (signed-in only; same synthetic course as the learning mock)
        if (key === "continueYourJourney") { sections[key] = signedIn ? { state: "ready", items: [{ title: "Crochet basics live class", progress_percent: 40 }] } : { state: "empty", items: [], next_cursor: null, has_more: false }; continue; }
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
// Founder decisions D1/D2 (2026-10-05): one top-left HOWDI header logo at every width; the left text rail is retired.
const logo = async (page) => { const l = page.locator("header .brand").first(); if (await l.isVisible().catch(() => false)) return l; throw new Error("no visible HOWDI logo"); };
const dockBtn = (page, key) => page.locator(`.howdi-dock-v2 [data-destination="${key}"]`);
const activeKey = (page) => page.locator(".howdi-dock-v2 .is-active").getAttribute("data-destination").catch(() => null);
// Zen Home (G01) is the approved home; its CONTINUE block is the Continue surface.
const zenHome = (page) => page.locator('[data-testid="G01"]');
const continueBlock = (page) => page.locator('[data-testid="G01"] .zh-cont');

for (const width of (process.env.WIDTHS || "390,768,1024,1280,1440").split(",").map(Number)) {
  const { ctx, page, errs } = await open(width);
  const labels = await page.locator(".howdi-dock-v2 .howdi-dock-v2-label").allTextContents();
  ok(width, "default dock Connect · Shop · Spark · Move · Work · Learn (no Home)", labels.join("|") === "Connect|Shop|Spark|Move|Work|Learn", labels.join("|"));
  const geo = await page.evaluate(() => {
    const r = (el) => el && getComputedStyle(el).display !== "none" ? el.getBoundingClientRect() : null;
    const dock = r(document.querySelector(".howdi-dock-v2")), spark = r(document.querySelector('.howdi-dock-v2 [data-destination="spark"]'));
    const side = r(document.querySelector(".howdi-master-sidebar")), edit = r(document.querySelector(".howdi-dock-v2-edit"));
    return { dock: dock && { l: dock.left, r: dock.right }, sparkMid: spark && (spark.left + spark.right) / 2, side: side && side.width > 0 ? { r: side.right } : null, edit: edit && { l: edit.left, r: edit.right }, vw: innerWidth };
  });
  ok(width, "dock fully on screen (no clipping)", geo.dock.l >= 0 && geo.dock.r <= geo.vw && (!geo.edit || (geo.edit.l >= 0 && geo.edit.r <= geo.vw)), JSON.stringify(geo));
  ok(width, "Spark sits at the dock’s centre", Math.abs(geo.sparkMid - (geo.dock.l + geo.dock.r) / 2) <= 3, JSON.stringify(geo));
  if (geo.side) ok(width, "dock (and its ⋯ button) clear of the sidebar", geo.dock.l >= geo.side.r && (!geo.edit || geo.edit.l >= geo.side.r), JSON.stringify(geo));
  ok(width, "Spark fixed in slot 3", (await page.locator(".howdi-dock-v2 .howdi-dock-v2-item").nth(2).getAttribute("data-destination")) === "spark");
  // Founder 2026-10-06: no left rail and no desktop top-nav — the floating dock is the pillar navigation at every width.
  const shell = await page.evaluate(() => {
    const side = document.querySelector(".howdi-master-sidebar"); const dock = document.querySelector(".howdi-dock-v2"); const hdr = document.querySelector("header.header");
    const hb = hdr.getBoundingClientRect(), db = dock.getBoundingClientRect();
    return { sideVisible: !!side && getComputedStyle(side).display !== "none" && side.getBoundingClientRect().width > 0, dockInHeader: hdr.contains(dock), dockTop: db.top, dockBottom: db.bottom, hdrBottom: hb.bottom, vh: innerHeight, overflow: hdr.scrollWidth > hdr.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth + 1 };
  });
  ok(width, "no permanent left navigation rail", !shell.sideVisible, JSON.stringify(shell));
  ok(width, "navigation is the floating bottom dock (desktop and mobile)", !shell.dockInHeader && shell.dockTop > shell.vh / 2 && shell.dockBottom <= shell.vh, JSON.stringify(shell));
  ok(width, "no visible seventh ⋯ control; dock has exactly six items", (await page.locator(".howdi-dock-v2-edit").isVisible().catch(() => false)) === false && (await page.locator(".howdi-dock-v2 .howdi-dock-v2-item").count()) === 6);
  // Simplified global header: HOWDI, Notification, Cart, HPay and Profile; search/location remain contextual, not duplicated in the header.
  const hdr = await page.evaluate(() => { const q = (s) => document.querySelector(`header.header ${s}`); const x = (el) => (el && getComputedStyle(el).display !== "none" ? el.getBoundingClientRect() : null);
    const els = { brand: x(q(".brand")), bell: x(q(".howdi-global-icon")), hpay: x(q(".howdi-global-hpay:not(.howdi-global-cart-context)")), profile: x(q(".howdi-global-account")) };
    return {
      spaces: document.querySelectorAll("header.header .howdi-space-trigger, header.header .howdi-space").length,
      order: Object.entries(els).map(([k, r]) => [k, r ? Math.round(r.left) : null]),
      removedControls: {
        location: document.querySelectorAll("header.header .location-button").length,
        search: document.querySelectorAll("header.header input, header.header .howdi-ai-header-search, header.header .howdi-mobile-search-toggle").length,
      },
    }; });
  ok(width, "My Spaces is not in the global header", hdr.spaces === 0, JSON.stringify(hdr));
  ok(width, "global search and location controls are absent from the header", hdr.removedControls.location === 0 && hdr.removedControls.search === 0, JSON.stringify(hdr.removedControls));
  ok(width, "HOWDI, HPay, Notifications and Profile remain visible", hdr.order.every(([, x]) => x !== null), JSON.stringify(hdr.order));
  ok(width, "header and page have no horizontal overflow", !shell.overflow, JSON.stringify(shell));
  // D2: HOWDI logo/name (top-left) = HOWDI Home; Home is not a dock item, so no pillar is active on Home.
  const brandBox = await (await logo(page)).boundingBox(); const hdrBox = await page.locator("header.header").boundingBox();
  ok(width, "HOWDI logo is the top-left brand", (await (await logo(page)).innerText()).includes("HOWDI") && brandBox.x - hdrBox.x <= Math.max(24, hdrBox.width * 0.05) && brandBox.y - hdrBox.y <= 24, JSON.stringify({ brandBox, hdrBox }));
  await (await logo(page)).click(); await page.waitForTimeout(400);
  ok(width, "a visible HOWDI logo exists and is a button", (await (await logo(page)).evaluate((n) => n.tagName)) === "BUTTON");
  // Zen V2 routing: the logo opens the approved Zen Home G01 (the legacy HowdiHome page is not mounted under Zen).
  ok(width, "HOWDI logo opens Zen Home (G01) and no dock pillar is active", (await zenHome(page).count()) === 1 && (await activeKey(page)) === null, `home=${await zenHome(page).count()} active=${await activeKey(page)}`);
  ok(width, "only one HOWDI wordmark on screen (no second Home brand)", (await page.locator(".hc-home-brand").count()) === 0 && (await page.locator(".howdi-master-sidebar-head:visible").count()) === 0);
  // Continue where you left off — the approved G01 CONTINUE block (Zen V2 Home).
  await ready(continueBlock(page));
  // PRODUCT DEFECT LEGACY-SHELL-01: approved Zen V2 Home (G01) CONTINUE shows only a Learn course (continueYourJourney). It has no
  // Works-booking or Shop-order rows, although the master map (Oct 2026) asks Continue to show active Works bookings and Shop orders.
  const rows = await page.locator('[data-testid="G01"] .zh-cont').evaluateAll((a) => a.map((b) => b.dataset.kind || "learn"));
  ok(width, "Continue shows Works (arrived) → Shop (shipped) → Learn (live) from existing APIs", rows.join(",") === "works,order,learn", rows.join(","));
  ok(width, "Continue is the first content block after the Home greeting", await page.evaluate(() => { const c = document.querySelector('[data-testid="G01"] .zh-colmain'); const first = c?.firstElementChild; return Boolean(first && first.classList.contains("zh-cont")) && Boolean(document.querySelector('[data-testid="G01"] .zh-greet')); }));
  ok(width, "Continue exposes no ids, codes, PINs or phones", (await continueBlock(page).count()) === 1 && !TRAPS.test(await txt(continueBlock(page))));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/home-${width}.png` });
  // Dock wiring through the App's own navigation
  for (const [key, area] of [["shop", "shop"], ["work", "work"], ["learn", "learn"]]) {
    await dockBtn(page, key).click(); await page.waitForTimeout(500);
    ok(width, `dock ${key} opens via App navigation and is active`, (await activeKey(page)) === area, String(await activeKey(page)));
  }
  // Rename never changes destination
  { const b = await dockBtn(page, "learn").boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.waitForTimeout(2200); await page.mouse.up(); await page.waitForTimeout(300); }
  await page.getByLabel("Rename Work").fill("Jobs"); await page.locator(".howdi-dock-v2-done").click();
  await dockBtn(page, "connect").click(); await page.waitForTimeout(300);
  await dockBtn(page, "work").click(); await page.waitForTimeout(500);
  ok(width, "renamed ‘Jobs’ still opens Works", (await dockBtn(page, "work").textContent()).includes("Jobs") && (await activeKey(page)) === "work");
  // Move: no module on this build → honest notice, no navigation
  await dockBtn(page, "move").click();
  ok(width, "Move shows ‘isn’t available yet’ honestly", (await page.locator(".howdi-dock-v2-notice").textContent()).includes("isn’t available on HOWDI yet"));
  // Spark: panel, Ask HOWDI focuses existing search
  await dockBtn(page, "spark").click(); await page.locator(".howdi-spark-v2").waitFor();
  await page.getByRole("button", { name: "Find a service" }).click(); await page.waitForTimeout(400);
  ok(width, "Spark ‘Find a service’ routes to Works", (await activeKey(page)) === "work");
  // Long-press 2s opens customize; release does not navigate
  await dockBtn(page, "connect").click(); await page.waitForTimeout(300);
  const box = await dockBtn(page, "shop").boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); await page.waitForTimeout(2200); await page.mouse.up(); await page.waitForTimeout(300);
  ok(width, "2s hold opens customize and release does not navigate", (await page.locator(".howdi-dock-v2-editor").count()) === 1 && (await activeKey(page)) === "connect");
  await page.locator(".howdi-dock-v2-done").click();
  // Continue item opens the owning screen (Zen V2 G01 Continue)
  await (await logo(page)).click(); await ready(zenHome(page));
  // PRODUCT DEFECT LEGACY-SHELL-01: no Works row on the approved G01 CONTINUE, so there is nothing to open for a Works booking.
  const worksClicked = await clickIf(page.locator('[data-testid="G01"] [data-kind="works"]'));
  await page.waitForTimeout(500);
  ok(width, "Continue › Works booking opens Works", (await activeKey(page)) === "work", `row clicked=${worksClicked}`);
  await (await logo(page)).click(); await ready(zenHome(page));
  // PRODUCT DEFECT LEGACY-SHELL-01: no Shop-order row on the approved G01 CONTINUE, so an order cannot open My Orders from Continue.
  const orderClicked = await clickIf(page.locator('[data-testid="G01"] [data-kind="order"]'));
  await page.waitForTimeout(700);
  ok(width, "Continue › Shop order opens My Orders", await page.evaluate(() => Boolean(document.querySelector(".ppv8-orders [role=tab][aria-selected=true]")?.innerText === "My Orders")), `row clicked=${orderClicked}`);
  // Global items preserved
  ok(width, "HPay and Notifications remain available without a header search", (await page.getByRole("button", { name: "Open HPay" }).count()) === 1 && (await page.getByRole("button", { name: "Notifications" }).count()) >= 1 && (await page.locator("header input").count()) === 0);
  // HPay via header → dock has no HPay pinned → nothing wrongly active
  await page.getByRole("button", { name: "Open HPay" }).click(); await page.waitForTimeout(400);
  ok(width, "HPay open: no dock pillar falsely active", (await activeKey(page)) === null);
  // My Spaces: removed from the locked global header (Founder 2026-10-06)
  await (await logo(page)).click(); await page.waitForTimeout(300);
  ok(width, "My Spaces entry is not rendered for a signed-in member", (await page.locator(".howdi-space-trigger").count()) === 0);
  // Exactly one navigation at every width (legacy bottom bar and legacy rail both hidden)
  const legacyMobileNav = await page.locator(".howdi-mobile-nav").evaluate((n) => getComputedStyle(n).display).catch(() => "absent");
  ok(width, "only one navigation (legacy bottom bar hidden while dock is on)", legacyMobileNav === "none" || legacyMobileNav === "absent", legacyMobileNav);
  ok(width, "no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
  await ctx.close();
}
{ // signed out: no Continue, no Spaces, dock still works
  const { ctx, page } = await open(390, { signedIn: false });
  await (await logo(page)).click(); await ready(zenHome(page));
  ok(390, "signed out: no Continue card and no Spaces entry", (await continueBlock(page).count()) === 0 && (await page.locator(".howdi-space-trigger").count()) === 0);
  await ctx.close();
}
await browser.close(); await server.close();
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(results.join("\n")); console.log(`\n${results.length - failed}/${results.length} passed`);
console.log(consoleErrors.length ? `\nconsole errors:\n${consoleErrors.join("\n")}` : "\nconsole errors: none");
process.exit(failed ? 1 : 0);
