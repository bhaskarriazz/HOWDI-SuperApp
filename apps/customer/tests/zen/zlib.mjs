// Shared Playwright helpers for the Zen V2 completion program (browser checks against a BUILT app, APIs mocked with page.route).
//   import { serve, launch, openApp, openZen, shot, legacyVisible, FRAMES } from "<scratch>/zen-tools/zlib.mjs";
//   const srv = await serve("<scratch>/zen-out/<name>", 0);            // static server with SPA fallback; srv.url, srv.close()
//   const browser = await launch();
//   const { page, errs, writes } = await openApp(browser, srv.url, { width: 390, user: USER, api: (req) => ({ ... }) | undefined });
//   await openZen(page, "home", "G20");                                 // hash deep link  #zenmod=home&zen=G20  (the same one the tests/review use)
//   await shot(page, "<scratch>/zen-out/shots/G20-390.png");
// The mock answers http://localhost:5000/** (the app's API base in a plain build). `api(req)` returns {status?, json} or undefined (-> 404 "not mocked").
// Nothing here touches the repository; every run is local (127.0.0.1) and uses synthetic data.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
// Paths come from the environment so the same check runs anywhere: ZEN_FRAMES (approved frames) and PLAYWRIGHT (playwright/index.mjs).
const S = process.env.ZEN_SCRATCH || process.cwd();
export const FRAMES = process.env.ZEN_FRAMES || `${S}/zen-frames`;                       // approved frames: <ID>-<Name>.png (390x844 mobile; desktop 1280x800)
export const PW = process.env.PLAYWRIGHT || "playwright";
const MIME = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".ico": "image/x-icon", ".webmanifest": "application/manifest+json", ".txt": "text/plain", ".map": "application/json" };

export function serve(dir, port = 0) {
  return new Promise((resolve) => {
    const root = path.resolve(dir);
    const srv = http.createServer((req, res) => {
      const u = new URL(req.url, "http://x"); let p = path.join(root, decodeURIComponent(u.pathname));
      if (!p.startsWith(root)) { res.writeHead(403); return res.end(); }
      if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(root, "index.html"); // SPA fallback
      res.writeHead(200, { "Content-Type": MIME[path.extname(p)] || "application/octet-stream", "Cache-Control": "no-store" });
      fs.createReadStream(p).pipe(res);
    });
    srv.listen(port, "127.0.0.1", () => resolve({ url: `http://127.0.0.1:${srv.address().port}`, close: () => new Promise((r) => srv.close(r)) }));
  });
}
export async function launch(opts = {}) {
  const { chromium } = await import(PW);
  const executablePath = process.env.CHROMIUM_EXECUTABLE_PATH || undefined;
  return chromium.launch({ args: ["--no-sandbox"], ...(executablePath ? { executablePath } : {}), ...opts });
}

// Open the built app as a (synthetic) signed-in person. user=null opens signed out.
export async function openApp(browser, baseUrl, { width = 390, height = 900, user = { full_name: "Asha Rao", public_username: "asha" }, api, dark = false, extraInit, ready = "dock" } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: dark ? "dark" : "light" });
  const page = await ctx.newPage(); const errs = []; const writes = [];
  page.on("pageerror", (e) => errs.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR|not mocked|404/.test(m.text())) errs.push(`console: ${m.text()}`); });
  await page.addInitScript(() => { try { localStorage.setItem("howdiIntroSeen", "1"); } catch { /* storage blocked */ } }); // the first-open intro would swallow the first clicks
  if (user) await page.addInitScript((u) => { try { if (!sessionStorage.getItem("zlib.s")) { localStorage.setItem("howdiUser", JSON.stringify(u)); localStorage.setItem("howdiSessionToken", "t"); sessionStorage.setItem("zlib.s", "1"); } } catch { /* storage blocked */ } }, user);
  if (extraInit) await page.addInitScript(extraInit);
  await page.route(/fonts\.googleapis|fonts\.gstatic/, (r) => r.abort());
  await page.route(/^http:\/\/localhost:5000\//, async (route) => {
    const req = route.request(); const u = new URL(req.url()); const method = req.method();
    if (method !== "GET") writes.push(`${method} ${u.pathname}`);
    const r = (api && (await api({ method, path: u.pathname, query: u.searchParams, url: u, body: safeJson(req.postData()), user }))) || undefined;
    if (r === undefined) { // defaults every screen needs to render the shell
      if (u.pathname === "/api/profile/me") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: "success", user, profile: user }) });
      if (/presence\/(heartbeat|offline)$/.test(u.pathname)) return route.fulfill({ status: 200, contentType: "application/json", body: '{"status":"success"}' });
      return route.fulfill({ status: 404, contentType: "application/json", body: '{"status":"error","message":"not mocked"}' });
    }
    return route.fulfill({ status: r.status || 200, contentType: "application/json", body: JSON.stringify(r.json ?? r) });
  });
  await page.goto(`${baseUrl}/`);
  if (ready === "root") await page.locator("#root > *").first().waitFor({ state: "attached", timeout: 20000 });
  else await page.locator(".howdi-dock-v2").waitFor({ timeout: 20000 });
  return { ctx, page, errs, writes };
}
const safeJson = (s) => { try { return s ? JSON.parse(s) : undefined; } catch { return undefined; } };

// Deep link to one Zen screen:  #zenmod=<area>&zen=<ID>   (areas: home shop move work learn spark roles)
export async function openZen(page, area, id, { wait = 700 } = {}) {
  await page.evaluate(([a, i]) => { window.location.hash = `zenmod=${a}&zen=${i}`; }, [area, id]);
  await page.locator(`[data-testid="${id}"], .zen-host[data-zen-screen="${id}"]`).first().waitFor({ timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(wait);
}
export async function shot(page, file, { full = false } = {}) { fs.mkdirSync(path.dirname(file), { recursive: true }); await page.screenshot({ path: file, fullPage: full }); return file; }

// What is on screen? A Zen screen is [data-zen-screen] (ZenModule host) — Connect's Zen pages are the approved V2 pages; anything else visible in the
// pillar area is a legacy surface. `legacyVisible` lists the known old-surface markers that are actually visible (empty list = none).
export const LEGACY_MARKERS = {
  "old Shop landing / catalogue (cream/green)": ".hs2-categories, .hs2-hero, .shop-v8-link, [data-navigation-os='active'] .shop-os, .howdi-os-home .announcement-main",
  "old cart overlay": ".cart-drawer, .cart-overlay, .hcart, [aria-label='Shopping cart'], .cart-panel",
  "old Learn & Earn portal": ".hle-shell",
  "V8 Learn": ".v8l",
  "V8 Works / Classic Works": ".v8w, .works-classic, .howdi-works-classic",
  "V8 Move": ".v8m",
  "V8 My HOWDI account panel": ".ppv8-orders, .ppv8, .mh-hub, .mh-panel, .howdi-mh-panel",
  "V8 Wallet / HPay (Connect shell)": ".hpay-v8, .v8-wallet, .hpay-workspace, [data-howdi-hpay]",
  "legacy notification panel": ".notification-panel, .howdi-notification-panel, [data-howdi-notifications]",
  "legacy account menu": ".howdi-account-menu, .account-menu-panel",
};
export function legacyVisible(page) {
  return page.evaluate((markers) => {
    const vis = (el) => { const b = el.getBoundingClientRect(); const s = getComputedStyle(el); return b.width > 2 && b.height > 2 && s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) !== 0; };
    const out = [];
    for (const [name, sel] of Object.entries(markers)) { let hit = false; try { hit = [...document.querySelectorAll(sel)].some(vis); } catch { /* bad selector in this build */ } if (hit) out.push(name); }
    return out;
  }, LEGACY_MARKERS);
}
// A ZenModule host is a zero-height wrapper (its .zk-page child is position:fixed), so a host counts as on screen when a .zk-page inside it is visible.
export const zenOnScreen = (page) => page.evaluate(() => { const vis = (el) => { const b = el.getBoundingClientRect(); const s = getComputedStyle(el); return b.width > 2 && b.height > 2 && s.visibility !== "hidden" && s.display !== "none"; };
  return [...document.querySelectorAll("[data-zen-screen]")].filter((e) => vis(e) || [...e.querySelectorAll(".zk-page")].some(vis)).map((e) => `${e.getAttribute("data-zen-area")}:${e.getAttribute("data-zen-screen")}`); });
export const dockActive = (page) => page.evaluate(() => document.querySelector(".howdi-dock-v2 .is-active")?.getAttribute("data-destination") || null);

// tiny assertion collector: const t = tests(); t.ok("name", cond, "detail"); await t.done();
export function tests(label = "") {
  const results = []; let width = "";
  return {
    at(w) { width = w; },
    ok(name, cond, detail = "") { results.push(`${cond ? "PASS" : "FAIL"}  ${width ? `[${width}] ` : ""}${name}${!cond && detail ? `  — ${detail}` : ""}`); },
    done() { const failed = results.filter((r) => r.startsWith("FAIL")).length; console.log(results.join("\n")); console.log(`\n${label ? `${label}: ` : ""}${results.length - failed}/${results.length} passed`); return failed; },
  };
}
