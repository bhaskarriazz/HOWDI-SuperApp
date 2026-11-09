// Q-012-A5 browser check: WEB-009..018 and WBD-003..009 on the contract double. Real Studio behaviour where supported; honest unavailable
// states elsewhere. Checks zero backend calls on unavailable screens, layout at 390/768/1280/1440 px, and no page errors.
//   PLAYWRIGHT=/opt/node-tools/node_modules/playwright/index.mjs node apps/customer/tests/browser/site-studio-q012a2/run-a5.mjs
import { build } from "vite";
import react from "@vitejs/plugin-react";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const out = fs.mkdtempSync(path.join(os.tmpdir(), "site-studio-a5-"));
await build({ root: here, configFile: false, base: "./", logLevel: "warn", plugins: [react()], build: { outDir: out, emptyOutDir: true, minify: false } });
const srv = http.createServer((req, res) => {
  let p = path.join(out, decodeURIComponent(new URL(req.url, "http://x").pathname)); if (p.endsWith("/")) p += "index.html";
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(out, "index.html");
  res.writeHead(200, { "content-type": p.endsWith(".js") ? "text/javascript" : p.endsWith(".css") ? "text/css" : "text/html" }); fs.createReadStream(p).pipe(res);
});
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${srv.address().port}/`;
const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(process.env.PLAYWRIGHT).href : "playwright");
const results = []; const ok = (n, c, x = "") => results.push(`${c ? "PASS" : "FAIL"} | ${n}${x ? " | " + x : ""}`);
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(base, { waitUntil: "load" });
await page.getByRole("button", { name: "Use", exact: true }).first().waitFor({ timeout: 8000 });
await page.getByRole("button", { name: "Use", exact: true }).first().click();
await page.getByLabel("Page title").waitFor({ timeout: 8000 });
const code = await page.evaluate(() => Object.keys(window.__studioDb.drafts)[0]);
const go = async (id, p = {}) => { await page.evaluate(([x, y]) => window.__go(x, y), [id, p]); await page.waitForTimeout(200); };
const sectionsOf = (c) => page.evaluate((k) => window.__studioDb.drafts[k].draft.sections.length, c);

// WEB-009 Add section: real Studio change + save
await go("WEB009", { code, space: "S-A" });
await page.getByRole("heading", { name: "Add section" }).waitFor({ timeout: 8000 });
const before = await sectionsOf(code);
await page.getByLabel("Section type").selectOption("faq");
await page.getByRole("button", { name: "Add section", exact: true }).click();
await page.getByRole("button", { name: "Save draft", exact: true }).click();
await page.getByText("Saved to your account.").waitFor({ timeout: 5000 });
ok("WEB-009 adds a section and saves it through the Studio contract", (await sectionsOf(code)) === before + 1, `${before} -> ${await sectionsOf(code)}`);

// WEB-010 Pages & menu: single page, honest
await go("WEB010", { code, space: "S-A" });
await page.getByRole("heading", { name: "Pages & menu" }).waitFor({ timeout: 8000 });
ok("WEB-010 states that Studio drafts have one page and page changes are unavailable", (await page.getByText(/have one page/).count()) === 1);

// WEB-011 / WEB-012 / WEB-013 / WEB-014: unavailable domain screens with zero backend calls
await go("WEB011", {});
ok("WEB-011 says domain search is not available and the search field is disabled", (await page.getByText(/Domain search is not available yet/).count()) === 1 && (await page.getByLabel("Domain name").isDisabled()));
await go("WEB012", {});
ok("WEB-012 says buying domains is not available", (await page.getByText(/Buying domains is not available/).count()) === 1);
await go("WEB013", {});
await page.getByRole("button", { name: "See ownership proof steps" }).click();
ok("WEB-013 links to the ownership proof steps (EXT-0033)", await page.locator('[data-testid="EXT-0033"]').count() === 1);
await go("WEB014", {});
ok("WEB-014 shows no domain connected and no certificate", (await page.getByText("not connected").count()) >= 1);

// WEB-015 SEO: honest, read-only
await go("WEB015", { code, space: "S-A" });
await page.getByRole("heading", { name: "SEO & sharing" }).waitFor({ timeout: 8000 });
ok("WEB-015 says search text is not part of the Studio draft and cannot be saved", (await page.getByText(/not part of the Website Studio draft yet/).count()) === 1 && (await page.getByRole("button", { name: "Save search text (not available yet)" }).isDisabled()));

// WEB-016 Preview on devices: three widths, saved draft
await go("WEB016", { code, space: "S-A" });
await page.getByRole("heading", { name: "Preview on devices" }).waitFor({ timeout: 8000 });
ok("WEB-016 shows phone, tablet and desktop previews", (await page.getByText(/Phone · 390 px|Tablet · 768 px|Desktop · 1280 px/).count()) === 3);

// WEB-017 Publish & versions: real checkpoint and history; publish unavailable
await go("WEB017", { code, space: "S-A" });
await page.getByRole("heading", { name: "Publish & versions" }).waitFor({ timeout: 8000 });
await page.getByRole("button", { name: "Save checkpoint", exact: true }).click();
await page.getByText("Checkpoint saved to version history.").waitFor({ timeout: 5000 });
await page.getByRole("button", { name: "Show versions", exact: true }).click();
ok("WEB-017 creates a real checkpoint and lists it", (await page.getByText("Version 1").count()) >= 1);
// Q-012-A6: optional checkpoint note (backend: plain text, up to 120 characters, no < or >)
const versionsOf = (c) => page.evaluate((k) => window.__studioDb.versions[k].map((v) => v.note), code);
await page.getByLabel("Checkpoint note (optional)").fill("Before <b>sale</b>"); await page.getByRole("button", { name: "Save checkpoint", exact: true }).click();
ok("WEB-017 a note with markup is refused in words ('Use plain text in the note, without < or >.'), nothing is sent and the typed note stays", (await page.getByText("Use plain text in the note, without < or >.").count()) === 1 && (await versionsOf(code)).length === 1 && (await page.getByLabel("Checkpoint note (optional)").inputValue()) === "Before <b>sale</b>");
await page.getByLabel("Checkpoint note (optional)").fill("  Before the festival sale  "); await page.getByRole("button", { name: "Save checkpoint", exact: true }).click();
await page.getByText("Checkpoint “Before the festival sale” saved to version history.").waitFor({ timeout: 5000 });
ok("WEB-017 a checkpoint with a note is stored with that note (trimmed), listed as 'Version 2' with the note, and the note field is cleared", (await versionsOf(code))[1] === "Before the festival sale" && (await page.getByText(/Before the festival sale ·/).count()) === 1 && (await page.getByLabel("Checkpoint note (optional)").inputValue()) === "");
ok("WEB-017 a checkpoint without a note still uses the server's own label", (await versionsOf(code))[0] === "Studio draft checkpoint");
ok("WEB-017 publish is disabled and says nothing is published", (await page.getByRole("button", { name: "Publish site (not available yet)" }).isDisabled()) && (await page.getByText(/Nothing is published/).count()) === 1);

// WEB-018 / WBD-005 analytics: unavailable, zero calls
await go("WEB018", {});
ok("WEB-018 says visits and orders are not counted yet", (await page.getByText(/No visits are counted/).count()) === 1);
await go("WBD005", {});
ok("WBD-005 says analytics are not measured yet", (await page.getByText(/Nothing is measured/).count()) === 1);

// WBD-003 theme detail: free licence, no payment
await go("WBD003", { theme: "zen-blue-dark", space: "S-A" });
ok("WBD-003 shows the free licence and that no payment is taken", (await page.getByText(/Price:/).count()) === 1 && (await page.getByText(/No payment is taken/).count()) === 1);

// WBD-004 domain manager hub -> WEB-011
await go("WBD004", {});
await page.getByRole("button", { name: "Open" }).first().click();
ok("WBD-004 opens the domain screens and changes nothing", (await page.getByRole("heading", { name: "Choose your domain" }).count()) === 1);

// WBD-006 apps, WBD-007 developer studio (still lists the six creator proposals), WBD-008/009 staff-only
await go("WBD006", {});
ok("WBD-006 says no apps or integrations can be connected", (await page.getByText(/No apps or integrations can be connected/).count()) === 1);
await go("WBD007", {});
ok("WBD-007 lists the creator proposals (six rows)", (await page.getByText("EXT-0019", { exact: true }).count()) === 1 && (await page.getByText("EXT-0028", { exact: true }).count()) === 1);
await go("WBD008", {});
ok("WBD-008 is staff-only and offers no review queue", (await page.getByText(/done by HOWDI staff/).count()) === 1);
await go("WBD009", {});
ok("WBD-009 is staff-only and offers no reports", (await page.getByText(/Abuse review is done by HOWDI staff/).count()) === 1);
const hubCallsBefore = await page.evaluate(() => window.__apiCalls || 0);
// WBD007 left this list in Q-012-A6: it is now server-backed (theme submissions) and is covered by run-themes.mjs.
for (const id of ["WEB011", "WEB012", "WEB014", "WEB018", "WBD005", "WBD006", "WBD008", "WBD009"]) await go(id, {});
ok("unavailable screens make zero backend calls", (await page.evaluate(() => window.__apiCalls || 0)) === hubCallsBefore);

// STR-001 Branches (Business OS, existing branch contract via the shared Branches body)
await go("STR001", { space: "S-A" });
await page.getByText("Main shop").waitFor({ timeout: 8000 });
ok("STR-001 lists the organisation's branches from the existing branch contract", (await page.getByText("Main shop").count()) === 1);
// layout at all widths for every screen in this set
const SCREENS = [["WEB009", { code, space: "S-A" }], ["WEB010", { code, space: "S-A" }], ["WEB011", {}], ["WEB012", {}], ["WEB013", {}], ["WEB014", {}],
  ["WEB015", { code, space: "S-A" }], ["WEB016", { code, space: "S-A" }], ["WEB017", { code, space: "S-A" }], ["WEB018", {}],
  ["WBD003", { theme: "zen-blue-light" }], ["WBD004", {}], ["STR001", { space: "S-A" }], ["WBD005", {}], ["WBD006", {}], ["WBD007", {}], ["WBD008", {}], ["WBD009", {}]];
for (const width of [390, 768, 1280, 1440]) {
  await page.setViewportSize({ width, height: 900 });
  const bad = [];
  for (const [id, p] of SCREENS) { await go(id, p); await page.waitForTimeout(120); const o = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); if (o > 0) bad.push(`${id}:${o}`); }
  ok(`no horizontal scroll on ${SCREENS.length} screens at ${width}px`, bad.length === 0, bad.join(" "));
}
ok("no page errors", errs.length === 0, errs.join(" | ").slice(0, 200));
console.log(results.join("\n"));
await browser.close(); srv.close(); fs.rmSync(out, { recursive: true, force: true });
const pass = results.filter((r) => r.startsWith("PASS")).length;
console.log(`RESULT: ${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
