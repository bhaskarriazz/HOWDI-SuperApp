// Story Music flow (Founder-approved missed-flow exception, 2026-10-07) — browser gate against the built customer app, retargeted to the approved Zen V2 Connect screens.
//   npm run build && PLAYWRIGHT=/path/to/playwright/index.mjs DIST=<built app dir> node apps/customer/tests/howdi-story-music.browser.mjs
// Approved Zen V2 screens (docs/atlas/ATLAS-586-STATUS.csv): Connect Home C01 (story rail "nav.ch-stories": "Your story" creates, "You" plays own
// Stories) · Story viewer C03 (Journey ".jy"; end card "[data-story-end-sheet]") · Story composer C04 (StoryCreateV2 ".sc2"; Story Music card
// ".sc2-music"; "Find more songs" opens the existing picker "[data-story-music-picker]").
// Proves: composer Music step with suggested tracks; Find more songs (search · Suggested · Mood · Genre · Saved); selection → composer → publish carries
// music_track; own Stories play uninterrupted and the end card appears only after the final own Story; the floating dock covers no control.
// The legacy zero-state prompt ("Share a Story with music") is not an approved screen: its assertions aim at the nearest approved screen
// (C01 "Your story" → C04 Music card) and are kept as PRODUCT DEFECTs.
// Catalogue is the local preview list (labels only): no audio element. Approved C04 shows a Play button per track that says audio preview is not connected.
// A missing element is a FAIL recorded by its assertion, never a crash: the helpers below return false / "" and the assertion decides.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { preview } from "vite";
import { BUILTIN_TRACKS } from "../src/components/storyMusic.js"; // the approved track list (no imports of its own), so expected track labels come from the source
const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const SHOTS = process.env.SV_SHOTS || "";
const server = await preview({ root: fileURLToPath(new URL("..", import.meta.url)), ...(process.env.DIST ? { build: { outDir: path.resolve(process.env.DIST) } } : {}), preview: { host: "127.0.0.1", port: 0 } });
const BASE = server.resolvedUrls.local[0].replace(/\/$/, "");
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const results = []; const consoleErrors = []; const ok = (w, n, c, x = "") => results.push(`${c ? "PASS" : "FAIL"}  [${w}] ${n}${x ? `  — ${x}` : ""}`);
const USER = { full_name: "Lakshmi Devi", public_username: "lakshmi" };
const svg = (c, w = 400, h = 700) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${c}"/></svg>`)}`;
const HOURS = (n) => new Date(Date.now() - n * 3600e3).toISOString();
const story = (id, mine, content, color, extra = {}) => ({ id, content, media_data: svg(color), media_type: "image/png", audience: "Everyone", created_at: HOURS(id % 5 + 1), full_name: mine ? USER.full_name : "Aanya Mehta", public_username: mine ? USER.public_username : "aanyamakes", profile_image: "", mine, view_count: 3, reaction_count: 1, reply_count: 0, share_count: 0, viewer_reaction: null, ...extra });
const OTHERS = [story(502, false, "Sunday crochet vibes", "#e8b4c8"), story(503, false, "New pattern drop", "#f2c14e", { full_name: "Priya Shah", public_username: "priyashah" })];
// The approved C03 plays own Stories oldest first, so the fixture timestamps make "one" the oldest (the legacy one → two → three order is kept).
const OWN3 = [story(511, true, "Own story one", "#7aa7e0", { music_track: "Calm ambient", created_at: HOURS(4) }), story(512, true, "Own story two", "#9fc5e8", { created_at: HOURS(3) }), story(513, true, "Own story three", "#b4d7a8", { created_at: HOURS(2) })];
const STATE = { stories: [] };
const VIBES = [];
const CALLS = [];
const STORY_TEXTS = ["Own story one", "Own story two", "Own story three", "Sunday crochet vibes", "New pattern drop"];
const ready = (loc, ms = 8000) => loc.first().waitFor({ state: "visible", timeout: ms }).then(() => true, () => false);
const txt = (loc) => loc.first().innerText({ timeout: 2000 }).then((t) => t.trim(), () => "");
const clickIf = (loc, ms = 3000) => loc.first().click({ timeout: ms }).then(() => true, () => false);
const fillIf = (loc, value) => loc.first().fill(value, { timeout: 3000 }).then(() => true, () => false);
const scrollIf = (loc) => loc.first().scrollIntoViewIfNeeded({ timeout: 3000 }).then(() => true, () => false);
async function open(width, { signedIn = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } }); const page = await ctx.newPage(); const errs = [];
  // Batch 0 (23 Oct): returning visitor. Since the approved Auth V2 journey (8477124) a first open shows Welcome 02–04 before Home;
  // that path is covered by howdi-auth.browser.mjs and auth-v2/onboarding-journey.browser.mjs.
  await page.addInitScript(() => { try { localStorage.setItem("howdiWelcomeSeen", "1"); localStorage.setItem("howdiIntroSeen", "1"); } catch { /* storage blocked */ } });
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
// Approved Zen V2 navigation: the dock's Connect destination lands on Connect Home (C01), which carries the story rail.
const goConnect = async (page) => { await page.evaluate(() => window.dispatchEvent(new CustomEvent("howdi:navigate", { detail: { destination: "connect" } }))); return ready(rail(page), 10000); };
const rail = (page) => page.locator("nav.ch-stories");
const tile = (page, label) => rail(page).locator(".ch-story").filter({ has: page.locator(".l", { hasText: new RegExp(`^${label}$`) }) }).first();
const jy = (page) => page.locator(".jy");                                  // C03 story viewer (approved)
const composer = (page) => page.locator(".sc2");                           // C04 story composer (approved)
const card = (page) => composer(page).locator(".sc2-music");               // C04 Story Music card (approved)
const picker = (page) => page.locator("[data-story-music-picker]");        // the existing "Find more songs" picker
const endSheet = (page) => page.locator("[data-story-end-sheet]");         // C03 end card, HowdiStoryMusicPrompt variant "end"
const endCard = (page) => endSheet(page).locator('[data-story-music="end"]');
const openComposer = async (page) => { await clickIf(tile(page, "Your story")); return ready(composer(page), 6000); };
const closeComposer = (page) => clickIf(composer(page).locator('.sc2-ib[aria-label="Close"]'));
const openRing = async (page, label) => { await clickIf(tile(page, label)); return ready(jy(page), 6000); };
const closeJourney = (page) => clickIf(jy(page).locator(".jy-x"));
// The approved viewer shows a media Story's picture, not its text (see LEGACY-STORIES-06), so the Story is identified by its picture colour.
const STORY_SHOWN = { "7aa7e0": "Own story one", "9fc5e8": "Own story two", "b4d7a8": "Own story three", "e8b4c8": "Sunday crochet vibes", "f2c14e": "New pattern drop" };
const shown = (page) => page.evaluate((map) => { const j = document.querySelector(".jy"); if (!j) return "?"; const html = j.innerHTML; const hit = Object.keys(map).find((c) => html.includes(c)); return hit ? map[hit] : "?"; }, STORY_SHOWN);
const trackOnChip = (page, title) => page.evaluate((t) => { const chip = document.querySelector(".sc2 .sc2-mchip"); return Boolean(chip && chip.textContent.includes(t)); }, title);
const called = (m, re, bodyRe) => CALLS.some((c) => c.m === m && re.test(c.p) && (!bodyRe || bodyRe.test(c.body)));
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const onTop = (loc) => loc.evaluate((c) => { const b = c.getBoundingClientRect(); const e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return e === c || c.contains(e); }).then((v) => v, () => false);
const dockClear = (page, sel) => page.evaluate(async (s) => { const sc = [document.documentElement, ...[...document.querySelectorAll("*")].filter((e) => { const cs = getComputedStyle(e); return /(auto|scroll)/.test(cs.overflowY) && e.scrollHeight > e.clientHeight + 1; })]; sc.forEach((e) => { e.scrollTo({ top: e.scrollHeight, behavior: "instant" }); }); window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); await new Promise((r) => setTimeout(r, 150)); const d = document.querySelector(".howdi-dock-v2").getBoundingClientRect(); const hit = [...document.querySelectorAll(s)].filter((e) => { const b = e.getBoundingClientRect(); return b.width && b.height && getComputedStyle(e).visibility !== "hidden" && b.bottom > d.top + 1 && b.top < d.bottom - 1 && b.right > d.left && b.left < d.right; }).map((e) => ((e.className || e.tagName).toString().slice(0, 20) + ":" + (e.textContent || "").trim().slice(0, 16) + "@" + Math.round(e.getBoundingClientRect().top) + "/dock" + Math.round(d.top))); if (hit.length) hit.push("scrollers=" + sc.map((e) => `${(e.className || e.tagName).toString().slice(0, 14)}:${Math.round(e.scrollTop)}/${e.scrollHeight - e.clientHeight}`).join("|")); return hit; }, sel);

for (const width of (process.env.WIDTHS || "390,768,1280,1440").split(",").map(Number)) {
  // ---------- A. zero own active Stories: approved C01 "Your story" → C04 composer with the Story Music card ----------
  CALLS.length = 0; STATE.stories = [...OTHERS];
  let { ctx, page, errs } = await open(width);
  await goConnect(page);
  // PRODUCT DEFECT LEGACY-STORYMUSIC-01: the approved C01 rail has no zero-state "Share a Story with music" creation prompt; "Your story" opens the C04 composer directly.
  ok(width, "zero own Stories: ‘Share a Story with music’ creation state", (await rail(page).locator('[data-story-music="empty"]').count()) === 1 && (await txt(rail(page).locator('[data-story-music="empty"] h3'))) === "Share a Story with music");
  await openComposer(page);
  // PRODUCT DEFECT LEGACY-STORYMUSIC-01: the approved C04 Story Music card lists all 4 built-in tracks with Play and Add controls; there is no three-track Use list.
  ok(width, "zero-state: three suggested tracks with Use controls", (await card(page).locator(".sc2-tr").count()) === 3 && (await card(page).locator(".hsm-use").count()) === 3, `tracks=${await card(page).locator(".sc2-tr").count()}`);
  // PRODUCT DEFECT LEGACY-STORYMUSIC-02: the approved C04 has no "Create without music" action; Music is optional only by leaving the track unselected.
  ok(width, "zero-state: Find more songs + Create without music", (await txt(card(page).locator(".sc2-more"))).includes("Find more songs") && (await composer(page).locator("button", { hasText: "Create without music" }).count()) === 1);
  ok(width, "zero-state prompt sits outside the Story rail (never between Story items)", (await rail(page).locator("[data-story-music]").count()) === 0);
  // Founder decision (approved C04 wins): every built-in track has a Play control. Play is not a live player: no provider is connected, so it only shows the status note and adds no track (StoryCreateV2 info()). PRODUCT DEFECT LEGACY-STORYMUSIC-04 is closed by this decision; the record is kept here.
  const playLabels = await composer(page).locator(".sc2-play").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label") || ""));
  ok(width, "approved C04: one Play control per built-in track (aria ‘Play <title>’)", playLabels.join("|") === BUILTIN_TRACKS.map((t) => `Play ${t.title}`).join("|"), playLabels.join("|"));
  ok(width, "no <audio> element is rendered (no live playback without a provider)", (await composer(page).locator("audio").count()) === 0);
  await clickIf(composer(page).locator(`.sc2-play[aria-label="Play ${BUILTIN_TRACKS[1].title}"]`));
  ok(width, "Play shows the honest status note and does not add the track", (await txt(composer(page).locator(".sc2-note"))).includes("Audio preview is not connected yet") && (await composer(page).locator(".sc2-mchip").count()) === 0);
  await scrollIf(card(page)); await shot(page, `music-zero-${width}`);
  // Find more songs (the approved "Find more songs" control in the Story Music card)
  await clickIf(card(page).locator(".sc2-more")); await page.waitForTimeout(300);
  const pk = picker(page);
  ok(width, "Find more songs opens the picker sheet", (await pk.count()) === 1 && (await txt(pk.locator("h3"))) === "Find more songs");
  ok(width, "picker: Search + Suggested · Mood · Genre · Saved", (await pk.locator(".hsm-search input").count()) === 1 && (await pk.locator(".hsm-tabs button").allTextContents()).join("|") === "Suggested|Mood|Genre|Saved");
  ok(width, "picker: catalogue labelled honestly as a local preview list", (await txt(pk.locator("[data-story-music-source=local-preview]"))).includes("not connected yet"));
  ok(width, "picker: suggested list shows the 4 HOWDI mood tracks", (await pk.locator(".hsm-row").count()) === 4);
  ok(width, "picker sheet is above the floating dock (Use + Close reachable)", (await onTop(pk.locator(".hsm-use").last())) && (await onTop(pk.locator(".hsm-close"))));
  await shot(page, `music-picker-${width}`);
  await fillIf(pk.locator(".hsm-search input"), "calm"); await page.waitForTimeout(200);
  ok(width, "search ‘calm’ → Soft acoustic (Calm) + Calm ambient", (await pk.locator(".hsm-meta b").allTextContents()).join("|") === "Soft acoustic|Calm ambient");
  await fillIf(pk.locator(".hsm-search input"), "zzz"); await page.waitForTimeout(200);
  ok(width, "search with no match says so honestly", (await txt(pk.locator(".hsm-state"))).includes("No songs match"));
  await fillIf(pk.locator(".hsm-search input"), ""); await page.waitForTimeout(100);
  await clickIf(pk.locator(".hsm-tabs button", { hasText: "Mood" })); await clickIf(pk.locator(".hsm-chips button", { hasText: "Happy" })); await page.waitForTimeout(200);
  ok(width, "Mood → Happy → Happy beat", (await pk.locator(".hsm-meta b").allTextContents()).join("|") === "Happy beat");
  await clickIf(pk.locator(".hsm-tabs button", { hasText: "Genre" })); await clickIf(pk.locator(".hsm-chips button", { hasText: "Folk" })); await page.waitForTimeout(200);
  ok(width, "Genre → Folk → Festival vibe", (await pk.locator(".hsm-meta b").allTextContents()).join("|") === "Festival vibe");
  await clickIf(pk.locator(".hsm-tabs button", { hasText: "Saved" })); await page.waitForTimeout(200);
  ok(width, "Saved: empty state before saving", (await txt(pk.locator(".hsm-state"))).includes("No saved songs yet"));
  await clickIf(pk.locator(".hsm-tabs button", { hasText: "Suggested" })); await clickIf(pk.locator('.hsm-row[data-track="howdi-calm-ambient"] .hsm-fav'));
  await clickIf(pk.locator(".hsm-tabs button", { hasText: "Saved" })); await page.waitForTimeout(200);
  ok(width, "save ☆ → Saved tab lists it (kept on this device)", (await pk.locator(".hsm-meta b").allTextContents()).join("|") === "Calm ambient" && (await txt(pk.locator(".hsm-note"))).includes("kept on this device"));
  await clickIf(pk.locator(".hsm-tabs button", { hasText: "Suggested" }));
  await clickIf(pk.locator('.hsm-row[data-track="howdi-happy-beat"] .hsm-use')); await page.waitForTimeout(400);
  // Approved behaviour: picking a track closes the picker (onUse then onClose) and leaves the open composer with the track.
  ok(width, "picking a track closes the picker and keeps the open composer", (await picker(page).count()) === 0 && (await composer(page).count()) === 1);
  ok(width, "composer shows the selected track (♫ Happy beat)", await trackOnChip(page, "Happy beat"));
  // PRODUCT DEFECT LEGACY-STORYMUSIC-05: the approved C04 has no photo filter control; the post always sends filter_name "None".
  ok(width, "composer keeps photo/video and filter alongside music", (await composer(page).locator(".sc2-add").count()) === 1 && (await composer(page).locator("select").count()) >= 1);
  await scrollIf(card(page)); await shot(page, `music-selected-${width}`);
  await clickIf(composer(page).locator(".sc2-tools button", { hasText: "Text" }));
  ok(width, "composer keeps the story text alongside music (Text tool)", (await composer(page).locator(".sc2-text textarea").count()) === 1);
  await fillIf(composer(page).locator(".sc2-text textarea"), "Weekend market with music");
  await clickIf(composer(page).locator(".sc2-cta", { hasText: "Share story" })); await page.waitForTimeout(700);
  ok(width, "publish posts the existing contract with music_track", called("POST", /^\/api\/connect\/stories$/, /"music_track":"Happy beat"/));
  ok(width, "after publish: composer closed, Story live in the rail (You), zero-state prompt gone", (await composer(page).count()) === 0 && (await rail(page).locator('[data-story-music="empty"]').count()) === 0 && (await tile(page, "You").count()) === 1);
  await shot(page, `music-published-${width}`);
  ok(width, "zero-state: no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
  await ctx.close();

  // ---------- B. no active Stories → music creation state; normal composer → Music ----------
  // Expiry: the server lists active Stories only, so once the own active count is back to 0 (here: no Stories at all)
  // the creation state is shown again, replacing the blank empty card.
  STATE.stories = []; ({ ctx, page, errs } = await open(width));
  await goConnect(page);
  // PRODUCT DEFECT LEGACY-STORYMUSIC-01: with no active Stories the approved C01 rail shows only "Your story"; no music creation state replaces it.
  ok(width, "no active Stories (e.g. all expired): the music creation state replaces the blank empty card", (await rail(page).locator('[data-story-music="empty"]').count()) === 1 && (await rail(page).locator(".hsv-empty").count()) === 0);
  await openComposer(page);
  ok(width, "Create Story → composer has a Music step with suggested tracks + Find more songs", (await card(page).locator(".sc2-tt, .sc2-more").count()) === 5 && (await txt(card(page).locator(".sc2-more"))).includes("Find more songs"));
  ok(width, "Music step comes after Photo/Video in the composer", await page.evaluate(() => { const el = document.querySelector(".sc2"); if (!el) return false; const m = el.querySelector(".sc2-prev"), f = el.querySelector(".sc2-music"); return Boolean(m && f && (m.compareDocumentPosition(f) & Node.DOCUMENT_POSITION_FOLLOWING)); }));
  await clickIf(card(page).locator(".sc2-tt", { hasText: "Calm ambient" }));
  ok(width, "choosing a suggested track selects it", await trackOnChip(page, "Calm ambient"));
  await scrollIf(card(page)); await shot(page, `music-composer-${width}`);
  await clickIf(card(page).locator(".sc2-more")); await page.waitForTimeout(300);
  ok(width, "Find more songs from the composer opens the picker over it", (await picker(page).count()) === 1 && (await picker(page).locator('.hsm-row.is-selected[data-track="howdi-calm-ambient"]').count()) === 1);
  await clickIf(picker(page).locator('.hsm-row[data-track="howdi-festival-vibe"] .hsm-use')); await page.waitForTimeout(300);
  ok(width, "picking there updates the open composer (no new composer)", (await composer(page).count()) === 1 && (await trackOnChip(page, "Festival vibe")));
  ok(width, "music can be removed again (tap the chosen track)", (await clickIf(card(page).locator('.sc2-tt[aria-pressed="true"]'))) && (await composer(page).locator(".sc2-mchip").count()) === 0);
  { const ctl = await composer(page).locator(".sc2-music button, .sc2-cta").all(); const covered = []; const d = await page.locator(".howdi-dock-v2").boundingBox(); for (const b of ctl) { await b.scrollIntoViewIfNeeded(); const r = await b.boundingBox(); if (r && d && r.y + r.height > d.y + 1 && r.y < d.y + d.height - 1 && r.x + r.width > d.x && r.x < d.x + d.width && !(await onTop(b))) covered.push((await b.evaluate((el) => el.textContent || "")).trim().slice(0, 16)); } ok(width, "composer Music controls and Share are not covered by the floating dock", covered.length === 0, covered.join(",")); }
  ok(width, "composer: no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
  await ctx.close();

  // ---------- C. three own Stories + others: uninterrupted sequence, end card only after the final own Story ----------
  STATE.stories = [...OWN3, ...OTHERS]; ({ ctx, page, errs } = await open(width));
  await goConnect(page);
  ok(width, "own Stories active: no zero-state music prompt", (await page.locator("[data-story-music]").count()) === 0);
  await openRing(page, "You");
  const seen = []; const promptAt = [];
  for (let i = 0; i < 3; i++) { seen.push(await shown(page)); if (await page.locator("[data-story-music]").count()) promptAt.push(i); if (i < 2) { await clickIf(jy(page).locator(".jy-nav.next")); await page.waitForTimeout(250); } }
  ok(width, width >= 900 ? "own Stories play 1 → 2 → 3 with no prompt between them" : "phone viewer: own Stories 1 → 2 → 3 with no prompt between them", seen.join("|") === "Own story one|Own story two|Own story three" && promptAt.length === 0, seen.join("|"));
  if (width >= 900) {
    await clickIf(jy(page).locator(".jy-nav.prev")); await clickIf(jy(page).locator(".jy-nav.prev")); await page.waitForTimeout(200);
    ok(width, "story with music shows its ♫ track chip", (await txt(jy(page).locator(".jy-music"))).includes("Calm ambient"));
    for (let i = 0; i < 3; i++) { await clickIf(jy(page).locator(".jy-nav.next")); await page.waitForTimeout(i < 2 ? 200 : 300); }
  } else {
    await clickIf(jy(page).locator(".jy-nav.next")); await page.waitForTimeout(400);
  }
  ok(width, "after the final own Story: ‘Add another Story 🎵’ end card", (await endCard(page).count()) === 1 && (await txt(endCard(page).locator("h3"))).includes("Add another Story"));
  // PRODUCT DEFECT LEGACY-STORYMUSIC-06: the approved C03 end card (portal, z 2147481150) sits under the viewer's full-height .jy-nav tap zones (profile-v2.css: 35% wide, prev/next), so a tap on its controls reaches the viewer, not the card.
  ok(width, "end card controls sit above the floating dock",(await endSheet(page).locator(".hsm-more").count()) === 1 && (await onTop(endSheet(page).locator(".hsm-more"))) && (await onTop(endSheet(page).locator(".hsm-use").last())));
  ok(width, "end card: Create without music offered", (await endSheet(page).locator(".hsm-plain", { hasText: "Create without music" }).count()) === 1);
  await shot(page, `music-end-${width}`);
  if (width >= 900) {
    // PRODUCT DEFECT LEGACY-STORYMUSIC-03: the approved C03 end card has no "Next stories" action (ConnectHomeV2 does not pass onNextStories); same gap as LEGACY-STORIES-08.
    ok(width, "end card: suggested music (3) + Find more songs + Next stories", (await endSheet(page).locator(".hsm-row").count()) === 3 && (await endSheet(page).locator(".hsm-more").count()) === 1 && (await endSheet(page).locator(".hsm-plain", { hasText: "Next stories" }).count()) === 1);
    // The approved end card has no Previous; its × returns to the final own Story (the navigation step changed, the expected position did not).
    await clickIf(endSheet(page).locator(".hsm-end-close")); await page.waitForTimeout(200);
    ok(width, "Previous from the end card returns to the final own Story", (await shown(page)) === "Own story three" && (await endSheet(page).count()) === 0);
    await clickIf(jy(page).locator(".jy-nav.next")); await ready(endCard(page), 4000);
    // PRODUCT DEFECT LEGACY-STORYMUSIC-03: no "Next stories" action in the approved end card (same gap as above).
    await clickIf(endSheet(page).locator(".hsm-plain", { hasText: "Next stories" })); await page.waitForTimeout(300);
    ok(width, "Next stories continues to other people's Stories (no further prompt)", (await shown(page)) === "Sunday crochet vibes" && (await page.locator("[data-story-music]").count()) === 0);
    await clickIf(endSheet(page).locator(".hsm-end-close")); await closeJourney(page);
    await openRing(page, "Priya");
    ok(width, "other people's Stories are uninterrupted too (Priya's Story, no music prompt)", (await shown(page)) === "New pattern drop" && (await page.locator("[data-story-music]").count()) === 0);
    await closeJourney(page);
    await openRing(page, "You");
    for (let i = 0; i < 3; i++) { await clickIf(jy(page).locator(".jy-nav.next")); await page.waitForTimeout(250); }
    await ready(endCard(page), 4000);
    await clickIf(endSheet(page).locator(".hsm-more")); await page.waitForTimeout(300);
    // PRODUCT DEFECT LEGACY-STORYMUSIC-06: the tap on the end card's Find more songs is intercepted by the viewer's .jy-nav zone (see above).
    ok(width, "end card → Find more songs opens the picker",(await picker(page).count()) === 1);
    await clickIf(picker(page).locator('.hsm-row[data-track="howdi-soft-acoustic"] .hsm-use')); await page.waitForTimeout(300);
    // PRODUCT DEFECT LEGACY-STORYMUSIC-06: consequence of the end card being under the viewer tap zones; the picker never opens from the end card.
    ok(width, "end card pick → existing composer with the track",await trackOnChip(page, "Soft acoustic"));
  } else {
    // PRODUCT DEFECT LEGACY-STORYMUSIC-03: no "Next stories" action in the approved end card (same gap as LEGACY-STORIES-08).
    // PRODUCT DEFECT LEGACY-STORYMUSIC-06: the phone end card is under the same .jy-nav tap zones (see the desktop note); Next stories is also missing (LEGACY-STORYMUSIC-03).
    ok(width, "phone end card: suggested music, Find more songs, Next stories all above the dock",(await endSheet(page).locator(".hsm-row").count()) === 3 && (await endSheet(page).locator(".hsm-plain", { hasText: "Next stories" }).count()) === 1 && (await onTop(endSheet(page).locator(".hsm-more"))));
    await clickIf(endSheet(page).locator(".hsm-plain", { hasText: "Next stories" })); await page.waitForTimeout(400);
    ok(width, "phone: Next stories opens other people's Stories", (await endSheet(page).count()) === 0 && (await shown(page)) === "Sunday crochet vibes");
    await clickIf(endSheet(page).locator(".hsm-end-close")); await closeJourney(page);
    await openRing(page, "Aanya");
    ok(width, "phone: others' Story has no end card or music prompt", (await endSheet(page).count()) === 0 && (await page.locator("[data-story-music]").count()) === 0);
    await closeJourney(page);
  }
  await closeComposer(page); await closeJourney(page); await page.waitForTimeout(200);
  { const hit = await dockClear(page, "nav.ch-stories button"); ok(width, "Stories with music: scrolled to the end, the floating dock covers no control", hit.length === 0, hit.join(",")); }
  { const m = CALLS.filter((c) => /music|song/i.test(c.p)); ok(width, "no remote music/provider requests", m.length === 0, m.map((c) => c.p).slice(0, 3).join(",")); }
  ok(width, "sequence: no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
  await ctx.close();
}
await browser.close(); await server.close();
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(results.join("\n")); console.log(`\n${results.length - failed}/${results.length} passed`);
console.log(consoleErrors.length ? `\nconsole errors:\n${consoleErrors.join("\n")}` : "\nconsole errors: none");
process.exit(failed || consoleErrors.length ? 1 : 0);
