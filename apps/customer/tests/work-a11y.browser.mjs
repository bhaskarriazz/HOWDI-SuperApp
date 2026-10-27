// Zen V2 Work — booking creation and state screens, against a synthetic API (zen-work.fixtures.mjs mirrors backend/works-v8.cjs rules).
//   npm run build && PLAYWRIGHT=/path/to/playwright/index.mjs node apps/customer/tests/zen-work.browser.mjs
// Flow under test: W01 → W02 describe job → W03 choose worker → request sheet → POST /api/v8/works/bookings → W04 "Request sent";
// plus idempotent retry, slot-taken recovery, signed-out, params.ref preselect, R09 cancel, R10 no-show, WBK resolver and TA01 teacher application.
// env: DIST=<built app dir>  WIDTHS=390,768,1280,1440  SHOTS=<dir>
import fs from "node:fs";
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
  await page.goto(`${BASE}/`); await page.locator(".howdi-dock-v2").waitFor({ timeout: 20000 });
  await page.clock.setFixedTime(now);
  return { ctx, page, errs, st };
}
const zen = async (page, area, id) => { await page.evaluate(([a, i]) => { window.location.hash = `zenmod=${a}&zen=${i}`; }, [area, id]); await page.locator(`[data-testid="${id}"]`).first().waitFor({ timeout: 15000 }); await page.waitForTimeout(500); };
const on = (page, id) => page.locator(`[data-testid="${id}"]`).first().isVisible().catch(() => false);
const btn = (page, name) => page.getByRole("button", { name, exact: false }).first();
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const describeJob = async (page) => { await zen(page, "work", "W01"); await page.getByText("Plumber", { exact: true }).first().click(); await page.locator("#zw-prob").fill("Kitchen tap is leaking at the base, drips all night."); await btn(page, "See workers").click(); await page.locator('[data-testid="W03"]').waitFor(); await page.waitForTimeout(900); };


const AXE = fs.readFileSync(process.env.AXE, "utf8"); let bad = 0;
const scan = async (page, name) => { await page.addScriptTag({ content: AXE }); const r = await page.evaluate(async () => { const x = await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }); return x.violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, ex: v.nodes[0].html.slice(0, 150), why: (v.nodes[0].failureSummary || "").split("\n").slice(1, 3).join(" ").slice(0, 160) })); }); ok("a11y", `${name}: ${r.length} axe violation type(s)`, r.length === 0, JSON.stringify(r)); if (r.length) bad++; };
for (const W of [390, 1280]) {
  { const db = makeDb({ now: NOW, user: USER }); const { ctx, page } = await open(W, { db });
    await zen(page, "work", "W01"); await scan(page, `W01 @${W}`);
    await page.getByText("Plumber", { exact: true }).first().click(); await page.locator("#zw-prob").waitFor(); await scan(page, `W02 @${W}`);
    await page.locator("#zw-prob").fill("Kitchen tap is leaking at the base, drips all night."); await btn(page, "See workers").click(); await page.locator('[data-testid="W03"]').waitFor(); await page.waitForTimeout(500); await scan(page, `W03 @${W}`);
    await btn(page, "Book Suresh").click(); await page.locator('[data-testid="W03-request"]').waitFor(); await page.waitForTimeout(500); await scan(page, `W03 request sheet @${W}`); await ctx.close(); }
  for (const [state, extra] of [["confirmed", {}], ["en_route", {}], ["in_progress", {}], ["completed", {}]]) {
    const db = makeDb({ now: NOW, user: USER }); addBooking(db, { code: "BKG-0A1B2C3D4E5F", workerRef: "HW-SUR001", state, starts_at: T(10, 0, state === "confirmed" ? 1 : 0), summary: "Kitchen tap leak", ...extra }); const { ctx, page } = await open(W, { db });
    await page.goto(`${page.url().split("#")[0]}`); await zen(page, "work", "W04").catch(() => {}); await page.waitForTimeout(500); await scan(page, `W04 (${state}) @${W}`); await ctx.close(); }
}
await browser.close(); await server.close();
console.log(results.join("\n")); console.log(`work-a11y: ${results.length - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
