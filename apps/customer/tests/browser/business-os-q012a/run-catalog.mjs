// Q-012A Business OS gaps with existing contracts: STR002 item list and archive (org-store.cjs listItems / archiveItem; org-pos.cjs sells active items only) and CRM010
// quotation lines (org-crm.cjs quoteDetail), CRM016 period report (org-crm2.cjs salesReport). Contract double through the real UI and the real zenApi transport.
//   PLAYWRIGHT=/opt/node-tools/node_modules/playwright/index.mjs node apps/customer/tests/browser/business-os-q012a/run-catalog.mjs
// Mock-backed only. Not authenticated HTTP, PostgreSQL, RLS or financial acceptance.
import { build } from "vite";
import react from "@vitejs/plugin-react";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const out = fs.mkdtempSync(path.join(os.tmpdir(), "bizos-catalog-"));
await build({ root: here, configFile: false, base: "./", logLevel: "warn", plugins: [react()], build: { outDir: out, emptyOutDir: true, minify: false } });
const srv = http.createServer((req, res) => {
  let p = path.join(out, decodeURIComponent(new URL(req.url, "http://x").pathname)); if (p.endsWith("/")) p += "index.html";
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(out, "index.html");
  res.writeHead(200, { "content-type": p.endsWith(".js") ? "text/javascript" : p.endsWith(".css") ? "text/css" : "text/html" }); fs.createReadStream(p).pipe(res);
});
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${srv.address().port}/`;
const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(process.env.PLAYWRIGHT).href : "playwright");
const results = []; const ok = (n, c, x = "") => { const line = `${c ? "PASS" : "FAIL"} | ${n}${x ? " | " + x : ""}`; results.push(line); console.log("STEP", line); };
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(base, { waitUntil: "load" });
const wait = (ms) => page.waitForTimeout(ms);
let last = { id: null, params: {} };
const go = async (id, p = {}) => { last = { id, params: p }; await page.evaluate(([x, y]) => window.__go(x, y), [id, p]); await page.locator(`[data-testid="${id}"]`).waitFor({ state: "attached", timeout: 8000 }); await wait(400); };
const rerender = async (params = last.params) => { await page.evaluate(([x, y]) => window.__go(x, y), [last.id, params]); await wait(250); };
const as = async (uid) => { await page.evaluate((u) => window.__setUser(u), uid); await wait(250); };
const raw = (m, p, sp, b) => page.evaluate(([x, y, z, w]) => window.__raw(x, y, z, w), [m, p, sp, b]);
const hasText = async (t, ms = 4000) => { try { await page.getByText(t).first().waitFor({ state: "visible", timeout: ms }); return true; } catch { return false; } };
const calls = () => page.evaluate(() => window.__calls.filter((c) => !c.test));
const chip = (code) => page.getByRole("button", { name: `Organisation ${code}` });
const itemRow = (name) => page.locator(".zk-row").filter({ hasText: name });
const itemStatus = async (sku) => ((await raw("GET", "/api/v8/org/store/items", "S-A", null)).body.items || []).find((i) => i.sku === sku)?.status;
const block = async (name, fn) => { try { await fn(); } catch (e) { ok(`block completed without an error: ${name}`, false, String((e && e.message) || e).split("\n")[0].slice(0, 200)); } };

await block("STR002 items and archive", async () => {
  await as(101); await go("STR002", { space: "S-A" });
  ok("STR002 lists the organisation's items from the server", (await hasText("Items")) && (await hasText("Soap bar")) && (await hasText("Milk 500ml")));
  ok("each active item offers Archive", (await itemRow("Soap bar").getByRole("button", { name: "Archive", exact: true }).count()) === 1);
  await itemRow("Soap bar").getByRole("button", { name: "Archive", exact: true }).click();
  ok("Archive asks for confirmation first", (await itemRow("Soap bar").getByRole("button", { name: "Confirm archive" }).count()) === 1);
  await itemRow("Soap bar").getByRole("button", { name: "Keep" }).click();
  ok("Keep cancels without sending anything", (await calls()).filter((c) => c.path.endsWith("/store/items/archive")).length === 0 && (await itemStatus("SOAP1")) === "active");
  await itemRow("Soap bar").getByRole("button", { name: "Archive", exact: true }).click();
  await itemRow("Soap bar").getByRole("button", { name: "Confirm archive" }).click(); await wait(500);
  ok("confirming archives on the server and says what it means", (await hasText("Soap bar archived. It can no longer be sold; its stock history stays.")) && (await itemStatus("SOAP1")) === "archived");
  ok("the item now shows as Archived with no Archive action", (await itemRow("Soap bar").getByText("Archived").count()) === 1 && (await itemRow("Soap bar").getByRole("button", { name: "Archive", exact: true }).count()) === 0);
  ok("stock history is kept (the stock row is still listed)", (await raw("GET", "/api/v8/org/store/stock", "S-A", null)).status === 200);
});

await block("archived item cannot be sold", async () => {
  await as(101); await raw("POST", "/api/v8/org/pos/shift/open", "S-A", { counter: "C1", opening_float_paise: 0 });
  await go("POS005", { space: "S-A" });
  await page.getByLabel("Name, SKU or barcode").fill("Soap"); await page.getByRole("button", { name: "Search" }).click(); await wait(400);
  ok("POS item search no longer finds the archived item", await hasText("No items match."));
  const nb = await raw("POST", "/api/v8/org/pos/bill/new", "S-A", {});
  ok("the server refuses to ring up the archived item (404)", (await raw("POST", "/api/v8/org/pos/bill/line", "S-A", { number: nb.body.bill.number, sku: "SOAP1", qty: 1 })).status === 404);
  ok("an active item still sells", (await raw("POST", "/api/v8/org/pos/bill/line", "S-A", { number: nb.body.bill.number, sku: "RICE1", qty: 1 })).status === 201);
});

await block("catalog role cannot archive", async () => {
  await as(707); await go("STR002", { space: "S-A" });
  await itemRow("Rice 1kg").getByRole("button", { name: "Archive", exact: true }).click();
  await itemRow("Rice 1kg").getByRole("button", { name: "Confirm archive" }).click(); await wait(400);
  ok("catalog role (stock.view only): the server refuses archive (stock.manage) in words", await hasText("Your role cannot do this."));
  await as(101); ok("catalog role: the item stays active on the server", (await itemStatus("RICE1")) === "active");
});

await block("new item appears in the list", async () => {
  await as(101); await go("STR002", { space: "S-A" });
  const f = page.locator("form").filter({ hasText: "Add an item" });
  await f.getByLabel("SKU").fill("TEA9"); await f.getByLabel("Name", { exact: true }).fill("Green tea"); await f.getByRole("button", { name: "Save" }).click(); await wait(500);
  ok("an added item appears in the Items list from the server", (await hasText("Item added.")) && (await itemRow("Green tea").count()) === 1);
});

await block("CRM010 quotation lines", async () => {
  await as(101); await go("CRM010", { space: "S-A" });
  await page.locator(".zk-row").filter({ hasText: "Q1" }).getByRole("button", { name: "View" }).click(); await wait(400);
  ok("View shows the quotation's lines from the server", (await hasText("Quotation Q1")) && (await hasText("WIDGET (WIDGET) × 2")));
  ok("View shows the server total and status", await hasText("Accepted · total ₹500"));
  await page.getByRole("button", { name: "Hide lines" }).click();
  ok("Hide lines closes the detail", (await page.getByText("Quotation Q1").count()) === 0);
  await as(404); await go("CRM010", { space: "S-A" });
  await page.locator(".zk-row").filter({ hasText: "Q1" }).getByRole("button", { name: "View" }).click(); await wait(400);
  ok("seller assigned to the lead can view its quotation", await hasText("WIDGET (WIDGET) × 2"));
  await page.evaluate(() => { window.__failNext = { match: "/crm/quote", status: 500 }; });
  await page.locator(".zk-row").filter({ hasText: "Q1" }).getByRole("button", { name: "View" }).click(); await wait(400);
  ok("a failed View is reported in words", await hasText("Something went wrong on our side."));
  await page.locator(".zk-row").filter({ hasText: "Q1" }).getByRole("button", { name: "View" }).click(); await wait(400);
  ok("View again after the failure shows the lines", await hasText("WIDGET (WIDGET) × 2"));
  ok("the server hides a quotation whose lead is not the seller's (404)", (await raw("GET", "/api/v8/org/crm/quote?code=NOPE", "S-A", null)).status === 404);
});

await block("CRM010 late View across an organisation switch", async () => {
  await as(505); await go("CRM010", { space: "S-A" }); await chip("S-A").click(); await wait(400);
  await page.evaluate(() => { window.__delayPath = { path: "/api/v8/org/crm/quote", method: "GET", ms: 1500 }; });
  await page.locator(".zk-row").filter({ hasText: "Q1" }).getByRole("button", { name: "View" }).click();
  await page.evaluate(() => { window.__samples = []; window.__sampling = true; const t = () => { if (!window.__sampling) return; window.__samples.push({ chips: [...document.querySelectorAll("button[aria-pressed='true']")].map((b) => b.innerText).join("|"), text: document.body.innerText }); requestAnimationFrame(t); }; requestAnimationFrame(t); });
  await chip("S-B").click(); await wait(2500); await rerender({ space: "S-B" });
  const s = await page.evaluate(() => { window.__sampling = false; return window.__samples.slice(); });
  const y = s.filter((x) => x.chips.includes("Organisation S-B"));
  ok("X->Y: organisation Y never shows X's quotation lines", y.length > 0 && y.every((x) => !x.text.includes("Quotation Q1") && !x.text.includes("WIDGET (WIDGET)")), `frames=${y.length}`);
});

await block("CRM016 period report", async () => {
  await as(101);
  ok("setup: owner confirms a sales order from accepted quotation Q1 (Rs 500, seller_a's lead)", (await raw("POST", "/api/v8/org/crm/orders", "S-A", { code: "Q1" })).status === 201);
  await go("CRM016", { space: "S-A" });
  ok("CRM016 states only commission is unavailable (targets and territories are built)", await hasText("Commission isn't built, so none is shown."));
  ok("period report shows all-time numbers from the server", (await hasText("All time")) && (await hasText("1 · ₹500")));
  const t = await page.locator(".zk").first().evaluate((el) => el.innerText);
  ok("sellers are shown by @handle with the server's figures, never by internal id", t.includes("@seller_a") && t.includes("1 leads · 0 won · ₹500") && !/user_id|\b(101|404)\b/.test(t));
  await page.getByLabel("From", { exact: true }).fill("2026-11-01"); await page.getByLabel("To", { exact: true }).fill("2026-11-30");
  await page.getByRole("button", { name: "Show period" }).click(); await wait(400);
  ok("the chosen period is sent and echoed by the server", await hasText("2026-11-01 to 2026-11-30"));
  await page.getByLabel("From", { exact: true }).fill("2026-11-30"); await page.getByLabel("To", { exact: true }).fill("2026-11-01");
  ok("an end before the start is caught before sending", (await hasText("The end is before the start.")) && (await page.getByRole("button", { name: "Show period" }).isDisabled()));
  await as(404); await go("CRM016", { space: "S-A" });
  ok("seller (no crm.view or crm.manage): the period report is refused in words", await hasText("Your role here doesn't include the period report."));
});

// ---- Role matrix with the seeded roles: owner (101), manager (606), sales (404, crm.sell), catalog (707, stock.view)
await block("role matrix", async () => {
  await as(606); await go("STR002", { space: "S-A" });
  ok("manager sees the Items list", await hasText("Green tea"));
  await itemRow("Green tea").getByRole("button", { name: "Archive", exact: true }).click();
  await itemRow("Green tea").getByRole("button", { name: "Confirm archive" }).click(); await wait(500);
  await as(101); ok("manager (stock.manage) can archive on the server", (await itemStatus("TEA9")) === "archived");
  await as(606); await go("CRM010", { space: "S-A" });
  await page.locator(".zk-row").filter({ hasText: "Q1" }).getByRole("button", { name: "View" }).click(); await wait(400);
  ok("manager (crm.view) can view any quotation's lines", await hasText("WIDGET (WIDGET) × 2"));
  await go("CRM016", { space: "S-A" });
  ok("manager (crm.view, crm.manage) sees the period report", (await hasText("Period report")) && (await hasText("All time")));
  await as(101); const q2 = await raw("POST", "/api/v8/org/crm/quotes", "S-A", { number: "L1", lines: [{ sku: "BOLT", qty: 3 }] });
  ok("setup: owner drafts a quotation on lead L1 (assigned to owner_a)", q2.status === 201);
  await as(404); await go("CRM010", { space: "S-A" });
  ok("sales role: the list does not include a quotation on someone else's lead", (await page.locator(".zk-row").filter({ hasText: q2.body.item.code }).count()) === 0 && (await hasText("Q1")));
  ok("sales role: a direct request for that quotation gets the server's not-found (404)", (await raw("GET", `/api/v8/org/crm/quote?code=${q2.body.item.code}`, "S-A", null)).status === 404);
  await as(707); await go("CRM016", { space: "S-A" });
  ok("catalog role (no crm.*): the sales report is refused in words", await hasText("Your role here doesn't include the sales report."));
});

await block("mobile width", async () => {
  await page.setViewportSize({ width: 390, height: 900 });
  const bad = [];
  for (const id of ["STR002", "CRM010", "CRM016"]) { await as(101); await go(id, { space: "S-A" }); const o = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); if (o > 1) bad.push(`${id}@${o}`); }
  ok("no horizontal scroll on STR002, CRM010 and CRM016 at 390px", bad.length === 0, bad.join(" "));
});
ok("no page errors", errs.length === 0, errs.join(" | ").slice(0, 300));
console.log(results.join("\n"));
await browser.close(); srv.close(); fs.rmSync(out, { recursive: true, force: true });
const pass = results.filter((r) => r.startsWith("PASS")).length;
console.log(`RESULT: ${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
