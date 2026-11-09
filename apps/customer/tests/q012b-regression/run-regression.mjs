// Q-012B independent regression runner (fixture browser; NOT authenticated HTTP or PostgreSQL evidence).
//   SRC=/abs/path/to/checkout  PLAYWRIGHT=/abs/path/playwright/index.mjs  node run-regression.mjs
// Checks are written so that the OLD implementation (before the Q-012A correction) fails the stale-data and role-presentation
// checks and the NEW implementation passes all of them. A non-zero exit means at least one check failed.
import { build } from "vite"; import react from "@vitejs/plugin-react";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = process.env.SRC; if (!SRC || !process.env.PLAYWRIGHT) { console.error("set SRC and PLAYWRIGHT"); process.exit(2); }
const out = fs.mkdtempSync(path.join(os.tmpdir(), "q012b-reg-"));
await build({ root: here, configFile: false, base: "./", logLevel: "warn", plugins: [react()],
  resolve: { alias: { "@src": path.join(SRC, "apps/customer/src") } },
  build: { outDir: out, emptyOutDir: true, minify: false, rollupOptions: { input: path.join(here, "harness-index.html") } } });
const srv = http.createServer((req, res) => {
  let p = path.join(out, decodeURIComponent(new URL(req.url, "http://x").pathname)); if (p.endsWith("/")) p += "harness-index.html";
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(out, "harness-index.html");
  res.writeHead(200, { "content-type": p.endsWith(".js") ? "text/javascript" : p.endsWith(".css") ? "text/css" : "text/html" }); fs.createReadStream(p).pipe(res);
});
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT).href);
const results = []; const ok = (group, n, c, x = "") => { results.push({ group, n, pass: !!c, x }); console.log(`${c ? "PASS" : "FAIL"} | ${group} | ${n}${x ? " | " + x : ""}`); };
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
const q = process.env.CONTRACT === "v1" ? "?contract=v1" : "";
await page.goto(`http://127.0.0.1:${srv.address().port}/harness-index.html${q}`, { waitUntil: "load" });
// Mirrors the app: sign-out releases the account caches; signing in as another account claims them (App.jsx / howdiAccountCache.js).
const as = async (uid) => {
  if (uid == null) { await page.evaluate(() => { window.__signOut(); window.__setUser(null); }); }
  else { await page.evaluate((u) => { window.__claim("acct-" + u); window.__setUser(u); }, uid); }
  await page.waitForTimeout(200);
};
const go = async (id) => { await page.evaluate((x) => window.__go(x, {}), id); await page.waitForTimeout(300); };
const waitFor = (t, ms = 4000) => page.getByText(t).first().waitFor({ state: "visible", timeout: ms }).then(() => true, () => false);
const frameSample = (ms) => page.evaluate((m) => new Promise((res) => { const out = []; const t0 = performance.now(); const step = () => { const t = document.querySelector('[data-testid="biz"]').innerText; out.push({ t: Math.round(performance.now() - t0), a: t.includes("Alpha Branch"), b: t.includes("Bravo Branch"), chip: document.querySelector(".zh-chip.on")?.textContent || "" }); if (performance.now() - t0 < m) requestAnimationFrame(step); else res(out); }; requestAnimationFrame(step); }), ms);

// ---- Organisation scope (account 505: owner S-A, manager S-B)
await as(505); await go("STR001");
await page.getByRole("button", { name: "Organisation S-A" }).click();
ok("ORG", "owner on S-A loads Alpha Branch", await waitFor("Alpha Branch"));
await page.evaluate(() => { window.__branchDelay = { "S-B": 1200 }; });
let f = frameSample(1500); await page.getByRole("button", { name: "Organisation S-B" }).click(); let fr = await f;
ok("ORG", "switch A->B: no frame shows S-A rows under the S-B selection", fr.filter((x) => x.chip === "Organisation S-B" && x.a).length === 0, `staleFrames=${fr.filter((x) => x.chip === "Organisation S-B" && x.a).length}`);
ok("ORG", "switch A->B: Bravo Branch loads for S-B", await waitFor("Bravo Branch", 4000));
await page.evaluate(() => { window.__branchDelay = { "S-B": 1200 }; });
f = frameSample(1700);
await page.getByRole("button", { name: "Organisation S-A" }).click(); await page.waitForTimeout(100);
await page.getByRole("button", { name: "Organisation S-B" }).click(); await page.waitForTimeout(100);
await page.getByRole("button", { name: "Organisation S-A" }).click();
fr = await f;
ok("ORG", "switch B->A: no frame shows S-B rows under the S-A selection", fr.filter((x) => x.chip === "Organisation S-A" && x.b).length === 0, `staleFrames=${fr.filter((x) => x.chip === "Organisation S-A" && x.b).length}`);
ok("ORG", "rapid A->B->A: late S-B response never reaches the screen", fr.filter((x) => x.t > 400 && x.b).length === 0 && fr[fr.length - 1].a && !fr[fr.length - 1].b);
await page.evaluate(() => { window.__branchDelay = {}; });
// role presentation
await page.getByRole("button", { name: "Organisation S-A" }).click(); await page.waitForTimeout(300);
ok("ROLE", "owner sees the Add a branch form", (await page.getByText("Add a branch").count()) > 0);
await page.getByRole("button", { name: "Organisation S-B" }).click(); await page.waitForTimeout(400);
ok("ROLE", "manager (view only) does not see the Add a branch form", (await page.getByText("Add a branch").count()) === 0);
ok("ROLE", "manager (view only) does not see a Close control", (await page.getByRole("button", { name: "Close" }).count()) === 0);
await as(606); await go("STR001"); await page.waitForTimeout(400);
ok("ROLE", "catalog sees the denial note", (await page.evaluate(() => document.querySelector('[data-testid="biz"]').innerText)).includes("doesn't include branches"));
ok("ROLE", "catalog does not see the Add a branch form", (await page.getByText("Add a branch").count()) === 0);

// ---- POS bill pointer (account 404 cashier on S-A; account 202 owner on S-B)
const POS = async (hold) => {
  await page.evaluate(() => { window.__calls = []; window.__gate = null; });
  await as(404); await go("POS003");
  if (await page.getByLabel("Counter code").count()) { await page.getByLabel("Counter code").fill("C1"); await page.getByLabel("Cash in the drawer, ₹").fill("100"); await page.getByRole("button", { name: "Save" }).click(); }
  await page.getByText("Shift open on C1").waitFor({ timeout: 5000 });
  await go("POS004");
  if (hold) await page.evaluate(() => { window.__gate = "/pos/bill/new"; });
  await page.getByRole("button", { name: "New bill" }).click(); await page.waitForTimeout(300);
  await as(202);
  if (hold) { await page.waitForTimeout(200); await page.evaluate(() => window.__release && window.__release()); await page.waitForTimeout(600); }
  await go("POS011"); await go("POS004"); await page.waitForTimeout(300);
  const aBill = await page.evaluate(async () => { const prev = window.__user; window.__user = 404; const r = await window.__raw("GET", "/api/v8/org/pos/bills", "S-A", null); window.__user = prev; return (r.body.bills || []).find((b) => b.status === "draft")?.number || null; });
  const cont = aBill ? (await page.getByRole("button", { name: `Continue ${aBill}` }).count()) : 0;
  const txt = await page.locator('[data-testid="biz"]').innerText();
  return { aBill, cont, shows: !!aBill && txt.includes(aBill) };
};
const c = await POS(false);
ok("POS", "control: B sees no Continue control for A's draft bill", c.cont === 0, `aBill=${c.aBill}`);
const r = await POS(true);
ok("POS", "race (A's bill/new response resolves after the switch): B sees no Continue control for A's bill", r.cont === 0, `aBill=${r.aBill} continueVisible=${r.cont}`);
ok("POS", "race: A's bill number is not shown on B's screen", !r.shows);
ok("POS", "race: no request by B names A's bill", await page.evaluate((n) => (window.__calls || []).filter((x) => x.user === 202 && n && x.path.includes(n)).length === 0, r.aBill));

// ---- Logout boundary: sign-out drops organisation rows and the POS bill pointer; the next account gets neither
await as(505); await go("STR001"); await page.getByRole("button", { name: "Organisation S-A" }).click();
const hadRows = await waitFor("Alpha Branch");
await as(null); await page.waitForTimeout(300);
ok("LOGOUT", "sign-out: organisation rows are not shown to a signed-out visitor", hadRows && !(await page.evaluate(() => document.querySelector('[data-testid="biz"]').innerText)).includes("Alpha Branch"), `hadRows=${hadRows}`);
await as(404); await go("POS004"); await page.getByRole("button", { name: "New bill" }).click(); await page.waitForTimeout(300);
const beforeOut = await page.evaluate(async () => { const prev = window.__user; window.__user = 404; const r = await window.__raw("GET", "/api/v8/org/pos/bills", "S-A", null); window.__user = prev; return (r.body.bills || []).find((b) => b.status === "draft")?.number || null; });
await as(null); await as(202); await go("POS011"); await go("POS004"); await page.waitForTimeout(300);
ok("LOGOUT", "sign-out then another account: no Continue control for the previous account's open bill", beforeOut && (await page.getByRole("button", { name: `Continue ${beforeOut}` }).count()) === 0, `bill=${beforeOut}`);

// ---- Reverse account direction: 606 (catalog) -> 505 (owner) must show 505's own rows and no 606 denial note
await as(606); await go("STR001"); await page.waitForTimeout(300);
await as(505); await go("STR001"); await page.getByRole("button", { name: "Organisation S-A" }).click();
ok("R1", "account 606 -> 505: 505 sees its own organisation rows and no previous denial note", await waitFor("Alpha Branch") && !(await page.evaluate(() => document.querySelector('[data-testid="biz"]').innerText)).includes("doesn't include branches"));

// ---- R1 A/B account isolation: visible data of the previous account never shown after a switch (fixture)
await as(505); await go("STR001"); await page.getByRole("button", { name: "Organisation S-A" }).click();
const had = await waitFor("Alpha Branch");
await as(606); await page.waitForTimeout(400);
ok("R1", "account 505 -> 606: 505's organisation rows are not shown to 606", had && !(await page.evaluate(() => document.querySelector('[data-testid="biz"]').innerText)).includes("Alpha Branch"), `had505Rows=${had}`);
ok("ALL", "no page errors", errs.length === 0, errs.join(" | ").slice(0, 200));
const failed = results.filter((x) => !x.pass).length;
console.log(`RESULT: ${results.length - failed}/${results.length} passed`);
await browser.close(); srv.close();
process.exit(failed ? 1 : 0);
