// Connect Stories & Vibe (tracker V8-CONNECT, gallery slide 5) — browser regression against the built customer app, retargeted to the approved Zen V2 Connect screens.
//   npm run build && PLAYWRIGHT=/path/to/playwright/index.mjs DIST=<built app dir> node apps/customer/tests/howdi-stories-vibe.browser.mjs
// Approved Zen V2 screens (docs/atlas/ATLAS-586-STATUS.csv): Connect Home C01 (the Stories rail "nav.ch-stories") · Story viewer C03
// (ProfileV2 Journey, ".jy") · Story composer C04 (StoryCreateV2, ".sc2") · Vibe vertical feed C05 (VibeFeedV2, ".vf2"; More options
// sheet ".hv14e-more") · Report C18 (ReportSheetV2, ".rp2"). The legacy HowdiStoriesV8 page and the legacy Vibe top bar are not the targets.
// Mocks only the existing APIs the shell reads: /api/profile/me, /api/orders/me, /api/works/customer/bookings,
// /api/works/customer/history, /api/learning/me/home. Mocks include raw ids, codes and PINs that must never show.
// A missing element is a FAIL result recorded by its assertion, never a crash: the helpers below return false / "" and the assertion decides.
// PRODUCT DEFECT comments name approved Zen V2 features that the current screens lack; those assertions are kept and are expected to fail.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { preview } from "vite";
const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const SHOTS = process.env.SV_SHOTS || process.env.SHELL_SHOTS || "";
const server = await preview({ root: fileURLToPath(new URL("..", import.meta.url)), ...(process.env.DIST ? { build: { outDir: path.resolve(process.env.DIST) } } : {}), preview: { host: "127.0.0.1", port: 0 } });
const BASE = server.resolvedUrls.local[0].replace(/\/$/, "");
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const results = []; const consoleErrors = []; const ok = (w, n, c, x = "") => results.push(`${c ? "PASS" : "FAIL"}  [${w}] ${n}${x ? `  — ${x}` : ""}`);
const USER = { full_name: "Lakshmi Devi", public_username: "lakshmi" };
const TRAPS = /4182|HOWDI-WORK-991|7319|9848012345|reference_id|\b812\b/;
const ready = (loc, ms = 8000) => loc.first().waitFor({ state: "visible", timeout: ms }).then(() => true, () => false);
const txt = (loc) => loc.first().innerText({ timeout: 2000 }).then((t) => t.trim(), () => "");
const attr = (loc, name) => loc.first().getAttribute(name, { timeout: 2000 }).then((v) => v ?? "", () => "");
const clickIf = (loc, ms = 3000) => loc.first().click({ timeout: ms }).then(() => true, () => false);

const svg = (c, w = 400, h = 700) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${c}"/></svg>`)}`;
const HOURS = (n) => new Date(Date.now() - n * 3600e3).toISOString();
// Synthetic Stories. Aanya's Story is the older one, so the approved rail (oldest Story first inside the other people's rings) lists Aanya before Priya.
const STORIES = [
  { id: 501, content: "Morning yarn haul", media_data: svg("#7aa7e0"), media_type: "image/png", audience: "Everyone", created_at: HOURS(2), full_name: "Lakshmi Devi", public_username: "lakshmi", profile_image: "", mine: true, view_count: 12, reaction_count: 3, reply_count: 1, share_count: 0, viewer_reaction: null },
  { id: 502, content: "Sunday crochet vibes", media_data: svg("#e8b4c8"), media_type: "image/png", audience: "Everyone", created_at: HOURS(3), full_name: "Aanya Mehta", public_username: "aanyamakes", profile_image: "", mine: false, view_count: 1240, reaction_count: 328, reply_count: 86, share_count: 9, viewer_reaction: null },
  { id: 503, content: "New pattern drop", media_data: svg("#f2c14e"), media_type: "image/png", audience: "Friends", created_at: HOURS(1), full_name: "Priya Shah", public_username: "priyashah", profile_image: "", mine: false, view_count: 40, reaction_count: 5, reply_count: 0, share_count: 0, viewer_reaction: null },
];
const VIBES = [
  { id: "v1", code: "VB-1", caption: "Crochet Sunflower Tutorial", media: [{ type: "image", url: svg("#f6c445") }], creator: { name: "Aanya Mehta", username: "aanyamakes", verified: true, avatar: "" },
    viewerState: { liked: false, saved: false, followingCreator: false }, stats: { likes: 2400, comments: 320, saves: 412, shares: 128 }, categories: [{ id: 1, slug: "crochet", name: "Crochet" }], tags: ["diy", "tutorial"],
    bridges: { productId: "p1", courseId: "c1", communityId: "g1" } },
  { id: "v2", code: "VB-2", caption: "Relaxing paint with me", media: [{ type: "image", url: svg("#9fc5e8") }], creator: { name: "Rhea K", username: "rheak", verified: false, avatar: "" },
    viewerState: { liked: false, saved: false, followingCreator: true }, stats: { likes: 1100, comments: 40, saves: 20, shares: 5 }, categories: [], tags: [], bridges: {} },
];
// Approved C05 presents the creator by first name (VibeFeedV2 first(): strip a trailing parenthetical, keep the first token).
// Used on the same creator object the mock feed serves (VIBES[0].creator), so the expected name is derived, not typed.
const approvedFirst = (s) => String(s || "").replace(/\s*\(.*\)\s*$/, "").split(/\s+/)[0] || "";
const CALLS = [];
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
    CALLS.push({ m: route.request().method(), p, body: route.request().postData() || "" });
    const json = (b, s = 200) => route.fulfill({ status: s, contentType: "application/json", body: JSON.stringify(b) });
    if (p === "/api/profile/me") return signedIn ? json({ status: "success", user: USER, profile: USER }) : json({ status: "error" }, 401);
    if (p === "/api/orders/me") return json({ status: "success", orders: [{ id: 4182, order_number: "HOW-77", status: "shipped", title: "Crochet tote", delivery_phone: "9848012345", items: [] }] });
    if (p === "/api/works/customer/bookings") return json({ bookings: [{ workCode: "HOWDI-WORK-991", stage: "arrived", title: "Plumbing", jobPin: "7319" }] });
    if (p === "/api/works/customer/history") return json({ history: [] });
    if (p === "/api/learning/me/home") return json({ status: "success", next_step: { action: "LIVE", title: "Crochet basics live class", description: "Next class · today 6 pm", reference_id: 812 }, summary: {}, courses: [] });
    if (p === "/api/connect/stories") return json({ status: "success", stories: STORIES });
    if (/^\/api\/v1\/vibes\/feed\//.test(p)) return json({ status: "success", items: VIBES });
    if (p === "/api/v1/vibes/categories") return json({ status: "success", categories: [{ id: 1, slug: "crochet", name: "Crochet" }, { id: 2, slug: "art", name: "Art" }] });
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
// Approved Zen V2 navigation: the dock's Connect and Vibe destinations; the Stories rail lives on Connect Home (C01).
const goConnect = async (page) => { await page.evaluate(() => window.dispatchEvent(new CustomEvent("howdi:navigate", { detail: { destination: "connect" } }))); return ready(page.locator("nav.ch-stories"), 10000); };
const goVibe = async (page) => { await page.evaluate(() => window.dispatchEvent(new CustomEvent("howdi:navigate", { detail: { destination: "vibe" } }))); return ready(page.locator(".vf2"), 10000); };
const rail = (page) => page.locator("nav.ch-stories");
// A rail tile by its visible label ("Your story" = create, "You" = own Stories, or another person's first name).
const tile = (page, label) => rail(page).locator(".ch-story").filter({ has: page.locator(".l", { hasText: new RegExp(`^${label}$`) }) }).first();
const railNames = (page) => rail(page).locator(".ch-story").evaluateAll((els) => els.filter((e) => e.getAttribute("aria-label") !== "Join the Vibe").map((e) => (e.querySelector(".l")?.textContent || "").trim()));
const jy = (page) => page.locator(".jy");                                   // C03 story viewer (approved)
const composer = (page) => page.locator(".sc2");                            // C04 story composer (approved)
const vf = (page) => page.locator(".vf2");                                  // C05 Vibe feed (approved)
const openRing = async (page, label) => { await clickIf(tile(page, label)); return ready(jy(page), 6000); };
const openComposer = async (page) => { await clickIf(tile(page, "Your story")); return ready(composer(page), 6000); };
const closeComposer = (page) => clickIf(composer(page).locator('.sc2-head button[aria-label="Close"]'));
const closeJourney = (page) => clickIf(jy(page).locator(".jy-x"));
const called = (m, re, bodyRe) => CALLS.some((c) => c.m === m && re.test(c.p) && (!bodyRe || bodyRe.test(c.body)));
const geoOf = (page, sel) => page.evaluate((s) => { const bad = [...document.querySelectorAll(s)].filter((c) => c.scrollWidth > c.clientWidth + 1).map((c) => c.className.toString().slice(0, 30)); return { sw: document.documentElement.scrollWidth, vw: innerWidth, clipped: bad.length > 0, bad: bad.slice(0, 3) }; }, sel);

const dockClear = (page, sel) => page.evaluate(async (s) => { const sc = [document.documentElement, ...[...document.querySelectorAll("*")].filter((e) => { const cs = getComputedStyle(e); return /(auto|scroll)/.test(cs.overflowY) && e.scrollHeight > e.clientHeight + 1; })]; sc.forEach((e) => { e.scrollTo({ top: e.scrollHeight, behavior: "instant" }); }); window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); await new Promise((r) => setTimeout(r, 150)); const d = document.querySelector(".howdi-dock-v2").getBoundingClientRect(); const hit = [...document.querySelectorAll(s)].filter((e) => { const b = e.getBoundingClientRect(); return b.width && b.height && getComputedStyle(e).visibility !== "hidden" && b.bottom > d.top + 1 && b.top < d.bottom - 1 && b.right > d.left && b.left < d.right; }).map((e) => ((e.className || e.tagName).toString().slice(0, 20) + ":" + (e.textContent || "").trim().slice(0, 16) + "@" + Math.round(e.getBoundingClientRect().top) + "/dock" + Math.round(d.top))); if (hit.length) hit.push("scrollers=" + sc.map((e) => `${(e.className || e.tagName).toString().slice(0, 14)}:${Math.round(e.scrollTop)}/${e.scrollHeight - e.clientHeight}`).join("|")); return hit; }, sel);
const sheetClear = (page, sel) => page.evaluate((s) => { const d = document.querySelector(".howdi-dock-v2").getBoundingClientRect(); return [...document.querySelectorAll(s)].filter((e) => { const b = e.getBoundingClientRect(); if (!b.width || !b.height) return false; e.scrollIntoView({ block: "nearest" }); const r = e.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, Math.min(r.top + r.height / 2, innerHeight - 1)); const underDock = r.bottom > d.top + 1 && r.top < d.bottom - 1 && r.right > d.left && r.left < d.right; return underDock && !(hit === e || e.contains(hit)); }).map((e) => (e.textContent || "").trim().slice(0, 16)); }, sel);

for (const width of (process.env.WIDTHS || "390,768,1280,1440").split(",").map(Number)) {
  CALLS.length = 0;
  const { ctx, page, errs } = await open(width);
  // ---------- Stories (approved Zen V2: Connect Home C01 story rail → C03 viewer, C04 composer) ----------
  await goConnect(page);
  // PRODUCT DEFECT LEGACY-STORIES-01: the Connect strip's "Stories" tab still mounts the pre-Zen Stories page (HowdiStoriesV8); the approved Stories surface is the C01 story rail.
  await clickIf(page.locator("header .howdi-mobile-subnav button", { hasText: "Stories" }));
  ok(width, "Stories reachable from the Connect section strip under the header", (await ready(rail(page), 4000)) && (await txt(page.locator("header .howdi-mobile-subnav button.active"))) === "Stories");
  await goConnect(page);
  // PRODUCT DEFECT LEGACY-STORIES-02: the approved C01 story rail has no visible "Stories" title and no "disappear after 24 hours" note (those exist only on the legacy Stories page).
  ok(width, "Stories title + 24-hour subtitle (slide 5)", (await txt(rail(page).locator("h2"))) === "Stories" && /disappear after 24 hours/.test(await txt(page.locator(".ch"))));
  ok(width, "rail: Create Story, then Your story first, then others", (await railNames(page)).join("|") === "Your story|You|Aanya|Priya", (await railNames(page)).join("|"));
  ok(width, "no Mute or Report actions drawn (no safe backend yet)", !/\bMute\b|\bReport\b/.test(await txt(rail(page))));
  ok(width, "no ids, codes, PINs or phones", !TRAPS.test(await txt(rail(page))) && !/\b50[123]\b/.test(await txt(rail(page))));
  const g = await geoOf(page, "nav.ch-stories .ch-story");
  ok(width, "no horizontal overflow or clipped panels", g.sw <= g.vw + 1 && !g.clipped, JSON.stringify(g));
  // PRODUCT DEFECT LEGACY-STORIES-03: the approved C04 "Share with" offers only Close friends and Everyone; "Friends" and "Only me" are not on the approved composer.
  await openComposer(page);
  const audience = await composer(page).locator(".sc2-aud button").allTextContents();
  ok(width, "audience control: Everyone · Friends · Close friends · Only me", audience.map((t) => t.trim()).join("|") === "Everyone|Friends|Close friends|Only me", audience.map((t) => t.trim()).join("|"));
  // PRODUCT DEFECT LEGACY-STORIES-04: the approved C04 keeps the audience on the Story being shared (POST /api/connect/stories audience). It saves no profile preference (PUT /api/connect/profile/me storyAudience).
  await clickIf(composer(page).locator(".sc2-aud button", { hasText: /^Friends$/ }));
  ok(width, "choosing an audience saves it through the existing profile preference", (await txt(composer(page).locator('.sc2-aud button[aria-pressed="true"]'))) === "Friends" && called("PUT", /^\/api\/connect\/profile\/me$/, /"storyAudience":"Friends"/));
  await closeComposer(page);
  // PRODUCT DEFECT LEGACY-STORIES-05: the approved C03 viewer has no "Add to highlights" action for the viewer's own Story.
  await openRing(page, "You");
  ok(width, "own story: Add to highlights offered", (await jy(page).locator("button", { hasText: "Add to highlights" }).count()) === 1);
  if (width >= 900) {
    ok(width, "story viewer (C03) opens the own Story and registers a view", (await jy(page).isVisible()) && called("POST", /^\/api\/connect\/stories\/501\/view$/));
    // PRODUCT DEFECT LEGACY-STORIES-06: the approved C03 shows a caption only for text-only Stories; the text written over a photo or video in C04 is not shown.
    ok(width, "the viewer shows the Story's text (Morning yarn haul) — added: the caption check split out of the inline-viewer assertion", (await txt(jy(page))).includes("Morning yarn haul"));
    // PRODUCT DEFECT LEGACY-STORIES-07: the approved C03 viewer shows no view, reaction or reply counts for the viewer's own Story.
    ok(width, "stats come from the story (12 views · 3 reactions · 1 reply)", (await txt(jy(page))).replace(/\s+/g, " ").includes("12 Views 3 Reactions 1 Replies"));
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/stories-${width}.png` });
    await clickIf(jy(page).locator(".jy-nav.next")); await page.waitForTimeout(400);
    // PRODUCT DEFECT LEGACY-STORIES-08: the approved C03 end card has no "Next stories" action; the viewer cannot move on to other people's Stories from it.
    ok(width, "after the final own story: ‘Add another Story’ end card, then other people's stories", (await page.locator("[data-story-end-sheet] [data-story-music=end]").count()) === 1 && (await page.locator("[data-story-end-sheet] .hsm-plain", { hasText: "Next stories" }).count()) === 1);
    await clickIf(page.locator("[data-story-end-sheet] .hsm-end-close")); await closeJourney(page);
    await openRing(page, "Aanya");
    ok(width, "next story: someone else's — reply box, Block, no highlights", (await jy(page).locator(".jy-foot input").isVisible()) && (await openMenuCount(page, "Block")) === 1 && (await jy(page).locator("button", { hasText: "Add to highlights" }).count()) === 0);
    await clickIf(jy(page).locator(".jy-more")); // close the ⋯ menu again
    await clickIf(jy(page).locator('button[aria-label="React"]')); await page.waitForTimeout(300);
    ok(width, "heart reaction posts to the existing react endpoint", called("POST", /^\/api\/connect\/stories\/502\/react$/, /❤️/));
    await jy(page).locator(".jy-foot input").fill("Love this!"); await jy(page).locator(".jy-foot input").press("Enter"); await page.waitForTimeout(300);
    ok(width, "inline reply posts to the existing reply endpoint", called("POST", /^\/api\/connect\/stories\/502\/reply$/, /Love this!/) && (await jy(page).locator(".jy-foot input").inputValue()) === "");
    await closeJourney(page);
  } else {
    await closeJourney(page);
    ok(width, "phone/tablet: inline viewer hidden", (await page.locator("nav.ch-stories .jy").count()) === 0);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/stories-${width}.png` });
    await openRing(page, "Aanya");
    ok(width, "phone/tablet: tapping a story opens the existing full-screen viewer", (await jy(page).count()) === 1);
    // The centre point of the × lands on its icon (a child of the button), so the on-top test is containment, the same as onTop().
    const closeReachable = await jy(page).locator(".jy-x").evaluate((c) => { const b = c.getBoundingClientRect(); const e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); const ws = document.querySelector("header.header")?.getBoundingClientRect(); return c === e || c.contains(e) ? true : `close@${Math.round(b.top)} hit=${(e?.className || e?.tagName || "").toString().slice(0, 30)} header@${ws ? Math.round(ws.bottom) : "?"}`; }).catch(() => "close control missing");
    ok(width, "phone/tablet: the viewer's × is on top (not under the header)", closeReachable === true, String(closeReachable));
    await clickIf(jy(page).locator(".jy-x")); await page.waitForTimeout(300);
    ok(width, "phone/tablet: the full-screen viewer closes with its × button", (await jy(page).count()) === 0);
  }
  { const hit = await dockClear(page, "nav.ch-stories button"); ok(width, "Stories: scrolled to the end, the floating dock covers no story content or control", hit.length === 0, hit.join(",")); }
  // Create a story: "Your story" opens the approved C04 composer
  ok(width, "Create a story opens the existing story composer", (await openComposer(page)) && (await composer(page).count()) >= 1);
  await closeComposer(page); await page.waitForTimeout(300);
  ok(width, "composer closes again (overlay dismiss)", (await composer(page).count()) === 0);

  // ---------- Vibe (approved Zen V2 Vibe feed C05) ----------
  await goVibe(page);
  // PRODUCT DEFECT LEGACY-STORIES-09: the approved C05 Vibe feed has no "Vibe" title line and no description (its top bar is Back, the feed tabs and More options).
  ok(width, "Vibe title + description (slide 5) at every width", (await txt(vf(page).locator(".vf2-top"))).includes("Vibe") && (await vf(page).locator(".vf2-top small").count()) > 0);
  // Founder decision (approved Zen V2 visuals authoritative): LEGACY-STORIES-10 is closed. The approved C05 is the dark vertical feed (vibe-feed-v2.css: .vf2 background #0d1a3a); the legacy light-surface expectation is retargeted to it. A light panel in the implementation fails this check and is a UI defect.
  ok(width, "Vibe: approved C05 dark surface (.vf2 #0d1a3a, no light panel) at every width", await page.evaluate(() => { const rgb = (c) => (c.match(/[\d.]+/g) || []).map(Number); const feed = document.querySelector(".vf2"); if (!feed) return false; const f = rgb(getComputedStyle(feed).backgroundColor); if (!(f[0] === 13 && f[1] === 26 && f[2] === 58)) return false; const noLight = (s) => { const el = document.querySelector(s); if (!el) return true; const v = rgb(getComputedStyle(el).backgroundColor); return v.length < 4 || v[3] === 0 || v[0] + v[1] + v[2] < 200; }; return noLight(".vf2-top") && noLight(".vf2-viewer"); }));
  ok(width, "Vibe: legacy chip row not shown (selects replace it)", !(await page.locator(".hv14b-categories").isVisible().catch(() => false)));
  ok(width, "Vibe: every tab reachable (scrollable row, none clipped out of reach)", await page.evaluate(() => { const row = document.querySelector(".vf2-tabs"); if (!row) return false; const rr = row.getBoundingClientRect(); return [...row.querySelectorAll("button")].every((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && (r.right <= rr.right + 1 || row.scrollWidth > row.clientWidth); }); }));
  // PRODUCT DEFECT LEGACY-STORIES-11: the approved C05 tabs are For you · Following · Explore · Learn. "Quantum" and "Hidden Gems" (unavailable) are not on the approved Vibe feed.
  ok(width, "slide-5 tabs: For You · Following · Learn · Quantum · Hidden Gems (unavailable)", (await vf(page).locator(".vf2-tabs button").allTextContents()).map((t) => t.replace(/[^A-Za-z ]/g, "").trim()).join("|") === "For You|Following|Learn|Quantum|Hidden Gems" && (await attr(vf(page).locator(".hv8-tab-unavailable"), "aria-disabled")) === "true");
  ok(width, "old top-bar removed: no Safety · AI Tune · Discover · Creator", (await page.locator(".hv14j-safety-btn, .hv14h-ai-btn, .hv14f-discover-btn, .hv14d-profile-btn").count()) === 0);
  // PRODUCT DEFECT LEGACY-STORIES-12: the approved C05 has no category or top-creator filter selects.
  ok(width, "slide-5 filters: All categories + Top creators (compact on phone)", (await page.locator(".hv8-vibe-filter select").count()) === 2 && (await txt(page.locator(".hv8-vibe-filter select").first().locator("option").first())) === "All categories");
  // PRODUCT DEFECT LEGACY-STORIES-13: the approved C05 shows no tags under the caption (the legacy details panel listed three). PRODUCT DEFECT LEGACY-STORIES-17 (record kept): the legacy details panel showed the creator's full name; the approved C05 .vf2-name button shows the first name only (first() in VibeFeedV2). The expected value is derived from the creator object the mock feed serves (VIBES[0].creator) with that same first() rule, so it follows the approved presentation. Follow is checked as the approved C05 shows it.
  ok(width, "details panel: creator, Follow, caption, tags", (await txt(vf(page).locator(".vf2-name"))) === approvedFirst(VIBES[0].creator.name) && (await txt(vf(page).locator(".vf2-follow"))) === "Follow" && (await txt(vf(page).locator(".vf2-copy p"))) === "Crochet Sunflower Tutorial" && (await vf(page).locator(".vf2-tags button").count()) === 3);
  // PRODUCT DEFECT LEGACY-STORIES-14: the approved C05 bridge chips are Product · Course · Service · Community; there is no Profile link.
  ok(width, "Linked to: Product · Course · Community · Profile from the Vibe's bridges", (await vf(page).locator(".vf2-bridges button").allTextContents()).map((t) => t.trim()).join("|") === "Product|Course|Community|Profile");
  // PRODUCT DEFECT LEGACY-STORIES-15: the approved C05 has no always-visible controls column. The same controls sit in its More options sheet (Copy link · Share to WhatsApp · Not interested · Content preferences · Block creator · Report Vibe); Sensitive content, Autoplay, Comment protection and Account safety notices are not on the approved C05.
  await clickIf(vf(page).locator('.vf2-top button[aria-label="More options"]'));
  ok(width, "content controls column present", (await page.locator(".hv14e-more button b").allTextContents()).map((t) => t.trim()).join("|") === "Sensitive content|Autoplay|Comment protection|Not interested|Report content|Account safety notices", (await page.locator(".hv14e-more button b").allTextContents()).map((t) => t.trim()).join("|"));
  await clickIf(page.locator(".hv14e-more header button"));
  // PRODUCT DEFECT LEGACY-STORIES-16: the legacy Connect right rail (.hc2-right: Good Morning / Trending Now) is still mounted and CSS-visible beside the approved full-width C05 feed (measured 292x877 on the Vibe open state); C05 has no right rail.
  ok(width, "overlay copy moves to the panel; legacy right rail hidden", !(await page.locator(".hv14b-copy").first().isVisible()) && !(await page.locator(".hc2-right").first().isVisible()));
  ok(width, "creator name and Follow never overlap", await page.evaluate(() => { const n = document.querySelector(".vf2-who .vf2-name"); const f = document.querySelector(".vf2-who .vf2-follow"); if (!n || !f) return false; const a = n.getBoundingClientRect(), b = f.getBoundingClientRect(); return a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom; }));
  ok(width, "the action column never overlaps the creator and caption block", await page.evaluate(() => { const acts = document.querySelector(".vf2-slide .vf2-acts"); const who = document.querySelector(".vf2-slide .vf2-copy"); if (!acts || !who) return false; const a = acts.getBoundingClientRect(), c = who.getBoundingClientRect(); return a.right <= c.left || a.left >= c.right || a.bottom <= c.top || a.top >= c.bottom; }));
  const vg = await geoOf(page, ".vf2-copy, .vf2-acts");
  ok(width, "Vibe: no overflow or clipped panels", vg.sw <= vg.vw + 1 && !vg.clipped, JSON.stringify(vg));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/vibe-${width}.png` });
  // "Report content" → More options → Report Vibe → the approved C18 report sheet
  await clickIf(vf(page).locator('.vf2-top button[aria-label="More options"]'));
  await clickIf(page.locator(".hv14e-more button", { hasText: "Report Vibe" }));
  ok(width, "Report content opens the existing Vibe report form", (await page.locator('.rp2[aria-label="Report Vibe"]').count()) === 1);
  { const hit = await sheetClear(page, ".rp2 button, .rp2 input, .rp2 textarea, .rp2 select"); ok(width, "Vibe report sheet: no control under the floating dock", hit.length === 0, hit.join(",")); }
  await clickIf(page.locator(".rp2 .rp2-x")); await page.waitForTimeout(200);
  ok(width, "cancelling returns to the existing Vibe options sheet", (await page.locator(".hv14e-more").count()) === 1);
  { const hit = await sheetClear(page, ".hv14e-more button"); ok(width, "Vibe options sheet: no control under the floating dock", hit.length === 0, hit.join(",")); }
  await clickIf(page.locator(".hv14e-more header button")); await page.waitForTimeout(200);
  // "Sensitive content" → More options → Content preferences → the existing safety controls
  await clickIf(vf(page).locator('.vf2-top button[aria-label="More options"]'));
  await clickIf(page.locator(".hv14e-more button", { hasText: "Content preferences" })); await page.waitForTimeout(400);
  ok(width, "Content preferences (sensitive content) opens the existing safety controls", (await page.locator(".hv14j-safety-modal").count()) === 1);
  { const hit = await sheetClear(page, ".hv14j-safety-modal button, .hv14j-safety-modal input, .hv14j-safety-modal select"); ok(width, "Vibe safety sheet: no control under the floating dock", hit.length === 0, hit.join(",")); }
  await clickIf(page.locator(".hv14j-safety-modal header button")); await page.waitForTimeout(200);
  { const hit = await dockClear(page, ".vf2 .vf2-acts button, .vf2 .vf2-copy button, .vf2 .vf2-top button"); ok(width, "Vibe: scrolled to the end, the floating dock covers no Vibe panel control", hit.length === 0, hit.join(",")); }
  ok(width, "Connect stays the active dock pillar", ["connect", "vibe"].includes(await page.locator(".howdi-dock-v2 .is-active").getAttribute("data-destination").catch(() => "")));
  ok(width, "no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
  await ctx.close();
}
// Count of menu items in the open Story ⋯ menu whose label contains the given word (0 when the menu is closed or the item is missing).
async function openMenuCount(page, word) {
  await clickIf(jy(page).locator(".jy-more"));
  return jy(page).locator(".jy-menu button", { hasText: word }).count();
}
await browser.close(); await server.close();
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(results.join("\n")); console.log(`\n${results.length - failed}/${results.length} passed`);
console.log(consoleErrors.length ? `\nconsole errors:\n${consoleErrors.join("\n")}` : "\nconsole errors: none");
process.exit(failed ? 1 : 0);
