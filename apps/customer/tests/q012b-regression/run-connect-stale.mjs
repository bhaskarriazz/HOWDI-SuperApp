// Q-012B Connect Home account-boundary regression (fixture browser; NOT authenticated HTTP or PostgreSQL evidence).
//   SRC=/abs/checkout PLAYWRIGHT=/abs/playwright/index.mjs node run-connect-stale.mjs
import { build } from "vite"; import react from "@vitejs/plugin-react";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = process.env.SRC; if (!SRC || !process.env.PLAYWRIGHT) { console.error("set SRC and PLAYWRIGHT"); process.exit(2); }
const out = fs.mkdtempSync(path.join(os.tmpdir(), "q012b-connect-"));
await build({ root: here, configFile: false, base: "./", logLevel: "warn", plugins: [react()], resolve: { alias: { "@src": path.join(SRC, "apps/customer/src") } },
  build: { outDir: out, emptyOutDir: true, minify: false, rollupOptions: { input: path.join(here, "connect-index.html") } } });
const srv = http.createServer((req, res) => { let p = path.join(out, decodeURIComponent(new URL(req.url, "http://x").pathname)); if (p.endsWith("/")) p += "connect-index.html"; if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(out, "connect-index.html"); res.writeHead(200, { "content-type": p.endsWith(".js") ? "text/javascript" : p.endsWith(".css") ? "text/css" : "text/html" }); fs.createReadStream(p).pipe(res); });
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const BASE = `http://127.0.0.1:${srv.address().port}/connect-index.html`;
const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT).href);
const results = []; const ok = (n, c, x = "") => { results.push(c); console.log(`${c ? "PASS" : "FAIL"} | ${n}${x ? " | " + x : ""}`); };
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const errs = [];
const MODE = process.env.MOUNT === "direct" ? "mount=direct" : "";
const fresh = async (q = "") => { q = [q.replace(/^\?/, ""), MODE].filter(Boolean).join("&"); q = q ? "?" + q : ""; const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage(); page.on("pageerror", (e) => errs.push(e.message)); await page.goto(BASE + q, { waitUntil: "load" }); await page.waitForTimeout(800); return page; };
const text = (page) => page.locator('[data-testid="connect"]').innerText();

// C1 stale state: A's conversations are on screen; switch to B while B's conversations request is slow.
let page = await fresh();
const aShown = (await text(page)).includes("Alicesecret");
await page.evaluate(() => { window.__delayFor = "B:/api/connect/conversations"; window.__delayMs = 1500; });
await page.evaluate(() => window.__setWho("B")); await page.waitForTimeout(300);
const aDuringB = (await text(page)).includes("Alicesecret");
await page.waitForTimeout(1600);
const bLoaded = (await text(page)).includes("Bobfriend");
ok("C1 setup: A's conversation preview is shown to A", aShown);
ok("C1 switch A->B: A's private conversation preview is not shown to B while B's list loads", !aDuringB, `aVisibleDuringB=${aDuringB}`);
ok("C1 B's own conversation preview loads", bLoaded);

// C2 late response: A's conversations request is held from the start; switch to B; B's list arrives; then A's response is released.
page = await fresh("?hold=A:/api/connect/conversations");
await page.evaluate(() => window.__setWho("B")); await page.waitForTimeout(800);
const bFirst = (await text(page)).includes("Bobfriend");
await page.evaluate(() => window.__releaseHeld && window.__releaseHeld()); await page.waitForTimeout(500);
const aLate = (await text(page)).includes("Alicesecret");
ok("C2 setup: B's conversation preview loads after the switch", bFirst);
ok("C2 late A response after switch to B: A's private conversation preview never reaches B's screen", !aLate, `aVisibleAfterLateResponse=${aLate}`);

// C3 sign-out: A's conversations must not remain for a signed-out visitor.
page = await fresh();
await page.evaluate(() => window.__setWho(null)); await page.waitForTimeout(500);
ok("C3 sign-out: A's private conversation preview is not shown to a signed-out visitor", !(await text(page)).includes("Alicesecret"));
ok("no page errors", errs.length === 0, errs.join(" | ").slice(0, 200));
const failed = results.filter((x) => !x).length; console.log(`MOUNT: ${MODE || "App mount (ConnectHomeForAccount)"}`); console.log(`RESULT: ${results.length - failed}/${results.length} passed`);
await browser.close(); srv.close(); process.exit(failed ? 1 : 0);
