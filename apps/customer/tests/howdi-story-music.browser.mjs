// Story Music flow (Founder-approved missed-flow exception, 2026-10-07) — browser gate against the built customer app.
//   npm run build && PLAYWRIGHT=/path/to/playwright/index.mjs node apps/customer/tests/howdi-story-music.browser.mjs
// Proves: zero own Stories → "Share a Story with music"; composer Music step; suggested tracks; Find more songs
// (search · Suggested · Mood · Genre · Saved); selection → existing composer → publish carries music_track; own Stories
// play uninterrupted and the end card appears only after the final own Story; the floating dock covers no control.
// Catalogue is the local preview list (labels only): no audio element, no play control, no remote music request.
import { fileURLToPath } from "node:url";
import { preview } from "vite";
const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const SHOTS = process.env.SV_SHOTS || "";
const server = await preview({ root: fileURLToPath(new URL("..", import.meta.url)), preview: { host: "127.0.0.1", port: 0 } });
const BASE = server.resolvedUrls.local[0].replace(/\/$/, "");
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const results = []; const consoleErrors = []; const ok = (w, n, c, x = "") => results.push(`${c ? "PASS" : "FAIL"}  [${w}] ${n}${x ? `  — ${x}` : ""}`);
const USER = { full_name: "Lakshmi Devi", public_username: "lakshmi" };
const svg = (c, w = 400, h = 700) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${c}"/></svg>`)}`;
const HOURS = (n) => new Date(Date.now() - n * 3600e3).toISOString();
const story = (id, mine, content, color, extra = {}) => ({ id, content, media_data: svg(color), media_type: "image/png", audience: "Everyone", created_at: HOURS(id % 5 + 1), full_name: mine ? USER.full_name : "Aanya Mehta", public_username: mine ? USER.public_username : "aanyamakes", profile_image: "", mine, view_count: 3, reaction_count: 1, reply_count: 0, share_count: 0, viewer_reaction: null, ...extra });
const OTHERS = [story(502, false, "Sunday crochet vibes", "#e8b4c8"), story(503, false, "New pattern drop", "#f2c14e", { full_name: "Priya Shah", public_username: "priyashah" })];
const OWN3 = [story(511, true, "Own story one", "#7aa7e0", { music_track: "Calm ambient" }), story(512, true, "Own story two", "#9fc5e8"), story(513, true, "Own story three", "#b4d7a8")];
const STATE = { stories: [] };
const VIBES = [];
const CALLS = [];
async function open(width, { signedIn = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } }); const page = await ctx.newPage(); const errs = [];
  // Batch 0 (23 Oct): returning visitor. Since the approved Auth V2 journey (8477124) a first open shows Welcome 02–04 before Home;
  // that path is covered by howdi-auth.browser.mjs and auth-v2/onboarding-journey.browser.mjs.
  await page.addInitScript(() => { try { localStorage.setItem("howdiWelcomeSeen", "1"); } catch { /* storage blocked */ } });
  page.on("pageerror", (e) => errs.push(e.message));
  page.on("console", (msg) => { if (msg.type() === "error" && !/fonts\.(googleapis|gstatic)/.test(msg.location()?.url || "")) consoleErrors.push(`[${width}] ${msg.text()} ${msg.location()?.url || ""}`); });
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
    if (p === "/api/connect/stories" && route.request().method() === "POST") { const b = JSON.parse(route.request().postData() || "{}"); STATE.stories = [{ id: 900 + STATE.stories.length, content: b.content || "", media_data: b.media_data || "", media_type: b.media_type || "", music_track: b.music_track || "", audience: b.audience || "Everyone", created_at: new Date().toISOString(), full_name: USER.full_name, public_username: USER.public_username, profile_image: "", mine: true, view_count: 0, reaction_count: 0, reply_count: 0, share_count: 0 }, ...STATE.stories]; return json({ status: "success" }); }
    if (p === "/api/connect/stories") return json({ status: "success", stories: STATE.stories });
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
const goStories = async (page) => { await page.evaluate(() => window.dispatchEvent(new CustomEvent("howdi:navigate", { detail: { destination: "vibe" } }))); await page.locator(".hv14b-core").waitFor({ timeout: 10000 }); await page.waitForTimeout(400); await page.locator("header .howdi-mobile-subnav button", { hasText: "Stories" }).click(); await page.locator("[data-howdi-stories]").waitFor({ timeout: 8000 }); await page.waitForTimeout(500); };
const called = (m, re, bodyRe) => CALLS.some((c) => c.m === m && re.test(c.p) && (!bodyRe || bodyRe.test(c.body)));
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const onTop = (loc) => loc.evaluate((c) => { const b = c.getBoundingClientRect(); const e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return e === c || c.contains(e); });
const dockClear = (page, sel) => page.evaluate(async (s) => { const sc = [document.documentElement, ...[...document.querySelectorAll("*")].filter((e) => { const cs = getComputedStyle(e); return /(auto|scroll)/.test(cs.overflowY) && e.scrollHeight > e.clientHeight + 1; })]; sc.forEach((e) => { e.scrollTo({ top: e.scrollHeight, behavior: "instant" }); }); window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); await new Promise((r) => setTimeout(r, 150)); const d = document.querySelector(".howdi-dock-v2").getBoundingClientRect(); const hit = [...document.querySelectorAll(s)].filter((e) => { const b = e.getBoundingClientRect(); return b.width && b.height && getComputedStyle(e).visibility !== "hidden" && b.bottom > d.top + 1 && b.top < d.bottom - 1 && b.right > d.left && b.left < d.right; }).map((e) => ((e.className || e.tagName).toString().slice(0, 20) + ":" + (e.textContent || "").trim().slice(0, 16) + "@" + Math.round(e.getBoundingClientRect().top) + "/dock" + Math.round(d.top))); if (hit.length) hit.push("scrollers=" + sc.map((e) => `${(e.className || e.tagName).toString().slice(0, 14)}:${Math.round(e.scrollTop)}/${e.scrollHeight - e.clientHeight}`).join("|")); return hit; }, sel);

for (const width of (process.env.WIDTHS || "390,768,1280,1440").split(",").map(Number)) {
  // ---------- A. zero own active Stories ----------
  CALLS.length = 0; STATE.stories = [...OTHERS];
  let { ctx, page, errs } = await open(width);
  await goStories(page);
  const st = page.locator("[data-howdi-stories]");
  const prompt = st.locator("[data-story-music=empty]");
  ok(width, "zero own Stories: ‘Share a Story with music’ creation state", (await prompt.count()) === 1 && (await prompt.locator("h3").innerText()).trim() === "Share a Story with music");
  ok(width, "zero-state: three suggested tracks with Use controls", (await prompt.locator(".hsm-row").count()) === 3 && (await prompt.locator(".hsm-use").count()) === 3);
  ok(width, "zero-state: Find more songs + Create without music", (await prompt.locator(".hsm-more").innerText()).includes("Find more songs") && (await prompt.locator(".hsm-plain", { hasText: "Create without music" }).count()) === 1);
  ok(width, "zero-state prompt sits outside the Story rail (never between Story items)", (await st.locator(".hsv-rail [data-story-music]").count()) === 0 && (await st.locator(".hsv-viewer [data-story-music]").count()) === 0);
  ok(width, "no audio element or play control (local preview list has no audio)", (await page.locator("audio, .hsm-play").count()) === 0);
  { const hit = await dockClear(page, "[data-story-music] button"); ok(width, "zero-state: the floating dock covers no music control", hit.length === 0, hit.join(",")); }
  await prompt.scrollIntoViewIfNeeded(); await shot(page, `music-zero-${width}`);
  // Find more songs
  await prompt.locator(".hsm-more").click(); await page.waitForTimeout(300);
  const pk = page.locator("[data-story-music-picker]");
  ok(width, "Find more songs opens the picker sheet", (await pk.count()) === 1 && (await pk.locator("h3").innerText()).trim() === "Find more songs");
  ok(width, "picker: Search + Suggested · Mood · Genre · Saved", (await pk.locator(".hsm-search input").count()) === 1 && (await pk.locator(".hsm-tabs button").allTextContents()).join("|") === "Suggested|Mood|Genre|Saved");
  ok(width, "picker: catalogue labelled honestly as a local preview list", (await pk.locator("[data-story-music-source=local-preview]").innerText()).includes("not connected yet"));
  ok(width, "picker: suggested list shows the 4 HOWDI mood tracks", (await pk.locator(".hsm-row").count()) === 4);
  ok(width, "picker sheet is above the floating dock (Use + Close reachable)", (await onTop(pk.locator(".hsm-use").last())) && (await onTop(pk.locator(".hsm-close"))));
  await shot(page, `music-picker-${width}`);
  await pk.locator(".hsm-search input").fill("calm"); await page.waitForTimeout(200);
  ok(width, "search ‘calm’ → Soft acoustic (Calm) + Calm ambient", (await pk.locator(".hsm-meta b").allTextContents()).join("|") === "Soft acoustic|Calm ambient");
  await pk.locator(".hsm-search input").fill("zzz"); await page.waitForTimeout(200);
  ok(width, "search with no match says so honestly", (await pk.locator(".hsm-state").innerText()).includes("No songs match"));
  await pk.locator(".hsm-search input").fill("");
  await pk.locator(".hsm-tabs button", { hasText: "Mood" }).click(); await pk.locator(".hsm-chips button", { hasText: "Happy" }).click(); await page.waitForTimeout(200);
  ok(width, "Mood → Happy → Happy beat", (await pk.locator(".hsm-meta b").allTextContents()).join("|") === "Happy beat");
  await pk.locator(".hsm-tabs button", { hasText: "Genre" }).click(); await pk.locator(".hsm-chips button", { hasText: "Folk" }).click(); await page.waitForTimeout(200);
  ok(width, "Genre → Folk → Festival vibe", (await pk.locator(".hsm-meta b").allTextContents()).join("|") === "Festival vibe");
  await pk.locator(".hsm-tabs button", { hasText: "Saved" }).click(); await page.waitForTimeout(200);
  ok(width, "Saved: empty state before saving", (await pk.locator(".hsm-state").innerText()).includes("No saved songs yet"));
  await pk.locator(".hsm-tabs button", { hasText: "Suggested" }).click(); await pk.locator('.hsm-row[data-track="howdi-calm-ambient"] .hsm-fav').click();
  await pk.locator(".hsm-tabs button", { hasText: "Saved" }).click(); await page.waitForTimeout(200);
  ok(width, "save ☆ → Saved tab lists it (kept on this device)", (await pk.locator(".hsm-meta b").allTextContents()).join("|") === "Calm ambient" && (await pk.locator(".hsm-note").innerText()).includes("kept on this device"));
  await pk.locator(".hsm-tabs button", { hasText: "Suggested" }).click();
  await pk.locator('.hsm-row[data-track="howdi-happy-beat"] .hsm-use').click(); await page.waitForTimeout(400);
  const comp = page.locator(".hc2-create-overlay").first();
  ok(width, "selecting a track closes the picker and opens the existing Story composer", (await pk.count()) === 0 && (await comp.count()) === 1 && (await comp.locator(".hc2-create-tabs button.active").innerText()).trim() === "Story");
  ok(width, "composer shows the selected track (♫ Happy beat)", (await comp.locator("[data-story-music-chosen]").innerText()).includes("Happy beat"));
  ok(width, "composer keeps photo/video, text and filter alongside music", (await comp.locator("textarea").count()) === 1 && (await comp.locator(".hc2-media-drop").count()) === 1 && (await comp.locator("select").count()) >= 1);
  await comp.locator("[data-story-music-field]").scrollIntoViewIfNeeded(); await shot(page, `music-selected-${width}`);
  await comp.locator("textarea").fill("Weekend market with music");
  await comp.locator("button.hc2-primary", { hasText: "Share story" }).click(); await page.waitForTimeout(700);
  ok(width, "publish posts the existing contract with music_track", called("POST", /^\/api\/connect\/stories$/, /"music_track":"Happy beat"/));
  ok(width, "after publish: composer closed, Story live, zero-state prompt gone", (await page.locator(".hc2-create-overlay").count()) === 0 && (await st.locator("[data-story-music=empty]").count()) === 0 && (await st.locator(".hsv-rail-item", { hasText: "Your story" }).count()) === 1);
  await shot(page, `music-published-${width}`);
  ok(width, "zero-state: no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
  await ctx.close();

  // ---------- B. normal composer → Music ----------
  // Expiry: the server lists active Stories only, so once the own active count is back to 0 (here: no Stories at all)
  // the creation state is shown again, replacing the blank empty card.
  STATE.stories = []; ({ ctx, page, errs } = await open(width));
  await goStories(page);
  ok(width, "no active Stories (e.g. all expired): the music creation state replaces the blank empty card", (await page.locator("[data-howdi-stories] [data-story-music=empty]").count()) === 1 && (await page.locator("[data-howdi-stories] .hsv-empty").count()) === 0);
  await page.locator("[data-howdi-stories] .hsv-rail-item", { hasText: "Create Story" }).click(); await page.waitForTimeout(300);
  const c2 = page.locator(".hc2-create-overlay").first(); const field = c2.locator("[data-story-music-field]");
  ok(width, "Create Story → composer has a Music step with suggested tracks + Find more songs", (await field.count()) === 1 && (await field.locator(".hsm-field-chips button").count()) === 5 && (await field.locator(".hsm-field-more").innerText()).includes("Find more songs"));
  ok(width, "Music step comes after Photo/Video in the composer", await c2.evaluate((el) => { const m = el.querySelector(".hc2-media-drop"), f = el.querySelector("[data-story-music-field]"); return Boolean(m && f && (m.compareDocumentPosition(f) & Node.DOCUMENT_POSITION_FOLLOWING)); }));
  await field.locator(".hsm-field-chips button", { hasText: "Calm ambient" }).click();
  ok(width, "choosing a suggested chip selects it", (await field.locator("[data-story-music-chosen]").innerText()).includes("Calm ambient"));
  await field.scrollIntoViewIfNeeded(); await shot(page, `music-composer-${width}`);
  await field.locator(".hsm-field-more").click(); await page.waitForTimeout(300);
  ok(width, "Find more songs from the composer opens the picker over it", (await page.locator("[data-story-music-picker]").count()) === 1 && (await page.locator('[data-story-music-picker] .hsm-row.is-selected[data-track="howdi-calm-ambient"]').count()) === 1);
  await page.locator('[data-story-music-picker] .hsm-row[data-track="howdi-festival-vibe"] .hsm-use').click(); await page.waitForTimeout(300);
  ok(width, "picking there updates the open composer (no new composer)", (await page.locator(".hc2-create-overlay").count()) === 1 && (await field.locator("[data-story-music-chosen]").innerText()).includes("Festival vibe"));
  await field.locator('[data-story-music-chosen] button').click();
  ok(width, "music can be removed again (No music)", (await field.locator("[data-story-music-chosen]").count()) === 0);
  { const ctl = await c2.locator("[data-story-music-field] button, button.hc2-primary").all(); let covered = []; const d = await page.locator(".howdi-dock-v2").boundingBox(); for (const b of ctl) { await b.scrollIntoViewIfNeeded(); const r = await b.boundingBox(); if (r && d && r.y + r.height > d.y + 1 && r.y < d.y + d.height - 1 && r.x + r.width > d.x && r.x < d.x + d.width && !(await onTop(b))) covered.push((await b.innerText()).slice(0, 16)); } ok(width, "composer Music controls and Share are not covered by the floating dock", covered.length === 0, covered.join(",")); }
  ok(width, "composer: no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
  await ctx.close();

  // ---------- C. three own Stories + others: uninterrupted sequence, end card only after the final own ----------
  STATE.stories = [...OWN3, ...OTHERS]; ({ ctx, page, errs } = await open(width));
  await goStories(page);
  const s3 = page.locator("[data-howdi-stories]");
  ok(width, "own Stories active: no zero-state music prompt", (await s3.locator("[data-story-music]").count()) === 0);
  if (width >= 900) {
    const seen = []; const promptAt = [];
    for (let i = 0; i < 3; i++) { seen.push((await s3.locator(".hsv-sticker").innerText()).trim()); if (await s3.locator("[data-story-music]").count()) promptAt.push(i); if (i < 2) { await s3.locator(".hsv-nav.next").click(); await page.waitForTimeout(250); } }
    ok(width, "own Stories play 1 → 2 → 3 with no prompt between them", seen.join("|") === "Own story one|Own story two|Own story three" && promptAt.length === 0, seen.join("|"));
    await s3.locator(".hsv-nav.prev").click(); await s3.locator(".hsv-nav.prev").click(); await page.waitForTimeout(200);
    ok(width, "story with music shows its ♫ track chip", (await s3.locator("[data-story-music-chip]").innerText()).includes("Calm ambient"));
    await s3.locator(".hsv-nav.next").click(); await s3.locator(".hsv-nav.next").click(); await page.waitForTimeout(200);
    await s3.locator(".hsv-nav.next").click(); await page.waitForTimeout(300);
    const end = s3.locator("[data-story-end] [data-story-music=end]");
    ok(width, "after the final own Story: ‘Add another Story 🎵’ end card", (await end.count()) === 1 && (await end.locator("h3").innerText()).includes("Add another Story"));
    ok(width, "end card: suggested music + Find more songs + Next stories", (await end.locator(".hsm-row").count()) === 3 && (await end.locator(".hsm-more").count()) === 1 && (await end.locator(".hsm-plain", { hasText: "Next stories" }).count()) === 1);
    await shot(page, `music-end-${width}`);
    await s3.locator("[data-story-end] .hsv-nav.prev").click(); await page.waitForTimeout(200);
    ok(width, "Previous from the end card returns to the final own Story", (await s3.locator(".hsv-sticker").innerText()).trim() === "Own story three");
    await s3.locator(".hsv-nav.next").click(); await page.waitForTimeout(200);
    await end.locator(".hsm-plain", { hasText: "Next stories" }).click(); await page.waitForTimeout(300);
    ok(width, "Next stories continues to other people's Stories (no further prompt)", (await s3.locator(".hsv-sticker").innerText()).trim() === "Sunday crochet vibes" && (await s3.locator("[data-story-music]").count()) === 0);
    await s3.locator(".hsv-nav.next").click(); await page.waitForTimeout(200);
    ok(width, "other people's Stories are uninterrupted too", (await s3.locator(".hsv-sticker").innerText()).trim() === "New pattern drop" && (await s3.locator("[data-story-music]").count()) === 0);
    await s3.locator(".hsv-rail-item").nth(1).click(); await page.waitForTimeout(200);
    for (let i = 0; i < 2; i++) { await s3.locator(".hsv-nav.next").click(); await page.waitForTimeout(120); }
    await s3.locator(".hsv-nav.next").click(); await page.waitForTimeout(300);
    await s3.locator("[data-story-end] .hsm-more").click(); await page.waitForTimeout(300);
    ok(width, "end card → Find more songs opens the picker", (await page.locator("[data-story-music-picker]").count()) === 1);
    await page.locator('[data-story-music-picker] .hsm-row[data-track="howdi-soft-acoustic"] .hsm-use').click(); await page.waitForTimeout(300);
    ok(width, "end card pick → existing composer with the track", (await page.locator(".hc2-create-overlay [data-story-music-chosen]").innerText()).includes("Soft acoustic"));
  } else {
    await s3.locator(".hsv-rail-item", { hasText: "Your story" }).first().click(); await page.waitForTimeout(400);
    const ov = () => page.locator(".hc2-create-overlay", { hasText: "STORY" });
    const seen = []; const promptAt = [];
    for (let i = 0; i < 3; i++) { seen.push((await ov().innerText()).match(/Own story \w+/)?.[0] || "?"); if (await page.locator("[data-story-music]").count()) promptAt.push(i); if (i < 2) { await ov().locator("[data-story-next]").click(); await page.waitForTimeout(300); } }
    ok(width, "phone viewer: own Stories 1 → 2 → 3 with no prompt between them", seen.join("|") === "Own story one|Own story two|Own story three" && promptAt.length === 0, seen.join("|"));
    await ov().locator("[data-story-next]").click(); await page.waitForTimeout(400);
    const sheet = page.locator("[data-story-end-sheet]");
    ok(width, "phone: after the final own Story the ‘Add another Story 🎵’ end card appears", (await ov().count()) === 0 && (await sheet.locator("[data-story-music=end] h3").innerText()).includes("Add another Story"));
    ok(width, "phone end card: suggested music, Find more songs, Next stories all above the dock", (await sheet.locator(".hsm-row").count()) === 3 && (await onTop(sheet.locator(".hsm-more"))) && (await onTop(sheet.locator(".hsm-plain", { hasText: "Next stories" }))) && (await onTop(sheet.locator(".hsm-use").last())));
    await shot(page, `music-end-${width}`);
    await sheet.locator(".hsm-plain", { hasText: "Next stories" }).click(); await page.waitForTimeout(400);
    ok(width, "phone: Next stories opens other people's Stories", (await sheet.count()) === 0 && (await ov().innerText()).includes("Aanya Mehta"));
    ok(width, "phone: others' Story has no own-sequence Next (no music prompt for them)", (await ov().locator("[data-story-next]").count()) === 0);
    await page.locator(".hc2-create-overlay header button").last().dispatchEvent("click"); await page.waitForTimeout(200);
  }
  { const hit = await dockClear(page, "[data-howdi-stories] button, [data-howdi-stories] .hsv-viewer"); ok(width, "Stories with music: scrolled to the end, the floating dock covers no control", hit.length === 0, hit.join(",")); }
  { const m = CALLS.filter((c) => /music|song/i.test(c.p)); ok(width, "no remote music/provider requests", m.length === 0, m.map((c) => c.p).slice(0, 3).join(",")); }
  ok(width, "sequence: no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
  await ctx.close();
}
await browser.close(); await server.close();
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(results.join("\n")); console.log(`\n${results.length - failed}/${results.length} passed`);
console.log(consoleErrors.length ? `\nconsole errors:\n${consoleErrors.join("\n")}` : "\nconsole errors: none");
process.exit(failed || consoleErrors.length ? 1 : 0);
