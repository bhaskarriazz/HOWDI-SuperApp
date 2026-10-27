// Move journeys against the REAL rides backend (backend/server.js, rides-v8.cjs) on a DISPOSABLE PostgreSQL database (name ends _preview).
// Same Move-only harness as move-journeys.browser.mjs, but /api is proxied to the real server with real session tokens. No payments/HPay.
//   MOVE_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres PLAYWRIGHT=<playwright index.mjs> [SHOTS=<dir>] node tests/move-live.browser.mjs
import { build } from "vite"; import { createRequire } from "node:module";
import { fileURLToPath } from "node:url"; import path from "node:path"; import fs from "node:fs"; import os from "node:os"; import http from "node:http"; import net from "node:net"; import crypto from "node:crypto"; import { spawn } from "node:child_process";
const base0 = process.env.MOVE_PG_URL; if (!base0) { console.error("MOVE_PG_URL required"); process.exit(2); }
const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const here = path.dirname(fileURLToPath(import.meta.url)); const backendDir = path.resolve(here, "../../../backend");
const pg = createRequire(path.join(backendDir, "package.json"))("pg"); // the backend's own pg driver
const withDb = (n) => { const u = new URL(base0); u.pathname = "/" + n; return u.toString(); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const freePort = () => new Promise((ok) => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });
let pass = 0, fail = 0; const t = (n, c, x) => { if (c) pass++; else { fail++; console.log("FAIL", n, x === undefined ? "" : JSON.stringify(x).slice(0, 400)); } };
const out = fs.mkdtempSync(path.join(os.tmpdir(), "move-live-")); process.env.MOVE_HARNESS_OUT = out;
await build({ configFile: path.join(here, "move-harness/vite.config.mjs"), logLevel: "error" });
const dbName = `howdi_mvlive_${process.pid}_preview`; const admin = new pg.Pool({ connectionString: withDb("postgres") }); await admin.query(`CREATE DATABASE "${dbName}"`); const pool = new pg.Pool({ connectionString: withDb(dbName) });
const bport = await freePort(); let log = "";
const srv = spawn(process.execPath, [path.join(backendDir, "server.js")], { cwd: backendDir, env: { ...process.env, DATABASE_URL: withDb(dbName), PORT: String(bport), HOST: "127.0.0.1", HOWDI_CONNECT_REF_SECRET: "move", HOWDI_RIDES_PREVIEW: "1", HOWDI_PREVIEW_SANDBOX: "1", NODE_ENV: "test" }, stdio: ["ignore", "pipe", "pipe"] });
srv.stdout.on("data", (d) => { log += d; }); srv.stderr.on("data", (d) => { log += d; });
let up = false; for (let i = 0; i < 120 && srv.exitCode === null; i++) { await sleep(1000); try { if ((await fetch(`http://127.0.0.1:${bport}/api/health`)).ok) { await sleep(3000); up = true; break; } } catch {} }
t("real backend up", up, log.slice(-400));
// static harness + same-origin proxy to the real backend
const web = http.createServer((req, res) => {
  if (req.url.startsWith("/api/")) { const p = http.request({ host: "127.0.0.1", port: bport, path: req.url, method: req.method, headers: req.headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); }); req.pipe(p); p.on("error", () => { res.writeHead(502); res.end("{}"); }); return; }
  const u = new URL(req.url, "http://x"); const f = path.join(out, u.pathname === "/" ? "index.html" : u.pathname); const ok = f.startsWith(out) && fs.existsSync(f) && fs.statSync(f).isFile();
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
  if (ok) { res.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream" }); res.end(fs.readFileSync(f)); } else { res.writeHead(404); res.end(); }
});
await new Promise((r) => web.listen(0, "127.0.0.1", r)); const base = `http://127.0.0.1:${web.address().port}`;
const SHOTS = process.env.SHOTS; if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const api = async (m, p, tok, body) => { const r = await fetch(`http://127.0.0.1:${bport}${p}`, { method: m, headers: { "content-type": "application/json", ...(tok ? { authorization: "Bearer " + tok } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }); const x = await r.text(); let j = null; try { j = JSON.parse(x); } catch {} return { status: r.status, json: j }; };
let n = 0; const mk = async (name, handle) => { n++; const tag = crypto.randomBytes(3).toString("hex"); const hid = "HWD-" + tag.toUpperCase() + n;
  const u = (await pool.query(`INSERT INTO users(full_name,email,phone,password_hash,howdi_id,master_id) VALUES($1,$2,$3,'x',$4,$5) RETURNING id`, [name, `mv${n}${tag}@example.test`, "9" + String(Math.floor(Math.random() * 1e9)).padStart(9, "0"), hid, "MST-" + hid])).rows[0];
  const tok = "tok-" + tag + crypto.randomBytes(5).toString("hex"); await pool.query(`INSERT INTO user_sessions(id,user_id,session_token,is_active,created_at,last_seen_at) VALUES(gen_random_uuid(),$1,$2,TRUE,NOW(),NOW())`, [u.id, tok]);
  if (handle) await pool.query(`INSERT INTO howdi_connect_profiles(user_id,public_username) VALUES($1,$2) ON CONFLICT (user_id) DO UPDATE SET public_username=EXCLUDED.public_username`, [u.id, handle + "_" + tag]);
  return { id: Number(u.id), tok, handle: handle ? handle + "_" + tag : null, name }; };
const future = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10);
const seedApp = (u, state, avail) => pool.query(`INSERT INTO howdi_ride_applications(code,user_id,vehicle_class,zone,details,state,available) VALUES($1,$2,'Auto','Bengaluru preview',$3,$4,$5)`, ["RA-" + crypto.randomBytes(4).toString("hex").toUpperCase(), u.id, JSON.stringify({ plate: "KA01AB1234", licence_until: future, permit_until: future, insurance_until: future, accessibility: "none", age_confirmed: true, declaration: true }), state, avail]);
let browser;
try {
  await pool.query(`INSERT INTO howdi_ride_zones(zone,vehicle_class,paused,reason,preview_checks) VALUES('Bengaluru preview','Auto',FALSE,'test',$1) ON CONFLICT(zone,vehicle_class) DO UPDATE SET paused=FALSE, preview_checks=$1`, [JSON.stringify({ operating_permission: true, permit: true, insurance: true, safety: true, support: true })]);
  const C = await mk("Cust One", "cust"), D = await mk("Drv One", "drv"), X = await mk("Other Drv", "oth"), N = await mk("Pending Drv", "pend"), H = await mk("No Handle", null), O = await mk("Outsider", "out");
  await seedApp(D, "approved", true); await seedApp(X, "approved", false); await seedApp(N, "submitted", false);
  browser = await chromium.launch();
  // Screen mounts its [data-testid] wrapper with a loading skeleton (aria-busy) inside it; wait until the skeleton is gone so reads see real content (M12-RELIABILITY-001).
  const ready = (page, screen) => page.waitForFunction((id) => { const el = document.querySelector(`[data-testid="${id}"]`); return !!el && !el.querySelector('[aria-busy="true"]'); }, screen, { timeout: 15000 }).catch(() => {});
  const open = async (u, screen, { w = 390, h = 844 } = {}) => { const c = await browser.newContext({ viewport: { width: w, height: h } }); const page = await c.newPage(); page.pe = []; page.on("pageerror", (e) => page.pe.push(String(e))); await page.goto(`${base}/?as=${u.name.replace(/ /g, "")}&token=${u.tok}#zen=${screen}`); await page.waitForSelector(`[data-testid="${screen}"]`, { timeout: 15000 }).catch(() => {}); await ready(page, screen); return page; };
  const goScreen = async (p, u, scr) => { await p.goto(`${base}/?as=${u.name.replace(/ /g, "")}&token=${u.tok}#zen=${scr}`); await p.reload(); await p.waitForSelector(`[data-testid="${scr}"]`, { timeout: 15000 }); await ready(p, scr); };
  const body = (p) => p.locator("body").innerText(); const shot = async (p, nm) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `${nm}.png`), fullPage: true }); };
  const waitText = (p, re, ms = 15000) => p.waitForFunction((s) => new RegExp(s).test(document.body.innerText), re.source, { timeout: ms }).then(() => true).catch(() => false);
  const rides = async () => (await pool.query(`SELECT code,state,customer_id,driver_id,payment_state FROM howdi_rides ORDER BY created_at`)).rows;

  // ---------- full journey through the UI with two browsers
  const rider = await open(C, "M01"), driver = await open(D, "M10");
  t("rider M01 loads real config (zone name from the server)", /BENGALURU PREVIEW/i.test(await body(rider)), (await body(rider)).slice(0, 160));
  t("driver desk loads from the real backend: online, no offers", /Online/.test(await body(driver)) && /No active offers/.test(await body(driver)), (await body(driver)).slice(0, 200));
  await rider.getByPlaceholder("Where to?").fill("Lalbagh Botanical Garden"); await rider.keyboard.press("Enter");
  t("M02 real instant quote shows a fixed fare for Auto", await waitText(rider, /Book Auto · ₹\d+/), (await body(rider)).slice(0, 200));
  await shot(rider, "live-customer-M02-390");
  await rider.getByRole("button", { name: /^Book Auto/ }).dblclick(); await rider.waitForSelector('[data-testid="M03"]', { timeout: 15000 }).catch(() => {});
  t("double-click on Book creates exactly one real ride row", (await rides()).length === 1, await rides());
  await shot(rider, "live-customer-M03-finding-390");
  await goScreen(driver, D, "M10"); t("driver receives the real offer (address withheld)", (await waitText(driver, /NEW RIDE OFFER/)) && !/Lalbagh/.test(await body(driver)), (await body(driver)).slice(0, 250));
  await shot(driver, "live-driver-M10-offer-390");
  await driver.getByRole("button", { name: "Accept" }).click(); await driver.waitForSelector('[data-testid="M11"]', { timeout: 15000 }).catch(() => {});
  t("real accept: ride is accepted and assigned to the driver", (await rides())[0].state === "accepted" && String((await rides())[0].driver_id) === String(D.id), await rides());
  const code = (await rides())[0].code;
  // role separation on the real API
  t("driver cannot cancel the rider's ride", [403, 404, 409].includes((await api("POST", `/api/v8/rides/${code}/cancel`, D.tok, {})).status));
  t("outsider cannot read the ride (404)", (await api("GET", `/api/v8/rides/${code}`, O.tok)).status === 404);
  t("outsider cannot consent", [403, 404].includes((await api("POST", `/api/v8/rides/${code}/consent`, O.tok, { fields: ["x"] })).status));
  t("customer cannot start the trip", [403, 404, 409].includes((await api("POST", `/api/v8/rides/${code}/start`, C.tok, { pin: "1234" })).status));
  t("anonymous request is 401", (await api("GET", "/api/v8/rides")).status === 401);
  await goScreen(rider, C, "M03"); t("rider sees Driver on the way + consent card", await waitText(rider, /Confirm what you share/), (await body(rider)).slice(0, 200));
  await rider.getByText("I affirm these fields for this ride.").click(); await rider.getByRole("button", { name: "Confirm and show my PIN" }).click(); await rider.waitForTimeout(800);
  await goScreen(driver, D, "M11"); t("driver sees consent card; pickup/destination still withheld", (await waitText(driver, /Confirm what you share/)) && !/Lalbagh/.test(await body(driver)));
  await driver.getByText("I affirm these fields for this ride.").click(); await driver.getByRole("button", { name: "Confirm", exact: true }).click(); await driver.waitForTimeout(800);
  await goScreen(rider, C, "M03"); const gotPin = await waitText(rider, /PICKUP PIN/); const pin = ((await body(rider)).match(/PICKUP PIN\s*\n?([\d\s\n]{4,12})/) || [])[1]?.replace(/\D/g, "");
  t("rider sees real PIN and plate after both consent", gotPin && /^\d{4}$/.test(pin || "") && /KA01AB1234/.test(await body(rider)), (await body(rider)).slice(0, 300));
  await shot(rider, "live-customer-M03-pin-390");
  await goScreen(driver, D, "M11"); await waitText(driver, /Enter rider/);
  const digits = (p) => driver.getByLabel(/PIN digit/).evaluateAll((els, v) => els.forEach((e, i) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(e, v[i]); e.dispatchEvent(new Event("input", { bubbles: true })); }), p);
  const wrong = pin === "0000" ? "1111" : "0000"; await digits(wrong); await driver.getByRole("button", { name: "Start trip" }).click(); await driver.waitForTimeout(1200);
  t("wrong PIN does not start the real trip and shows an error", (await rides())[0].state === "accepted" && (await driver.locator(".zk-note, [role=alert]").count()) > 0, (await body(driver)).slice(0, 300));
  await digits(pin); await driver.getByRole("button", { name: "Start trip" }).click(); await waitText(driver, /Trip is active/);
  t("right PIN starts the real trip", (await rides())[0].state === "in_trip", await rides()); await shot(driver, "live-driver-M11-active-390");
  await driver.getByRole("button", { name: "Complete trip" }).click(); await waitText(driver, /Trip completed/);
  t("driver completes the real trip", (await rides())[0].state === "completed", await rides());
  await goScreen(driver, D, "M12"); const d12 = await body(driver);
  t("M12 shows no fabricated amount (settlement status only)", !/₹4,380/.test(d12) && /Settlement|settle|hold|pending|released/i.test(d12) || /No completed/i.test(d12), d12.slice(0, 300)); await shot(driver, "live-driver-M12-390");
  await goScreen(rider, C, "M05"); t("M05 shows the quoted fare unchanged for the real ride", /Fare unchanged/.test(await body(rider)) && /₹\d+/.test(await body(rider)));
  await rider.getByRole("radio", { name: "4 stars" }).click(); await rider.getByRole("button", { name: "Done" }).click(); await rider.waitForTimeout(1200);
  t("rating 4 saved on the server", Number((await pool.query(`SELECT stars FROM howdi_ride_ratings LIMIT 1`).catch(() => ({ rows: [{ stars: 0 }] }))).rows[0]?.stars) === 4);
  await goScreen(rider, C, "R08"); t("R08 receipt for the completed ride loads", /receipt/i.test(await body(rider)), (await body(rider)).slice(0, 200)); await shot(rider, "live-customer-R08-390");

  // ---------- cancellation, duplicate protection, permission states
  await goScreen(rider, C, "M01"); await rider.getByPlaceholder("Where to?").fill("Cubbon Park Main Gate"); await rider.keyboard.press("Enter"); await waitText(rider, /Book Auto · ₹\d+/);
  await rider.getByRole("button", { name: /^Book Auto/ }).click(); await rider.waitForSelector('[data-testid="M03"]', { timeout: 15000 }).catch(() => {});
  const r2 = (await rides()).filter((r) => r.state === "requested"); t("second booking exists as requested", r2.length === 1, await rides());
  await rider.getByText("Cancel ride").click(); await rider.waitForSelector('[data-testid="M06"]'); await rider.getByRole("button", { name: "Cancel without fee" }).click(); await rider.waitForTimeout(1500);
  t("rider cancels a requested ride on the real server", (await rides()).filter((r) => r.state === "cancelled").length === 1, await rides()); await shot(rider, "live-customer-M06-cancel-390");
  const q = await api("POST", "/api/v8/rides/quote", C.tok, { vehicle_class: "Auto", zone: "Bengaluru preview", mode: "instant", pickup: "A road", destination: "B street long", payment: "cash", accessibility: "none" });
  const key = "k".repeat(24); const b1 = await api("POST", "/api/v8/rides/bookings", C.tok, { quote_code: q.json.code, request_key: key }), b2 = await api("POST", "/api/v8/rides/bookings", C.tok, { quote_code: q.json.code, request_key: key });
  t("same request key twice returns the same ride (duplicate protection)", b1.json?.ride?.code && b1.json.ride.code === b2.json?.ride?.code && b2.json.duplicate === true, { b1: b1.status, b2: b2.status });
  const pd = await open(N, "M10"); await waitText(pd, /Driver submitted|Staff approval/); t("driver whose application is under review sees it and cannot go online", /submitted|review/i.test(await body(pd)) && (await pd.getByRole("switch").first().isDisabled().catch(() => true)), (await body(pd)).slice(0, 200)); await shot(pd, "live-driver-M10-not-approved-390");
  const co = await open(C, "M10"); await waitText(co, /Driver onboarding required/); t("a customer with no application sees onboarding, not a desk", /Driver onboarding required/.test(await body(co)), (await body(co)).slice(0, 200));
  const nh = await open(H, "M01"); t("account without a @handle gets the server's message + Retry", /handle/i.test(await body(nh)) && (await nh.getByRole("button", { name: "Retry" }).count()) === 1, (await body(nh)).slice(0, 200));
  const bad = await open({ ...C, tok: "tok-invalid", name: "Cust One" }, "M01"); t("invalid session token: error state, no ride data shown", !/Hi Cust/.test(await body(bad)) || /sign|error|could not/i.test(await body(bad)), (await body(bad)).slice(0, 200));
  for (const [w, h] of [[390, 844], [768, 1024], [1280, 800], [1440, 900]]) for (const [u, scr] of [[C, "M01"], [D, "M10"], [D, "M12"], [C, "M08"]]) { const p = await open(u, scr, { w, h }); const ov = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); t(`live ${scr} ${w}px: no overflow, no page errors`, ov <= 1 && p.pe.length === 0, { ov, e: p.pe }); await shot(p, `live-${u === C ? "customer" : "driver"}-${scr}-${w}`); }
} catch (e) { t("script aborted: " + String(e.message).split("\n")[0], false); }
await browser?.close(); web.close(); srv.kill(); await pool.end().catch(() => {}); await admin.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`).catch(() => {}); await admin.end().catch(() => {}); fs.rmSync(out, { recursive: true, force: true });
console.log(`move-live: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
