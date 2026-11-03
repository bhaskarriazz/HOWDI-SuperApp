// Q-012A Business OS verification, Store (STR) and POS foundation. Contract double (main.jsx) behind the real zenApi transport.
// Verifies STR002–STR008, STR010, POS001, POS003, POS013, POS014 behaviour; POS004–POS011 (bill flows) are mounted and classified only,
// because the bill state machine is not in this double. Test-only; no backend, no storage writes.
//   PLAYWRIGHT=/opt/node-tools/node_modules/playwright/index.mjs node apps/customer/tests/browser/business-os-q012a/run-store-pos.mjs
import { build } from "vite";
import react from "@vitejs/plugin-react";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const out = fs.mkdtempSync(path.join(os.tmpdir(), "bizos-store-"));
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
const hasText = async (t, ms = 4000) => { try { await page.getByText(t).first().waitFor({ state: "visible", timeout: ms }); return true; } catch { return false; } };
const posts = (suffix) => page.evaluate((x) => window.__calls.filter((c) => !c.test && c.method === "POST" && c.path.endsWith(x)).length, suffix);

const STORE = ["STR002", "STR003", "STR004", "STR005", "STR006", "STR007", "STR008", "STR010"];
const POS_FOUND = ["POS001", "POS003", "POS013", "POS014"];
const POS_BILL = ["POS004", "POS005", "POS006", "POS007", "POS008", "POS009", "POS010", "POS011"];
const ALL = [...STORE, ...POS_FOUND, ...POS_BILL];

// ---- route registration (every screen mounts once)
const mounted = [];
// The harness opens on CRM001, whose own reads may land before the first store screen mounts. The route check below
// starts counting after that first store screen has replaced it.
await go(ALL[0]); const callStart = await page.evaluate(() => window.__calls.length);
for (const id of ALL) { await go(id); mounted.push(await page.locator(`[data-testid="${id}"]`).count()); }
ok("route registration: all 20 store and POS screen IDs mount exactly once", mounted.every((n) => n === 1), mounted.join(","));

// ---- Owner A: stock
await go("STR002");
ok("STR002 lists stock with quantity, unit and the Low flag from the server", await hasText("Rice 1kg") && (await txt()).includes("12 pcs") && (await txt()).includes("Low"));
await go("STR003");
ok("STR003 inward form is shown with its Save action", (await page.getByRole("button", { name: "Save" }).count()) === 1 && (await txt()).includes("Record stock inward"));
await page.getByLabel("Item SKU").fill("RICE1"); await page.getByLabel("Branch code").fill("MAIN"); await page.getByLabel("Quantity").fill("5");
await page.getByLabel("Invoice / reference (optional)").fill("GRN2");
await page.getByRole("button", { name: "Save" }).click();
ok("STR003 shows the server's confirmation 'Stock recorded.'", await hasText("Stock recorded."));
ok("STR003 records an inward receipt on the server (POST store/inward)", (await posts("/store/inward")) === 1);
await go("STR002");
ok("STR003 receipt is reflected in stock: 12 + 5 = 17 pcs", await hasText("17 pcs"));
await go("STR004");
ok("STR004 lists suppliers", await hasText("Agro Supplies"));
await page.getByLabel("Short code").fill("FARM"); await page.getByLabel("Name").fill("Fresh Farm");
await page.getByRole("button", { name: "Save" }).first().click(); await page.getByText("Supplier added.").waitFor({ timeout: 5000 });
ok("STR004 adds a supplier on the server", (await posts("/store/suppliers")) === 1);
await page.getByLabel("Short code").fill("AGRO"); await page.getByLabel("Name").fill("Dup");
await page.getByRole("button", { name: "Save" }).first().click();
ok("STR004 refuses a duplicate supplier code with the server's words (409 ALREADY_EXISTS)", await hasText("A supplier with that code already exists."));
const agro = await page.evaluate(async () => (await window.__raw("GET", "/api/v8/org/store/suppliers", "S-A", null)).body.suppliers.filter((x) => x.code === "AGRO").length);
ok("after the refused duplicate, the server holds exactly one AGRO supplier", agro === 1, `count=${agro}`);
await go("STR005");
ok("STR005 transfer screen mounts with its form (mutation not exercised in this batch)", (await page.getByRole("button", { name: "Save" }).count()) >= 1);
await go("STR006");
ok("STR006 adjustment screen mounts with its form (mutation not exercised in this batch)", (await page.getByRole("button", { name: "Save" }).count()) >= 1);
await go("STR007");
ok("STR007 low stock lists the item below its reorder level", await hasText("reorder at 20"));
await page.getByLabel("Item SKU").fill("RICE1"); await page.getByLabel("Branch code").fill("MAIN"); await page.getByLabel("Reorder at or below").fill("25");
await page.getByRole("button", { name: "Save" }).click(); await page.getByText("Reorder level saved.").waitFor({ timeout: 5000 });
ok("STR007 sets a reorder level on the server and the list shows it", await hasText("reorder at 25"));
await go("STR008");
ok("STR008 shows batch, expiry and the branch", await hasText("B1") && (await txt()).includes("expires 2026-12-01"));
await go("STR010");
ok("STR010 movement ledger shows the inward movement with its reference", await hasText("Inward · Rice 1kg") && (await txt()).includes("GRN1"));

// ---- Owner A: POS foundation
await go("POS001");
ok("POS001 lists counters with branch and cashier count", await hasText("Front counter (C1)") && (await txt()).includes("MAIN · 1 cashier"));
await page.getByLabel("Counter code").first().fill("C2"); await page.getByLabel("Name").fill("Back counter"); await page.getByLabel("Branch code").fill("MAIN");
await page.getByRole("button", { name: "Save" }).first().click(); await page.getByText("Counter added.").waitFor({ timeout: 5000 });
ok("POS001 adds a counter on the server", (await posts("/pos/counters")) === 1);
await page.getByLabel("Counter code").last().fill("C1"); await page.getByLabel("Member's @handle").fill("manager_a");
await page.getByRole("button", { name: "Save" }).last().click(); await page.getByText("Cashier assigned.").waitFor({ timeout: 5000 });
ok("POS001 assigns a cashier to a counter on the server", (await posts("/pos/assignments")) === 1);

await go("POS003");
ok("POS003 shows the open-shift form when no shift is open", await hasText("Open a shift"));
await page.getByLabel("Counter code").fill("C1"); await page.getByLabel("Cash in the drawer, ₹").fill("500");
await page.getByRole("button", { name: "Save" }).click(); await page.getByText("Shift open on C1").waitFor({ timeout: 5000 });
ok("POS003 opens a shift on the server", (await posts("/pos/shift/open")) === 1);
ok("POS003 then shows the open shift with its float and the start-selling action", await hasText("Shift open on C1") && (await txt()).includes("float ₹500") && (await page.getByRole("button", { name: "Start selling" }).count()) === 1);

await go("POS013");
ok("POS013 closes the shift with a counted cash amount", await hasText("Count the drawer and close"));
await page.getByLabel("Cash counted, ₹").fill("450"); await page.getByRole("button", { name: "Save" }).click();
await page.getByText("difference ₹-50").waitFor({ timeout: 5000 });
ok("POS013 close is recorded on the server", (await posts("/pos/shift/close")) === 1);

await go("POS014");
ok("POS014 summary shows zero bills for the day and the closed shift with its variance", await hasText("0 bills · ₹0") && (await txt()).includes("Counted ₹450 vs expected ₹500"));

// ---- POS bill flows: mounted and classified only (no bill state machine in this double)
const billMounts = [];
for (const id of POS_BILL) { await go(id); billMounts.push(await page.locator(`[data-testid="${id}"]`).count()); }
ok("POS004–POS011 bill screens mount (behaviour NOT verified: bill routes not in this double)", billMounts.every((n) => n === 1), billMounts.join(","));

// ---- Catalog role in the same organisation (707, stock.view only): role limits
await page.evaluate(() => window.__setUser(707)); await page.waitForTimeout(150);
await go("STR004");
await page.getByLabel("Short code").fill("NEW1"); await page.getByLabel("Name").fill("Seller Try");
await page.getByRole("button", { name: "Save" }).first().click();
ok("catalog role cannot add a supplier: server 403 NOT_ALLOWED shown in words", await hasText("Your role cannot do this."));
await go("STR002");
ok("catalog role with stock view sees stock", await hasText("Rice 1kg"));
await go("POS001");
ok("catalog role without counter view sees counters refused in words", await hasText("doesn't include counters"));

// ---- Other organisation (202, S-B) and empty organisation (303, S-C)
await page.locator("#to-202").click(); await page.waitForTimeout(200);
await go("STR002");
ok("account B sees only its own organisation's stock (TEA1, seeded for S-B) and never organisation A's item", await hasText("Tea") && !(await txt()).includes("Rice 1kg"));
await page.locator("#to-303").click(); await page.waitForTimeout(200);
await go("POS014");
ok("empty organisation shows a zero summary, not organisation A's shift", await hasText("0 bills · ₹0") && !(await txt()).includes("Counted ₹450"));

// ---- Failed read, retry, offline write
await page.locator("#to-101").click(); await page.waitForTimeout(200);
await page.evaluate(() => { window.__failNext = { match: "store/stock", status: 500 }; window.__go("STR002", {}); });
await page.getByText("Stock didn't load.").waitFor({ timeout: 5000 });
ok("a failed stock read shows the plain message with retry", (await page.getByRole("button", { name: "Try again" }).count()) === 1);
await page.getByRole("button", { name: "Try again" }).click();
ok("retry recovers stock from the server", await hasText("Rice 1kg"));
await go("STR004");
await page.getByLabel("Short code").fill("OFF1"); await page.getByLabel("Name").fill("Offline Co");
await ctx.setOffline(true);
const before = await page.evaluate(() => window.__calls.length);
await page.getByRole("button", { name: "Save" }).first().click();
await page.getByText(/Offline/).first().waitFor({ timeout: 5000 });
ok("offline supplier save sends nothing and tells the user", (await page.evaluate(() => window.__calls.length)) === before);
await ctx.setOffline(false);

// ---- Call log and cross-organisation check
const crossOrg = await page.evaluate(() => { const member = { 101: ["S-A"], 404: ["S-A"], 606: ["S-A"], 707: ["S-A"], 202: ["S-B"], 303: ["S-C"] }; return window.__calls.filter((c) => !c.test && c.space && member[c.user] && !member[c.user].includes(c.space)).map((c) => `${c.user}->${c.space} ${c.path}`); });
ok("no UI request carries an organisation code that belongs to another account", crossOrg.length === 0, crossOrg.slice(0, 3).join(" | "));
const paths = await page.evaluate((from) => [...new Set(window.__calls.slice(from).filter((c) => !c.test).map((c) => c.method + " " + c.path))], callStart);
// Documented contract routes (org-store.cjs / org-pos.cjs). POS bill and discount reads belong to screens that are mounted but not verified here.
const allowed = /^(GET \/api\/v8\/org\/spaces|(GET|POST) \/api\/v8\/org\/(store\/(stock|low|batches|ledger|suppliers|reorder|items|inward)|store\/suppliers|pos\/(counters|my-counters|assignments|shift|shift\/open|shift\/close|shifts|summary|discounts|bills|bill|lookup|batches)|pos\/bill[^ ]*))$/;
ok("every request these screens made is a documented store or POS contract route", paths.every((p) => allowed.test(p)), paths.filter((p) => !allowed.test(p)).join(","));

// ---- Responsive, every screen in this batch
for (const width of [390, 768, 1280, 1440]) {
  await page.setViewportSize({ width, height: 900 });
  const bad = [];
  for (const id of ALL) { await go(id); const o = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); if (o > 0) bad.push(`${id}:${o}`); }
  ok(`no horizontal scroll on ${ALL.length} store and POS screens at ${width}px`, bad.length === 0, bad.join(" "));
}
ok("no page errors", errs.length === 0, errs.join(" | ").slice(0, 300));
console.log(results.join("\n"));
await browser.close(); srv.close(); fs.rmSync(out, { recursive: true, force: true });
const pass = results.filter((r) => r.startsWith("PASS")).length;
console.log(`RESULT: ${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
