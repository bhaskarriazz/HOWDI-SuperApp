// Q-012-A2 browser check: server-backed Website Studio flow against the in-memory contract double in main.jsx.
// Covers catalogue (15), create, edit, 80-character refusal, save, reopen, account switch (no leakage in any rendered text),
// revision conflict, checkpoint/restore, offline, no browser storage, no page errors, and no horizontal scroll at 390/768/1280/1440.
//   PLAYWRIGHT=/opt/node-tools/node_modules/playwright/index.mjs node apps/customer/tests/browser/site-studio-q012a2/run.mjs
import { build } from "vite";
import react from "@vitejs/plugin-react";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const out = fs.mkdtempSync(path.join(os.tmpdir(), "site-studio-q012a2-"));
await build({ root: here, configFile: false, base: "./", logLevel: "warn", plugins: [react()], build: { outDir: out, emptyOutDir: true, minify: false } });
const srv = http.createServer((req, res) => {
  let p = path.join(out, decodeURIComponent(new URL(req.url, "http://x").pathname)); if (p.endsWith("/")) p += "index.html";
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(out, "index.html");
  const type = p.endsWith(".js") ? "text/javascript" : p.endsWith(".css") ? "text/css" : "text/html";
  res.writeHead(200, { "content-type": type }); fs.createReadStream(p).pipe(res);
});
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${srv.address().port}/`;
const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(process.env.PLAYWRIGHT).href : "playwright");
const results = []; const ok = (n, c, x = "") => results.push(`${c ? "PASS" : "FAIL"} | ${n}${x ? " | " + x : ""}`);
const browser = await chromium.launch({ args: ["--no-sandbox"] });

// ---- functional flow at 390 px
const ctx390 = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await ctx390.newPage();
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(base, { waitUntil: "load" });
const uses = page.getByRole("button", { name: "Use", exact: true });
await uses.first().waitFor({ state: "visible", timeout: 8000 });
ok("gallery loads the 15-template catalogue from the server contract", (await uses.count()) === 15, `count=${await uses.count()}`);
await uses.first().click();
const title = page.getByLabel("Page title");
await title.waitFor({ state: "visible", timeout: 8000 });
ok("create opens the editor on the new draft with the template name", (await title.inputValue()) === "Creator Portfolio");
ok("title field does not cut text silently (no maxlength attribute)", (await title.getAttribute("maxlength")) === null);
await title.fill("a".repeat(81)); await title.press("Enter");
const alertText = await page.getByRole("alert").first().textContent().catch(() => "");
const len = (await title.inputValue()).length;
ok("81-character title is refused with the 80-character message and the typed text is kept", /80 characters/.test(alertText) && len === 81, `len=${len} alert="${alertText.slice(0, 60)}"`);
await title.fill("Studio Test Page"); await title.press("Enter");
await page.getByRole("button", { name: "Save draft", exact: true }).click();
await page.getByText("Saved to your account.").waitFor({ timeout: 5000 });
const dbNow = await page.evaluate(() => Object.values(window.__studioDb.drafts).map((d) => ({ code: d.code, title: d.draft.title, rev: d.revision })));
ok("save persists the title and bumps the server revision", dbNow.some((d) => d.title === "Studio Test Page" && d.rev === 2), JSON.stringify(dbNow));

// account switch: A -> B must never render A's draft text, even transiently
const seen = [];
await page.evaluate(() => {
  window.__seen = [];
  const mo = new MutationObserver(() => { window.__seen.push(document.body.innerText); });
  mo.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
  window.__mo = mo;
});
await page.locator("#to-b").click();
await page.waitForTimeout(600);
const leaked = await page.evaluate(() => { const hit = window.__seen.some((t) => t.includes("Studio Test Page")); window.__mo.disconnect(); return hit; });
ok("account B never renders account A's draft text (every DOM mutation checked)", !leaked);
ok("account B sees a refusal instead of A's draft", (await page.getByText(/could not be found/).count()) >= 1 && (await page.getByLabel("Page title").count()) === 0);
await page.locator("#to-a").click();
await page.getByLabel("Page title").waitFor({ state: "visible", timeout: 8000 });
ok("account A reopens the saved draft from the server", (await page.getByLabel("Page title").inputValue()) === "Studio Test Page");

// revision conflict keeps local text and offers a reload
await page.getByLabel("Page title").fill("Local unsaved"); await page.getByLabel("Page title").press("Enter");
await page.locator("#elsewhere").click();
await page.getByRole("button", { name: "Save draft", exact: true }).click();
await page.getByText(/changed somewhere else/).waitFor({ timeout: 5000 });
ok("conflict is shown and the local text is kept", (await page.getByLabel("Page title").inputValue()) === "Local unsaved");
await page.getByRole("button", { name: /Reload latest version \(discards/ }).click();
await page.waitForTimeout(400);
ok("reload shows the latest server version after a conflict", (await page.getByLabel("Page title").inputValue()) === "Changed elsewhere");

// checkpoint and restore
await page.getByRole("button", { name: "Save checkpoint", exact: true }).click();
await page.getByText("Checkpoint saved to version history.").waitFor({ timeout: 5000 });
await page.getByRole("button", { name: "Show history", exact: true }).click();
await page.getByText("Version 1").first().waitFor({ timeout: 5000 });
ok("checkpoint appears in version history", (await page.getByText("Version 1").count()) >= 1);
await page.getByLabel("Page title").fill("After checkpoint"); await page.getByLabel("Page title").press("Enter");
ok("restore is blocked while there are unsaved edits", await page.getByRole("button", { name: "Restore", exact: true }).first().isDisabled());
await page.getByRole("button", { name: "Save draft", exact: true }).click();
await page.getByText("Saved to your account.").waitFor({ timeout: 5000 });
await page.getByRole("button", { name: "Restore", exact: true }).first().click();
await page.getByText(/Restored version 1/).waitFor({ timeout: 5000 });
ok("restore brings back the checkpointed title", (await page.getByLabel("Page title").inputValue()) === "Changed elsewhere");

// offline: nothing is sent and the text stays
await ctx390.setOffline(true);
await page.getByLabel("Page title").fill("Offline edit"); await page.getByLabel("Page title").press("Enter");
await page.waitForTimeout(200);
ok("offline shows a notice and disables saving", (await page.getByText(/You're offline/).count()) === 1 && (await page.getByRole("button", { name: "Save draft", exact: true }).isDisabled()));
ok("offline keeps the typed text on screen", (await page.getByLabel("Page title").inputValue()) === "Offline edit");
await ctx390.setOffline(false);
await page.getByRole("button", { name: "Save draft", exact: true }).click();
await page.getByText("Saved to your account.").waitFor({ timeout: 5000 });
ok("back online, the saved draft reaches the server", await page.evaluate(() => Object.values(window.__studioDb.drafts).some((d) => d.draft.title === "Offline edit")));

const storage = await page.evaluate(() => Object.keys(localStorage).length + Object.keys(sessionStorage).length);
ok("no browser storage keys were written", storage === 0, `keys=${storage}`);
ok("no page errors during the functional flow", errs.length === 0, errs.join(" | ").slice(0, 200));

// ---- Q-012-A3 hub flow: WEB-001 -> WEB-002 -> WEB-003 -> WEB-004 -> WEB-008, then limit and account switch
const hc = await browser.newContext({ viewport: { width: 390, height: 844 } });
const hp = await hc.newPage(); const herrs = []; hp.on("pageerror", (e) => herrs.push(e.message));
await hp.goto(base, { waitUntil: "load" });
await hp.locator("#goto-web001").click();
await hp.getByText("Drafts · 0 of 5 used").waitFor({ timeout: 8000 });
ok("WEB-001 shows an empty draft list for the account", (await hp.getByText("You have no website drafts yet.").count()) === 1);
await hp.getByRole("button", { name: "Start a new website", exact: true }).click();
await hp.getByText("Kinds of website").waitFor({ timeout: 8000 });
const browse = hp.getByRole("button", { name: "Browse", exact: true });
ok("WEB-002 lists the catalogue's categories", (await browse.count()) >= 4, `count=${await browse.count()}`);
const rowText = await hp.locator(".zk-row").filter({ has: hp.getByRole("button", { name: "Browse", exact: true }) }).first().innerText();
await browse.first().click();
await hp.getByRole("button", { name: "Use", exact: true }).first().waitFor({ timeout: 8000 });
const useCount = await hp.getByRole("button", { name: "Use", exact: true }).count();
const expected = Number((rowText.match(/(\d+) free/) || [])[1]);
ok("WEB-002 category opens the gallery filtered to that category", useCount === expected, `gallery=${useCount} category=${expected}`);
await hp.getByRole("button", { name: "Preview", exact: true }).first().click();
await hp.getByLabel("Layout preview").waitFor({ timeout: 8000 });
ok("WEB-004 shows the template's layout preview", (await hp.getByLabel("Layout preview").locator("b").count()) >= 3);
const previewName = await hp.getByRole("heading", { level: 1 }).textContent();
await hp.getByRole("button", { name: "Use this template", exact: true }).click();
await hp.getByLabel("Page title").waitFor({ state: "visible", timeout: 8000 });
ok("WEB-004 'Use this template' opens the editor on a new draft", (await hp.getByLabel("Page title").inputValue()).length > 0);
await hp.locator("#goto-web001").click();
await hp.getByText("Drafts · 1 of 5 used").waitFor({ timeout: 8000 });
const hub = hp.locator('[data-testid="WEB001"]');
ok("WEB-001 lists the new draft and counts it", (await hub.getByRole("button", { name: /^Edit / }).count()) === 1);
// Q-012-A8: each draft states its look and reaches the customiser, device preview and versions directly
ok("WEB-001 each draft states its starter, its look from the server ('Light (Zen blue)') and when it was saved", /Starter \S+ · Light \(Zen blue\) · last saved /.test(await hub.innerText()));
await hp.evaluate(() => { Object.values(window.__studioDb.drafts)[0].draft.theme = "zen-green-2027"; }); await hp.getByRole("button", { name: "Refresh list", exact: true }).click(); await hub.getByText(/look not recognised by this app/).waitFor({ timeout: 5000 });
ok("WEB-001 a look this app does not know is stated as 'look not recognised by this app', not shown as the default look", !/Light \(Zen blue\)/.test(await hub.innerText()));
await hp.evaluate(() => { Object.values(window.__studioDb.drafts)[0].draft.theme = "zen-blue-light"; }); await hp.getByRole("button", { name: "Refresh list", exact: true }).click(); await hub.getByText(/Light \(Zen blue\)/).waitFor({ timeout: 5000 });
for (const [label, id, heading] of [[/^Change the look of /, "WEB007", "Theme customiser"], [/^Preview .* on devices$/, "WEB016", "Preview on devices"], [/^Versions of /, "WEB017", "Publish & versions"]]) {
  await hub.getByRole("button", { name: label }).click(); await hp.getByRole("heading", { name: heading }).waitFor({ timeout: 8000 });
  ok(`WEB-001 '${heading}' opens ${id} for that draft (loaded, not the 'Choose a site draft first' state)`, (await hp.locator(`[data-testid="${id}"]`).count()) === 1 && (await hp.getByText("Choose a site draft first.").count()) === 0);
  await hp.locator("#goto-web001").click(); await hp.getByText("Drafts · 1 of 5 used").waitFor({ timeout: 8000 });
}
for (const width of [390, 1280]) { await hp.setViewportSize({ width, height: 900 }); await hp.waitForTimeout(150);
  const nameW = await hub.locator(".zk-rt b").first().evaluate((e) => Math.round(e.getBoundingClientRect().width)); const over = await hp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(`WEB-001 at ${width}px: the draft's name is fully visible beside nothing, four actions wrap beneath, no horizontal scroll`, nameW >= 100 && over <= 0, `name=${nameW} overflow=${over}`);
  if (process.env.SHOTS) await hp.screenshot({ path: `${process.env.SHOTS}/WEB001-${width}.png`, fullPage: true }); }
await hp.setViewportSize({ width: 1280, height: 900 });
await hp.evaluate(() => { const d = window.__studioDb; const first = Object.values(d.drafts)[0]; for (let i = 0; i < 4; i += 1) { const code = `S${100 + i}`; d.drafts[code] = { ...first, code, revision: 1, draft: { ...first.draft, title: `Extra ${i}` } }; } });
await hp.getByRole("button", { name: "Refresh list", exact: true }).click();
await hp.getByText("Drafts · 5 of 5 used").waitFor({ timeout: 8000 });
ok("WEB-001 at five drafts disables 'Start a new website' and explains the limit", await hp.getByRole("button", { name: "Start a new website", exact: true }).isDisabled() && (await hp.getByText(/reached the limit of 5/).count()) === 1);
await hp.locator("#to-b").click();
await hp.getByText("Drafts · 0 of 5 used").waitFor({ timeout: 8000 });
ok("account B's My website shows its own (empty) drafts, not account A's", (await hp.getByText("Extra 0").count()) === 0 && (await hp.getByText("You have no website drafts yet.").count()) === 1);
ok("no page errors in the hub flow", herrs.length === 0, herrs.join(" | ").slice(0, 200));
await hc.close();

// ---- responsive: no horizontal page scroll on the gallery and the editor
for (const width of [390, 768, 1280, 1440]) {
  const c = await browser.newContext({ viewport: { width, height: 900 } });
  const p = await c.newPage(); const pe = []; p.on("pageerror", (e) => pe.push(e.message));
  await p.goto(base, { waitUntil: "load" });
  await p.getByRole("button", { name: "Use", exact: true }).first().waitFor({ state: "visible", timeout: 8000 });
  const g = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(`gallery has no horizontal scroll at ${width}px`, g <= 0, `overflow=${g}`);
  await p.getByRole("button", { name: "Use", exact: true }).first().click();
  await p.getByLabel("Page title").waitFor({ state: "visible", timeout: 8000 });
  const e = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(`editor has no horizontal scroll at ${width}px`, e <= 0, `overflow=${e}`);
  ok(`no page errors at ${width}px`, pe.length === 0, pe.join(" | ").slice(0, 120));
  for (const [name, click] of [["WEB-001", "#goto-web001"], ["WEB-002", "#goto-web002"]]) {
    await p.locator(click).click(); await p.waitForTimeout(400);
    const o = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(`${name} has no horizontal scroll at ${width}px`, o <= 0, `overflow=${o}`);
  }
  await c.close();
}

console.log(results.join("\n"));
await browser.close(); srv.close(); fs.rmSync(out, { recursive: true, force: true });
const pass = results.filter((r) => r.startsWith("PASS")).length;
console.log(`RESULT: ${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
