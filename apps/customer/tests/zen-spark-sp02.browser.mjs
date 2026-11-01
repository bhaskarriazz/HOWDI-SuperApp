// SP02 Ask Spark (Spark Gateway, mock provider) — focused browser checks against a BUILT app with every API mocked (also lives in the full suite's history as the replacement for the retired birthday-plan assertions).
//   (cd apps/customer && npx vite build) && PLAYWRIGHT=/path/to/playwright/index.mjs node apps/customer/tests/zen-spark-sp02.browser.mjs
//   env: DIST, WIDTHS=390,1280, SHOTS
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
  const ctx = await browser.newContext({ viewport: { width, height: 900 } }); const page = await ctx.newPage(); const errs = []; const writes = [];
  // Batch 0 (23 Oct): returning visitor. Since the approved Auth V2 journey (8477124) a first open shows Welcome 02–04 before Home;
  // that path is covered by howdi-auth.browser.mjs and auth-v2/onboarding-journey.browser.mjs.
  await page.addInitScript(() => { try { localStorage.setItem("howdiWelcomeSeen", "1"); } catch { /* storage blocked */ } });
  page.on("pageerror", (e) => errs.push(e.message));
  await page.addInitScript(() => { try { localStorage.setItem("howdiIntroSeen", "1"); } catch { /* */ } });
  if (user) await page.addInitScript((u) => { try { if (!sessionStorage.getItem("s")) { localStorage.setItem("howdiUser", JSON.stringify(u)); localStorage.setItem("howdiSessionToken", "t"); sessionStorage.setItem("s", "1"); } } catch { /* */ } }, user);
  if (init) await page.addInitScript(init);
  await page.route(/fonts\.googleapis|fonts\.gstatic/, (r) => r.abort());
  await page.route(/^http:\/\/localhost:5000\//, async (route) => {
    const req = route.request(); const u = new URL(req.url()); const method = req.method(); let body; try { body = req.postData() ? JSON.parse(req.postData()) : undefined; } catch { body = undefined; }
    // shell housekeeping writes are not what these checks are about: presence heartbeat, settings sync and (Batch 0: X26 056e9ea,
    // 22 Oct) the once-per-day app-start active-day record — none of them are Spark writes.
    if (method !== "GET" && !/presence|profile\/me\/settings|^\/api\/v8\/me\/active-day$/.test(u.pathname)) writes.push(`${method} ${u.pathname}`);
    const r = api && (await api({ method, path: u.pathname, query: u.searchParams, body }));
    if (r && r.sse) return route.fulfill({ status: 200, contentType: "text/event-stream", body: r.sse });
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
  // ---- SP02 Ask Spark: real conversation interface on the Spark Gateway (mock provider; every call mocked here) ----
  const sse = (...ev) => ev.map(([n, d]) => `event: ${n}\ndata: ${JSON.stringify(d)}\n\n`).join("");
  const SPARK_OK = { available: true, quota: { daily_limit: 30, used: 0, remaining: 30 }, features: { citations: false, voice: false, web_search: false, howdi_actions: false } };
  const sparkApi = (over = {}) => ({ method, path }) => {
    if (path === "/api/v8/spark/status") return { json: { status: "success", ...SPARK_OK, ...(over.status || {}) } };
    if (method === "POST" && path === "/api/v8/spark/conversations") return { json: { status: "success", conversation: { code: "SPC-AAAAAAAAAAAAAAAA", title: "New chat" } } };
    if (method === "POST" && /\/messages$/.test(path)) return over.send || { sse: sse(["meta", { mock: true }], ["delta", { text: "Test output from the Spark mock provider — not a real AI answer. " }], ["delta", { text: "You said: “Plan a birthday”." }], ["done", { message: { content: "Test output from the Spark mock provider — not a real AI answer. You said: “Plan a birthday”.", status: "complete" }, quota: { daily_limit: 30, used: 1, remaining: 29 } }]) };
    if (method === "GET" && path === "/api/v8/spark/conversations") return { json: { status: "success", conversations: over.convs || [] } };
    const m = path.match(/^\/api\/v8\/spark\/conversations\/(SPC-[A-F0-9]{16})$/); if (m && method === "GET") return over.conv || { status: 404, json: { status: "error", code: "NOT_FOUND" } };
    return undefined;
  };
  { const { ctx, page, errs, writes } = await open({ width, api: sparkApi() });
    await deep(page, "zenmod=spark&zen=SP01", "SP01"); await on(page, "SP01").getByLabel("Ask anything").fill("Plan a birthday"); await on(page, "SP01").getByLabel("Ask anything").press("Enter"); await page.waitForTimeout(1200);
    const t = await text(page, "SP02");
    ok(width, "SP02 shows the user's message and a streamed answer labelled Test output / not a real AI", /Plan a birthday/.test(t) && /not a real AI answer/.test(t) && /Test output/.test(t) && /Test mode/.test(t));
    ok(width, "SP02 no longer shows the sample birthday plan or personal data", !/Sample plan|Ravi|asks first|Midnight wish|₹849/.test(t));
    ok(width, "SP02 shows remaining test messages and says citations/search/voice/actions aren't available", /29 of 30 test messages left/.test(t) && /Citations, web search, voice and HOWDI actions aren’t available/.test(t));
    ok(width, "SP02 writes only the two gateway calls (create chat, send message)", writes.join("|") === "POST /api/v8/spark/conversations|POST /api/v8/spark/conversations/SPC-AAAAAAAAAAAAAAAA/messages", writes.join("|"));
    await shot(page, width, "SP02"); ok(width, "no page errors", errs.length === 0, errs.slice(0, 2).join(" | ")); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width, api: sparkApi({ status: { available: false, reason: "Real AI providers are not enabled in this build." } }) });
    await deep(page, "zenmod=spark&zen=SP02", "SP02"); await page.waitForTimeout(600);
    ok(width, "SP02 unavailable provider: honest reason shown and input disabled, nothing fabricated", /not enabled in this build/.test(await text(page, "SP02")) && await on(page, "SP02").getByLabel("Ask a follow-up").isDisabled() && !/Test output from/.test(await text(page, "SP02")));
    ok(width, "no page errors", errs.length === 0, errs.slice(0, 2).join(" | ")); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width, api: sparkApi({ status: { quota: { daily_limit: 30, used: 30, remaining: 0 } } }) });
    await deep(page, "zenmod=spark&zen=SP02", "SP02"); await page.waitForTimeout(600);
    ok(width, "SP02 exhausted quota: says so and disables input", /No test messages left today/.test(await text(page, "SP02")) && await on(page, "SP02").getByLabel("Ask a follow-up").isDisabled());
    ok(width, "no page errors", errs.length === 0, errs.slice(0, 2).join(" | ")); await ctx.close(); }
  { const { ctx, page, errs, writes } = await open({ width, api: sparkApi({ send: { status: 429, json: { status: "error", code: "QUOTA_EXHAUSTED", message: "x" } } }) });
    await deep(page, "zenmod=spark&zen=SP02", "SP02"); await on(page, "SP02").getByLabel("Ask a follow-up").fill("hello"); await on(page, "SP02").getByLabel("Ask a follow-up").press("Enter"); await page.waitForTimeout(1000);
    const t = await text(page, "SP02"); ok(width, "SP02 quota error from the server is shown plainly; no answer invented", /used today’s Spark test messages/.test(t) && !/Test output from/.test(t));
    ok(width, "no page errors", errs.length === 0, errs.slice(0, 2).join(" | ")); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width, api: sparkApi({ send: { sse: sse(["meta", {}], ["delta", { text: "Starting… " }], ["error", { code: "PROVIDER_FAILED" }]) } }) });
    await deep(page, "zenmod=spark&zen=SP02", "SP02"); await on(page, "SP02").getByLabel("Ask a follow-up").fill("break"); await on(page, "SP02").getByLabel("Ask a follow-up").press("Enter"); await page.waitForTimeout(1000);
    const t = await text(page, "SP02"); ok(width, "SP02 mid-stream failure keeps what arrived, marks it interrupted, shows the error", /Starting/.test(t) && /Interrupted/.test(t) && /couldn’t finish this answer/.test(t));
    ok(width, "no page errors", errs.length === 0, errs.slice(0, 2).join(" | ")); await ctx.close(); }
  { const convs = [{ code: "SPC-1111111111111111", title: "Plan a birthday", updated_at: ago(30) }, { code: "SPC-2222222222222222", title: "Explain this bill", updated_at: ago(3000) }];
    const conv = { json: { status: "success", conversation: convs[0], messages: [{ seq: 1, role: "user", content: "Plan a birthday", status: "complete" }, { seq: 2, role: "assistant", content: "Test output from the Spark mock provider — not a real AI answer. Earlier reply.", status: "complete", mock: true }] } };
    const { ctx, page, errs, writes } = await open({ width, api: sparkApi({ convs, conv }) });
    await deep(page, "zenmod=spark&zen=SP02", "SP02"); await btn(page, "SP02", "Past chats").click(); await page.waitForTimeout(600);
    ok(width, "SP02 history lists the user's own past chats", /Plan a birthday/.test(await text(page, "SP02-history")) && /Explain this bill/.test(await text(page, "SP02-history")));
    await on(page, "SP02-history").getByText("Plan a birthday").click(); await page.waitForTimeout(700);
    const t = await text(page, "SP02"); ok(width, "SP02 resumes the chat with its stored messages (still labelled test output)", /Earlier reply/.test(t) && /Test output/.test(t) && !(await visible(page, "SP02-history")));
    await on(page, "SP02").getByLabel("Ask a follow-up").fill("cheaper"); await on(page, "SP02").getByLabel("Ask a follow-up").press("Enter"); await page.waitForTimeout(900);
    ok(width, "follow-up in a resumed chat posts to that chat, not a new one", writes.join("|") === "POST /api/v8/spark/conversations/SPC-1111111111111111/messages", writes.join("|"));
    await btn(page, "SP02", "New chat").click(); await page.waitForTimeout(400); ok(width, "New chat clears the conversation", !/Earlier reply/.test(await text(page, "SP02")));
    ok(width, "no page errors", errs.length === 0, errs.slice(0, 2).join(" | ")); await ctx.close(); }
}
await browser.close(); await new Promise((r) => srv.close(r));
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(results.join("\n")); console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
