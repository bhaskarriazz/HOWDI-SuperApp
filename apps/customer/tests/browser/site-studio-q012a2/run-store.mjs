// Q-012-A7 browser check: WBD-002 Theme store and WBD-003 Theme detail against the Studio catalogue contract (GET studio/catalogue, Codex
// 0194dcd) on the contract double. Looks come from the server per organisation; usage comes from the organisation's drafts; read-only.
// Journeys: list, usage, detail, drafts links, look not offered, unsupported token, loading, 500 and retry, drafts read failing, routes not
// installed, view-less role, account and organisation switch, stale answer, signed out, no write, no storage, layout at four widths.
//   PLAYWRIGHT=/opt/node-tools/node_modules/playwright/index.mjs [SHOTS=<dir>] node apps/customer/tests/browser/site-studio-q012a2/run-store.mjs
import { build } from "vite";
import react from "@vitejs/plugin-react";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const out = fs.mkdtempSync(path.join(os.tmpdir(), "site-studio-store-"));
await build({ root: here, configFile: false, base: "./", logLevel: "warn", plugins: [react()], build: { outDir: out, emptyOutDir: true, minify: false } });
const srv = http.createServer((req, res) => {
  let p = path.join(out, decodeURIComponent(new URL(req.url, "http://x").pathname)); if (p.endsWith("/")) p += "index.html";
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(out, "index.html");
  res.writeHead(200, { "content-type": p.endsWith(".js") ? "text/javascript" : p.endsWith(".css") ? "text/css" : "text/html" }); fs.createReadStream(p).pipe(res);
});
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${srv.address().port}/`;
const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(process.env.PLAYWRIGHT).href : "playwright");
const SHOTS = process.env.SHOTS || ""; if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const results = []; const ok = (n, c, x = "") => results.push(`${c ? "PASS" : "FAIL"} | ${n}${x ? " | " + String(x).slice(0, 200) : ""}`);
process.on("uncaughtException", (e) => { console.log(results.join("\n")); console.log(`STOPPED: ${String(e && e.message).split("\n").slice(0, 3).join(" ")}`); console.log(`RESULT: ${results.filter((r) => r.startsWith("PASS")).length}/${results.length} passed before stopping`); process.exit(1); });
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(base, { waitUntil: "load" });
const use = page.getByRole("button", { name: "Use", exact: true });
await use.first().waitFor({ timeout: 8000 });
const go = async (id, p = {}) => { await page.evaluate(([x, y]) => window.__go(x, y), [id, p]); await page.waitForTimeout(250); };
const set = (o) => page.evaluate((x) => { window.__store = Object.assign(window.__store || { off: false, failNext: null, delay: 0, draftsFail: false, themes: null }, x); }, o);
const S2 = page.locator('[data-testid="WBD002"]'), S3 = page.locator('[data-testid="WBD003"]');
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true }); };
const writes = () => page.evaluate(() => ({ drafts: Object.values(window.__studioDb.drafts).map((d) => `${d.code}:${d.revision}:${d.draft.theme}`).join(","), themePosts: window.__themes.posts.length }));
const storageKeys = () => page.evaluate(() => Object.keys(localStorage).length + Object.keys(sessionStorage).length);
const keys0 = await storageKeys();

// two drafts for account A in S-A: one left on the light look, one saved with the dark look
await use.nth(0).click(); await page.getByLabel("Page title").waitFor({ timeout: 8000 }); await go("WEB003", {}); await use.nth(1).click(); await page.getByLabel("Page title").waitFor({ timeout: 8000 });
const codes = await page.evaluate(() => Object.keys(window.__studioDb.drafts)); const titles = await page.evaluate(() => Object.values(window.__studioDb.drafts).map((d) => d.draft.title));
await go("WEB007", { code: codes[1], space: "S-A" }); await page.getByRole("button", { name: /Dark \(Zen blue\)/ }).click(); await page.getByRole("button", { name: "Save look", exact: true }).click(); await page.getByText("Saved to your account.").waitFor({ timeout: 5000 });
const w0 = await writes();

// ---- 1. WBD-002 list from the server, with usage
await go("WBD002", {}); await S2.getByText("Dark (Zen blue)").waitFor({ timeout: 5000 }); let t = await S2.innerText();
ok("WBD-002 lists the looks the server offers this organisation (Light and Dark), each 'Free · Zen V2 look', with how many of the organisation's drafts use it ('Used by 1 of your 2 drafts')", /Light \(Zen blue\)/.test(t) && /Dark \(Zen blue\)/.test(t) && (t.match(/Used by 1 of your 2 drafts/g) || []).length === 2);
ok("WBD-002 says premium is not available and nothing is sold; the only buy control is disabled; no price is shown", /Premium themes are not available yet\. Nothing is sold, bought or charged in this app\./.test(t) && (await S2.getByRole("button", { name: "Buy premium theme (not available)" }).isDisabled()) && !/₹/.test(t));
await shot("WBD002-list-1280");

// ---- 2. WBD-003 detail
await S2.getByRole("button", { name: "Details of Dark (Zen blue)" }).click(); await S3.getByText("Your drafts").waitFor({ timeout: 5000 }); t = await S3.innerText();
ok("'Details' opens WBD-003 for that look: heading 'Dark (Zen blue)', preview, free licence, 'Price: free. No payment is taken.'", (await page.getByRole("heading", { name: "Dark (Zen blue)" }).count()) === 1 && /HOWDI starter draft licence \(free\)/.test(t) && /Price: free\. No payment is taken\./.test(t) && (await S3.getByLabel("Preview of your site").count()) === 1);
ok("WBD-003 'Your drafts': the draft saved with the dark look is listed as 'Uses this look' (Open customiser); the other as 'Uses another look' (Change look); 'Nothing changes from this screen.'", new RegExp(`${titles[1]}[\\s\\S]*Uses this look`).test(t) && /Uses another look/.test(t) && (await S3.getByRole("button", { name: /in the theme customiser$/ }).count()) === 1 && (await S3.getByRole("button", { name: /^Change the look of / }).count()) === 1 && /Nothing changes from this screen\./.test(t));
await shot("WBD003-detail-1280");
await S3.getByRole("button", { name: /^Change the look of / }).click(); await page.getByRole("heading", { name: "Theme customiser" }).waitFor({ timeout: 5000 });
ok("'Change look' opens the theme customiser for that draft (the change is made and saved there); the draft is unchanged until then", (await page.locator('[data-testid="WEB007"]').count()) === 1 && (await writes()).drafts === w0.drafts);
await go("WBD003", { theme: "zen-green-2027", space: "S-A" }); await S3.getByText("That look is not offered to this organisation.").waitFor({ timeout: 5000 });
ok("WBD-003 for a look the server does not offer this organisation: 'That look is not offered to this organisation.'; no preview, licence or price is shown", (await S3.getByLabel("Preview of your site").count()) === 0 && !/Price:/.test(await S3.innerText()));
await go("WBD003", { space: "S-A" });
ok("WBD-003 without a look: 'Choose a look from the theme store.' and a way back", /Choose a look from the theme store\./.test(await S3.innerText()) && (await S3.getByRole("button", { name: "Back to theme store" }).count()) === 1);

// ---- 3. server states
await set({ delay: 1500 }); await go("WBD002", {}); await page.waitForTimeout(300); t = await S2.innerText();
ok("WBD-002 while the catalogue read is pending: a placeholder only — no look, no premium statement and no buy control is rendered early", !/Zen blue/.test(t) && !/Premium themes/.test(t) && (await S2.getByRole("button", { name: /Buy/ }).count()) === 0);
await S2.getByText("Dark (Zen blue)").waitFor({ timeout: 5000 });
await set({ failNext: { status: 500, code: "SERVER_ERROR", message: 'pg: relation "howdi_org.web_studio_templates" does not exist' } }); await go("WBD004", {}); await go("WBD002", {}); await S2.getByRole("button", { name: "Try again" }).waitFor({ timeout: 5000 }); t = await S2.innerText();
ok("WBD-002 when the catalogue read fails with 500: plain words and 'Try again'; no internal detail; no look listed", /isn't responding right now/.test(t) && !/pg:|relation|howdi_org/.test(t) && !/Zen blue/.test(t));
await S2.getByRole("button", { name: "Try again" }).click(); await S2.getByText("Dark (Zen blue)").waitFor({ timeout: 5000 });
ok("'Try again' recovers the list", true);
await set({ draftsFail: true }); await go("WBD003", { theme: "zen-blue-light" }); await S3.getByText("We couldn't check your drafts. The look itself is available.").waitFor({ timeout: 5000 });
ok("WBD-003 when only the drafts read fails: the look, licence and price are still shown; usage is stated as unknown with 'Try again', not as zero", /Price: free/.test(await S3.innerText()) && !/has no site drafts yet|Uses this look/.test(await S3.innerText()));
await go("WBD002", {}); await S2.getByText(/Could not check which drafts use it/).first().waitFor({ timeout: 5000 });
ok("WBD-002 when the drafts read fails: looks are listed and usage reads 'Could not check which drafts use it' (never '0')", /Light \(Zen blue\)/.test(await S2.innerText()));
await set({ draftsFail: false, themes: ["zen-blue-light"] }); await go("WBD004", {}); await go("WBD002", {}); await S2.getByText("Light (Zen blue)").waitFor({ timeout: 5000 });
ok("the list follows the server: when the catalogue offers only the light look, the dark look is not listed", !/Dark \(Zen blue\)/.test(await S2.innerText()));
await set({ themes: [] }); await go("WBD004", {}); await go("WBD002", {}); await S2.getByText("No free looks are available right now.").waitFor({ timeout: 5000 });
ok("an empty catalogue: 'No free looks are available right now.'", true);
await set({ themes: null, off: true }); await go("WBD004", {}); await go("WBD002", {}); await S2.getByText("The theme store is not available on this server yet. No looks can be listed.").waitFor({ timeout: 5000 }); t = await S2.innerText();
ok("Studio routes not installed (404): 'The theme store is not available on this server yet. No looks can be listed.'; no look, no premium card, no buy control", !/Zen blue/.test(t) && !/Premium themes/.test(t) && (await S2.getByRole("button", { name: /Buy/ }).count()) === 0);
await shot("WBD002-not-installed-1280");
await go("WBD003", { theme: "zen-blue-dark" }); await S3.getByText(/not available on this server yet/).waitFor({ timeout: 5000 });
ok("WBD-003 with the routes not installed: the same honest statement; no preview, licence or price", !/Price:/.test(await S3.innerText()) && (await S3.getByLabel("Preview of your site").count()) === 0);
await set({ off: false });

// ---- 4. roles, accounts, organisations
await page.click("#to-d"); await go("WBD002", {}); await S2.getByText(/does not include website work, so looks are not shown/).waitFor({ timeout: 5000 });
ok("account D (member without web.view): 403 in words 'Your role in this organisation does not include website work, so looks are not shown.'; no look or buy control", !/Zen blue/.test(await S2.innerText()) && (await S2.getByRole("button", { name: /Buy/ }).count()) === 0);
await page.click("#to-c"); await S2.getByText("Dark (Zen blue)").waitFor({ timeout: 5000 });
ok("account C (web.view only, same organisation): the looks and the organisation's draft usage are readable", /Used by 1 of your 2 drafts/.test(await S2.innerText()));
await page.click("#to-b"); await S2.getByText("Light (Zen blue)").waitFor({ timeout: 5000 }); t = await S2.innerText();
ok("account B (another organisation): only that organisation's catalogue is shown — Light only; the dark look and A's draft usage are gone; 'Not used by a draft yet'", !/Dark \(Zen blue\)/.test(t) && /Not used by a draft yet/.test(t) && !/of your 2 drafts/.test(t));
ok("a look the server offers but this app cannot draw is counted, not invented: '1 more look is offered by the server but cannot be shown by this version of the app.'", /1 more look is offered by the server but cannot be shown by this version of the app\./.test(t) && !/zen-green/.test(t));
await shot("WBD002-org-b-1280");
await go("WBD003", { theme: "zen-blue-dark" }); await S3.getByText("That look is not offered to this organisation.").waitFor({ timeout: 5000 });
ok("WBD-003 as B for the dark look (offered to A's organisation only): 'That look is not offered to this organisation.'", true);
await go("WBD003", { theme: "zen-blue-light" }); await S3.getByText("This organisation has no site drafts yet.").waitFor({ timeout: 5000 });
ok("WBD-003 as B with no drafts: 'This organisation has no site drafts yet.' with 'Choose a template'; none of A's drafts is listed", !(await S3.innerText()).includes(titles[0]) && (await S3.getByRole("button", { name: "Choose a template" }).count()) === 1);
await page.click("#to-a"); await go("WBD002", {}); await S2.getByText("Dark (Zen blue)").waitFor({ timeout: 5000 });
await set({ delay: 1500 }); await go("WBD004", {}); await go("WBD002", {}); await page.waitForTimeout(150); await page.click("#to-b"); await page.waitForTimeout(2200); t = await S2.innerText();
ok("stale answer: A's slow catalogue arriving after the switch to B is discarded — B still sees Light only", /Light \(Zen blue\)/.test(t) && !/Dark \(Zen blue\)/.test(t));
const calls0 = await page.evaluate(() => window.__apiCalls); await page.click("#out"); await page.waitForTimeout(300);
ok("signed out: WBD-002 asks to sign in; no look is shown and no API call is made", /Sign in to browse looks/.test(await S2.innerText()) && !/Zen blue/.test(await S2.innerText()) && (await page.evaluate(() => window.__apiCalls)) === calls0);
await go("WBD003", { theme: "zen-blue-dark" });
ok("signed out: WBD-003 asks to sign in; no preview or licence", /Sign in to see the looks offered to your organisation/.test(await S3.innerText()) && (await S3.getByLabel("Preview of your site").count()) === 0);
const w1 = await writes();
ok("read-only: across every journey above no draft changed and no write was sent from the store or detail screens", w1.drafts === w0.drafts && w1.themePosts === w0.themePosts);
ok("nothing was written to localStorage or sessionStorage", (await storageKeys()) === keys0);

// ---- 5. layout
await page.click("#to-a");
for (const width of [390, 768, 1280, 1440]) {
  await page.setViewportSize({ width, height: 900 });
  await go("WBD002", {}); await S2.getByText("Dark (Zen blue)").waitFor({ timeout: 5000 });
  const o2 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); await shot(`WBD002-${width}`);
  const names = await S2.locator(".zk-rt b").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width)));
  ok(`WBD-002 at ${width}px: each look's name has room and is fully visible (not squeezed by its actions)`, names.length === 2 && names.every((w) => w >= 100), names.join(","));
  await go("WBD003", { theme: "zen-blue-dark" }); await S3.getByText("Your drafts").waitFor({ timeout: 5000 }); await page.waitForTimeout(200);
  const o3 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); await shot(`WBD003-${width}`);
  const small = await page.locator('[data-testid="WBD003"] button').evaluateAll((els) => els.filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height < 32; }).length);
  ok(`WBD-002 and WBD-003 at ${width}px: no horizontal scroll; no action button under 32 px tall`, o2 <= 0 && o3 <= 0 && small === 0, `store=${o2} detail=${o3} small=${small}`);
}
ok("no page errors", errs.length === 0, errs.join(" | "));
console.log(results.join("\n"));
await browser.close(); srv.close(); fs.rmSync(out, { recursive: true, force: true });
const pass = results.filter((r) => r.startsWith("PASS")).length;
console.log(`RESULT: ${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
