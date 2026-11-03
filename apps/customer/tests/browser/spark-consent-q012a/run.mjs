// Q-012A Spark R05 consent: a stale tab must not write or read consent after the device's account changed in another tab.
// Fixture browser (real R05, real account-cache boundary); not authenticated HTTP or PostgreSQL evidence.
//   PLAYWRIGHT=/opt/node-tools/node_modules/playwright/index.mjs node apps/customer/tests/browser/spark-consent-q012a/run.mjs
import { build } from "vite"; import react from "@vitejs/plugin-react";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const out = fs.mkdtempSync(path.join(os.tmpdir(), "spark-stale-"));
await build({ root: here, configFile: false, base: "./", logLevel: "warn", plugins: [react()], build: { outDir: out, emptyOutDir: true, minify: false } });
const srv = http.createServer((req, res) => { let p = path.join(out, decodeURIComponent(new URL(req.url, "http://x").pathname)); if (p.endsWith("/")) p += "index.html"; if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(out, "index.html"); res.writeHead(200, { "content-type": p.endsWith(".js") ? "text/javascript" : p.endsWith(".css") ? "text/css" : "text/html" }); fs.createReadStream(p).pipe(res); });
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const BASE = `http://127.0.0.1:${srv.address().port}/`;
const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(process.env.PLAYWRIGHT).href : "playwright");
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const results = []; const errs = [];
const ok = (n, c, x = "") => { results.push(!!c); console.log(`${c ? "PASS" : "FAIL"} | ${n}${x ? " | " + x : ""}`); };
// Two tabs in one browser context share localStorage, as two tabs of the app on one device do.
const device = async () => { const c = await browser.newContext(); const open = async () => { const pg = await c.newPage(); pg.on("pageerror", (e) => errs.push(e.message)); await pg.goto(BASE, { waitUntil: "load" }); await pg.waitForTimeout(250); return pg; }; return { t1: await open(), t2: await open() }; };
const show = async (pg, w) => { await pg.evaluate((a) => window.__as(a), w); await pg.locator('[data-testid="R05"]').waitFor({ state: "attached", timeout: 8000 }); await pg.waitForTimeout(150); };
const click = (pg, name) => pg.getByRole("button", { name }).click().then(() => pg.waitForTimeout(150));
const dump = (pg) => pg.evaluate(() => window.__dump());

{ // 1 normal path still works
  const { t1 } = await device(); await show(t1, "A"); await click(t1, "Always allow");
  ok("signed-in A: Always allow is stored for A and allows", (await t1.evaluate(() => window.__consent.allows("acct_a", "gift"))) === true);
}
{ // 2 another tab signs out, then the stale A tab clicks Always allow
  const { t1, t2 } = await device(); await show(t1, "A");
  await t2.evaluate(() => window.__boundary.release());
  await click(t1, "Always allow");
  ok("stale tab after sign-out elsewhere: nothing is written to the device", Object.keys(await dump(t2)).length === 0, JSON.stringify(await dump(t2)));
  ok("stale tab after sign-out elsewhere: A holds no grant", (await t2.evaluate(() => window.__consent.allows("acct_a", "gift"))) === false);
}
{ // 3 B signs in on another tab, then the stale A tab clicks Always allow
  const { t1, t2 } = await device(); await show(t1, "A"); await show(t2, "B");
  await click(t1, "Always allow");
  const d = await dump(t2);
  ok("stale A tab after B signed in elsewhere: no consent is written for A", !Object.keys(d).includes("howdi.zen.spark.consent:acct_a"), JSON.stringify(d));
  ok("stale A tab after B signed in elsewhere: B holds no grant", (await t2.evaluate(() => window.__consent.allows("acct_b", "gift"))) === false);
}
{ // 4 a value for an account that is not the device's current owner is never read as a grant
  const { t1 } = await device(); await show(t1, "B");
  await t1.evaluate(() => localStorage.setItem("howdi.zen.spark.consent:acct_a", JSON.stringify({ gift: "always" })));
  ok("a stored value for an account that is not signed in on this device is not a grant", (await t1.evaluate(() => window.__consent.allows("acct_a", "gift"))) === false);
}
{ // 5 owner comparison is case-insensitive, as the account cache stores the owner in lower case
  const { t1 } = await device(); await show(t1, "C"); await click(t1, "Always allow");
  ok("mixed-case public username: the signed-in owner's Always allow still works", (await t1.evaluate(() => window.__consent.allows("Acct_C", "gift"))) === true);
}
{ // 6 "Allow once" is never a standing grant
  const { t1 } = await device(); await show(t1, "A"); await click(t1, "Allow once");
  ok("Allow once is recorded but never allows skipping the question", (await t1.evaluate(() => window.__consent.get("acct_a").gift)) === "once" && (await t1.evaluate(() => window.__consent.allows("acct_a", "gift"))) === false);
}
ok("no page errors", errs.length === 0, errs.join(" | ").slice(0, 200));
const failed = results.filter((x) => !x).length; console.log(`RESULT: ${results.length - failed}/${results.length} passed`);
await browser.close(); srv.close(); fs.rmSync(out, { recursive: true, force: true }); process.exit(failed ? 1 : 0);
