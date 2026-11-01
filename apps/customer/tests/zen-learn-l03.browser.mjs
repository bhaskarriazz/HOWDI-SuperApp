// Zen Learn L03 regression L1–L10 — test only (no product change). Same harness conventions as zen-states.browser.mjs.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const DIST = path.resolve(process.env.DIST || fileURLToPath(new URL("../dist", import.meta.url)));
const SHOTS = process.env.SHOTS || "";
const MIME = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".ico": "image/x-icon", ".webmanifest": "application/manifest+json" };
const srv = http.createServer((req, res) => { let p = path.join(DIST, decodeURIComponent(new URL(req.url, "http://x").pathname)); if (!p.startsWith(DIST) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(DIST, "index.html"); res.writeHead(200, { "Content-Type": MIME[path.extname(p)] || "application/octet-stream", "Cache-Control": "no-store" }); fs.createReadStream(p).pipe(res); });
await new Promise((r) => srv.listen(0, "127.0.0.1", r)); const BASE = `http://127.0.0.1:${srv.address().port}`;
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const results = []; const ok = (w, n, c, x = "") => results.push(`${c ? "PASS" : "FAIL"}  [${w}] ${n}${x ? `  — ${x}` : ""}`);
const USER = { full_name: "Asha Rao", public_username: "asha", id: 7 };
const ago = (m) => new Date(Date.now() - m * 60000).toISOString(); const ahead = (m) => new Date(Date.now() + m * 60000).toISOString();

// ---- synthetic data (shapes of the real endpoints) ----
const order = (over = {}) => ({ id: "11111111-1111-4111-8111-111111111111", order_number: "HW-2481", status: "PLACED", payment_status: "PENDING", payment_method: "UPI", grand_total: 650, created_at: ago(120), items: [{ id: "i1", product_name: "Crochet tote bag", quantity: 1, unit_price: 650, line_total: 650 }], shipments: [], delivery_resolution: { issues: [], events: [] }, ...over });
const issue = (over = {}) => ({ exception_id: 9, type: "NDR", title: "Delivery attempt missed", status: "OPEN", opened_at: ago(60), customer_action: null, next_attempt_at: null, actions: ["REATTEMPT", "CONFIRM_ADDRESS", "CONTACT_ME"], help_text: "", ...over });
const fare = (o = {}) => ({ base: 7300, scheduled: 0, service: 500, total: 7800, currency: "INR", unit: "paise", basis: "Fixed preview pilot fare", ...o });
const ride = (over = {}, q = {}) => ({ code: "HR-A1B2C3D4E5F60718", state: "requested", matching: "no_eligible_driver", side: "customer", customer: "asha", driver: null, pickup: "Hanamkonda Chowrasta", destination: "Bhadrakali Temple", customer_consent: false, driver_consent: false, consent_fields: ["public_handle"], reason: null, payment_state: "pending", ledger: [], offer_expires_at: null, preview: true, quote: { mode: "instant", scheduled_at: ago(25), zone: "Warangal preview", vehicle_class: "Auto", accessibility: "none", payment: "hpay_test", fare: fare(), cancellation: "Preview: cancellation is free.", expires_at: ahead(2), ...q }, ...over });
const MODES = [{ name: "Bike", enabled: false }, { name: "Auto", enabled: true }, { name: "Cab", enabled: true }, { name: "Women Special", enabled: false }];
const course = (o = {}) => ({ public_key: "CRS-AAAAAAAAAAA1", title: "Crochet basics", category: "Crafts", level: "Beginner", language: "Telugu", minutes: 120, price: 0, free: true, image: null, lessons: 12, learners: 40, teacher: { public_username: "sunitha", display_name: "Sunitha" }, by_howdi: false, enrolled: true, progress: 100, ...o });
const cert = { code: "HOWDI-3F2A9C1B7D", issued_at: "2026-10-12T09:00:00.000Z", status: "active" };
const lesson = { public_key: "LSN-AAAAAAAAAAA5", title: "Magic ring", type: "video", minutes: 9, body: "Make a loop\nPull the yarn through", media: null, number: 5, of: 12, done: false, can_complete: true, course: { public_key: "CRS-AAAAAAAAAAA1", title: "Crochet basics" }, prev: null, next: "LSN-AAAAAAAAAAA6", progress: 33 };

// ---- one mock API per scenario: (req) => {status?, json} | undefined ----
const shopApi = (o, policy, cancel) => ({ path, method }) => {
  if (path === "/api/orders/me") return { json: { status: "success", orders: [o] } };
  if (path === `/api/orders/${o.id}`) return { json: { status: "success", order: o } };
  if (/action-policy$/.test(path)) return { json: { status: "success", policy: { cancellation_allowed: true, cancellation_mode: "DIRECT", reasons: [], shipments: [], ...policy } } };
  if (/\/cancel$/.test(path) && method === "POST") return cancel ? cancel() : { json: { status: "success", mode: "DIRECT", message: "Order cancelled" } };
  if (/\/returns\/status$/.test(path)) return { json: { status: "success", eligibility: globalThis.__retEligible ? { eligible: true, eligible_items: [{ order_item_id: "1", product_name: "Crochet tote bag", remaining_quantity: 1 }] } : { eligible_items: [], message: "Nothing can be returned yet." } } };
  if (/delivery-exceptions\/9\/action$/.test(path) && method === "POST") return { status: 202, json: { status: "success", resolution: { ok: true, action: "REATTEMPT", status: "ACKNOWLEDGED", next_attempt_at: ahead(1440), message: "Reattempt request recorded." } } };
};
const moveApi = (rides, extra) => (req) => { const { path, method } = req;
  if (path === "/api/v8/rides/config") return { json: { zone: "Warangal preview", classes: ["Auto", "Cab"], preview: true, modes: MODES } };
  if (path === "/api/v8/rides" && method === "GET") return { json: { applications: [], rides, offers: [], notices: [] } };
  const e = extra && extra(req); if (e) return e;
  if (path === "/api/v8/rides/quote" && method === "POST") { const b = req.body || {}; return { json: { code: `RQ-${b.vehicle_class}`, ...b, fare: fare(b.vehicle_class === "Cab" ? { base: 8000, total: 8500 } : {}), expires_at: ahead(2), cancellation: "Preview: cancellation is free." } }; }
};
const learnApi = ({ path }) => {
  if (path === "/api/v8/learn/me") return { json: { active: [course({ public_key: "CRS-BBBBBBBBBBB2", title: "Amigurumi toys", progress: 0 })], completed: [{ ...course(), certificate: cert }], teacher: false } };
  if (path === "/api/v8/learn/courses/CRS-AAAAAAAAAAA1") return { json: { course: { ...course(), modules: [], certificate_enabled: true, done_count: 12, certificate: cert, next_lesson: null } } };
  if (path === "/api/v8/learn/lessons/LSN-AAAAAAAAAAA5") return { json: { lesson } };
  if (path === "/api/v8/learn/lessons/LSN-AAAAAAAAAAA5/complete") return { json: { done: true, progress: 100, completed: true, certificate: cert, certificate_new: true, next: null } };
};
const seedDraft = () => { try { const r = indexedDB.open("howdi-vibe-drafts", 1); r.onupgradeneeded = () => r.result.createObjectStore("drafts"); r.onsuccess = () => { r.result.transaction("drafts", "readwrite").objectStore("drafts").put({ owner: "7", media: { name: "sunday.png", type: "image/png", size: 68, dataUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwIAMCbHYQAAAABJRU5ErkJggg==" }, topic: "Crochet", caption: "Sunday crochet loops", remix: true, download: false, source: "upload", at: Date.now() }, "draft:v2:7"); }; } catch { /* no IDB */ } }; // Q-010-R2 N3: the composer's real owner-scoped key and record (VibeCreateV2 draftKeyOf), USER.id 7

async function open({ width, api, user = USER, init }) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } }); const page = await ctx.newPage(); const errs = []; const writes = []; const cons = []; const failed = [];
  // Batch 0 (23 Oct): returning visitor. Since the approved Auth V2 journey (8477124) a first open shows Welcome 02–04 before Home;
  // that path is covered by howdi-auth.browser.mjs and auth-v2/onboarding-journey.browser.mjs.
  await page.addInitScript(() => { try { localStorage.setItem("howdiWelcomeSeen", "1"); } catch { /* storage blocked */ } });
  page.on("console", (m) => { if (m.type() === "error") cons.push(m.text()); }); page.on("requestfailed", (r) => { if (!/fonts\.g/.test(r.url())) failed.push(`${r.method()} ${new URL(r.url()).pathname} ${r.failure()?.errorText || ""}`); }); page.on("response", (r) => { if (r.status() >= 400 && r.url().startsWith("http://localhost:5000/")) failed.push(`${r.request().method()} ${new URL(r.url()).pathname} ${r.status()}`); });
  page.on("pageerror", (e) => errs.push(e.message));
  await page.addInitScript(() => { try { localStorage.setItem("howdiIntroSeen", "1"); } catch { /* */ } });
  if (user) await page.addInitScript((u) => { try { if (!sessionStorage.getItem("s")) { localStorage.setItem("howdiUser", JSON.stringify(u)); localStorage.setItem("howdiSessionToken", "t"); sessionStorage.setItem("s", "1"); } } catch { /* */ } }, user);
  if (init) await page.addInitScript(init);
  await page.route(/fonts\.googleapis|fonts\.gstatic/, (r) => r.abort());
  await page.route(/^http:\/\/localhost:5000\//, async (route) => {
    const req = route.request(); const u = new URL(req.url()); const method = req.method(); let body; try { body = req.postData() ? JSON.parse(req.postData()) : undefined; } catch { body = undefined; }
    if (method !== "GET" && !/presence|profile\/me\/settings/.test(u.pathname)) writes.push(`${method} ${u.pathname}`); // shell housekeeping writes are not what these checks are about
    const r = api && (await api({ method, path: u.pathname, query: u.searchParams, body }));
    if (r && r.abort) return route.abort("failed");
    if (r) return route.fulfill({ status: r.status || 200, contentType: "application/json", body: JSON.stringify(r.json) });
    if (u.pathname === "/api/profile/me") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: "success", user, profile: user }) });
    if (/presence\/(heartbeat|offline)$/.test(u.pathname)) return route.fulfill({ status: 200, contentType: "application/json", body: '{"status":"success"}' });
    return route.fulfill({ status: 404, contentType: "application/json", body: '{"status":"error","message":"not mocked"}' });
  });
  await page.goto(`${BASE}/`); await page.locator(".howdi-dock-v2").waitFor({ timeout: 20000 });
  return { ctx, page, errs, writes, cons, failed };
}
const deep = async (page, hash, id) => { await page.evaluate((h) => { window.location.hash = h; }, hash); await page.locator(`[data-testid="${id}"]`).first().waitFor({ timeout: 15000 }).catch(() => {}); await page.waitForTimeout(700); };
const on = (page, id) => page.locator(`[data-testid="${id}"]`).first();
const visible = async (page, id) => (await on(page, id).count()) > 0 && await page.evaluate((i) => { const el = document.querySelector(`[data-testid="${i}"]`); if (!el) return false; const vis = (e) => { const b = e.getBoundingClientRect(); return b.width > 2 && b.height > 2; }; return vis(el) || [...el.querySelectorAll(".zk-page")].some(vis); }, id);
const text = (page, id) => on(page, id).innerText().catch(() => "");
const shot = async (page, w, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${name}-${w}.png`) }); } };
const btn = (page, id, label) => on(page, id).getByRole("button", { name: label, exact: false }).first();


// ---- Learn L03 regression L1–L10 (TEST ONLY — no product change). Records POST counts, console errors, failed requests per scenario. ----
const course1 = (o = {}) => ({ public_key: "CRS-AAAAAAAAAAA1", title: "Crochet basics", category: "Crafts", level: "Beginner", language: "Telugu", minutes: 120, price: 0, free: true, image: null, lessons: 12, learners: 40, teacher: { public_username: "sunitha", display_name: "Sunitha" }, by_howdi: false, enrolled: true, progress: 100, modules: [{ lessons: [{ public_key: "LSN-AAAAAAAAAAA5", title: "Magic ring", minutes: 9, done: false, locked: false }] }], certificate_enabled: true, done_count: 11, certificate: null, next_lesson: "LSN-AAAAAAAAAAA5", ...o });
const lsn = (o = {}) => ({ public_key: "LSN-AAAAAAAAAAA5", title: "Magic ring", type: "video", minutes: 9, body: "Make a loop\nPull the yarn through", media: null, number: 5, of: 12, done: false, can_complete: true, course: { public_key: "CRS-AAAAAAAAAAA1", title: "Crochet basics" }, prev: null, next: "LSN-AAAAAAAAAAA6", progress: 33, ...o });
const COMPLETE = "/api/v8/learn/lessons/LSN-AAAAAAAAAAA5/complete";
const mk = ({ lesson = lsn(), courseRec = course1(), completes }) => { let n = 0; return ({ path, method }) => {
  if (path === "/api/v8/learn/lessons/LSN-AAAAAAAAAAA5") return { json: { lesson } };
  if (/\/api\/v8\/learn\/lessons\/LSN-AAAAAAAAAAA6$/.test(path)) return { json: { lesson: lsn({ public_key: "LSN-AAAAAAAAAAA6", title: "Single crochet", number: 6 }) } };
  if (path === "/api/v8/learn/courses/CRS-AAAAAAAAAAA1") return { json: { course: courseRec } };
  if (path === "/api/v8/learn/me") return { json: { active: [{ ...course1(), progress: 33 }], completed: [], teacher: false } };
  if (path === "/api/v8/learn/courses") return { json: { items: [{ ...course1(), enrolled: false }], categories: [] } };
  if (path === COMPLETE && method === "POST") return completes ? completes(++n) : { json: { done: true, completed: false, next: "LSN-AAAAAAAAAAA6" } };
}; };
const cert1 = { code: "HOWDI-3F2A9C1B7D", issued_at: "2026-10-12T09:00:00.000Z", status: "active" };
const enterSignedOut = async (page) => { await deep(page, "zenmod=learn&zen=L01", "L01"); await on(page, "L01").getByText("Crochet basics").first().click(); await page.locator('[data-testid="L04"]').first().waitFor({ timeout: 15000 }).catch(() => {}); await page.waitForTimeout(700); await on(page, "L04").getByText("Magic ring").first().click(); await page.locator('[data-testid="L03"]').first().waitFor({ timeout: 15000 }).catch(() => {}); await page.waitForTimeout(900); };
const tryIt = (page) => on(page, "L03").getByRole("button", { name: /I tried it|Join to continue/ }).first();
const rows = [];
const rec = (w, id, name, o, extra) => { rows.push({ w, id, name, posts: o.writes.filter((x) => /\/complete$/.test(x)).length, otherWrites: o.writes.filter((x) => !/\/complete$/.test(x)).length, pageErrors: o.errs.length, consoleNonResource: o.cons.filter((c) => !/Failed to load resource/.test(c)).length, consoleResource404: o.cons.filter((c) => /Failed to load resource/.test(c)).length, failedLearnReq: o.failed.filter((f) => /v8\/learn/.test(f)).length, failedLearn: o.failed.filter((f) => /v8\/learn/.test(f)).join(" ; "), failedShellNoise: o.failed.filter((f) => !/v8\/learn/.test(f)).length, ...extra }); };
// L03 takes its code from navigation params (hash deep links carry none), so every scenario enters the way a learner does: Learn home → "Start" on today's next step.
const enter = async (page) => { await deep(page, "zenmod=learn&zen=L01", "L01"); await on(page, "L01").getByRole("button", { name: /Start/ }).first().click(); await page.locator('[data-testid="L03"]').first().waitFor({ timeout: 15000 }).catch(() => {}); await page.waitForTimeout(900); };
for (const width of (process.env.WIDTHS || "390,768,1280,1440").split(",").map(Number)) {
  { // L1 completion without certificate (course finished, certificate not offered)
    const o = await open({ width, api: mk({ courseRec: course1({ certificate_enabled: false }), completes: () => ({ json: { done: true, progress: 100, completed: true, certificate: null, next: null } }) }) });
    await enter(o.page); await tryIt(o.page).click(); await o.page.waitForTimeout(900); const t = await text(o.page, "R12");
    ok(width, "L1 completion without certificate → R12 'Well done', 1 POST, no certificate tile", await visible(o.page, "R12") && /Well done/.test(t) && o.writes.filter((x) => /complete$/.test(x)).length === 1 && !/HOWDI-3F2A9C1B7D/.test(t), t.replace(/\n+/g, " | ").slice(0, 160)); await shot(o.page, width, "L1"); rec(width, "L1", "completion without certificate", o); await o.ctx.close(); }
  { // L2 failed completion (500) → stays on L03, one POST, button usable again, message shown
    const o = await open({ width, api: mk({ completes: () => ({ status: 500, json: { status: "error", message: "boom" } }) }) });
    await enter(o.page); await tryIt(o.page).click(); await o.page.waitForTimeout(900);
    ok(width, "L2 500 on complete → still on L03, 1 POST, button re-enabled, no R12", await visible(o.page, "L03") && !(await visible(o.page, "R12")) && !(await tryIt(o.page).isDisabled()) && o.writes.filter((x) => /complete$/.test(x)).length === 1); await shot(o.page, width, "L2"); rec(width, "L2", "failed completion 500", o); await o.ctx.close(); }
  { // L3 retry after failure → second POST succeeds
    const o = await open({ width, api: mk({ completes: (n) => (n === 1 ? { status: 500, json: { status: "error", message: "boom" } } : { json: { done: true, progress: 100, completed: true, certificate: cert1, certificate_new: true, next: null } }) }) });
    await enter(o.page); await tryIt(o.page).click(); await o.page.waitForTimeout(700); await tryIt(o.page).click(); await o.page.waitForTimeout(900);
    ok(width, "L3 retry after a 500 → exactly 2 POSTs, then R12", await visible(o.page, "R12") && o.writes.filter((x) => /complete$/.test(x)).length === 2); await shot(o.page, width, "L3"); rec(width, "L3", "retry after failure", o); await o.ctx.close(); }
  { // L4 uncertain write (network abort) → stays on L03, 1 POST, can retry
    const o = await open({ width, api: mk({ completes: () => ({ abort: true }) }) });
    await enter(o.page); await tryIt(o.page).click(); await o.page.waitForTimeout(900);
    ok(width, "L4 aborted POST → stays on L03, 1 POST attempted, button re-enabled", await visible(o.page, "L03") && !(await visible(o.page, "R12")) && !(await tryIt(o.page).isDisabled()) && o.writes.filter((x) => /complete$/.test(x)).length === 1); await shot(o.page, width, "L4"); rec(width, "L4", "uncertain write (abort)", o); await o.ctx.close(); }
  { // L5 4xx conflict (409)
    const o = await open({ width, api: mk({ completes: () => ({ status: 409, json: { status: "error", message: "Lesson already completed" } }) }) });
    await enter(o.page); await tryIt(o.page).click(); await o.page.waitForTimeout(900);
    ok(width, "L5 409 → stays on L03, 1 POST, no R12", await visible(o.page, "L03") && !(await visible(o.page, "R12")) && o.writes.filter((x) => /complete$/.test(x)).length === 1); await shot(o.page, width, "L5"); rec(width, "L5", "4xx conflict 409", o); await o.ctx.close(); }
  { // L6 certificate issued: R12 → View certificate → L08 (course record carries the certificate)
    const o = await open({ width, api: mk({ courseRec: course1({ certificate: cert1, done_count: 12, progress: 100 }), completes: () => ({ json: { done: true, progress: 100, completed: true, certificate: cert1, certificate_new: true, next: null } }) }) });
    await enter(o.page); await tryIt(o.page).click(); await o.page.waitForTimeout(900); const t = await text(o.page, "R12");
    const r12 = await visible(o.page, "R12") && /HOWDI-3F2A9C1B7D|CERTIFICATE/i.test(t); await shot(o.page, width, "L6-R12");
    await on(o.page, "R12").getByText("View certificate").first().click().catch(() => {}); await o.page.waitForTimeout(700);
    ok(width, "L6 certificate issued: R12 shows it and 'View certificate' reaches L08, 1 POST", r12 && await visible(o.page, "L08") && o.writes.filter((x) => /complete$/.test(x)).length === 1); await shot(o.page, width, "L6-L08"); rec(width, "L6", "certificate issued R12→L08", o); await o.ctx.close(); }
  { // L6b DEFECT PROBE: newly issued certificate in the POST response, but the course record read afterwards has no certificate yet
    const o = await open({ width, api: mk({ courseRec: course1({ certificate: null }), completes: () => ({ json: { done: true, progress: 100, completed: true, certificate: cert1, certificate_new: true, next: null } }) }) });
    await enter(o.page); await tryIt(o.page).click(); await o.page.waitForTimeout(900); const t = await text(o.page, "R12");
    const canView = (await on(o.page, "R12").getByText("View certificate").count()) > 0; await shot(o.page, width, "L6b-R12");
    if (canView) { await on(o.page, "R12").getByText("View certificate").first().click().catch(() => {}); await o.page.waitForTimeout(600); }
    ok(width, "L6b (probe) certificate in POST response but absent on course record → L08 still reachable", canView && await visible(o.page, "L08"), `R12 text: ${t.replace(/\n+/g, " | ").slice(0, 140)}; viewCertificate=${canView}`); rec(width, "L6b", "probe: cert in POST, not on course record", o, { reachedL08: canView && await visible(o.page, "L08") }); await o.ctx.close(); }
  { // L7 non-final lesson → next lesson, 1 POST
    const o = await open({ width, api: mk({ completes: () => ({ json: { done: true, progress: 50, completed: false, next: "LSN-AAAAAAAAAAA6" } }) }) });
    await enter(o.page); await tryIt(o.page).click(); await o.page.waitForTimeout(1000); const t = await text(o.page, "L03");
    ok(width, "L7 non-final lesson → opens the next lesson, 1 POST, no R12", /Single crochet/.test(t) && !(await visible(o.page, "R12")) && o.writes.filter((x) => /complete$/.test(x)).length === 1); await shot(o.page, width, "L7"); rec(width, "L7", "non-final lesson", o); await o.ctx.close(); }
  { // L8 already-done lesson → no POST
    const o = await open({ width, api: mk({ lesson: lsn({ done: true }) }) });
    await enter(o.page); await tryIt(o.page).click(); await o.page.waitForTimeout(1000);
    ok(width, "L8 already-done lesson → 0 POSTs, moves on", o.writes.filter((x) => /complete$/.test(x)).length === 0); await shot(o.page, width, "L8"); rec(width, "L8", "already-done lesson", o); await o.ctx.close(); }
  { // L9 signed out (preview lesson, cannot complete) → 0 POSTs
    const o = await open({ width, api: mk({ lesson: lsn({ can_complete: false }) }), user: null });
    await enterSignedOut(o.page); const label = await tryIt(o.page).innerText().catch(() => ""); await tryIt(o.page).click().catch(() => {}); await o.page.waitForTimeout(900);
    ok(width, "L9 signed out → 'Join to continue', 0 POSTs", /Join to continue/.test(label) && o.writes.filter((x) => /complete$/.test(x)).length === 0, label); await shot(o.page, width, "L9"); rec(width, "L9", "signed out / cannot complete", o); await o.ctx.close(); }
  { // L10 R11 video error → no POST
    const o = await open({ width, api: mk({ lesson: lsn({ media: "/missing-video.mp4" }) }) });
    await enter(o.page); await o.page.getByRole("button", { name: "Play video" }).first().click().catch(() => {}); await o.page.waitForTimeout(2500);
    ok(width, "L10 video fails to load → R11 download/error screen, 0 POSTs", await visible(o.page, "R11") && o.writes.filter((x) => /complete$/.test(x)).length === 0); await shot(o.page, width, "L10"); rec(width, "L10", "video error → R11", o); await o.ctx.close(); }
}
await browser.close(); await new Promise((r) => srv.close(r));
const failedN = results.filter((x) => x.startsWith("FAIL")).length;
console.log(results.join("\n")); console.log(`\n${results.length - failedN}/${results.length} passed`);
console.log("\nMETRICS\n" + JSON.stringify(rows));
process.exit(failedN ? 1 : 0);
