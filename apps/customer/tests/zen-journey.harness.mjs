// Shared browser harness for the Q-012 journey suites (worker · Move · school). Test-only: no product file is imported.
// Same conventions as zen-states.browser.mjs: a BUILT app served from DIST on 127.0.0.1, every API answered synthetically by
// page.route, deep links through `#zenmod=<area>&zen=<SCREEN>`, one PASS/FAIL line per check, screenshots when SHOTS is set.
//   npm run build && PLAYWRIGHT=/path/to/playwright/index.mjs node apps/customer/tests/<suite>.browser.mjs
//   env: DIST=<built app dir> (default ./dist)  WIDTHS=390,768,1280,1440 (default 390,1280)  SHOTS=<dir>
// Nothing here reaches a server or a real account. Mocked-API evidence only — it is not acceptance against the real backend.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
export const DIST = path.resolve(process.env.DIST || fileURLToPath(new URL("../dist", import.meta.url)));
export const SHOTS = process.env.SHOTS || "";
export const WIDTHS = (process.env.WIDTHS || "390,1280").split(",").map(Number);
const MIME = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
const srv = http.createServer((req, res) => {
  let p = path.join(DIST, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!p.startsWith(DIST) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(DIST, "index.html");
  res.writeHead(200, { "Content-Type": MIME[path.extname(p)] || "application/octet-stream" }); fs.createReadStream(p).pipe(res);
});
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
export const BASE = `http://127.0.0.1:${srv.address().port}`;
export const browser = await chromium.launch({ args: ["--no-sandbox"] });

export const results = [];
export const ok = (w, n, c, x = "") => results.push(`${c ? "PASS" : "FAIL"}  [${w}] ${n}${x ? `  — ${String(x).slice(0, 160)}` : ""}`);
export const USER = { full_name: "Asha Rao", name: "Asha Rao", public_username: "asha", username: "asha", id: 7 };
export const json = (body, status = 200) => ({ status, json: body });
export const err = (status, code, message) => ({ status, json: { status: "error", code, message } });

// open(): a signed-in (or signed-out: user=null) returning visitor on the built app. `api(req)` answers each call; req = { method, path, query, body, headers }.
export async function open({ width, api, user = USER, init }) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } }); const page = await ctx.newPage(); const errs = []; const writes = []; const calls = [];
  await page.addInitScript(() => { try { localStorage.setItem("howdiWelcomeSeen", "1"); localStorage.setItem("howdiIntroSeen", "1"); } catch { /* storage blocked */ } });
  page.on("pageerror", (e) => errs.push(e.message));
  if (user) await page.addInitScript((u) => { try { if (!sessionStorage.getItem("s")) { localStorage.setItem("howdiUser", JSON.stringify(u)); localStorage.setItem("howdiSessionToken", "t"); sessionStorage.setItem("s", "1"); } } catch { /* */ } }, user);
  if (init) await page.addInitScript(init);
  await page.route(/fonts\.googleapis|fonts\.gstatic/, (r) => r.abort());
  await page.route(/^http:\/\/localhost:5000\//, async (route) => {
    const req = route.request(); const u = new URL(req.url()); const method = req.method(); let body; try { body = req.postData() ? JSON.parse(req.postData()) : undefined; } catch { body = undefined; }
    const headers = req.headers(); calls.push(`${method} ${u.pathname}${u.search}`);
    if (method !== "GET" && !/presence|profile\/me\/settings|^\/api\/v8\/me\/active-day$/.test(u.pathname)) writes.push(`${method} ${u.pathname}`);
    const r = api && (await api({ method, path: u.pathname, query: u.searchParams, body, headers }));
    if (r) return route.fulfill({ status: r.status || 200, contentType: "application/json", body: JSON.stringify(r.json) });
    if (u.pathname === "/api/profile/me") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: "success", user, profile: user }) });
    if (/presence\/(heartbeat|offline)$/.test(u.pathname)) return route.fulfill({ status: 200, contentType: "application/json", body: '{"status":"success"}' });
    return route.fulfill({ status: 404, contentType: "application/json", body: '{"status":"error","code":"NOT_MOCKED","message":"not mocked"}' });
  });
  await page.goto(`${BASE}/`); await page.locator(".howdi-dock-v2").waitFor({ timeout: 20000 });
  return { ctx, page, errs, writes, calls };
}
export const deep = async (page, hash, id) => { await page.evaluate((h) => { window.location.hash = h; }, hash); await page.locator(`[data-testid="${id}"]`).first().waitFor({ timeout: 15000 }).catch(() => {}); await page.waitForTimeout(800); };
export const on = (page, id) => page.locator(`[data-testid="${id}"]`).first();
// A screen wrapper may have no box of its own (the Learn frame wraps a positioned page), so a laid-out descendant counts too.
export const visible = async (page, id) => (await on(page, id).count()) > 0 && await page.evaluate((i) => { const el = document.querySelector(`[data-testid="${i}"]`); if (!el) return false; const vis = (e) => { const b = e.getBoundingClientRect(); return b.width > 2 && b.height > 2; }; return vis(el) || [...el.querySelectorAll(".zk-page, .zw, .zmv-body, .zl, .zk-card")].some(vis); }, id);
// Click through the DOM (a sticky page header can sit over a row at narrow widths; this is a test convenience, not a product behaviour claim).
export const tap = (loc) => loc.first().evaluate((el) => el.click());
export const bodyText = (page) => page.locator("body").innerText();
export const text = (page, id) => on(page, id).innerText().catch(() => "");
export const shot = async (page, w, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${name}-${w}.png`), fullPage: false }); } };
export const btn = (page, id, label) => on(page, id).getByRole("button", { name: label, exact: false }).first();
export const noErrors = (w, errs) => ok(w, "no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
// Horizontal overflow at this width is a layout defect (approved composition must fit).
export const noHScroll = async (page, w, id) => ok(w, `${id} has no horizontal page scroll`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));

export async function finish() {
  const failed = results.filter((r) => r.startsWith("FAIL")).length;
  console.log(results.join("\n")); console.log(`\n${results.length - failed}/${results.length} passed`);
  await browser.close(); srv.close(); process.exit(failed ? 1 : 0);
}
