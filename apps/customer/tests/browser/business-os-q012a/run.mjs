// Q-012A Business OS verification (contract double). Screens CRM001–CRM012 and CRM016 (orgSales.jsx), CRM013–CRM014 (orgBatch16.jsx).
// Requests go through the real zenApi transport into the org-crm contract double (main.jsx). Test-only; no backend, no storage writes.
//   PLAYWRIGHT=/opt/node-tools/node_modules/playwright/index.mjs node apps/customer/tests/browser/business-os-q012a/run.mjs
import { build } from "vite";
import react from "@vitejs/plugin-react";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const out = fs.mkdtempSync(path.join(os.tmpdir(), "bizos-q012a-"));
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
const go = async (id, p = {}) => { await page.evaluate(([x, y]) => window.__go(x, y), [id, p]); await page.locator(`[data-testid="${id}"]`).waitFor({ state: "attached", timeout: 8000 }); await page.waitForTimeout(250); };
const txt = () => page.locator(".zk").first().evaluate((el) => el.innerText);
// Bounded wait for text that loads asynchronously: true if it appears within the limit, false otherwise (never silently passes).
const hasText = async (t, ms = 4000) => { try { await page.getByText(t).first().waitFor({ state: "visible", timeout: ms }); return true; } catch { return false; } };
const posts = (suffix) => page.evaluate((s) => window.__calls.filter((c) => c.method === "POST" && c.path.endsWith(s)).length, suffix);
const raw = (method, p, space, body) => page.evaluate(([m, pp, s, b]) => window.__raw(m, pp, s, b), [method, p, space, body]);
const CRM = ["CRM001", "CRM002", "CRM003", "CRM004", "CRM005", "CRM006", "CRM007", "CRM008", "CRM009", "CRM010", "CRM011", "CRM012", "CRM013", "CRM014", "CRM016"];

// ---- route registration
const mounted = [];
for (const id of CRM) { await go(id); mounted.push(await page.locator(`[data-testid="${id}"]`).count()); }
ok("route registration: all 15 CRM screen IDs mount exactly once", mounted.every((n) => n === 1), mounted.join(","));

// ---- Owner A (101, space S-A, capabilities view+manage+sell)
await go("CRM001");
ok("CRM001 workspace lists the overdue follow-up 'Call back' from the server", (await txt()).includes("Call back") && (await txt()).includes("Pipeline"));

await go("CRM002");
ok("CRM002 Save is disabled until the name is filled", await page.getByRole("button", { name: "Save" }).isDisabled());
await page.getByLabel("Name").fill("Meena Cloth"); await page.getByLabel("Phone (optional)").fill("98765 43210");
ok("CRM002 Save enables once the name is filled", !(await page.getByRole("button", { name: "Save" }).isDisabled()));
await page.getByRole("button", { name: "Save" }).click(); await page.getByText("Lead saved.").waitFor({ timeout: 5000 });
ok("CRM002 creates exactly one lead on the server", (await posts("/crm/leads")) === 1);
const meena = await page.evaluate(async () => (await window.__raw("GET", "/api/v8/org/crm/leads", "S-A", null)).body.rows.find((r) => r.name === "Meena Cloth").code);
ok("the server returns the created lead with a code", /^L\d+$/.test(meena), meena);

await go("CRM003");
await page.locator("textarea").fill("Dev Shop, 9876543211\n, 1234");
await page.getByRole("button", { name: "Import" }).click();
await page.getByText(/1 added/).waitFor({ timeout: 5000 });
ok("CRM003 import reports the server's added and skipped rows", (await txt()).includes("row 2"));

await go("CRM004");
ok("CRM004 lists both leads with their assignees", (await txt()).includes("Asha Traders") && (await txt()).includes("Ravi Stores"));
await page.getByLabel("Lead number").fill("L1"); await page.getByLabel("Member's @handle").fill("nobody-here");
await page.getByRole("button", { name: "Save" }).click(); await page.getByText("No member of this organisation has that handle.").waitFor({ timeout: 5000 });
ok("CRM004 refuses an unknown @handle with the server's words", true && (await txt()).includes("No member of this organisation"));
await page.getByLabel("Member's @handle").fill("seller_a"); await page.getByRole("button", { name: "Save" }).click();
await page.getByText("Lead assigned.").waitFor({ timeout: 5000 });
ok("CRM004 assigns a lead to a member and the list shows it", (await txt()).includes("seller_a"));

await go("CRM005");
await page.locator(".zk-row").filter({ hasText: "Asha Traders" }).getByRole("button", { name: "Qualified" }).click();
await page.getByText("Moved to qualified.").waitFor({ timeout: 5000 });
ok("CRM005 moves a stage through the server", (await page.getByText("Moved to qualified.").count()) === 1);
ok("CRM005 offers no backward move for the moved lead (no 'Contacted' in its row)", (await page.locator(".zk-row").filter({ hasText: "Asha Traders" }).getByRole("button", { name: "Contacted" }).count()) === 0);
await page.getByLabel("Lead number").fill("L1"); await page.getByLabel("Reason").fill("Too far away");
await page.getByRole("button", { name: "Save" }).click(); await page.getByText("Lead marked lost.").waitFor({ timeout: 5000 });
ok("CRM005 marks a lead lost with the reason", (await txt()).includes("Too far away"));

await go("CRM006");
ok("CRM006 lists the organisation's customers", (await txt()).includes("Existing Customer"));
await page.getByLabel("Name").first().fill("Dev Shop"); await page.getByRole("button", { name: "Save" }).first().click();
await page.getByText("Customer added.").waitFor({ timeout: 5000 });
ok("CRM006 adds a customer on the server", (await posts("/crm/customers")) === 1);

await go("CRM007");
await page.getByLabel("Lead number").first().fill("L2"); await page.getByLabel("What happened").fill("Called to confirm the order");
await page.getByRole("button", { name: "Save" }).first().click(); await page.getByText("Logged.").waitFor({ timeout: 5000 });
await page.getByLabel("Lead number").last().fill("L2"); await page.getByRole("button", { name: "Show history" }).click();
ok("CRM007 logs a call and shows it in the lead's history", await hasText("Called to confirm the order"));

await go("CRM008");
ok("CRM008 visit planning offers scheduling of visits", (await txt()).includes("Schedule one"));
await go("CRM009");
await page.getByLabel("Lead number").first().fill("L2"); await page.getByLabel("What happened").fill("Demo of the widget");
await page.getByRole("button", { name: "Save" }).first().click(); await page.getByText("Logged.").waitFor({ timeout: 5000 });
ok("CRM009 logs a product demonstration", (await posts("/crm/leads/activity")) >= 2);

await go("CRM010");
await page.getByLabel("Lead number").fill("L2");
await page.locator("textarea").fill("WIDGET 2\nBOLT 4");
await page.getByRole("button", { name: "Create" }).click(); await page.getByText(/drafted, ₹560/).waitFor({ timeout: 5000 });
ok("CRM010 drafts a quotation priced by the server catalogue (₹560 = 2×₹250 + 4×₹15)", (await page.getByText(/drafted, ₹560/).count()) === 1);
await page.locator("textarea").fill("NOPE 1"); await page.getByRole("button", { name: "Create" }).click();
await page.getByText("Unknown item NOPE.").waitFor({ timeout: 5000 });
ok("CRM010 refuses an unknown SKU with the server's words", (await page.getByText("Unknown item NOPE.").count()) === 1);

await go("CRM011");
ok("CRM011 lists the accepted quotation Q1 from the server", await hasText("Q1 · Ravi Stores"));
await page.getByRole("button", { name: "Confirm order" }).first().click();
await page.getByText("Sales order confirmed.").waitFor({ timeout: 5000 });
ok("CRM011 confirms an order; the list shows the server's SO code", await hasText(/SO\d+ · Ravi Stores/));
await page.getByRole("button", { name: "Confirm order" }).first().click();
await page.getByText("This quotation already has a sales order.").waitFor({ timeout: 5000 });
ok("CRM011 refuses a second order for the same quotation (server 409)", (await page.getByText("This quotation already has a sales order.").count()) === 1);
page.once("dialog", (d) => d.accept("Customer changed mind"));
await page.getByRole("button", { name: "Cancel", exact: true }).first().click();
await page.getByText("Order cancelled.").waitFor({ timeout: 5000 });
ok("CRM011 cancels a confirmed order with a reason", (await txt()).includes("cancelled"));

await go("CRM012");
await page.getByLabel("Lead number").fill("L2"); await page.getByLabel("Due on").fill("2026-11-10");
await page.getByRole("button", { name: "Save" }).click(); await page.getByText("Scheduled.").waitFor({ timeout: 5000 });
ok("CRM012 schedules a follow-up on the server", (await posts("/crm/followups")) === 1);
await page.getByRole("button", { name: "Done" }).first().click(); await page.getByText("Marked done.").waitFor({ timeout: 5000 });
ok("CRM012 closes a follow-up", (await page.getByText("Marked done.").count()) === 1);

await go("CRM016");
ok("CRM016 report lists stages and states that commission is not built (targets and territories have their own screens)", (await txt()).includes("Leads by stage") && (await txt()).includes("Commission isn't built"));

// CRM013 / CRM014 (orgBatch16) — mounted and rendered; their backend (org-crm2) is not in this double.
await go("CRM013");
const c13 = await txt();
ok("CRM013 lists the server's territory and its seller", await hasText("North zone (NORTH)") && (await txt()).includes("owner_a"));
ok("CRM013 territory report uses the server rows", await hasText("No territory"));
await go("CRM014");
ok("CRM014 lists the owner's target with server progress", await hasText("Leads won") && (await txt()).includes("0 of 3 (0%)"));

// ---- Seller in the same organisation (404, space S-A, sell only)
await page.evaluate(() => window.__setUser(404)); await page.waitForTimeout(150);
await go("CRM004");
ok("seller sees the leads assigned to the seller (Ravi Stores) and not an unassigned lead of the owner (Meena Cloth)", await hasText("Ravi Stores") && (await txt()).includes("Meena Cloth") === false);
const hidden = await raw("GET", `/api/v8/org/crm/lead?number=${meena}`, "S-A", null);
ok("seller cannot read an unassigned lead by number (404, same as missing)", hidden.status === 404 && hidden.body.code === "NOT_FOUND", `status ${hidden.status}`);
const denied = await raw("POST", "/api/v8/org/crm/leads/assign", "S-A", { number: "L2", handle: "owner_a" });
ok("seller cannot assign a lead (server 403 NOT_ALLOWED)", denied.status === 403 && denied.body.code === "NOT_ALLOWED");
await go("CRM016");
ok("seller sees the report refused in words, not data", (await txt()).includes("doesn't include the sales report"));
await go("CRM006");
ok("seller sees customers refused in words", (await txt()).includes("doesn't include customers"));

// ---- Other organisation (202, space S-B): isolation during the account switch and at the transport
await page.evaluate(() => { window.__leak = []; window.__mo = new MutationObserver(() => window.__leak.push(document.body.innerText)); window.__mo.observe(document.body, { subtree: true, childList: true, characterData: true }); });
await page.locator("#to-202").click(); await page.waitForTimeout(200);
await go("CRM005");
const leak = await page.evaluate(() => { const hit = window.__leak.some((t) => t.includes("Asha Traders") || t.includes("Ravi Stores")); window.__mo.disconnect(); return hit; });
ok("account B never renders organisation A's leads during the switch (every DOM mutation checked)", !leak);
ok("account B sees only its own organisation's lead", (await txt()).includes("Bharat Foods"));
const cross = await raw("GET", "/api/v8/org/crm/leads", "S-A", null);
ok("account B is refused organisation A's data at the transport (403 NOT_A_MEMBER)", cross.status === 403 && cross.body.code === "NOT_A_MEMBER");

// ---- Empty organisation (303, S-C)
await page.locator("#to-303").click(); await page.waitForTimeout(200);
await go("CRM005"); await page.waitForTimeout(800); if (process.env.BIZ_DEBUG) console.log("DEBUG303", JSON.stringify((await txt()).slice(0, 300)), JSON.stringify(await page.evaluate(() => window.__calls.slice(-3))));
ok("empty organisation shows 'No leads yet.'", await hasText("No leads yet."));
await go("CRM006"); ok("empty organisation shows 'No customers yet.'", await hasText("No customers yet."));

const crossOrg = await page.evaluate(() => { const member = { 101: ["S-A"], 404: ["S-A"], 202: ["S-B"], 303: ["S-C"] }; return window.__calls.filter((c) => !c.test && c.space && member[c.user] && !member[c.user].includes(c.space)).map((c) => `${c.user}->${c.space} ${c.method} ${c.path}`); });
ok("no UI request carries an organisation code that belongs to another account (test-issued refusals excluded)", crossOrg.length === 0, crossOrg.slice(0, 3).join(" | "));

// ---- Owner A again: loading, failed read with retry
await page.locator("#to-101").click(); await page.waitForTimeout(200);
await page.evaluate(() => { window.__delayMs = 900; window.__go("CRM005", {}); });
await page.waitForTimeout(250);
ok("loading shows placeholders and does not show the empty message", (await page.locator('[aria-hidden="true"]').count()) >= 1 && !(await txt()).includes("No leads yet."));
await page.waitForTimeout(1000); await page.evaluate(() => { window.__delayMs = 0; });
await page.evaluate(() => { window.__failNext = { match: "crm/leads", status: 500 }; window.__go("CRM005", {}); });
await page.getByText("The pipeline didn't load.").waitFor({ timeout: 5000 });
ok("a failed read shows the plain message with retry", (await page.getByRole("button", { name: "Try again" }).count()) === 1);
await page.getByRole("button", { name: "Try again" }).click(); await page.getByText("Asha Traders").waitFor({ timeout: 5000 });
ok("retry recovers the list from the server", (await txt()).includes("Asha Traders"));

// ---- Offline: refused before sending, and said so; online again, same save succeeds
await go("CRM002");
await page.getByLabel("Name").fill("Offline Lead");
await ctx.setOffline(true);
const before = await page.evaluate(() => window.__calls.length);
await page.getByRole("button", { name: "Save" }).click();
await page.getByText(/Offline/).first().waitFor({ timeout: 5000 });
ok("offline save sends nothing and tells the user", (await page.evaluate(() => window.__calls.length)) === before);
await ctx.setOffline(false);
await page.getByRole("button", { name: "Save" }).click(); await page.getByText("Lead saved.").waitFor({ timeout: 5000 });
ok("back online, the same save succeeds", (await page.getByText("Lead saved.").count()) === 1);

// ---- Call log: only documented CRM routes
const paths = await page.evaluate(() => [...new Set(window.__calls.filter((c) => !c.test).map((c) => c.method + " " + c.path))]);
const allowed = /^(GET \/api\/v8\/org\/spaces|(GET|POST) \/api\/v8\/org\/crm\/(report|leads|lead|leads\/(import|assign|stage|activity|convert)|followups|followups\/close|customers|quotes|quote|quotes\/status|orders|orders\/cancel)|GET \/api\/v8\/org\/crm2\/(territories|territory-report|targets|report))$/; // org-crm.cjs and org-crm2.cjs GET/POST maps
ok("every request these screens made is a documented CRM contract route", paths.every((p) => allowed.test(p)), paths.filter((p) => !allowed.test(p)).join(","));

// ---- Responsive: no horizontal scroll on each screen
for (const width of [390, 768, 1280, 1440]) {
  await page.setViewportSize({ width, height: 900 });
  const bad = [];
  for (const id of CRM) { await go(id); const o = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); if (o > 0) bad.push(`${id}:${o}`); }
  ok(`no horizontal scroll on ${CRM.length} CRM screens at ${width}px`, bad.length === 0, bad.join(" "));
}
ok("no page errors", errs.length === 0, errs.join(" | ").slice(0, 300));
console.log(results.join("\n"));
await browser.close(); srv.close(); fs.rmSync(out, { recursive: true, force: true });
const pass = results.filter((r) => r.startsWith("PASS")).length;
console.log(`RESULT: ${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
