// Work journeys (customer + worker) against the REAL Works backend on a DISPOSABLE PostgreSQL database (name ends _preview).
// Builds a Work-only harness (the real ZenWork module; no App.jsx, shell or dock) and proxies /api to backend/server.js.
//   WORK_BACKEND_DIR=<dir with server.js> WORK_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres PLAYWRIGHT=<playwright index.mjs> [SHOTS=<dir>] node tests/work-live.browser.mjs
import { build } from "vite"; import { createRequire } from "node:module";
import { fileURLToPath } from "node:url"; import path from "node:path"; import fs from "node:fs"; import os from "node:os"; import http from "node:http"; import net from "node:net"; import crypto from "node:crypto"; import { spawn } from "node:child_process";
const base0 = process.env.WORK_PG_URL; if (!base0) { console.error("WORK_PG_URL required"); process.exit(2); }
const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const here = path.dirname(fileURLToPath(import.meta.url)); const backendDir = path.resolve(process.env.WORK_BACKEND_DIR || path.join(here, "../../../backend"));
const pg = createRequire(path.join(backendDir, "package.json"))("pg");
const withDb = (n) => { const u = new URL(base0); u.pathname = "/" + n; return u.toString(); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const freePort = () => new Promise((ok) => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });
let pass = 0, fail = 0; const t = (n, c, x) => { if (c) pass++; else { fail++; console.log("FAIL", n, x === undefined ? "" : JSON.stringify(x).slice(0, 500)); } };
const out = fs.mkdtempSync(path.join(os.tmpdir(), "work-live-")); process.env.WORK_HARNESS_OUT = out;
await build({ configFile: path.join(here, "work-harness/vite.config.mjs"), logLevel: "error" });
const dbName = `howdi_wklive_${process.pid}_preview`; const admin = new pg.Pool({ connectionString: withDb("postgres") }); await admin.query(`CREATE DATABASE "${dbName}"`); const pool = new pg.Pool({ connectionString: withDb(dbName) });
const bport = await freePort(); let log = "";
const srv = spawn(process.execPath, [path.join(backendDir, "server.js")], { cwd: backendDir, env: { ...process.env, DATABASE_URL: withDb(dbName), PORT: String(bport), HOST: "127.0.0.1", HOWDI_CONNECT_REF_SECRET: "work", HOWDI_WORKS_PREVIEW: "1", HOWDI_PREVIEW_SANDBOX: "1", NODE_ENV: "test" }, stdio: ["ignore", "pipe", "pipe"] });
srv.stdout.on("data", (d) => { log += d; }); srv.stderr.on("data", (d) => { log += d; });
let up = false; for (let i = 0; i < 120 && srv.exitCode === null; i++) { await sleep(1000); try { if ((await fetch(`http://127.0.0.1:${bport}/api/health`)).ok) { await sleep(3000); up = true; break; } } catch {} }
t("real backend up", up, log.slice(-400));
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
  const u = (await pool.query(`INSERT INTO users(full_name,email,phone,password_hash,howdi_id,master_id) VALUES($1,$2,$3,'x',$4,$5) RETURNING id`, [name, `wk${n}${tag}@example.test`, "9" + String(Math.floor(Math.random() * 1e9)).padStart(9, "0"), hid, "MST-" + hid])).rows[0];
  const tok = "tok-" + tag + crypto.randomBytes(5).toString("hex"); await pool.query(`INSERT INTO user_sessions(id,user_id,session_token,is_active,created_at,last_seen_at) VALUES(gen_random_uuid(),$1,$2,TRUE,NOW(),NOW())`, [u.id, tok]);
  if (handle) await pool.query(`INSERT INTO howdi_connect_profiles(user_id,public_username) VALUES($1,$2) ON CONFLICT (user_id) DO UPDATE SET public_username=EXCLUDED.public_username`, [u.id, handle + "_" + tag]);
  return { id: Number(u.id), tok, name, handle: handle ? handle + "_" + tag : null }; };
let browser; const pages = [];
const open = async (u, screen, { w = 390, h = 844, params = "" } = {}) => { const c = await browser.newContext({ viewport: { width: w, height: h } }); const page = await c.newPage(); page.pe = []; page.on("pageerror", (e) => page.pe.push(String(e))); pages.push(c);
  await page.goto(`${base}/?${u ? `as=${encodeURIComponent(u.name)}&token=${u.tok}` : ""}#zen=${screen}`); await page.waitForSelector(`[data-testid="${screen}"]`, { timeout: 15000 }).catch(() => {}); await page.waitForTimeout(700); return page; };
const body = (p) => p.locator("body").innerText(); const shot = async (p, nm) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `${nm}.png`), fullPage: true }); };
try {
  const C = await mk("Cust Asha", "asha"), Wk = await mk("Wrk Ravi", "ravi"), Pend = await mk("Pending Dev", "dev"), Out = await mk("Outsider Z", "zed");
  const svc = (await pool.query(`INSERT INTO works_services(service_code,name,active,customer_visible) VALUES('SVC-PLUMB','Plumbing',TRUE,TRUE) RETURNING id`)).rows[0].id;
  const wid = (await pool.query(`INSERT INTO works_workers(worker_code,full_name,phone,user_id,email,city,starting_price,kyc_status,skill_status,account_status,availability,active) SELECT 'WRK-LIVE1',full_name,phone,id,email,'Khammam',400,'verified','verified','active','online',TRUE FROM users WHERE id=$1 RETURNING id`, [Wk.id])).rows[0].id;
  await pool.query(`INSERT INTO works_worker_services(worker_id,service_id,status,is_primary) VALUES($1,$2,'approved',TRUE)`, [wid, svc]);
  for (let d = 0; d < 7; d++) await pool.query(`INSERT INTO howdi_v8_works_hours(worker_id,weekday,start_min,end_min) VALUES($1,$2,540,1080) ON CONFLICT DO NOTHING`, [wid, d]).catch((e) => { t("seed hours", false, e.message); });
  browser = await chromium.launch();
  const waitText = (p, re, ms = 15000) => p.waitForFunction((x) => new RegExp(x).test(document.body.innerText), re.source, { timeout: ms }).then(() => true).catch(() => false);
  const dump = async (p, why) => console.log("--- dump:", why, "\n" + (await body(p)).slice(0, 700));
  const rows = async (sql, a = []) => (await pool.query(sql, a)).rows;
  const bk = () => rows(`SELECT b.state, b.method, b.idem_key, b.pay_state FROM howdi_v8_works_bookings b ORDER BY b.work_order_id`);
  // ---------- guests and discovery
  const guest = await open(null, "W01"); t("guest sees Sign in for bookings, not data", /Sign in first/.test(await body(guest)) && !(await guest.evaluate(() => window.__calls)).some((c) => /bookings$|bookings\?/.test(c)), await guest.evaluate(() => window.__calls));
  await shot(guest, "live-guest-W01-390");
  const cust = await open(C, "W01"); t("customer W01 loads services and an empty bookings list", /Plumber/.test(await body(cust)) && /No bookings yet/.test(await body(cust)));
  await shot(cust, "live-customer-W01-390");
  await cust.getByText("Describe a job").click(); await cust.waitForSelector('[data-testid="W02"]');
  t("W02 will not continue without a description", await cust.getByRole("button", { name: "See workers" }).isDisabled());
  await cust.locator("#zw-prob").fill("Kitchen tap is leaking at the base"); await cust.getByRole("button", { name: "See workers" }).click(); await cust.waitForSelector('[data-testid="W03"]');
  t("W03 lists the real seeded worker with the real price, no fake workers", (await waitText(cust, /Wrk Ravi/)) && /₹400/.test(await body(cust)) && !/Wrk Ravi[\s\S]*Wrk Ravi/.test(await body(cust)), (await body(cust)).slice(0, 300));
  await shot(cust, "live-customer-W03-390");
  await cust.getByRole("button", { name: /^Book / }).click(); await cust.waitForSelector('[data-testid="W03-request"]');
  // validation: empty area/address blocks sending and creates nothing
  await cust.getByRole("button", { name: /^Send request to/ }).click(); await cust.waitForTimeout(600);
  t("empty area/address is refused with a message and creates no booking", (await bk()).length === 0 && /area|address/i.test(await body(cust)), (await body(cust)).slice(-400));
  await cust.getByPlaceholder("e.g. Nayeem Nagar, Hanamkonda").fill("Wyra Road, Khammam"); await cust.getByPlaceholder("House / flat number, street, landmark").fill("12-3-45, Wyra Road, near Bus Stand");
  await shot(cust, "live-customer-W03-request-390");
  await cust.getByRole("button", { name: /^Send request to/ }).dblclick(); await cust.waitForSelector('[data-testid="W04"]', { timeout: 15000 }).catch(() => {});
  t("double-click on Send creates exactly one real booking (REQUESTED, pay-after-job)", (await bk()).length === 1 && (await bk())[0].state === "REQUESTED" && (await bk())[0].method === "LATER", await bk());
  t("W04 shows Request sent", await waitText(cust, /Request sent/), (await body(cust)).slice(0, 300)); await shot(cust, "live-customer-W04-requested-390");
  // ---------- worker: offer, privacy, accept
  const wrk = await open(Wk, "W10"); t("worker desk shows the real offer; exact address and phone are not shown", (await waitText(wrk, /New job offers \(1\)/)) && !/12-3-45|Wyra Road, near/.test(await body(wrk)) && !/\b[6-9]\d{9}\b/.test(await body(wrk)), (await body(wrk)).slice(0, 400));
  await shot(wrk, "live-worker-W10-offer-390");
  const code = (await api("GET", "/api/v8/works/bookings", C.tok)).json.items?.[0]?.public_key || (await api("GET", "/api/v8/works/bookings", C.tok)).json.bookings?.[0]?.public_key;
  t("a booking code exists for the customer (BKG-…)", /^BKG-[0-9A-F]{12}$/.test(code || ""), (await api("GET", "/api/v8/works/bookings", C.tok)).json);
  t("role separation: customer cannot accept; outsider gets 404; anonymous 401", (await api("POST", `/api/v8/works/bookings/${code}/accept`, C.tok, {})).status === 403 && (await api("GET", `/api/v8/works/bookings/${code}`, Out.tok)).status === 404 && (await api("GET", `/api/v8/works/bookings/${code}`)).status === 401);
  t("worker API never returns the customer's phone/address before consent", !/12-3-45/.test(JSON.stringify((await api("GET", `/api/v8/works/bookings/${code}`, Wk.tok)).json)));
  await wrk.getByRole("button", { name: "Accept", exact: true }).click(); await wrk.waitForTimeout(1500);
  t("worker accepts: booking becomes ACCEPTED", (await bk())[0].state === "ACCEPTED", await bk());
  // ---------- customer consent
  t("customer sees Worker accepted + the consent card", await waitText(cust, /Worker accepted/, 20000), (await body(cust)).slice(0, 300)); await shot(cust, "live-customer-W04-consent-390");
  await cust.getByRole("button", { name: /Share & confirm booking/ }).click(); await cust.waitForTimeout(1500);
  t("customer consents: booking CONFIRMED", ["CONFIRMED"].includes((await bk())[0].state), await bk());
  // ---------- worker progress
  await wrk.goto(`${base}/?as=${encodeURIComponent(Wk.name)}&token=${Wk.tok}#zen=W10`); await wrk.reload(); await waitText(wrk, /Today|Active|job/i);
  await wrk.getByText(/Plumbing · Wyra Road/).first().click(); await wrk.waitForSelector('[data-testid="W11"]', { timeout: 8000 }).catch(() => {}); await waitText(wrk, /Enter customer's Job PIN/);
  t("worker job card reveals the address only after consent", /12-3-45/.test(await body(wrk)), (await body(wrk)).slice(0, 400)); await shot(wrk, "live-worker-W11-confirmed-390");
  await wrk.getByRole("button", { name: "I'm on the way" }).click(); await wrk.waitForTimeout(1200); t("en route", (await bk())[0].state === "EN_ROUTE", await bk());
  await wrk.getByRole("button", { name: "I've arrived" }).click(); await wrk.waitForTimeout(1200); t("arrived", (await bk())[0].state === "ARRIVED", await bk());
  await waitText(cust, /YOUR JOB PIN/); await cust.waitForFunction(() => /Job PIN \d/.test(document.querySelector(".zw-pin .d")?.getAttribute("aria-label") || ""), null, { timeout: 25000 }).catch(() => {}); const pinTxt = await cust.locator(".zw-pin .d").first().getAttribute("aria-label").catch(() => ""); const pin = (pinTxt || "").replace(/\D/g, "");
  t("customer sees a 4-digit job PIN; worker's page does not show it", /^\d{4}$/.test(pin) && !new RegExp(pin.split("").join("\\s*")).test((await body(wrk)).replace(/PIN digit/g, "")), { pinTxt });
  const digits = (v) => wrk.getByLabel(/PIN digit/).evaluateAll((els, d) => els.forEach((e, i) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(e, d[i]); e.dispatchEvent(new Event("input", { bubbles: true })); }), v);
  const wrong = pin === "0000" ? "1111" : "0000"; await digits(wrong); await wrk.getByRole("button", { name: "Start job" }).click(); await wrk.waitForTimeout(1500);
  t("wrong PIN is refused with a message; job not started", (await bk())[0].state === "ARRIVED" && /tries|PIN|incorrect|wrong/i.test(await body(wrk)), (await body(wrk)).slice(-300));
  await digits(pin); await wrk.getByRole("button", { name: "Start job" }).click(); await wrk.waitForTimeout(1500); t("right PIN starts the job", (await bk())[0].state === "IN_PROGRESS", await bk());
  await wrk.getByRole("button", { name: "Mark job done" }).click(); await wrk.waitForTimeout(1500); t("worker marks the job done", ["COMPLETED", "AWAITING_CONFIRMATION", "DONE"].includes((await bk())[0].state) || (await bk())[0].state !== "IN_PROGRESS", await bk()); await shot(wrk, "live-worker-W11-done-390");
  // ---------- customer confirms the finished job (pay-after-job: no payment is taken by the app)
  await cust.getByRole("button", { name: "View booking" }).click(); await cust.waitForSelector('[data-testid="W06"]'); await waitText(cust, /Review finished job/);
  t("W06 timeline reflects the finished job and enables review", !(await cust.getByRole("button", { name: "Review finished job" }).isDisabled()), (await body(cust)).slice(0, 300)); await shot(cust, "live-customer-W06-390");
  await cust.getByRole("button", { name: "Review finished job" }).click(); await cust.waitForSelector('[data-testid="W07"]');
  await waitText(cust, /Pay .* directly after the job/);
  t("W07 shows the real agreed price and pay-after-job, never a fake balance", /₹400/.test(await body(cust)) && /Pay .* directly after the job/.test(await body(cust)), (await body(cust)).slice(0, 300)); await shot(cust, "live-customer-W07-390");
  await cust.getByRole("radio", { name: "4 stars" }).click(); await cust.getByRole("button", { name: "Confirm job done" }).click(); await cust.waitForTimeout(2000);
  t("customer confirms: booking closed on the server", /CLOSED/i.test((await bk())[0].state), await bk());
  t("rating 4 stored for the worker", Number((await rows(`SELECT rating FROM works_reviews ORDER BY 1 DESC LIMIT 1`))[0]?.rating) === 4);
  // ---------- worker earnings (real data only)
  await wrk.goto(`${base}/?as=${encodeURIComponent(Wk.name)}&token=${Wk.tok}#zen=W12`); await wrk.reload(); await wrk.waitForSelector('[data-testid="W12"]'); await waitText(wrk, /Recent jobs/);
  const w12 = await body(wrk); t("W12 shows the real finished job and the server's amounts; payout button stays disabled", /₹\d+/.test(w12) && /1 job/.test(w12) && (await wrk.getByRole("button", { name: "Request payout" }).isDisabled()) && /test wallet, not payable/i.test(w12), w12.slice(0, 500)); await shot(wrk, "live-worker-W12-390");
  // ---------- second booking and cancellation
  const c2 = await open(C, "W03"); await waitText(c2, /Wrk Ravi/); await c2.getByRole("button", { name: /^Book / }).click(); await c2.waitForSelector('[data-testid="W03-request"]');
  await c2.getByPlaceholder("e.g. Kitchen tap is leaking at the base").fill("Bathroom shower leaking").catch(() => {});
  await c2.getByPlaceholder("e.g. Nayeem Nagar, Hanamkonda").fill("Wyra Road, Khammam"); await c2.getByPlaceholder("House / flat number, street, landmark").fill("12-3-45, Wyra Road, near Bus Stand");
  await c2.getByRole("button", { name: /^Send request to/ }).click(); await c2.waitForSelector('[data-testid="W04"]', { timeout: 15000 }).catch(() => {}); await waitText(c2, /Request sent/);
  await c2.getByText("Cancel booking").first().click(); await c2.waitForSelector('[data-testid="R09"]'); await shot(c2, "live-customer-R09-390"); await c2.getByRole("button", { name: "Cancel booking" }).click(); await c2.waitForTimeout(2000);
  t("customer cancels a requested booking; server state CANCELLED", (await bk()).some((x) => /CANCEL/i.test(x.state)), await bk());
  t("worker API: cancelled booking no longer an offer", !/REQUESTED/.test(JSON.stringify((await api("GET", "/api/v8/works/worker/jobs?tab=offers", Wk.tok)).json)));
  // ---------- duplicate protection by key, permission states
  const keyBody = { worker: "WRK-LIVE1", service: "SVC-PLUMB", starts_at: ((await api("GET", "/api/v8/works/workers/WRK-LIVE1/slots?days=7", C.tok)).json.days.flatMap((d) => d.slots).filter((x) => x.state === "available").pop() || {}).starts_at, area: "Wyra Road, Khammam", summary: "Fan not working", method: "after_job", private: { address: "12-3-45 Wyra Road" }, idempotency_key: "idem-" + crypto.randomBytes(6).toString("hex") };
  const k1 = await api("POST", "/api/v8/works/bookings", C.tok, keyBody), k2 = await api("POST", "/api/v8/works/bookings", C.tok, keyBody);
  t("same idempotency key twice returns the same booking (replayed)", k1.json?.booking?.public_key && k1.json.booking.public_key === k2.json?.booking?.public_key && k2.json.replayed === true, { k1: k1.status, k2: k2.status });
  const pend = await open(Pend, "W09"); t("worker whose application is incomplete sees the onboarding checklist, not the desk", /Your skills/.test(await body(pend)) && !/Worker desk/.test(await body(pend))); await shot(pend, "live-worker-W09-onboarding-390");
  const cw = await open(C, "W10"); t("a customer who is not a worker is not given a worker desk", !/New job offers/.test(await body(cw)), (await body(cw)).slice(0, 300));
  const ow = await open(Out, "W11"); t("job card without a selected job says so and offers the desk", /No job selected/.test(await body(ow)));
  const bad = await open({ ...C, tok: "tok-invalid" }, "W01"); t("invalid session: no bookings data shown and no page errors", !/Wyra Road/.test(await body(bad)) && bad.pe.length === 0, { e: bad.pe, b: (await body(bad)).slice(0, 200) });
  // ---------- responsive (live data)
  for (const [w, h] of [[390, 844], [768, 1024], [1280, 800], [1440, 900]]) for (const [u, scr, who] of [[C, "W01", "customer"], [C, "W03", "customer"], [Wk, "W10", "worker"], [Wk, "W12", "worker"]]) {
    const pg = await open(u, scr, { w, h }); const ov = await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    t(`live ${scr} ${w}px: no horizontal overflow, no page errors`, ov <= 1 && pg.pe.length === 0, { ov, e: pg.pe }); await shot(pg, `live-${who}-${scr}-${w}`); }
} catch (e) { t("script aborted: " + String(e.message).split("\n")[0], false); }
await browser?.close(); web.close(); srv.kill(); await pool.end().catch(() => {}); await admin.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`).catch(() => {}); await admin.end().catch(() => {}); fs.rmSync(out, { recursive: true, force: true });
console.log(`work-live: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
