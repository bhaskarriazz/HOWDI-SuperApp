// Q-012A Grocery GRO002-GRO010 against org-grocery.cjs (contract double through the real UI and the real zenApi transport).
// Roles as the migrations seed them: owner 101, manager 606, catalog 707 (gro.view, gro.manage), packing 808 (gro.view, gro.pick), sales 404.
//   PLAYWRIGHT=/opt/node-tools/node_modules/playwright/index.mjs node apps/customer/tests/browser/business-os-q012a/run-grocery.mjs
// Mock-backed only. Not authenticated HTTP, PostgreSQL, RLS or financial acceptance. No payment is collected; no courier is booked.
import { build } from "vite";
import react from "@vitejs/plugin-react";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const out = fs.mkdtempSync(path.join(os.tmpdir(), "bizos-grocery-"));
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
let promptAnswer = null; page.on("dialog", (d) => (d.type() === "prompt" ? d.accept(promptAnswer || "") : d.accept()));
await page.goto(base, { waitUntil: "load" });
const wait = (ms) => page.waitForTimeout(ms);
const go = async (id, p = { space: "S-A" }) => { await page.evaluate(([x, y]) => window.__go(x, y), [id, p]); await page.locator(`[data-testid="${id}"]`).waitFor({ state: "attached", timeout: 8000 }); await wait(400); };
const as = async (uid) => { await page.evaluate((u) => window.__setUser(u), uid); await wait(250); };
const raw = (m, p, b) => page.evaluate(([x, y, w]) => window.__raw(x, y, "S-A", w), [m, p, b]);
const hasText = async (t, ms = 4000) => { try { await page.getByText(t).first().waitFor({ state: "visible", timeout: ms }); return true; } catch { return false; } };
const screen = () => page.locator(".zk").first().evaluate((el) => el.innerText);
const form = (title) => page.locator("form").filter({ hasText: title });
const row = (t) => page.locator(".zk-row").filter({ hasText: t });
const card = (code) => page.locator(".zk-card").filter({ hasText: new RegExp(`^${code} · `) });
const order = async (code) => (await raw("GET", `/api/v8/org/grocery/order?number=${code}`, null)).body.item;
const stock = async (sku) => ((await raw("GET", "/api/v8/org/store/stock", null)).body.stock || []).find((x) => x.sku === sku && x.branch === "MAIN")?.on_hand;
const block = async (name, fn) => { try { await fn(); } catch (e) { ok(`block completed without an error: ${name}`, false, String((e && e.message) || e).split("\n")[0].slice(0, 200)); } };
const place = async (f) => { await go("GRO008"); for (const [label, v] of Object.entries(f)) { if (label === "sub") await page.getByLabel("If something is out of stock").selectOption(v); else if (label === "Items") await page.getByLabel(/^Items, one per line/).fill(v); else await page.getByLabel(label, { exact: true }).fill(v); } await page.getByRole("button", { name: "Place order" }).click(); await wait(400); };

await as(101);
await block("GRO002 branch switches", async () => {
  await go("GRO002");
  ok("GRO002 lists branches with ordering off by default", (await hasText("Main shop (MAIN)")) && (await row("Main shop (MAIN)").innerText()).includes("Orders off · delivery off · pickup off"));
  await row("Main shop (MAIN)").getByRole("button", { name: "Take orders" }).click(); await wait(300);
  await row("Main shop (MAIN)").getByRole("button", { name: "Delivery" }).click(); await wait(300);
  await row("Main shop (MAIN)").getByRole("button", { name: "Pickup" }).click(); await wait(300);
  const cfg = (await raw("GET", "/api/v8/org/grocery/config", null)).body.rows.find((r) => r.branch === "MAIN");
  ok("GRO002 switches orders, delivery and pickup on, on the server", cfg.accepts_orders && cfg.delivery && cfg.pickup);
  ok("GRO002 shows the saved state", (await row("Main shop (MAIN)").innerText()).includes("Orders on · delivery on · pickup on"));
});
await block("GRO003 categories", async () => {
  await go("GRO003");
  ok("GRO003 empty state", await hasText("No categories yet."));
  await form("Add a category").getByLabel("Short code").fill("VEG"); await form("Add a category").getByLabel("Name").fill("Vegetables"); await form("Add a category").getByRole("button", { name: "Save" }).click(); await wait(300);
  ok("GRO003 adds a category on the server and lists it", (await hasText("Category added.")) && (await hasText("VEG · 0 items")));
  await form("Add a category").getByLabel("Short code").fill("VEG"); await form("Add a category").getByLabel("Name").fill("Again"); await form("Add a category").getByRole("button", { name: "Save" }).click(); await wait(300);
  ok("GRO003 refuses a duplicate code in words (409)", await hasText("A category with code VEG already exists."));
});
await block("GRO004 details", async () => {
  await go("GRO004"); const f = form("Set weight, unit and produce details");
  await f.getByLabel("Item SKU").fill("RICE1"); await f.getByLabel("Category code (optional)").fill("VEG"); await f.getByLabel("Sold by").selectOption("weight"); await f.getByLabel("Weight step in grams (optional)").fill("250");
  await f.getByLabel("Origin (optional)").fill("Nashik"); await f.getByLabel("Shelf life in days (optional)").fill("7"); await f.getByLabel("Organic?").selectOption("yes"); await f.getByRole("button", { name: "Save" }).click(); await wait(300);
  ok("GRO004 saves weight selling and produce details", await hasText("Saved."));
  await f.getByLabel("Item SKU").fill("MILK1"); await f.getByLabel("Sold by").selectOption("weight"); await f.getByRole("button", { name: "Save" }).click(); await wait(300);
  ok("GRO004 refuses weight selling for a batch-tracked item (409)", await hasText("Batch-tracked items cannot be sold by weight yet."));
  await f.getByLabel("Item SKU").fill("SOAP1"); await f.getByLabel("Category code (optional)").fill("NOPE"); await f.getByRole("button", { name: "Save" }).click(); await wait(300);
  ok("GRO004 refuses an unknown category (404)", await hasText("There is no category with that code."));
});
await block("GRO005 produce catalogue", async () => {
  await go("GRO005"); const r = await row("Rice 1kg").innerText();
  ok("GRO005 shows the server's produce details and per-kg price", r.includes("Nashik") && r.includes("7 days shelf life") && r.includes("Organic") && r.includes("/kg"), r.replace(/\n/g, " "));
  await go("GRO003"); ok("GRO003 counts the item in its category", await hasText("VEG · 1 item"));
});
await block("GRO007 slots", async () => {
  await go("GRO007"); const f = form("Add a slot");
  ok("GRO007 empty state", await hasText("No upcoming slots."));
  const add = async (day, a, z, mode, cap) => { await f.getByLabel("Branch code").fill("MAIN"); await f.getByLabel("Day").fill(day); await f.getByLabel("From (HH:MM)").fill(a); await f.getByLabel("To (HH:MM)").fill(z); await f.getByLabel("Type").selectOption(mode); await f.getByLabel("Orders it can take").fill(String(cap)); await f.getByRole("button", { name: "Save" }).click(); await wait(300); };
  await add("2026-11-04", "10:00", "12:00", "delivery", 2);
  ok("GRO007 adds a delivery slot on the server", (await hasText("Slot added.")) && (await hasText("0/2 booked · slot 1")));
  await add("2026-11-04", "14:00", "15:00", "pickup", 1);
  ok("GRO007 adds a pickup slot", await hasText("0/1 booked · slot 2"));
  await add("2026-11-01", "10:00", "11:00", "delivery", 1);
  ok("GRO007 refuses a day in the past (400)", await hasText("The day cannot be in the past."));
  await add("2026-11-05", "12:00", "11:00", "delivery", 1);
  ok("GRO007 refuses a slot that ends before it starts (400)", await hasText("The slot must end after it starts."));
});
await block("GRO006 baskets", async () => {
  await go("GRO006");
  await page.getByLabel("Customer code").fill("ZZ"); await page.getByRole("button", { name: "Show baskets" }).click(); await wait(300);
  ok("GRO006 unknown customer is refused in words", await hasText("There is no customer with that code. Add them in Sales first."));
  await page.getByLabel("Customer code").fill("C1"); await page.getByRole("button", { name: "Show baskets" }).click(); await wait(300);
  ok("GRO006 empty state for a customer without baskets", await hasText("This customer has no saved baskets."));
  const f = form("Add to a basket"); await f.getByLabel("Basket name").fill("Weekly"); await f.getByLabel("Item SKU").fill("SOAP1"); await f.getByLabel(/^Quantity/).fill("2"); await f.getByRole("button", { name: "Save" }).click(); await wait(300);
  ok("GRO006 saves a basket line on the server and shows it", (await hasText("Basket saved.")) && (await screen()).includes("Weekly") && (await screen()).includes("Soap bar"));
});
await block("GRO008 place orders", async () => {
  await place({ "Customer code": "C1", "Branch code": "MAIN", "Slot number (from Delivery slots)": "1", sub: "allow", Items: "SOAP1 3" });
  ok("GRO008 places a delivery order at the server price, and says nothing was paid", await hasText("Order G1 placed, ₹75. Nothing has been paid."));
  await place({ "Customer code": "C1", "Branch code": "MAIN", "Slot number (from Delivery slots)": "1", Items: "RICE1 100" });
  ok("GRO008 refuses a weight quantity off the 250 g step", await hasText("RICE1 is sold in steps of 250 g."));
  await place({ "Customer code": "C1", "Branch code": "MAIN", "Slot number (from Delivery slots)": "1", Items: "MILK1 1" });
  ok("GRO008 refuses a batch-tracked item", await hasText("MILK1 is batch-tracked and cannot be ordered yet."));
  await place({ "Customer code": "C1", "Branch code": "MAIN", "Slot number (from Delivery slots)": "2", "Repeat basket name (optional, replaces the items below)": "Weekly" });
  ok("GRO008 places a pickup order from the repeat basket", await hasText("Order G2 placed, ₹50. Nothing has been paid."));
  await place({ "Customer code": "C1", "Branch code": "MAIN", "Slot number (from Delivery slots)": "2", Items: "SOAP1 1" });
  ok("GRO008 refuses a full slot (409)", await hasText("That slot is full."));
  await raw("POST", "/api/v8/org/grocery/config", { branch: "MAIN", accepts_orders: false, delivery: true, pickup: true });
  await place({ "Customer code": "C1", "Branch code": "MAIN", "Slot number (from Delivery slots)": "1", Items: "SOAP1 1" });
  ok("GRO008 refuses when the branch is not taking orders (409)", await hasText("This branch is not taking grocery orders."));
  await raw("POST", "/api/v8/org/grocery/config", { branch: "MAIN", accepts_orders: true, delivery: true, pickup: true });
});
await block("GRO009 picking and packing", async () => {
  const before = await stock("SOAP1");
  await go("GRO009");
  ok("GRO009 lists the placed orders", (await card("G1").count()) === 1 && (await card("G2").count()) === 1);
  await card("G1").getByRole("button", { name: "Start picking" }).click(); await wait(400);
  ok("GRO009 starts picking on the server with this account as picker", (await order("G1")).status === "picking" && (await order("G1")).picker_handle === "owner_a");
  await card("G1").getByRole("button", { name: "Show lines" }).click(); await wait(300);
  await card("G1").locator("input[placeholder='qty']").first().fill("2"); await card("G1").getByRole("button", { name: "Picked" }).click(); await wait(400);
  const l1 = (await order("G1")).lines[0];
  ok("GRO009 records a short pick (2 of 3)", l1.picked_qty === 2 && l1.line_status === "short", JSON.stringify(l1));
  await card("G2").getByRole("button", { name: "Start picking" }).click(); await wait(300);
  await as(808);
  ok("packing role: another picker's order is refused (403)", (await raw("POST", "/api/v8/org/grocery/orders/pick", { number: "G2", position: 1, picked_qty: 2 })).body.code === "NOT_YOUR_ORDER");
  await as(101); await go("GRO009");
  await card("G1").getByRole("button", { name: "Pack" }).click(); await wait(400);
  ok("GRO009 packs: status packed and only the picked quantity leaves stock (SOAP1 -2)", (await order("G1")).status === "packed" && (await stock("SOAP1")) === before - 2, `${before} -> ${await stock("SOAP1")}`);
  const led = (await raw("GET", "/api/v8/org/store/ledger", null)).body.ledger || [];
  ok("GRO009 packing is recorded in the stock ledger with the order number", led.some((m) => m.ref === "G1" && m.kind === "sale"));
  ok("GRO009 no longer lists the packed order", (await card("G1").count()) === 0);
  await raw("POST", "/api/v8/org/grocery/orders/pick", { number: "G2", position: 1, picked_qty: 2 }); await raw("POST", "/api/v8/org/grocery/orders/pack", { number: "G2" });
});
await block("GRO010 handover", async () => {
  await go("GRO010");
  await card("G1").getByRole("button", { name: "Out for delivery" }).click(); await wait(300);
  await card("G1").getByRole("button", { name: "Delivered" }).click(); await wait(300);
  ok("GRO010 delivery: out for delivery then delivered, on the server", (await order("G1")).status === "delivered");
  await card("G2").getByRole("button", { name: "Ready for pickup" }).click(); await wait(300);
  await card("G2").getByRole("button", { name: "Collected" }).click(); await wait(300);
  ok("GRO010 pickup: ready then collected, on the server", (await order("G2")).status === "collected");
  ok("GRO010 the server refuses a delivery step on a pickup order", (await raw("POST", "/api/v8/org/grocery/orders/dispatch", { number: "G2" })).status === 409);
});
await block("cancel and substitution rules", async () => {
  await place({ "Customer code": "C1", "Branch code": "MAIN", "Slot number (from Delivery slots)": "1", sub: "none", Items: "SOAP1 1" });
  ok("setup: order G3 placed with no substitutions", await hasText("Order G3 placed"));
  await raw("POST", "/api/v8/org/grocery/orders/pick-start", { number: "G3" });
  ok("the server refuses a substitute when the customer asked for none", (await raw("POST", "/api/v8/org/grocery/orders/substitute", { number: "G3", position: 1, substitute_sku: "RICE1", picked_qty: 1 })).body.code === "SUBSTITUTION_REFUSED");
  await go("GRO009"); promptAnswer = "Customer changed mind";
  await card("G3").getByRole("button", { name: "Cancel" }).click(); await wait(500);
  ok("GRO009 cancels an order with a reason (server status cancelled)", (await order("G3")).status === "cancelled");
  ok("after packing, cancelling is refused by the server (409)", (await raw("POST", "/api/v8/org/grocery/orders/cancel", { number: "G1", reason: "Too late" })).status === 409);
});
await block("order lines error state", async () => {
  await place({ "Customer code": "C1", "Branch code": "MAIN", "Slot number (from Delivery slots)": "1", Items: "SOAP1 1" });
  await go("GRO009"); await page.evaluate(() => { window.__failNext = { match: "/grocery/order", status: 500 }; });
  await card("G4").getByRole("button", { name: "Show lines" }).click(); await wait(400);
  ok("a failed Show lines is reported in words (was silent)", await hasText("The order lines didn't load"));
  await card("G4").getByRole("button", { name: "Show lines" }).click(); await wait(400);
  ok("Show lines again after the failure shows the lines", (await card("G4").innerText()).includes("Soap bar × 1"));
});
await block("roles", async () => {
  await as(707); await go("GRO002");
  ok("catalog role (gro.view, gro.manage) sees branch switches", await hasText("Main shop (MAIN)"));
  await place({ "Customer code": "C1", "Branch code": "MAIN", "Slot number (from Delivery slots)": "1", Items: "SOAP1 1" });
  ok("catalog role cannot place an order (no gro.order), refused in words", await hasText("Your role cannot do this."));
  await as(404); await go("GRO002");
  ok("sales role (no gro.*) is refused grocery reads in words", await hasText("Your role here doesn't include branches."));
});
await block("mobile width", async () => {
  await page.setViewportSize({ width: 390, height: 900 }); await as(101); const bad = [];
  for (const id of ["GRO002", "GRO003", "GRO004", "GRO005", "GRO006", "GRO007", "GRO008", "GRO009", "GRO010"]) { await go(id); const o = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); if (o > 1) bad.push(`${id}@${o}`); }
  ok("no horizontal scroll on GRO002-GRO010 at 390px", bad.length === 0, bad.join(" "));
});
ok("no page errors", errs.length === 0, errs.join(" | ").slice(0, 300));
console.log(results.join("\n"));
await browser.close(); srv.close(); fs.rmSync(out, { recursive: true, force: true });
const pass = results.filter((r) => r.startsWith("PASS")).length;
console.log(`RESULT: ${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
