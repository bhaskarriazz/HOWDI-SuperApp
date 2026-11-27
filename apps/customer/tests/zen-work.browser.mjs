// Zen V2 Work — booking creation and state screens, against a synthetic API (zen-work.fixtures.mjs mirrors backend/works-v8.cjs rules).
//   npm run build && PLAYWRIGHT=/path/to/playwright/index.mjs node apps/customer/tests/zen-work.browser.mjs
// Flow under test: W01 → W02 describe job → W03 choose worker → request sheet → POST /api/v8/works/bookings → W04 "Request sent";
// plus idempotent retry, slot-taken recovery, signed-out, params.ref preselect, R09 cancel, R10 no-show, WBK resolver and TA01 teacher application.
// env: DIST=<built app dir>  WIDTHS=390,768,1280,1440  SHOTS=<dir>
import path from "node:path";
import { fileURLToPath } from "node:url";
import { preview } from "vite";
const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const { NOW, makeDb, handle, addBooking, atIst, addDays, istDay, evt } = await import("./zen-work.fixtures.mjs");
const SHOTS = process.env.SHOTS || ""; const WIDTHS = (process.env.WIDTHS || "390,768,1280,1440").split(",").map(Number);
const server = await preview({ root: fileURLToPath(new URL("..", import.meta.url)), ...(process.env.DIST ? { build: { outDir: path.resolve(process.env.DIST) } } : {}), preview: { host: "127.0.0.1", port: 0 } });
const BASE = server.resolvedUrls.local[0].replace(/\/$/, "");
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const results = []; const ok = (w, n, c, x = "") => results.push(`${c ? "PASS" : "FAIL"}  [${w}] ${n}${x ? `  — ${x}` : ""}`);
const USER = { full_name: "Asha Rao", public_username: "asha" };
const T = (h, m = 0, d = 0) => atIst(addDays(istDay(NOW), d), h * 60 + m);
const safeJson = (s) => { try { return s ? JSON.parse(s) : undefined; } catch { return undefined; } };

async function open(width, { user = USER, db, now = NOW } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } }); const page = await ctx.newPage(); const errs = []; const st = { user };
  // Batch 0 (23 Oct): returning visitor. Since the approved Auth V2 journey (8477124) a first open shows Welcome 02–04 before Home;
  // that path is covered by howdi-auth.browser.mjs and auth-v2/onboarding-journey.browser.mjs.
  await page.addInitScript(() => { try { localStorage.setItem("howdiWelcomeSeen", "1"); } catch { /* storage blocked */ } });
  page.on("pageerror", (e) => errs.push(e.message));
  await page.addInitScript(() => { try { localStorage.setItem("howdiIntroSeen", "1"); } catch { /* blocked */ } });
  if (user) await page.addInitScript((u) => { try { if (!sessionStorage.getItem("s")) { localStorage.setItem("howdiUser", JSON.stringify(u)); localStorage.setItem("howdiSessionToken", "t"); sessionStorage.setItem("s", "1"); } } catch { /* blocked */ } }, user);
  await page.route(/fonts\.googleapis|fonts\.gstatic/, (r) => r.abort());
  await page.route(/^http:\/\/localhost:5000\//, (route) => {
    const req = route.request(); const u = new URL(req.url()); const method = req.method();
    const r = handle(db, { method, path: u.pathname, query: u.searchParams, body: safeJson(req.postData()) });
    if (r === undefined) {
      if (u.pathname === "/api/profile/me") return route.fulfill({ status: st.user ? 200 : 401, contentType: "application/json", body: JSON.stringify(st.user ? { status: "success", user: st.user, profile: st.user } : { status: "error" }) });
      if (/presence\/(heartbeat|offline)$/.test(u.pathname)) return route.fulfill({ status: 200, contentType: "application/json", body: '{"status":"success"}' });
      return route.fulfill({ status: 404, contentType: "application/json", body: '{"status":"error","message":"not mocked"}' });
    }
    return route.fulfill({ status: r.status || 200, contentType: "application/json", body: JSON.stringify(r.json) });
  });
  await page.goto(`${BASE}/`); await page.locator(".howdi-dock-v2, .fhv-dock").first().waitFor({ timeout: 20000 });
  await page.clock.setFixedTime(now);
  return { ctx, page, errs, st };
}
const zen = async (page, area, id) => { await page.evaluate(([a, i]) => { window.location.hash = `zenmod=${a}&zen=${i}`; }, [area, id]); await page.locator(`[data-testid="${id}"]`).first().waitFor({ timeout: 15000 }); await page.waitForTimeout(500); };
const on = (page, id) => page.locator(`[data-testid="${id}"]`).first().isVisible().catch(() => false);
const btn = (page, name) => page.getByRole("button", { name, exact: false }).first();
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const describeJob = async (page) => { await zen(page, "work", "W01"); await page.getByText("Plumber", { exact: true }).first().click(); await page.locator("#zw-prob").fill("Kitchen tap is leaking at the base, drips all night."); await btn(page, "See workers").click(); await page.locator('[data-testid="W03"]').waitFor(); await page.waitForTimeout(900); };

for (const W of WIDTHS) {
  // ---- 1. describe job → choose worker → booking created (mock) → W04
  { const db = makeDb({ now: NOW, user: USER }); const { ctx, page, errs } = await open(W, { db });
    await describeJob(page);
    ok(W, "W03 lists plumbers with next open slot and fixed-visit price", (await page.locator(".zw-wk").count()) === 3 && /Next slot: tomorrow 9–10 am/.test(await page.locator(".zw-wk").first().innerText()) && /Fixed visit/.test(await page.locator(".zw-wk").first().innerText()));
    ok(W, "W03 subtitle carries service · when · area", /Plumber · Tomorrow morning/.test(await page.locator(".zen-host[data-zen-screen=\"W03\"] .zk-head small").innerText()));
    await btn(page, "Book Suresh").click(); await page.locator('[data-testid="W03-request"]').waitFor(); await page.waitForTimeout(700);
    const sheet = await page.locator('[data-testid="W03-request"]').innerText();
    ok(W, "request sheet: tomorrow-morning slots pre-selected, saved Home address prefilled, pay-after-job wording", /Tomorrow, 9–10 am/.test(sheet) && /Gandhi Street/.test(await page.locator('[data-testid="W03-request"] textarea').first().inputValue()) && /pay Suresh after the job/i.test(sheet) && /nothing is charged/i.test(sheet));
    ok(W, "request sheet: address input prefilled from /api/addresses/me", /Nayeem Nagar, Hanamkonda/.test(await page.locator('[data-testid="W03-request"] input').first().inputValue()));
    await shot(page, `W03S-${W}`);
    ok(W, `mock area picker ${process.env.MOCK_PICKER === "1" ? "present (flag build)" : "hidden (default build)"}`, (await page.locator('[data-testid="location-picker"]').count()) === (process.env.MOCK_PICKER === "1" ? 1 : 0));
    await btn(page, "Send request to Suresh").click(); await page.locator('[data-testid="W04"]').waitFor({ timeout: 10000 }); await page.waitForTimeout(600);
    const post = db.writes.filter((x) => x === "POST /api/v8/works/bookings");
    const created = [...db.bookings.values()].find((b) => b.state === "requested");
    ok(W, "POST /api/v8/works/bookings sent once → booking stored, method after_job, private address kept out of the public fields", post.length === 1 && Boolean(created) && created.method === "later" && created.address.includes("Gandhi") && !created.area.includes("Gandhi"));
    ok(W, "lands on W04 'Request sent' for the new booking with the chosen slot", on(page, "W04") && /Request sent/.test(await page.locator(".zen-host[data-zen-screen=\"W04\"] h1").innerText()) && /Tomorrow, 9–10 am/.test(await page.locator('[data-testid="W04"]').innerText()));
    ok(W, "no page errors in the booking flow", errs.length === 0, errs.join(" | "));
    await shot(page, `W04-new-${W}`); await ctx.close(); }

  if (W !== 390) continue; // behaviour checks below are width-independent

  // ---- 2. unconfirmed send → retry with the same key is replayed, never a second booking
  { const db = makeDb({ now: NOW, user: USER }); const { ctx, page } = await open(390, { db });
    await describeJob(page); await btn(page, "Book Suresh").click(); await page.locator('[data-testid="W03-request"]').waitFor();
    let dropped = 0; await page.route(/\/api\/v8\/works\/bookings$/, (route) => { if (route.request().method() === "POST" && dropped === 0) { dropped++; return route.abort("connectionreset"); } return route.fallback(); });
    await btn(page, "Send request to Suresh").click(); await page.waitForTimeout(800);
    ok(390, "network drop after send → plain-words 'couldn't confirm' note, sheet stays open", /couldn't confirm whether your request was sent/i.test(await page.locator('[data-testid="W03-request"]').innerText()));
    await btn(page, "Send request to Suresh").click(); await page.locator('[data-testid="W04"]').waitFor({ timeout: 10000 });
    ok(390, "retry reuses the idempotency key → exactly one booking exists", db.bookings.size === 1 && db.idem.size === 1);
    await ctx.close(); }

  // ---- 3. SLOT_TAKEN → slots refreshed, other times offered, no booking
  { const db = makeDb({ now: NOW, user: USER }); const { ctx, page } = await open(390, { db });
    await describeJob(page); await btn(page, "Book Suresh").click(); await page.locator('[data-testid="W03-request"]').waitFor();
    db.failNext = Object.assign(/POST \/api\/v8\/works\/bookings$/, { status: 409, code: "SLOT_TAKEN", message: "That time isn’t available any more." });
    await btn(page, "Send request to Suresh").click(); await page.waitForTimeout(900);
    ok(390, "slot taken → 'pick another open time' in plain words, nothing booked", /Pick another open time/i.test(await page.locator('[data-testid="W03-request"]').innerText()) && db.bookings.size === 0);
    await ctx.close(); }

  // ---- 4. validation: phone number in the problem is refused before anything is sent
  { const db = makeDb({ now: NOW, user: USER }); const { ctx, page } = await open(390, { db });
    await zen(page, "work", "W01"); await page.getByText("Plumber", { exact: true }).first().click(); await page.locator("#zw-prob").fill("Call me on 9876543210 about the tap"); await btn(page, "See workers").click(); await page.locator('[data-testid="W03"]').waitFor(); await page.waitForTimeout(900);
    await btn(page, "Book Suresh").click(); await page.locator('[data-testid="W03-request"]').waitFor(); await btn(page, "Send request to Suresh").click(); await page.waitForTimeout(400);
    ok(390, "phone number in the problem → refused locally, no POST", /phone number/i.test(await page.locator('[data-testid="W03-request"]').innerText()) && !db.writes.includes("POST /api/v8/works/bookings"));
    await ctx.close(); }

  // ---- 5. signed out → Book asks to sign in (no sheet, no POST)
  { const db = makeDb({ now: NOW, user: null }); const { ctx, page, st } = await open(390, { db, user: null });
    await zen(page, "work", "W01"); await page.getByText("Plumber", { exact: true }).first().click(); await page.locator("#zw-prob").fill("Kitchen tap leaking"); await btn(page, "See workers").click(); await page.locator('[data-testid="W03"]').waitFor(); await page.waitForTimeout(900);
    await btn(page, "Book Suresh").click(); await page.locator('[data-testid="W03-request"]').waitFor({ timeout: 8000 }).catch(() => {}); await page.waitForTimeout(500);
    ok(390, "guest: Book opens the request sheet (draft preparation allowed), no request sent", (await on(page, "W03-request")) && !db.writes.includes("POST /api/v8/works/bookings"));
    ok(390, "guest: nothing stored before the guest asks to send", (await page.evaluate(() => sessionStorage.getItem("howdi.work.bookdraft.v2"))) === null);
    await page.locator('[data-testid="W03-request"] input[aria-required="true"]').first().fill("Nayeem Nagar, Hanamkonda");
    await page.locator('[data-testid="W03-request"] textarea').first().fill("Flat 4B, Gandhi Street, Hanamkonda"); await page.waitForTimeout(300);
    await btn(page, "Send request to Suresh").click(); await page.waitForTimeout(700);
    const sd = await page.evaluate(() => sessionStorage.getItem("howdi.work.bookdraft.v2")); const dj = safeJson(sd) || {};
    ok(390, "guest: Send → sign-in prompt, no booking created, draft kept in sessionStorage (not localStorage)", !db.writes.includes("POST /api/v8/works/bookings") && !/Gandhi|Flat 4B/.test(sd || "") && !("address" in dj) && dj.area !== undefined && dj.ref === "HW-SUR001" && !(await page.evaluate(() => Object.keys(localStorage).some((k) => /bookdraft/.test(k)))));
    ok(390, "guest: draft never holds the idempotency key or any token", !Object.keys(dj).some((k) => /^(key|idempotency.*|token.*|pin|password)$/i.test(k)));
    // sign in (full reload = the strictest case: the sheet's own state is gone), then the draft must come back
    st.user = USER; db.user = USER; await page.evaluate((u) => { localStorage.setItem("howdiUser", JSON.stringify(u)); localStorage.setItem("howdiSessionToken", "t"); }, USER);
    await page.reload(); await page.locator(".howdi-dock-v2, .fhv-dock").first().waitFor({ timeout: 20000 });
    await describeJob(page); await page.locator('[data-testid="W03-request"]').waitFor({ timeout: 15000 }).catch(() => {}); await page.waitForTimeout(900);
    ok(390, "after sign-in: sheet reopens; the guest's typed address (Flat 4B) is NOT restored from the draft", (await on(page, "W03-request")) && !/Flat 4B/.test(await page.locator('[data-testid="W03-request"] textarea').first().inputValue()));
    await page.locator('[data-testid="W03-request"] textarea').first().fill("Flat 4B, Gandhi Street, Hanamkonda"); await page.waitForTimeout(200);
    await btn(page, "Send request to Suresh").click(); await page.locator('[data-testid="W04"]').waitFor({ timeout: 10000 }).catch(() => {}); await page.waitForTimeout(600);
    const mine = [...db.bookings.values()].find((b) => b.state === "requested");
    ok(390, "after sign-in: one booking created for the signed-in customer, draft cleared", db.writes.filter((x) => x === "POST /api/v8/works/bookings").length === 1 && Boolean(mine) && (await page.evaluate(() => sessionStorage.getItem("howdi.work.bookdraft.v2"))) === null);
    await ctx.close(); }

  // ---- 6. params.ref: a painter is preselected on a plumber list (via saved worker row → W03 {pick})
  { const db = makeDb({ now: NOW, user: USER }); db.saved = ["HW-MEE004"]; const { ctx, page } = await open(390, { db });
    await zen(page, "work", "W01"); await page.getByRole("radio", { name: "Saved" }).click(); await page.waitForTimeout(600); await page.getByText("Meena").first().click(); await page.locator('[data-testid="W03"]').waitFor(); await page.waitForTimeout(900);
    const firstCard = page.locator(".zw-wk").first();
    ok(390, "W03 ref/pick: Meena loaded from GET /workers/{ref}, listed first and selected; CTA says Book Meena", /Meena/.test(await firstCard.innerText()) && (await firstCard.getAttribute("aria-pressed")) === "true" && (await btn(page, "Book Meena").count()) === 1 && !db.writes.some((x) => x.includes("/works/")));
    await ctx.close(); }

  // ---- 7. R09 cancel from W04 (real booking, reason chip → POST cancel {reason})
  { const db = makeDb({ now: NOW, user: USER }); addBooking(db, { code: "BKG-0A1B2C3D4E5F", workerRef: "HW-SUR001", state: "confirmed", starts_at: T(10, 0, 1), summary: "Kitchen tap leak" }); const { ctx, page } = await open(390, { db });
    await zen(page, "work", "W01"); await page.getByText("Suresh").first().click(); await page.locator('[data-testid="W04"]').waitFor(); await page.waitForTimeout(500);
    await btn(page, "Cancel booking").click(); await page.locator('[data-testid="R09"]').waitFor(); await page.waitForTimeout(400);
    const r09 = await page.locator('[data-testid="R09"]').innerText();
    ok(390, "R09 shows the real booking (Suresh · Verified plumber · Tomorrow, 10–11 am · summary) and no fee", /Suresh · Verified plumber/.test(r09) && /Tomorrow, 10–11 am · Kitchen tap leak/.test(r09) && /pay nothing/.test(r09) && !/₹50/.test(r09));
    await shot(page, "R09-390");
    await page.getByRole("radio", { name: "Fixed it myself" }).click(); await page.locator('[data-testid="R09"] .zk-btn.pri').click(); await page.waitForTimeout(700);
    const b = db.bookings.get("BKG-0A1B2C3D4E5F");
    ok(390, "cancel → POST …/cancel {reason:'Fixed it myself'}, booking cancelled, success state", b.state === "cancelled" && b.cancel_reason === "Fixed it myself" && /Your booking is cancelled/.test(await page.locator('[data-testid="R09"]').innerText()));
    await ctx.close(); }

  // ---- 8. R10 no-show: en_route booking 15 min late → LateNote row in W04 → R10 → Cancel free → R09 (no-show reason)
  { const late = Date.parse(T(10, 15)); const db = makeDb({ now: late, user: USER }); addBooking(db, { code: "BKG-0A1B2C3D4E5F", workerRef: "HW-SUR001", state: "en_route", starts_at: T(10, 0), timeline: [evt("consented", T(8, 0), "customer"), evt("en_route", T(9, 41))] }); const { ctx, page } = await open(390, { db, now: late });
    await zen(page, "work", "W01"); await page.getByText("Suresh").first().click(); await page.locator('[data-testid="W04"]').waitFor(); await page.waitForTimeout(500);
    ok(390, "W04 shows the late row for a 15-min-late on-the-way booking", /Suresh hasn't arrived \(15 min late\)/.test(await page.locator('[data-testid="W04"]').innerText()));
    await page.getByText("hasn't arrived").first().click(); await page.locator('[data-testid="R10"]').waitFor(); await page.waitForTimeout(400);
    const r10 = await page.locator('[data-testid="R10"]').innerText();
    ok(390, "R10: late headline, booked range, real 'On the way 9:41 am', honest 'Not shared' location, Preview call", /15 min late/.test(r10) && /Booked for 10–11 am today/.test(r10) && /On the way\s+9:41 am/.test(r10) && /Not shared/.test(r10) && /Preview/.test(r10));
    await shot(page, "R10-390");
    await page.getByText("Cancel free").click(); await page.locator('[data-testid="R09"]').waitFor(); await page.locator('[data-testid="R09"] .zk-btn.pri').click(); await page.waitForTimeout(600);
    ok(390, "R10 → Cancel free → cancelled with the no-show reason", db.bookings.get("BKG-0A1B2C3D4E5F").state === "cancelled" && /no-show/i.test(db.bookings.get("BKG-0A1B2C3D4E5F").cancel_reason));
    await ctx.close(); }
  { const db = makeDb({ now: NOW, user: USER }); addBooking(db, { code: "BKG-0A1B2C3D4E5F", workerRef: "HW-SUR001", state: "confirmed", starts_at: T(10, 0, 1) }); const { ctx, page } = await open(390, { db });
    await zen(page, "work", "W01"); await page.getByText("Suresh").first().click(); await page.locator('[data-testid="W04"]').waitFor(); await page.waitForTimeout(400);
    ok(390, "no late row on a booking that is not late", !/hasn't arrived/.test(await page.locator('[data-testid="W04"]').innerText()));
    await ctx.close(); }

  // ---- 9. WBK resolver → W06 for an in-progress booking; 404 → honest empty state
  { const db = makeDb({ now: NOW, user: USER }); addBooking(db, { code: "BKG-0A1B2C3D4E5F", workerRef: "HW-SUR001", state: "in_progress", starts_at: T(10, 0), timeline: [evt("arrived", T(10, 5)), evt("pin_verified", T(10, 8))] }); const { ctx, page } = await open(390, { db });
    await zen(page, "work", "W01");
    await page.evaluate(() => { window.location.hash = "zenmod=work&zen=WBK"; }); await page.waitForTimeout(600);
    ok(390, "WBK without a code → 'No booking selected'", /No booking selected/.test(await page.locator('[data-testid="WBK"]').innerText()));
    // the router passes {code} as params; deep links can't carry params, so drive it through the module API the same way the router does
    await page.evaluate(() => { window.location.hash = "zenmod=work&zen=W01"; }); await page.waitForTimeout(500);
    await page.getByText("Suresh").first().click(); await page.waitForTimeout(700);
    ok(390, "an in-progress booking opened from W01 resolves to W06 (screenForBooking)", await on(page, "W06"));
    await ctx.close(); }

  // ---- 10. TA01 teacher application: gate → steps → PUT per step → POST submit → locked
  { const db = makeDb({ now: NOW, user: { full_name: "Sunitha Rao", public_username: "sunitha" } }); db.teacher.active = false; const { ctx, page, errs } = await open(390, { db, user: { full_name: "Sunitha Rao", public_username: "sunitha" } });
    await zen(page, "work", "T01"); await btn(page, "Apply as a teacher").click(); await page.locator('[data-testid="TA01"]').waitFor(); await page.waitForTimeout(400);
    ok(390, "T01 gate opens TA01 as a Zen screen (no legacy page)", await on(page, "TA01"));
    await shot(page, "TA01-390");
    ok(390, "step 1 CTA disabled until the required fields are filled", await btn(page, "Save and continue").isDisabled());
    await page.getByLabel("Years of experience").fill("8"); await page.getByLabel("Languages you teach in").fill("Telugu, English"); await page.getByLabel("About you").fill("I teach crochet to beginners in Hanamkonda.");
    await btn(page, "Save and continue").click(); await page.waitForTimeout(500);
    ok(390, "step 1 saved with PUT and moves to Subjects", db.writes.filter((x) => x === "PUT /api/v8/roles/teacher/application").length === 1 && /What will you teach/.test(await page.locator('[data-testid="TA01"]').innerText()));
    await page.getByRole("radio", { name: "Crochet & Handmade" }).click(); await btn(page, "Save and continue").click(); await page.waitForTimeout(500);
    ok(390, "Proof step says ID/certificates aren't collected in-app", /can't be uploaded in the app yet/.test(await page.locator('[data-testid="TA01"]').innerText()));
    await btn(page, "Save and continue").click(); await page.waitForTimeout(500);
    ok(390, "Submit step: button disabled until the declaration is ticked", await btn(page, "Submit for review").isDisabled());
    await page.getByText("I confirm these details are true").click(); await btn(page, "Submit for review").click(); await page.waitForTimeout(700);
    ok(390, "POST …/submit → application submitted and the screen locks with the review note", db.teacher.app?.status === "submitted" && db.writes.includes("POST /api/v8/roles/teacher/application/submit") && /With HOWDI/.test(await page.locator('.zen-host[data-zen-screen="TA01"]').innerText()) && /can't change the application/.test(await page.locator('[data-testid="TA01"]').innerText()));
    ok(390, "no page errors in TA01", errs.length === 0, errs.join(" | "));
    await ctx.close(); }

  // ---- 11. W09 worker application: requirements are human-readable and edits clear stale validation.
  { const db = makeDb({ now: NOW, user: { full_name: "Ravi Rao", public_username: "ravi" } }); const { ctx, page, errs } = await open(390, { db, user: { full_name: "Ravi Rao", public_username: "ravi" } });
    await zen(page, "work", "W09"); await page.waitForTimeout(500);
    await page.getByText("Plumber", { exact: true }).first().click(); await btn(page, "Continue").click(); await page.getByText("Your name (as on your ID)").waitFor();
    await page.getByLabel("Last 4 digits of the ID").fill("1234");
    await page.getByText("Aadhaar", { exact: true }).click(); await page.getByText("I am 18 or older.", { exact: true }).click();
    await btn(page, "Continue").click(); await page.getByText("Review & submit").waitFor();
    let missing = await page.locator('[data-testid="W09"]').innerText();
    ok(390, "W09 missing requirements use readable labels and omit saved age, ID details, skills and hours", /ID photo, selfie/.test(missing) && !/id_details|id_photo|services|hours|age/.test(missing));
    await btn(page, "Submit for verification").click();
    ok(390, "W09 validation error is shown for an unchecked declaration", /Tick the declaration to submit/.test(await page.locator('[data-testid="W09"]').innerText()));
    await page.getByLabel("Starting price per visit (₹)").fill("150");
    ok(390, "editing W09 input clears the stale validation error and removes the satisfied price requirement", !/Tick the declaration to submit/.test(await page.locator('[data-testid="W09"]').innerText()) && !/starting price/.test(await page.locator('[data-testid="W09"]').innerText()));
    await page.getByText("I confirm these details are true and I may be asked for proof.", { exact: true }).click();
    missing = await page.locator('[data-testid="W09"]').innerText();
    ok(390, "W09 missing note omits declaration after it is checked", /ID photo, selfie/.test(missing) && !/declaration/.test(missing));
    ok(390, "no page errors in W09", errs.length === 0, errs.join(" | "));
    await ctx.close(); }
}

// ---- 8. inline area validation: an empty area is flagged next to the field, linked to it, and clears when fixed
for (const W of WIDTHS) {
  const db = makeDb({ now: NOW, user: USER }); const { ctx, page, errs } = await open(W, { db });
  await describeJob(page); await btn(page, "Book Suresh").click(); await page.locator('[data-testid="W03-request"]').waitFor(); await page.waitForTimeout(600);
  const areaInput = page.locator('[data-testid="W03-request"] input[aria-required="true"]').first();
  await areaInput.fill(""); await btn(page, "Send request to Suresh").click(); await page.waitForTimeout(300);
  const err = page.locator("#zw-req-area-err");
  ok(W, "inline area error shown next to the field after a refused send", (await err.count()) === 1 && /Add your area/.test(await err.innerText()) && (await areaInput.getAttribute("aria-invalid")) === "true" && (await areaInput.getAttribute("aria-describedby")) === "zw-req-area-err");
  await areaInput.fill("Nayeem Nagar"); await page.waitForTimeout(200);
  ok(W, "inline area error clears once the area is valid", (await page.locator("#zw-req-area-err").count()) === 0 && (await areaInput.getAttribute("aria-invalid")) !== "true");
  ok(W, "no page errors in the inline-validation check", errs.length === 0, errs.join(" | "));
  await ctx.close();
}

// ---- 7. mock area picker (only in a build made with VITE_WORK_MOCK_LOCATION=1, run with MOCK_PICKER=1)
// Default builds must not show the picker at all; flag builds must show it on the request sheet, with mock-only data and no coordinates.
if (process.env.MOCK_PICKER === "1") for (const W of WIDTHS) {
  const db = makeDb({ now: NOW, user: USER }); const { ctx, page, errs } = await open(W, { db });
  await describeJob(page); await btn(page, "Book Suresh").click(); await page.locator('[data-testid="W03-request"]').waitFor(); await page.waitForTimeout(600);
  const areaInput = page.locator('[data-testid="W03-request"] input[aria-required="true"]').first();
  const before = await areaInput.inputValue();
  await page.getByText("Choose your area from a list").click(); await page.locator('[data-testid="location-picker"]').waitFor({ timeout: 5000 });
  ok(W, "picker: mock-only label, list of areas, no coordinates shown", /MOCK DATA/.test(await page.locator('[data-testid="location-picker"]').innerText()) && !/\d{1,3}\.\d{3,}/.test(await page.locator('[data-testid="location-picker"]').innerText()));
  await shot(page, `PICK-list-${W}`);
  await btn(page, "Use my location (mock)").click(); await page.waitForTimeout(400);
  const radio = page.locator('input[name="zw-area"]').first(); await radio.check({ force: true }); await page.waitForTimeout(300);
  const chosen = await areaInput.inputValue();
  ok(W, "picker: choosing a mock area fills the Your area field", chosen !== "" && chosen !== before && !/MOCK/.test(chosen), chosen);
  await page.getByText("Type my area instead").click(); await page.locator("#zw-locpick-text").fill("ab"); await btn(page, "Use this area").click(); await page.waitForTimeout(200);
  ok(W, "picker: manual area too short → clear alert, field unchanged", (await page.locator('[data-testid="location-picker"] [role="alert"]').innerText().catch(() => "")) !== "" && (await areaInput.inputValue()) === chosen);
  await shot(page, `PICK-manual-${W}`);
  await page.locator("#zw-locpick-text").fill("Sample Nagar, Sample City"); await btn(page, "Use this area").click(); await page.waitForTimeout(200);
  ok(W, "picker: valid manual area fills the Your area field", (await areaInput.inputValue()) === "Sample Nagar, Sample City");
  ok(W, "no page errors in the picker flow", errs.length === 0, errs.join(" | "));
  await ctx.close();
}

// ---- 9. Work R4 Privacy Boundary & Account Isolation (390, 768, 1280, 1440)
for (const W of WIDTHS) {
  // Check 1: Account A -> logout -> Account B (strict address isolation)
  {
    const USER_B = { full_name: "Ravi Teja", public_username: "ravi" };
    const db = makeDb({ now: NOW, user: USER });
    const { ctx, page, st, errs } = await open(W, { db, user: USER });
    await describeJob(page);
    await btn(page, "Book Suresh").click();
    await page.locator('[data-testid="W03-request"]').waitFor();
    await page.waitForTimeout(500);
    const userA_addr = await page.locator('[data-testid="W03-request"] textarea').first().inputValue();
    ok(W, "User A sees own saved address in request sheet", /Gandhi Street/.test(userA_addr));

    // User A signs out: clear auth in storage and set logout flag
    st.user = null;
    db.user = null;
    db.addresses = []; // User B starts with no saved addresses
    await page.evaluate(() => {
      localStorage.removeItem("howdiUser");
      localStorage.removeItem("howdiSessionToken");
      sessionStorage.setItem("howdiPostLogout", "1");
    });
    // User B signs in
    st.user = USER_B;
    db.user = USER_B;
    await page.evaluate((u) => {
      localStorage.setItem("howdiUser", JSON.stringify(u));
      localStorage.setItem("howdiSessionToken", "token_b");
      sessionStorage.removeItem("howdiPostLogout");
      sessionStorage.removeItem("s");
    }, USER_B);
    await page.reload();
    await page.locator(".howdi-dock-v2, .fhv-dock").first().waitFor({ timeout: 20000 });
    await describeJob(page);
    await btn(page, "Book Suresh").click();
    await page.locator('[data-testid="W03-request"]').waitFor();
    await page.waitForTimeout(500);
    const userB_addr = await page.locator('[data-testid="W03-request"] textarea').first().inputValue();
    ok(W, "Account A -> logout -> Account B: User A private address never leaks to User B", !/Gandhi Street|Flat 4B/.test(userB_addr) && userB_addr === "");
    ok(W, "no page errors in Account A -> logout -> Account B", errs.length === 0, errs.join(" | "));
    await ctx.close();
  }

  // Check 2: Guest -> Authenticated migration and strict privacy filtering
  {
    const db = makeDb({ now: NOW, user: null });
    const { ctx, page, st, errs } = await open(W, { db, user: null });
    await describeJob(page);
    await btn(page, "Book Suresh").click();
    await page.locator('[data-testid="W03-request"]').waitFor();
    await page.waitForTimeout(500);
    await page.locator('[data-testid="W03-request"] input[aria-required="true"]').first().fill("Nayeem Nagar, Hanamkonda");
    await page.locator('[data-testid="W03-request"] textarea').first().fill("Private Flat 99, Confidential Road");
    await page.waitForTimeout(200);
    await btn(page, "Send request to Suresh").click();
    await page.waitForTimeout(600);

    const guestStored = await page.evaluate(() => sessionStorage.getItem("howdi.work.bookdraft.v2"));
    ok(W, "guest draft: private address excluded from storage", !/Private Flat 99|Confidential Road/.test(guestStored || "") && !("address" in (safeJson(guestStored) || {})));

    // User logs in
    st.user = USER;
    db.user = USER;
    await page.evaluate((u) => {
      localStorage.setItem("howdiUser", JSON.stringify(u));
      localStorage.setItem("howdiSessionToken", "t");
    }, USER);
    await page.reload();
    await page.locator(".howdi-dock-v2, .fhv-dock").first().waitFor({ timeout: 20000 });
    await describeJob(page);
    await page.locator('[data-testid="W03-request"]').waitFor({ timeout: 15000 });
    await page.waitForTimeout(500);

    const afterLoginAddr = await page.locator('[data-testid="W03-request"] textarea').first().inputValue();
    ok(W, "after sign-in: guest private address (Private Flat 99) is NOT restored into sheet", !/Private Flat 99|Confidential Road/.test(afterLoginAddr));
    const guestKeyAfter = await page.evaluate(() => sessionStorage.getItem("howdi.work.bookdraft.v3:guest"));
    ok(W, "guest draft key is purged from storage after migration", guestKeyAfter === null);
    ok(W, "no page errors in guest migration check", errs.length === 0, errs.join(" | "));
    await ctx.close();
  }

  // Check 3: Storage denial fails closed safely
  {
    const db = makeDb({ now: NOW, user: USER });
    const { ctx, page, errs } = await open(W, { db, user: USER });
    await page.evaluate(() => {
      sessionStorage.setItem = () => { throw new DOMException("The operation is insecure.", "SecurityError"); };
    });
    await describeJob(page);
    await btn(page, "Book Suresh").click();
    await page.locator('[data-testid="W03-request"]').waitFor();
    await page.waitForTimeout(500);
    await btn(page, "Send request to Suresh").click();
    await page.locator('[data-testid="W04"]').waitFor({ timeout: 10000 });
    ok(W, "storage denial: booking succeeds and UI fails closed safely without uncaught exceptions", (await on(page, "W04")) && errs.length === 0);
    await ctx.close();
  }

  // Check 4: Interrupted migration cannot replay
  {
    const db = makeDb({ now: NOW, user: USER });
    const { ctx, page, errs } = await open(W, { db, user: USER });
    await page.evaluate(() => {
      sessionStorage.setItem("howdi.work.bookdraft.v3:guest", JSON.stringify({
        ref: "HW-SUR001",
        account: "guest",
        ts: Date.now(),
        service: "Plumber",
        slot: "Tomorrow 9am",
        area: "Khammam"
      }));
    });
    await page.evaluate(() => {
      const orig = sessionStorage.setItem.bind(sessionStorage);
      let hit = false;
      sessionStorage.setItem = (k, v) => {
        if (!hit && k.includes("account:")) {
          hit = true;
          throw new DOMException("Quota exceeded", "QuotaExceededError");
        }
        return orig(k, v);
      };
    });
    await describeJob(page);
    await page.waitForTimeout(500);
    const guestSurvives = await page.evaluate(() => sessionStorage.getItem("howdi.work.bookdraft.v3:guest"));
    ok(W, "interrupted migration fails closed: guest draft is purged and cannot replay", guestSurvives === null);
    ok(W, "no page errors during interrupted migration", errs.length === 0, errs.join(" | "));
    await ctx.close();
  }

}

await browser.close(); await server.close();
console.log(results.join("\n"));
const fails = results.filter((r) => r.startsWith("FAIL")).length;
console.log(`\n${results.length - fails} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
