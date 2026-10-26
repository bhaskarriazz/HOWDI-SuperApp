// Shared setup for the Move live-backend suites: builds the Move-only harness, starts a DISPOSABLE Postgres database (name ends _preview),
// the REAL backend/server.js (rides preview) and a same-origin proxy that also records every JSON response per session token.
import { build } from "vite"; import { createRequire } from "node:module";
import { fileURLToPath } from "node:url"; import path from "node:path"; import fs from "node:fs"; import os from "node:os"; import http from "node:http"; import net from "node:net"; import crypto from "node:crypto"; import { spawn } from "node:child_process";
const base0 = process.env.MOVE_PG_URL; if (!base0) { console.error("MOVE_PG_URL required"); process.exit(2); }
const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const here = path.dirname(fileURLToPath(import.meta.url)); const backendDir = path.resolve(process.env.MOVE_BACKEND_DIR || path.join(here, "../../../backend"));
const pg = createRequire(path.join(backendDir, "package.json"))("pg"); // the backend's own pg driver
const withDb = (n) => { const u = new URL(base0); u.pathname = "/" + n; return u.toString(); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const freePort = () => new Promise((ok) => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });
let pass = 0, fail = 0; const t = (n, c, x) => { if (c) pass++; else { fail++; console.log("FAIL", n, x === undefined ? "" : JSON.stringify(x).slice(0, 400)); } };
const out = fs.mkdtempSync(path.join(os.tmpdir(), "move-live-")); process.env.MOVE_HARNESS_OUT = out;
await build({ configFile: path.join(here, "move-harness/vite.config.mjs"), logLevel: "error" });
const dbName = `howdi_mvlive_${process.pid}_preview`; const admin = new pg.Pool({ connectionString: withDb("postgres") }); await admin.query(`CREATE DATABASE "${dbName}"`); const pool = new pg.Pool({ connectionString: withDb(dbName) });
const bport = await freePort(); let log = "";
const srv = spawn(process.execPath, [path.join(backendDir, "server.js")], { cwd: backendDir, env: { ...process.env, DATABASE_URL: withDb(dbName), PORT: String(bport), HOST: "127.0.0.1", HOWDI_CONNECT_REF_SECRET: "move", HOWDI_RIDES_PREVIEW: "1", HOWDI_PREVIEW_SANDBOX: "1", NODE_ENV: "test", ...JSON.parse(process.env.MOVE_EXTRA_ENV || "{}") }, stdio: ["ignore", "pipe", "pipe"] });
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
export let browser; const pages = [];
export const launch = async () => { browser = await chromium.launch(); return browser; };
export const open = async (u, screen, { w = 390, h = 844, code } = {}) => { const c = await browser.newContext({ viewport: { width: w, height: h } }); const page = await c.newPage(); page.pe = []; page.on("pageerror", (e) => page.pe.push(String(e))); pages.push(c);
  await page.goto(`${base}/?as=${u.name.replace(/ /g, "")}&token=${u.tok}${code ? `&entry=${screen}&code=${code}` : ""}${code ? "" : `#zen=${screen}`}`); await page.waitForSelector(`[data-testid="${screen}"]`, { timeout: 15000 }).catch(() => {}); await page.waitForTimeout(500); return page; };
export const goScreen = async (p, u, scr) => { await p.goto(`${base}/?as=${u.name.replace(/ /g, "")}&token=${u.tok}#zen=${scr}`); await p.reload(); await p.waitForSelector(`[data-testid="${scr}"]`, { timeout: 15000 }).catch(() => {}); await p.waitForTimeout(400); };
export const body = (p) => p.locator("body").innerText();
export const shot = async (p, nm) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `${nm}.png`), fullPage: true }); };
export const waitText = (p, re, ms = 15000) => p.waitForFunction((s) => new RegExp(s).test(document.body.innerText), re.source, { timeout: ms }).then(() => true).catch(() => false);
export const dump = async (p, why) => console.log("--- dump:", why, "\n" + (await body(p)).slice(0, 900));
export const rows = async (sql, a = []) => (await pool.query(sql, a)).rows;
export const rides = () => rows(`SELECT code,state,customer_id,driver_id,payment_state,match_until FROM howdi_rides ORDER BY created_at`);
export const seedZone = (cls) => pool.query(`INSERT INTO howdi_ride_zones(zone,vehicle_class,paused,reason,preview_checks) VALUES('Bengaluru preview',$1,FALSE,'test',$2) ON CONFLICT(zone,vehicle_class) DO UPDATE SET paused=FALSE, preview_checks=$2`, [cls, JSON.stringify({ operating_permission: true, permit: true, insurance: true, safety: true, support: true })]);
export const seedApp = (u, state, avail, over = {}, cls = "Auto") => pool.query(`INSERT INTO howdi_ride_applications(code,user_id,vehicle_class,zone,details,state,available) VALUES($1,$2,$3,'Bengaluru preview',$4,$5,$6)`, ["RA-" + crypto.randomBytes(4).toString("hex").toUpperCase(), u.id, cls, JSON.stringify({ plate: "KA01AB1234", licence_until: future, permit_until: future, insurance_until: future, accessibility: "none", age_confirmed: true, declaration: true, ...over }), state, avail]);
export const finish = async () => { await browser?.close(); web.close(); srv.kill(); await pool.end().catch(() => {}); await admin.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`).catch(() => {}); await admin.end().catch(() => {}); fs.rmSync(out, { recursive: true, force: true }); console.log(`${process.env.SUITE || "move-live"}: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); };
export { t, pool, api, mk, base, bport, srv, sleep, crypto, future };
