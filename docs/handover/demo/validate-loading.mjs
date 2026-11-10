// HOWDI local-demo loading validation (Claude Code, Q-012 loading-contract lane, Issue #67, 10 Nov 2026).
// Proves the demo config correction: with VITE_API_BASE_URL matching the backend port, a real browser sends every /api request
// to the backend (none fall back to localhost:5000), the backend answers /api/health, and an IDENTIFIED public GET data endpoint
// returns a 2xx data body. Local demo only: reads a pre-built dist, talks to a running demo backend; no deployment, no secret.
//   node docs/handover/demo/validate-loading.mjs --dist <built-dir> [--backend http://127.0.0.1:5066] \
//        [--public-get "/api/shop/catalogue/products?sort=newest&limit=1"] [--playwright <index.mjs>]
import path from "node:path"; import { pathToFileURL } from "node:url"; import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { createStaticServer } = require("./serve-static.cjs");   // one path-contained server impl, shared with serve-static.cjs (CW2 finding 3)

// R2 (CW2 finding 2): an identified public GET endpoint must answer 200–299 with a data body. Redirects (handled manually, not
// followed), /api/health, and non-data 2xx do not satisfy it. Returns { ok, status, reason }. Exported so it can be unit-tested.
export async function checkPublicGet(backend, publicPath, fetchImpl = fetch) {
  const base = String(backend).replace(/\/+$/, "");
  const bare = String(publicPath).split("?")[0];
  if (/\/api\/health$/.test(bare)) return { ok: false, status: 0, reason: "health is not a data endpoint" };
  if (!/^\/api\//.test(bare)) return { ok: false, status: 0, reason: "not an /api path" };
  let r;
  try { r = await fetchImpl(base + publicPath, { method: "GET", redirect: "manual", headers: { accept: "application/json" } }); }
  catch (e) { return { ok: false, status: 0, reason: "request failed: " + (e && e.message ? e.message : e) }; }
  if (r.status >= 300 && r.status < 400) return { ok: false, status: r.status, reason: "redirect not accepted" };
  if (r.status < 200 || r.status >= 300) return { ok: false, status: r.status, reason: "status not 2xx" };
  let body = null; try { body = await r.json(); } catch { body = null; }
  // Endpoint-appropriate data: the catalogue endpoint must carry a products array (an empty array is legitimate). A bare
  // {status:"success"} without the collection is rejected, as are non-object/array bodies. (CW2 R2.)
  const isData = body && typeof body === "object" && !Array.isArray(body) && Array.isArray(body.products);
  const reason = isData ? "" : (body && typeof body === "object" && body.status === "success" ? "2xx success but no products array" : "2xx but not a products data body");
  return { ok: Boolean(isData), status: r.status, reason };
}

const isMain = import.meta.url === pathToFileURL(process.argv[1] || "").href;

// Focused, dependency-free self-test of the two boundary conditions CW2 flagged (R2 success-only rejection, R3 symlink escape).
// No PostgreSQL, no real app, no browser. Run: `node validate-loading.mjs --selftest`.
async function selftest() {
  const http = await import("node:http"); const fs = await import("node:fs"); const os = await import("node:os");
  const results = []; const ok = (n, c, x = "") => { results.push(c); console.log(`${c ? "PASS" : "FAIL"} | ${n}${x ? " | " + x : ""}`); };
  const J = (res, code, obj) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(obj)); };
  const fake = (route) => new Promise((r) => { const s = http.createServer((req, res) => route(res, new URL(req.url, "http://x"))); s.listen(0, "127.0.0.1", () => r({ base: `http://127.0.0.1:${s.address().port}`, close: () => s.close() })); });
  const PUB = "/api/shop/catalogue/products?sort=newest&limit=1";
  // R2a: 200 with an empty products array is accepted
  let b = await fake((res, u) => u.pathname === "/api/shop/catalogue/products" ? J(res, 200, { status: "success", total: 0, products: [] }) : J(res, 404, {}));
  let r = await checkPublicGet(b.base, PUB); ok("R2: 200 with empty products array → accepted", r.ok === true, `status ${r.status} ${r.reason}`); b.close();
  // R2b: success-only (no products) is rejected
  b = await fake((res, u) => u.pathname === "/api/shop/catalogue/products" ? J(res, 200, { status: "success" }) : J(res, 404, {}));
  r = await checkPublicGet(b.base, PUB); ok("R2: {status:success} without products → rejected", r.ok === false && /no products array/.test(r.reason), r.reason); b.close();
  // R3: a symlink inside dist pointing outside must never be served
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "howdi-demo-selftest-")); const dist = path.join(tmp, "dist"); fs.mkdirSync(dist);
  fs.writeFileSync(path.join(dist, "index.html"), '<!doctype html><title>demo</title><div class="howdi-dock-v2"></div>');
  fs.writeFileSync(path.join(dist, "app.js"), "console.log(1)");
  const outside = path.join(tmp, "outside.txt"); fs.writeFileSync(outside, "SECRET-OUTSIDE-MARKER");
  fs.symlinkSync(outside, path.join(dist, "link.txt"));            // dist/link.txt -> ../outside.txt (escape via symlink)
  const { createStaticServer } = require("./serve-static.cjs");
  const srv = createStaticServer(dist); await new Promise((res) => srv.listen(0, "127.0.0.1", res)); const base = `http://127.0.0.1:${srv.address().port}`;
  const get = async (pth) => { const resp = await fetch(base + pth, { redirect: "manual" }); return { s: resp.status, t: await resp.text() }; };
  let g = await get("/link.txt"); ok("R3: symlink inside dist to outside file → denied, outside bytes never served", g.s === 403 && !/SECRET-OUTSIDE-MARKER/.test(g.t), `status ${g.s}`);
  g = await get("/app.js"); ok("R3: legitimate in-root file still served", g.s === 200 && /console/.test(g.t));
  g = await get("/"); ok("R3: SPA index still served", g.s === 200 && /demo/.test(g.t));
  g = await get("/..%2f..%2foutside.txt"); ok("R3: encoded traversal still rejected", g.s === 400 && !/SECRET-OUTSIDE-MARKER/.test(g.t));
  srv.close(); fs.rmSync(tmp, { recursive: true, force: true });
  const failed = results.filter((c) => !c).length;
  console.log(`\nSELFTEST RESULT: ${results.length - failed}/${results.length} passed`);
  process.exit(failed === 0 ? 0 : 1);
}

if (process.argv.includes("--selftest")) { await selftest(); }
else if (isMain) {
  const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
  const DIST = arg("--dist"); const BACKEND = arg("--backend", "http://127.0.0.1:5066").replace(/\/+$/, "");
  const PUBLIC_GET = arg("--public-get", "/api/shop/catalogue/products?sort=newest&limit=1");
  const PW = arg("--playwright", process.env.PLAYWRIGHT || "playwright");
  const fs = await import("node:fs");
  if (!DIST || !fs.existsSync(path.join(DIST, "index.html"))) { console.error("validate-loading: --dist must point at a built customer app (with index.html)"); process.exit(2); }
  const results = []; const ok = (n, c, x = "") => { results.push(c); console.log(`${c ? "PASS" : "FAIL"} | ${n}${x ? " | " + x : ""}`); };
  const backendHost = new URL(BACKEND).host;

  let health = null; try { const r = await fetch(`${BACKEND}/api/health`); health = { status: r.status, body: await r.json().catch(() => ({})) }; } catch (e) { health = { error: String(e.message || e) }; }
  ok("backend /api/health answers 200", health && health.status === 200 && health.body && health.body.status === "ok", JSON.stringify(health).slice(0, 120));

  const pg = await checkPublicGet(BACKEND, PUBLIC_GET);
  ok(`identified public GET ${PUBLIC_GET.split("?")[0]} returns 2xx data (no redirect, not health)`, pg.ok, `status ${pg.status}${pg.reason ? " — " + pg.reason : ""}`);

  const http = await import("node:http");
  const srv = createStaticServer(DIST); await new Promise((r) => srv.listen(0, "127.0.0.1", r)); const appOrigin = `http://127.0.0.1:${srv.address().port}`;
  const { chromium } = await import(PW.startsWith("/") ? pathToFileURL(PW).href : PW);
  const browser = await chromium.launch({ args: ["--no-sandbox"] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } }); const page = await ctx.newPage();
  await page.addInitScript(() => { try { localStorage.setItem("howdiWelcomeSeen", "1"); localStorage.setItem("howdiIntroSeen", "1"); } catch {} });
  await page.route(/fonts\.googleapis|fonts\.gstatic/, (r) => r.abort());
  const hosts = {}; const twoxxPaths = new Set();
  page.on("request", (q) => { const u = new URL(q.url()); if (u.pathname.startsWith("/api/")) hosts[u.host] = (hosts[u.host] || 0) + 1; });
  page.on("response", (r) => { const u = new URL(r.url()); if (u.pathname.startsWith("/api/") && r.status() >= 200 && r.status() < 300) twoxxPaths.add(u.pathname); });
  await page.goto(appOrigin); await page.locator(".howdi-dock-v2").waitFor({ timeout: 20000 }).catch(() => {}); await page.waitForTimeout(6000);
  await ctx.close(); await browser.close(); srv.close();

  const apiHosts = Object.keys(hosts); const toDefault = hosts["localhost:5000"] || 0; const total = Object.values(hosts).reduce((a, b) => a + b, 0);
  ok("the app issued /api requests", total > 0, `total ${total}`);
  ok(`every /api request targets the demo backend (${backendHost})`, apiHosts.length === 1 && apiHosts[0] === backendHost, `hosts: ${JSON.stringify(hosts)}`);
  ok("no /api request fell back to localhost:5000 (negative-control guard)", toDefault === 0, `to 5000: ${toDefault}`);
  ok("at least one /api response in the browser was 2xx", twoxxPaths.size > 0, `2xx paths: ${twoxxPaths.size}`);

  const failed = results.filter((c) => !c).length;
  console.log(`\nRESULT: ${results.length - failed}/${results.length} passed (backend ${BACKEND}, dist ${DIST})`);
  process.exit(failed === 0 ? 0 : 1);
}
