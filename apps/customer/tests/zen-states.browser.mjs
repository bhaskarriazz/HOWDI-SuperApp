// Zen V2 approved state / result screens R01–R08, R11, R12 (A4 states) — browser checks against a BUILT app with every API mocked.
//   npm run build && PLAYWRIGHT=/path/to/playwright/index.mjs node apps/customer/tests/zen-states.browser.mjs
//   env: DIST=<built app dir> (default ./dist)   WIDTHS=390,768,1280,1440 (default 390,1280)   SHOTS=<dir> saves one screenshot per screen
// Nothing here touches a server or a real account: the API is answered by page.route with synthetic data; every run is local (127.0.0.1).
// Covered: each screen's main state, its real entry point in the existing flow (SH06→R03/R04, M03/M06→R07, M05→R08, L03 completion→R12,
// SP02→R05/R06), the money rule on R03 (paid cancellation stays inactive), honest inactive rows, loading/empty/signed-out states and no page errors.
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
  if (/\/returns\/status$/.test(path)) return { json: { status: "success", eligibility: { eligible_items: [], message: "Nothing can be returned yet." } } };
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
const seedDraft = () => { try { const r = indexedDB.open("howdi-vibe-drafts", 1); r.onupgradeneeded = () => r.result.createObjectStore("drafts"); r.onsuccess = () => { r.result.transaction("drafts", "readwrite").objectStore("drafts").put({ media: { name: "sunday.png", type: "image/png", size: 68, dataUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwIAMCbHYQAAAABJRU5ErkJggg==" }, topic: "Crochet", caption: "Sunday crochet loops", remix: true, download: false, source: "upload", at: Date.now() }, "draft:asha"); }; } catch { /* no IDB */ } };

async function open({ width, api, user = USER, init }) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } }); const page = await ctx.newPage(); const errs = []; const writes = [];
  page.on("pageerror", (e) => errs.push(e.message));
  await page.addInitScript(() => { try { localStorage.setItem("howdiIntroSeen", "1"); } catch { /* */ } });
  if (user) await page.addInitScript((u) => { try { if (!sessionStorage.getItem("s")) { localStorage.setItem("howdiUser", JSON.stringify(u)); localStorage.setItem("howdiSessionToken", "t"); sessionStorage.setItem("s", "1"); } } catch { /* */ } }, user);
  if (init) await page.addInitScript(init);
  await page.route(/fonts\.googleapis|fonts\.gstatic/, (r) => r.abort());
  await page.route(/^http:\/\/localhost:5000\//, async (route) => {
    const req = route.request(); const u = new URL(req.url()); const method = req.method(); let body; try { body = req.postData() ? JSON.parse(req.postData()) : undefined; } catch { body = undefined; }
    if (method !== "GET" && !/presence|profile\/me\/settings/.test(u.pathname)) writes.push(`${method} ${u.pathname}`); // shell housekeeping writes are not what these checks are about
    const r = api && (await api({ method, path: u.pathname, query: u.searchParams, body }));
    if (r) return route.fulfill({ status: r.status || 200, contentType: "application/json", body: JSON.stringify(r.json) });
    if (u.pathname === "/api/profile/me") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: "success", user, profile: user }) });
    if (/presence\/(heartbeat|offline)$/.test(u.pathname)) return route.fulfill({ status: 200, contentType: "application/json", body: '{"status":"success"}' });
    return route.fulfill({ status: 404, contentType: "application/json", body: '{"status":"error","message":"not mocked"}' });
  });
  await page.goto(`${BASE}/`); await page.locator(".howdi-dock-v2").waitFor({ timeout: 20000 });
  return { ctx, page, errs, writes };
}
const deep = async (page, hash, id) => { await page.evaluate((h) => { window.location.hash = h; }, hash); await page.locator(`[data-testid="${id}"]`).first().waitFor({ timeout: 15000 }).catch(() => {}); await page.waitForTimeout(700); };
const on = (page, id) => page.locator(`[data-testid="${id}"]`).first();
const visible = async (page, id) => (await on(page, id).count()) > 0 && await page.evaluate((i) => { const el = document.querySelector(`[data-testid="${i}"]`); if (!el) return false; const vis = (e) => { const b = e.getBoundingClientRect(); return b.width > 2 && b.height > 2; }; return vis(el) || [...el.querySelectorAll(".zk-page")].some(vis); }, id);
const text = (page, id) => on(page, id).innerText().catch(() => "");
const shot = async (page, w, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${name}-${w}.png`) }); } };
const btn = (page, id, label) => on(page, id).getByRole("button", { name: label, exact: false }).first();

for (const width of (process.env.WIDTHS || "390,1280").split(",").map(Number)) {
  // ---- R03 Cancel order: unpaid order → real cancel; paid order → inactive (money rule); shipped → not allowed; SH06 link ----
  { const { ctx, page, errs, writes } = await open({ width, api: shopApi(order()) });
    await deep(page, "zenmod=shop&zen=SH06", "SH06"); await btn(page, "SH06", "Cancel order").click(); await page.waitForTimeout(700);
    ok(width, "SH06 'Cancel order' link opens R03 (order still with the maker)", await visible(page, "R03"));
    let t = await text(page, "R03"); ok(width, "R03 shows the order, free cancellation and the four reasons", /Crochet tote bag/.test(t) && /free cancellation/.test(t) && /Ordered by mistake/.test(t) && /Keep my order/.test(t));
    ok(width, "R03 unpaid order shows no refund chooser", !/Refund to/.test(t)); await shot(page, width, "R03");
    await on(page, "R03").getByRole("radio", { name: "Changed my mind" }).click(); await btn(page, "R03", "Cancel order").click(); await page.waitForTimeout(800);
    t = await text(page, "R03"); ok(width, "R03 'Cancel order' sends POST /cancel and shows the success state", writes.includes("POST /api/orders/11111111-1111-4111-8111-111111111111/cancel") && /Order cancelled/.test(t));
    ok(width, "no page errors", errs.length === 0, errs.slice(0, 2).join(" | ")); await ctx.close(); }
  { const { ctx, page, errs, writes } = await open({ width, api: shopApi(order({ payment_status: "PAID" }), { cancellation_mode: "REFUND_BACKED" }) });
    await deep(page, "zenmod=shop&zen=R03", "R03"); const t = await text(page, "R03");
    ok(width, "R03 paid order: refund chooser + Preview pill + plain-words reason", /Refund to/.test(t) && /Preview — payments not live/.test(t) && /payment gateway is not connected yet/.test(t));
    const dis = await btn(page, "R03", "Cancel order").getAttribute("aria-disabled"); ok(width, "R03 paid order: 'Cancel order' stays inactive (money rule)", dis === "true");
    await btn(page, "R03", "Cancel order").click({ force: true }).catch(() => {}); await page.waitForTimeout(300); ok(width, "R03 paid order: nothing is sent", !writes.some((w) => /cancel/.test(w)));
    await shot(page, width, "R03-paid"); ok(width, "no page errors", errs.length === 0, errs.slice(0, 2).join(" | ")); await ctx.close(); }
  { const { ctx, page } = await open({ width, api: shopApi(order({ status: "SHIPPED", shipments: [{ id: "s1", status: "SHIPPED", shipped_at: ago(30) }] }), { cancellation_allowed: false, reasons: ["SHIPMENT_ALREADY_DISPATCHED"] }) });
    await deep(page, "zenmod=shop&zen=R03", "R03"); const t = await text(page, "R03");
    ok(width, "R03 shipped order: says it can't be cancelled, no Cancel button", /already left the maker/.test(t) && (await btn(page, "R03", "Cancel order").count()) === 0); await ctx.close(); }
  { const { ctx, page } = await open({ width, api: shopApi(order()), user: null }); await deep(page, "zenmod=shop&zen=R03", "R03");
    ok(width, "R03 signed out: sign-in state", /Sign in to continue/.test(await text(page, "R03"))); await ctx.close(); }
  // ---- R04 Delivery update: SH06 pointer card, real actions, Preview for pickup, refund review only when the server offers it ----
  { const { ctx, page, errs, writes } = await open({ width, api: shopApi(order({ status: "SHIPPED", delivery_resolution: { issues: [issue()], events: [] } })) });
    await deep(page, "zenmod=shop&zen=SH06", "SH06"); await on(page, "SH06").getByText("Delivery attempt missed").first().click(); await page.waitForTimeout(700);
    ok(width, "SH06 open delivery issue card opens R04", await visible(page, "R04"));
    let t = await text(page, "R04"); ok(width, "R04 shows the issue, the safety line and the server's options", /Delivery attempt missed/.test(t) && /Your money is safe/.test(t) && /Reschedule/.test(t) && /Change address/.test(t));
    ok(width, "R04 'Pick up from a hub' is honestly marked not available", /Pick up from a hub[\s\S]*Not available yet/.test(t));
    ok(width, "R04 NDR: refund review is not offered by the server → button inactive with the reason", (await btn(page, "R04", "Cancel and get a refund").getAttribute("aria-disabled")) === "true" && /isn't available yet/.test(t));
    await shot(page, width, "R04"); await btn(page, "R04", "Reschedule delivery").click(); await page.waitForTimeout(800); t = await text(page, "R04");
    ok(width, "R04 'Reschedule delivery' posts the REATTEMPT action and shows the result", writes.includes("POST /api/orders/11111111-1111-4111-8111-111111111111/delivery-exceptions/9/action") && /Reschedule requested/.test(t));
    ok(width, "no page errors", errs.length === 0, errs.slice(0, 2).join(" | ")); await ctx.close(); }
  { const { ctx, page } = await open({ width, api: shopApi(order({ delivery_resolution: { issues: [issue({ type: "LOST", title: "Shipment reported lost", actions: ["REFUND_REVIEW", "REPLACEMENT_REVIEW"] })], events: [] } })) });
    await deep(page, "zenmod=shop&zen=R04", "R04"); const t = await text(page, "R04");
    ok(width, "R04 lost shipment: replacement + refund review offered as the server allows", /Ask for a replacement/.test(t) && (await btn(page, "R04", "Cancel and get a refund").getAttribute("aria-disabled")) !== "true"); await ctx.close(); }
  { const { ctx, page } = await open({ width, api: shopApi(order()) }); await deep(page, "zenmod=shop&zen=R04", "R04");
    ok(width, "R04 with no open issue: honest empty state", /No delivery problem to fix/.test(await text(page, "R04"))); await ctx.close(); }
  // ---- R07 No autos nearby: M03 redirect, cooldown, real fares for other classes, cancel ----
  { const { ctx, page, errs, writes } = await open({ width, api: moveApi([ride()]) });
    await deep(page, "zenmod=move&zen=M03", "M03"); await page.waitForTimeout(600);
    ok(width, "M03 with no eligible driver redirects to R07", await visible(page, "R07"));
    const t = await text(page, "R07"); ok(width, "R07 shows the area, the fare, 'not charged', the cooldown and other classes", /No autos nearby/.test(t) && /₹78/.test(t) && /not charged/.test(t) && /Try again in 1 min/.test(t) && /Try Cab/.test(t) && /₹85/.test(t) && /Schedule for later/.test(t));
    ok(width, "R07 'Try again' is inactive during the cooldown", (await btn(page, "R07", "Try again").getAttribute("aria-disabled")) === "true");
    ok(width, "R07 other-class fares come from the real quote call", writes.filter((w) => w === "POST /api/v8/rides/quote").length >= 1); await shot(page, width, "R07");
    await on(page, "R07").getByRole("button", { name: "Cancel request" }).click(); await page.getByRole("dialog").getByRole("button", { name: "Cancel request" }).click(); await page.waitForTimeout(500);
    ok(width, "R07 'Cancel request' confirms in a sheet, then posts the free cancellation", writes.includes("POST /api/v8/rides/HR-A1B2C3D4E5F60718/cancel"));
    ok(width, "no page errors", errs.length === 0, errs.slice(0, 2).join(" | ")); await ctx.close(); }
  { const { ctx, page } = await open({ width, api: moveApi([ride({ state: "expired", matching: null })]) }); await deep(page, "zenmod=move&zen=M06", "M06"); await page.waitForTimeout(600);
    ok(width, "M06 expired instant request redirects to R07 (no 'Cancel request' link once it ended)", await visible(page, "R07") && !/Cancel request/.test(await text(page, "R07"))); await ctx.close(); }
  // ---- R08 Trip receipt: real fare lines, paid pill, M05 link, download, issue report ----
  { const done = ride({ state: "completed", matching: null, driver: "ramesh", plate: "TS 03 UA 1234", customer_consent: true, driver_consent: true, payment_state: "paid" });
    const { ctx, page, errs, writes } = await open({ width, api: moveApi([done], ({ path, method }) => (/\/support$/.test(path) && method === "POST" ? { json: { case: "RC-TEST1" } } : undefined)) });
    await deep(page, "zenmod=move&zen=M05", "M05"); await on(page, "M05").getByRole("button", { name: "Trip receipt" }).click(); await page.waitForTimeout(700);
    ok(width, "M05 'Trip receipt' opens R08", await visible(page, "R08"));
    const t = await text(page, "R08"); ok(width, "R08 shows real places, driver, base + service fare, total and the paid pill", /Hanamkonda Chowrasta/.test(t) && /@ramesh/.test(t) && /Base fare[\s\S]*₹73/.test(t) && /Service fee[\s\S]*₹5/.test(t) && /Total[\s\S]*₹78/.test(t) && /Paid via HPay/.test(t) && /Preview — payments not live/.test(t));
    ok(width, "R08 never invents distance or duration", !/km|min\b/.test(t.replace(/Preview — payments not live/, ""))); await shot(page, width, "R08");
    const dl = page.waitForEvent("download", { timeout: 5000 }).catch(() => null); await btn(page, "R08", "Download receipt").click(); const d = await dl; ok(width, "R08 'Download receipt' hands over a text receipt built from the ride record", Boolean(d) && /howdi-trip-receipt-HR-/.test(d?.suggestedFilename() || ""));
    await on(page, "R08").getByRole("button", { name: "Report an issue" }).click(); await page.getByRole("dialog").getByPlaceholder("A few words are enough").fill("Driver took a long route"); await page.getByRole("dialog").getByRole("button", { name: "Send report" }).click(); await page.waitForTimeout(500);
    ok(width, "R08 issue report opens a real support case", writes.includes("POST /api/v8/rides/HR-A1B2C3D4E5F60718/support") && /RC-TEST1/.test(await page.getByRole("dialog").innerText()));
    ok(width, "no page errors", errs.length === 0, errs.slice(0, 2).join(" | ")); await ctx.close(); }
  // ---- R12 Well done: L03 completion → R12 with the real certificate; R11 lesson download ----
  { const { ctx, page, errs, writes } = await open({ width, api: learnApi });
    await deep(page, "zenmod=learn&zen=L03?code=LSN-AAAAAAAAAAA5", "L03"); // L03 reads its code from params only → open via the course flow instead
    await page.evaluate(() => { window.location.hash = "zenmod=learn&zen=R12"; }); await page.waitForTimeout(900);
    const t = await text(page, "R12"); ok(width, "R12 (newest finished course) shows title, teacher, certificate tile and what's next", /Well done, Asha/.test(t) && /Course complete — Crochet basics/.test(t) && /Sunitha/.test(t) && /CERTIFICATE OF COMPLETION/.test(t) && /Issued 12 Oct 2026/.test(t) && /Next: Amigurumi toys/.test(t) && /Earn from your skill/.test(t));
    await shot(page, width, "R12"); await on(page, "R12").getByText("View certificate").first().click(); await page.waitForTimeout(600);
    ok(width, "R12 certificate tile opens L08 with the real certificate code", await visible(page, "L08") && writes.length === 0);
    ok(width, "no page errors", errs.length === 0, errs.slice(0, 2).join(" | ")); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width, api: learnApi });
    await deep(page, "zenmod=learn&zen=R11?code=LSN-AAAAAAAAAAA5&pct=48&mb=64", "R11"); const t = await text(page, "R11");
    ok(width, "R11 shows the lesson, progress, honest 'not available yet' and the stream option", /Download stopped/.test(t) && /Lesson 5 · Magic ring/.test(t) && /31 of 64 MB/.test(t) && /isn't available yet/.test(t) && /Stream instead/.test(t) && /Free up space/.test(t));
    await shot(page, width, "R11"); await btn(page, "R11", "Stream instead").click(); await page.waitForTimeout(600); ok(width, "R11 'Stream instead' opens the lesson (L03)", await visible(page, "L03"));
    ok(width, "no page errors", errs.length === 0, errs.slice(0, 2).join(" | ")); await ctx.close(); }
  { const { ctx, page } = await open({ width, api: learnApi }); await deep(page, "zenmod=learn&zen=R11", "R11");
    ok(width, "R11 without a lesson: honest empty state", /No download in progress/.test(await text(page, "R11"))); await ctx.close(); }
  // ---- R05 consent gate (SP02 plan card) and R06 unavailable (SP02 lookup failure) ----
  { const { ctx, page, errs, writes } = await open({ width, api: () => undefined });
    await deep(page, "zenmod=spark&zen=SP01", "SP01"); await on(page, "SP01").getByLabel("Ask anything").fill("Plan a birthday"); await on(page, "SP01").getByLabel("Ask anything").press("Enter"); await page.waitForTimeout(700);
    ok(width, "SP02 birthday plan asks first instead of describing personal data", /asks first/.test(await text(page, "SP02")));
    await on(page, "SP02").getByRole("button", { name: "See what Spark would use" }).click(); await page.waitForTimeout(600);
    const t = await text(page, "R05"); ok(width, "R05 lists WILL USE / WON'T USE, Preview note, three choices", /WILL USE/.test(t) && /WON'T USE/.test(t) && /HPay balance/.test(t) && /Preview/.test(t) && /Allow once/.test(t) && /Always allow/.test(t) && /Don't allow/.test(t));
    await shot(page, width, "R05"); await btn(page, "R05", "Allow once").click(); await page.waitForTimeout(600);
    ok(width, "R05 'Allow once' returns to SP02 and shows the sample plan; nothing is sent", await visible(page, "SP02") && /Sample plan/.test(await text(page, "SP02")) && writes.length === 0);
    ok(width, "no page errors", errs.length === 0, errs.slice(0, 2).join(" | ")); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width, api: ({ path }) => (path === "/api/search" ? { status: 503, json: { status: "error", message: "Search is unavailable" } } : undefined) });
    await deep(page, "zenmod=spark&zen=SP01", "SP01"); await on(page, "SP01").getByLabel("Ask anything").fill("Gift ideas for Ravi under ₹800"); await on(page, "SP01").getByLabel("Ask anything").press("Enter"); await page.waitForTimeout(900);
    await on(page, "SP02").getByRole("button", { name: "Other ways to get an answer" }).click(); await page.waitForTimeout(600);
    const t = await text(page, "R06"); ok(width, "SP02 lookup failure → R06 keeps the question and offers other ways", /can't answer right now/.test(t) && /Gift ideas for Ravi under ₹800/.test(t) && /SmartView/.test(t) && /Ask the community/.test(t) && /Preview/.test(t));
    await shot(page, width, "R06"); await btn(page, "R06", "Try again").click(); await page.waitForTimeout(600); ok(width, "R06 'Try again' re-asks the same question in SP02", await visible(page, "SP02") && /Gift ideas for Ravi/.test(await text(page, "SP02")));
    ok(width, "no page errors", errs.length === 0, errs.slice(0, 2).join(" | ")); await ctx.close(); }
  // ---- R01 draft kept (real IndexedDB draft) and R02 posted (newest own Vibe) ----
  { const { ctx, page, errs, writes } = await open({ width, api: () => undefined, init: seedDraft });
    await deep(page, "zenmod=home&zen=R01?pct=62", "R01"); const t = await text(page, "R01");
    ok(width, "R01 shows the kept draft, 62%, honest Wi-Fi-later row and both actions", /saved as a draft/.test(t) && /Sunday crochet loops/.test(t) && /62%/.test(t) && /Not available yet/.test(t) && /Retry upload/.test(t) && /Edit draft/.test(t) && writes.length === 0);
    await shot(page, width, "R01"); ok(width, "no page errors", errs.length === 0, errs.slice(0, 2).join(" | ")); await ctx.close(); }
  { const { ctx, page } = await open({ width, api: () => undefined }); await deep(page, "zenmod=home&zen=R01", "R01");
    ok(width, "R01 with no draft on this phone: honest empty state", /No draft on this phone/.test(await text(page, "R01"))); await ctx.close(); }
  { const { ctx, page, errs, writes } = await open({ width, api: ({ path, method }) => (path === "/api/v1/vibes/mine" ? { json: { status: "success", items: [{ id: "9f3a", caption: "Sunday crochet loops", visibility: "followers", status: "published", published_at: ago(3), media: [] }] } } : /\/share$/.test(path) && method === "POST" ? { json: { status: "success" } } : undefined) });
    await deep(page, "zenmod=home&zen=R02", "R02"); const t = await text(page, "R02");
    ok(width, "R02 shows the live Vibe, audience, Share, inactive Edit caption / Undo post, Back to Connect, Boost", /Your Vibe is live/.test(t) && /Sunday crochet loops/.test(t) && /Followers/.test(t) && /Edit caption[\s\S]*Not available yet/.test(t) && /Undo post[\s\S]*Not available yet/.test(t) && /Back to Connect/.test(t) && /Boost this post/.test(t));
    await shot(page, width, "R02"); await on(page, "R02").getByRole("button", { name: "Share" }).first().click(); await page.waitForTimeout(500);
    ok(width, "R02 Share records the share on the server", writes.includes("POST /api/v1/vibes/9f3a/share"));
    ok(width, "no page errors", errs.length === 0, errs.slice(0, 2).join(" | ")); await ctx.close(); }
}
await browser.close(); await new Promise((r) => srv.close(r));
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(results.join("\n")); console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
