// Connect Stories & Vibe (tracker V8-CONNECT, gallery slide 5) — browser regression against the built customer app.
//   npm run build && PLAYWRIGHT=/path/to/playwright/index.mjs node apps/customer/tests/howdi-stories-vibe.browser.mjs
// Mocks only the existing APIs the shell reads: /api/profile/me, /api/orders/me, /api/works/customer/bookings,
// /api/works/customer/history, /api/learning/me/home. Mocks include raw ids, codes and PINs that must never show.
import { fileURLToPath } from "node:url";
import { preview } from "vite";
const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const SHOTS = process.env.SV_SHOTS || process.env.SHELL_SHOTS || "";
const server = await preview({ root: fileURLToPath(new URL("..", import.meta.url)), preview: { host: "127.0.0.1", port: 0 } });
const BASE = server.resolvedUrls.local[0].replace(/\/$/, "");
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const results = []; const consoleErrors = []; const ok = (w, n, c, x = "") => results.push(`${c ? "PASS" : "FAIL"}  [${w}] ${n}${x ? `  — ${x}` : ""}`);
const USER = { full_name: "Lakshmi Devi", public_username: "lakshmi" };
const TRAPS = /4182|HOWDI-WORK-991|7319|9848012345|reference_id|\b812\b/;

const svg = (c, w = 400, h = 700) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${c}"/></svg>`)}`;
const HOURS = (n) => new Date(Date.now() - n * 3600e3).toISOString();
const STORIES = [
  { id: 501, content: "Morning yarn haul", media_data: svg("#7aa7e0"), media_type: "image/png", audience: "Everyone", created_at: HOURS(2), full_name: "Lakshmi Devi", public_username: "lakshmi", profile_image: "", mine: true, view_count: 12, reaction_count: 3, reply_count: 1, share_count: 0, viewer_reaction: null },
  { id: 502, content: "Sunday crochet vibes", media_data: svg("#e8b4c8"), media_type: "image/png", audience: "Everyone", created_at: HOURS(1), full_name: "Aanya Mehta", public_username: "aanyamakes", profile_image: "", mine: false, view_count: 1240, reaction_count: 328, reply_count: 86, share_count: 9, viewer_reaction: null },
  { id: 503, content: "New pattern drop", media_data: svg("#f2c14e"), media_type: "image/png", audience: "Friends", created_at: HOURS(3), full_name: "Priya Shah", public_username: "priyashah", profile_image: "", mine: false, view_count: 40, reaction_count: 5, reply_count: 0, share_count: 0, viewer_reaction: null },
];
const VIBES = [
  { id: "v1", code: "VB-1", caption: "Crochet Sunflower Tutorial", media: [{ type: "image", url: svg("#f6c445") }], creator: { name: "Aanya Mehta", username: "aanyamakes", verified: true, avatar: "" },
    viewerState: { liked: false, saved: false, followingCreator: false }, stats: { likes: 2400, comments: 320, saves: 412, shares: 128 }, categories: [{ id: 1, slug: "crochet", name: "Crochet" }], tags: ["diy", "tutorial"],
    bridges: { productId: "p1", courseId: "c1", communityId: "g1" } },
  { id: "v2", code: "VB-2", caption: "Relaxing paint with me", media: [{ type: "image", url: svg("#9fc5e8") }], creator: { name: "Rhea K", username: "rheak", verified: false, avatar: "" },
    viewerState: { liked: false, saved: false, followingCreator: true }, stats: { likes: 1100, comments: 40, saves: 20, shares: 5 }, categories: [], tags: [], bridges: {} },
];
const CALLS = [];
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
const goVibe = async (page) => { await page.evaluate(() => window.dispatchEvent(new CustomEvent("howdi:navigate", { detail: { destination: "vibe" } }))); await page.locator(".hv14b-core").waitFor({ timeout: 10000 }); await page.waitForTimeout(500); };
const goStories = async (page) => { await goVibe(page); await page.locator("header .howdi-mobile-subnav button", { hasText: "Stories" }).click(); await page.locator("[data-howdi-stories]").waitFor({ timeout: 8000 }); await page.waitForTimeout(400); };
const called = (m, re, bodyRe) => CALLS.some((c) => c.m === m && re.test(c.p) && (!bodyRe || bodyRe.test(c.body)));
const geoOf = (page, sel) => page.evaluate((s) => { const bad = [...document.querySelectorAll(s)].filter((c) => c.scrollWidth > c.clientWidth + 1).map((c) => c.className.toString().slice(0, 30)); return { sw: document.documentElement.scrollWidth, vw: innerWidth, clipped: bad.length > 0, bad: bad.slice(0, 3) }; }, sel);

const dockClear = (page, sel) => page.evaluate(async (s) => { const sc = [document.documentElement, ...[...document.querySelectorAll("*")].filter((e) => { const cs = getComputedStyle(e); return /(auto|scroll)/.test(cs.overflowY) && e.scrollHeight > e.clientHeight + 1; })]; sc.forEach((e) => { e.scrollTo({ top: e.scrollHeight, behavior: "instant" }); }); window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); await new Promise((r) => setTimeout(r, 150)); const d = document.querySelector(".howdi-dock-v2").getBoundingClientRect(); const hit = [...document.querySelectorAll(s)].filter((e) => { const b = e.getBoundingClientRect(); return b.width && b.height && getComputedStyle(e).visibility !== "hidden" && b.bottom > d.top + 1 && b.top < d.bottom - 1 && b.right > d.left && b.left < d.right; }).map((e) => ((e.className || e.tagName).toString().slice(0, 20) + ":" + (e.textContent || "").trim().slice(0, 16) + "@" + Math.round(e.getBoundingClientRect().top) + "/dock" + Math.round(d.top))); if (hit.length) hit.push("scrollers=" + sc.map((e) => `${(e.className || e.tagName).toString().slice(0, 14)}:${Math.round(e.scrollTop)}/${e.scrollHeight - e.clientHeight}`).join("|")); return hit; }, sel);
const sheetClear = (page, sel) => page.evaluate((s) => { const d = document.querySelector(".howdi-dock-v2").getBoundingClientRect(); return [...document.querySelectorAll(s)].filter((e) => { const b = e.getBoundingClientRect(); if (!b.width || !b.height) return false; e.scrollIntoView({ block: "nearest" }); const r = e.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, Math.min(r.top + r.height / 2, innerHeight - 1)); const underDock = r.bottom > d.top + 1 && r.top < d.bottom - 1 && r.right > d.left && r.left < d.right; return underDock && !(hit === e || e.contains(hit)); }).map((e) => (e.textContent || "").trim().slice(0, 16)); }, sel);
for (const width of (process.env.WIDTHS || "390,768,1280,1440").split(",").map(Number)) {
  CALLS.length = 0;
  const { ctx, page, errs } = await open(width);
  // ---------- Stories ----------
  await goStories(page);
  const st = page.locator("[data-howdi-stories]");
  ok(width, "Stories reachable from the Connect section strip under the header", (await page.locator("header .howdi-mobile-subnav button.active").innerText()).trim() === "Stories");
  ok(width, "Stories title + 24-hour subtitle (slide 5)", (await st.locator("h2").innerText()).trim() === "Stories" && (await st.locator(".hsv-head p").innerText()).includes("disappear after 24 hours"));
  const rail = (await st.locator(".hsv-rail-item b").allTextContents()).map((t) => t.trim());
  ok(width, "rail: Create Story, then Your story first, then others", rail.join("|") === "Create Story|Your story|Aanya|Priya", rail.join("|"));
  ok(width, "no Mute or Report actions drawn (no safe backend yet)", !/\bMute\b|\bReport\b/.test(await st.innerText()));
  ok(width, "no ids, codes, PINs or phones", !TRAPS.test(await st.innerText()) && !/\b50[123]\b/.test(await st.innerText()));
  const audience = await st.locator(".hsv-seg button").allTextContents();
  ok(width, "audience control: Everyone · Friends · Close friends · Only me", audience.map((t) => t.trim()).join("|") === "Everyone|Friends|Close friends|Only me");
  await st.locator(".hsv-seg button", { hasText: "Friends" }).first().click(); await page.waitForTimeout(400);
  ok(width, "choosing an audience saves it through the existing profile preference", (await st.locator('.hsv-seg button[aria-checked="true"]').innerText()).trim() === "Friends" && called("PUT", /^\/api\/connect\/profile\/me$/, /"storyAudience":"Friends"/));
  ok(width, "own story: Add to highlights offered", (await st.locator(".hsv-stats button", { hasText: "Add to highlights" }).count()) === 1);
  const g = await geoOf(page, "[data-howdi-stories] .hsv-side, [data-howdi-stories] .hsv-rail-item");
  ok(width, "no horizontal overflow or clipped panels", g.sw <= g.vw + 1 && !g.clipped, JSON.stringify(g));
  if (width >= 900) {
    ok(width, "inline viewer shows the current story and registers a view", (await st.locator(".hsv-viewer").isVisible()) && (await st.locator(".hsv-sticker").innerText()).includes("Morning yarn haul") && called("POST", /^\/api\/connect\/stories\/501\/view$/));
    ok(width, "stats come from the story (12 views · 3 reactions · 1 reply)", (await st.locator(".hsv-stats").innerText()).replace(/\s+/g, " ").includes("12 Views 3 Reactions 1 Replies"));
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/stories-${width}.png` });
    await st.locator(".hsv-nav.next").click(); await page.waitForTimeout(400);
    // Story music: the "Add another Story" end card sits after the final own Story, before other people's Stories.
    ok(width, "after the final own story: ‘Add another Story’ end card, then other people's stories", (await st.locator("[data-story-end] [data-story-music=end]").count()) === 1);
    await st.locator("[data-story-end] .hsm-plain", { hasText: "Next stories" }).click(); await page.waitForTimeout(400);
    ok(width, "next story: someone else's — reply box, Block, no highlights", (await st.locator("#hsv-reply-input").isVisible()) && (await st.locator(".hsv-options button", { hasText: "Block" }).count()) === 1 && (await st.locator(".hsv-stats button", { hasText: "Add to highlights" }).count()) === 0);
    await st.locator('button[aria-label="React with a heart"]').click(); await page.waitForTimeout(300);
    ok(width, "heart reaction posts to the existing react endpoint", called("POST", /^\/api\/connect\/stories\/502\/react$/, /❤️/));
    await st.locator("#hsv-reply-input").fill("Love this!"); await st.locator('button[aria-label="Send reply"]').click(); await page.waitForTimeout(300);
    ok(width, "inline reply posts to the existing reply endpoint", called("POST", /^\/api\/connect\/stories\/502\/reply$/, /Love this!/) && (await st.locator("#hsv-reply-input").inputValue()) === "");
  } else {
    ok(width, "phone/tablet: inline viewer hidden", !(await st.locator(".hsv-viewer").isVisible()));
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/stories-${width}.png` });
    await st.locator(".hsv-rail-item", { hasText: "Aanya" }).click(); await page.waitForTimeout(400);
    ok(width, "phone/tablet: tapping a story opens the existing full-screen viewer", (await page.locator(".hc2-create-overlay", { hasText: "STORY" }).count()) === 1);
    const closeReachable = await page.locator(".hc2-create-overlay header button").last().evaluate((c) => { const b = c.getBoundingClientRect(); const e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); const ov = c.closest(".hc2-create-overlay").getBoundingClientRect(); const ws = document.querySelector(".howdi-os-workspace.howdi-os-connect")?.getBoundingClientRect(); return e === c ? true : `close@${Math.round(b.top)} overlay@${Math.round(ov.top)} ws@${ws ? Math.round(ws.top) : "?"} header@${Math.round(document.querySelector("header.header").getBoundingClientRect().bottom)} hit=${(e.className || e.tagName).toString().slice(0, 30)} mainScroll=${document.querySelector("main")?.scrollTop}`; });
    ok(width, "phone/tablet: the viewer's × is on top (not under the header)", closeReachable === true, String(closeReachable));
    await page.locator(".hc2-create-overlay header button").last().dispatchEvent("click"); await page.waitForTimeout(300);
    ok(width, "phone/tablet: the full-screen viewer closes with its × button", (await page.locator(".hc2-create-overlay").count()) === 0);
  }
  { const hit = await dockClear(page, "[data-howdi-stories] button, [data-howdi-stories] input, [data-howdi-stories] .hsv-viewer"); ok(width, "Stories: scrolled to the end, the floating dock covers no story content or control", hit.length === 0, hit.join(",")); }
  await st.locator(".hsv-create button", { hasText: "Image" }).click(); await page.waitForTimeout(300);
  ok(width, "Create a story opens the existing story composer", (await page.locator(".hc2-create-overlay").count()) >= 1);
  await page.locator(".hc2-create-overlay").first().evaluate((el) => el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))); await page.waitForTimeout(300);
  ok(width, "composer closes again (overlay dismiss)", (await page.locator(".hc2-create-overlay").count()) === 0);

  // ---------- Vibe ----------
  await goVibe(page);
  const core = page.locator(".hv14b-core");
  ok(width, "Vibe title + description (slide 5) at every width", (await core.locator(".hv8-vibe-title b").innerText()).trim() === "Vibe" && (await core.locator(".hv8-vibe-title small").isVisible()));
  // Recovery Set 3 correction: the slide-5 light workspace at every width — the legacy dark shell must not render.
  ok(width, "Vibe: V8 light surface at every width (no legacy dark shell)", await page.evaluate(() => { const bg = (s) => getComputedStyle(document.querySelector(s)).backgroundColor; const light = (c) => { const m = c.match(/\d+/g).map(Number); return m[0] + m[1] + m[2] > 600; }; return light(bg(".hv14b-core")) && light(bg(".hv14b-topbar")) && light(bg(".hv14b-stage")); }));
  ok(width, "Vibe: legacy chip row not shown (selects replace it)", !(await core.locator(".hv14b-categories").isVisible().catch(() => false)));
  ok(width, "Vibe: all five tabs reachable (scrollable row, none clipped out of reach)", await page.evaluate(() => { const row = document.querySelector(".hv14b-tabs"); const rr = row.getBoundingClientRect(); return [...row.querySelectorAll("button")].every((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && (r.right <= rr.right + 1 || row.scrollWidth > row.clientWidth); }); }));
  ok(width, "slide-5 tabs: For You · Following · Learn · Quantum · Hidden Gems (unavailable)", (await core.locator(".hv14b-tabs button").allTextContents()).map((t) => t.replace(/[^A-Za-z ]/g, "").trim()).join("|") === "For You|Following|Learn|Quantum|Hidden Gems" && (await core.locator(".hv14b-tabs .hv8-tab-unavailable").getAttribute("aria-disabled")) === "true");
  ok(width, "old top-bar removed: no Safety · AI Tune · Discover · Creator", (await core.locator(".hv14j-safety-btn, .hv14h-ai-btn, .hv14f-discover-btn, .hv14d-profile-btn").count()) === 0);
  ok(width, "slide-5 filters: All categories + Top creators (compact on phone)", (await core.locator(".hv8-vibe-filter select").count()) === 2 && (await core.locator(".hv8-vibe-filter select").first().locator("option").first().innerText()).trim() === "All categories");
  const det = core.locator("[data-howdi-vibe-details]"), ctl = core.locator("[data-howdi-vibe-controls]");
  {
    ok(width, "details panel: creator, Follow, caption, tags", (await det.isVisible()) && (await det.locator(".hv8-vd-who b").innerText()).includes("Aanya Mehta") && (await det.locator(".hv8-vd-follow").innerText()).trim() === "Follow" && (await det.locator("h3").innerText()).trim() === "Crochet Sunflower Tutorial" && (await det.locator(".hv8-vd-tags button").count()) === 3);
    ok(width, "Linked to: Product · Course · Community · Profile from the Vibe's bridges", (await det.locator(".hv8-vd-linked b").allTextContents()).join("|") === "Product|Course|Community|Profile");
    ok(width, "content controls column present", (await ctl.isVisible()) && (await ctl.locator("b").allTextContents()).join("|") === "Sensitive content|Autoplay|Comment protection|Not interested|Report content|Account safety notices");
    ok(width, "overlay copy moves to the panel; legacy right rail hidden", !(await core.locator(".hv14b-copy").first().isVisible()) && !(await page.locator(".hc2-right").first().isVisible()));
    ok(width, "creator name and Follow / ••• never overlap", await page.evaluate(() => { const n = document.querySelector("[data-howdi-vibe-details] .hv8-vd-who").getBoundingClientRect(); return [...document.querySelectorAll("[data-howdi-vibe-details] .hv8-vd-follow, [data-howdi-vibe-details] .hv8-vd-more")].every((e) => { const r = e.getBoundingClientRect(); return n.right <= r.left || n.left >= r.right || n.bottom <= r.top || n.top >= r.bottom; }); }));
    ok(width, "the up/down counter never overlaps the action rail", await page.evaluate(() => { const n = document.querySelector(".hv14b-desktop-nav"); if (!n || getComputedStyle(n).display === "none") return true; const a = n.getBoundingClientRect(); return [...document.querySelectorAll(".hv14b-slide:first-child .hv14b-rail button")].every((b) => { const r = b.getBoundingClientRect(); return a.right <= r.left || a.left >= r.right || a.bottom <= r.top || a.top >= r.bottom; }); }));
    const vg = await geoOf(page, "[data-howdi-vibe-details], [data-howdi-vibe-controls]");
    const wide = vg.clipped ? await page.evaluate(() => { const p = document.querySelector("[data-howdi-vibe-details]").getBoundingClientRect(); return [...document.querySelectorAll("[data-howdi-vibe-details] *")].filter((e) => e.getBoundingClientRect().right > p.right + 1).slice(0, 4).map((e) => `${e.tagName}.${e.className}:${Math.round(e.getBoundingClientRect().right - p.right)}`); }) : [];
    ok(width, "Vibe: no overflow or clipped panels", vg.sw <= vg.vw + 1 && !vg.clipped, JSON.stringify(vg) + JSON.stringify(wide));
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/vibe-${width}.png` });
    await ctl.locator("button", { hasText: "Report content" }).click(); await page.waitForTimeout(300);
    ok(width, "Report content opens the existing Vibe report form", (await page.locator(".hv14e-report").count()) === 1);
    { const hit = await sheetClear(page, ".hv14e-report button, .hv14e-report textarea, .hv14e-report select"); ok(width, "Vibe report sheet: no control under the floating dock", hit.length === 0, hit.join(",")); }
    await page.locator(".hv14e-report button", { hasText: "Cancel" }).click(); await page.waitForTimeout(200);
    ok(width, "cancelling returns to the existing Vibe options sheet", (await page.locator(".hv14e-more").count()) === 1);
    { const hit = await sheetClear(page, ".hv14e-more button"); ok(width, "Vibe options sheet: no control under the floating dock", hit.length === 0, hit.join(",")); }
    await page.locator(".hv14e-more header button").click(); await page.waitForTimeout(200);
    await ctl.locator("button", { hasText: "Sensitive content" }).click(); await page.waitForTimeout(400);
    ok(width, "Sensitive content opens the existing safety controls", (await page.locator(".hv14j-safety-modal").count()) === 1);
    { const hit = await sheetClear(page, ".hv14j-safety-modal button, .hv14j-safety-modal input, .hv14j-safety-modal select"); ok(width, "Vibe safety sheet: no control under the floating dock", hit.length === 0, hit.join(",")); }
  }
  { const hit = await dockClear(page, ".hv14b-core [data-howdi-vibe-details] button, .hv14b-core [data-howdi-vibe-controls] button, .hv14b-topbar button, .hv14b-topbar select, .hv14b-slide:first-child .hv14b-rail button"); ok(width, "Vibe: scrolled to the end, the floating dock covers no Vibe panel control", hit.length === 0, hit.join(",")); }
  ok(width, "Connect stays the active dock pillar", ["connect", "vibe"].includes(await page.locator(".howdi-dock-v2 .is-active").getAttribute("data-destination").catch(() => "")));
  ok(width, "no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
  await ctx.close();
}
await browser.close(); await server.close();
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(results.join("\n")); console.log(`\n${results.length - failed}/${results.length} passed`);
console.log(consoleErrors.length ? `\nconsole errors:\n${consoleErrors.join("\n")}` : "\nconsole errors: none");
process.exit(failed ? 1 : 0);
