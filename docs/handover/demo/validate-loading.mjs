// HOWDI local-demo loading validation (Claude Code, Q-012 loading-contract lane, Issue #67, 10 Nov 2026).
// Proves the demo config correction: with VITE_API_BASE_URL matching the backend port, a real browser sends every /api request
// to the backend (none fall back to localhost:5000), the backend answers /api/health, and at least one public data read returns 200.
// Local demo only: no deployment, no secret, no source change; it reads a pre-built dist and talks to a running demo backend.
//   node docs/handover/demo/validate-loading.mjs --dist <built-dir> [--backend http://127.0.0.1:5066] [--playwright <index.mjs>]
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { pathToFileURL } from "node:url";
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const DIST = arg("--dist"); const BACKEND = (arg("--backend", "http://127.0.0.1:5066")).replace(/\/+$/, "");
const PW = arg("--playwright", process.env.PLAYWRIGHT || "playwright");
if (!DIST || !fs.existsSync(path.join(DIST, "index.html"))) { console.error("validate-loading: --dist must point at a built customer app (with index.html)"); process.exit(2); }
const results = []; const ok = (n, c, x = "") => { results.push({ n, c, x }); console.log(`${c ? "PASS" : "FAIL"} | ${n}${x ? " | " + x : ""}`); };
const backendHost = new URL(BACKEND).host;

// 1. backend health
let health = null; try { const r = await fetch(`${BACKEND}/api/health`); health = { status: r.status, body: await r.json().catch(() => ({})) }; } catch (e) { health = { error: String(e.message || e) }; }
ok("backend /api/health answers 200", health && health.status === 200 && health.body && health.body.status === "ok", JSON.stringify(health).slice(0, 120));

// 2. serve the built app and drive a real browser
const TYPES = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
const srv = http.createServer((req, res) => { let p = path.join(DIST, decodeURIComponent(new URL(req.url, "http://x").pathname)); if (p.endsWith("/")) p += "index.html"; if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(DIST, "index.html"); res.writeHead(200, { "content-type": TYPES[path.extname(p)] || "application/octet-stream" }); fs.createReadStream(p).pipe(res); });
await new Promise((r) => srv.listen(0, "127.0.0.1", r)); const appOrigin = `http://127.0.0.1:${srv.address().port}`;
const { chromium } = await import(PW.startsWith("/") ? pathToFileURL(PW).href : PW);
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } }); const page = await ctx.newPage();
await page.addInitScript(() => { try { localStorage.setItem("howdiWelcomeSeen", "1"); localStorage.setItem("howdiIntroSeen", "1"); } catch {} });
await page.route(/fonts\.googleapis|fonts\.gstatic/, (r) => r.abort());
const hosts = {}; const okStatuses = new Set();
page.on("request", (q) => { const u = new URL(q.url()); if (u.pathname.startsWith("/api/")) hosts[u.host] = (hosts[u.host] || 0) + 1; });
page.on("response", (r) => { const u = new URL(r.url()); if (u.pathname.startsWith("/api/") && r.status() < 400) okStatuses.add(u.pathname); });
await page.goto(appOrigin); await page.locator(".howdi-dock-v2").waitFor({ timeout: 20000 }).catch(() => {}); await page.waitForTimeout(6000);
await ctx.close(); await browser.close(); srv.close();

const apiHosts = Object.keys(hosts); const toBackend = hosts[backendHost] || 0; const toDefault = hosts["localhost:5000"] || 0; const total = Object.values(hosts).reduce((a, b) => a + b, 0);
ok("the app issued /api requests", total > 0, `total ${total}`);
ok(`every /api request targets the demo backend (${backendHost})`, apiHosts.length === 1 && apiHosts[0] === backendHost, `hosts: ${JSON.stringify(hosts)}`);
ok("no /api request fell back to localhost:5000", toDefault === 0, `to 5000: ${toDefault}`);
ok("at least one public data read returned 2xx (reads reach the backend)", okStatuses.size > 0, `2xx paths: ${okStatuses.size}`);

const failed = results.filter((r) => !r.c).length;
console.log(`\nRESULT: ${results.length - failed}/${results.length} passed (backend ${BACKEND}, dist ${DIST})`);
process.exit(failed === 0 ? 0 : 1);
