// Q-012A Store mutations: STR005 stock transfer and STR006 adjustment, contract double (org-store.cjs rules), through the real UI and zenApi.
// Owner (101) records; cashier-role seller (404, stock.view only) is refused. Test-only; no backend, no storage writes.
//   PLAYWRIGHT=/opt/node-tools/node_modules/playwright/index.mjs node apps/customer/tests/browser/business-os-q012a/run-store-mutations.mjs
import { build } from "vite";
import react from "@vitejs/plugin-react";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const out = fs.mkdtempSync(path.join(os.tmpdir(), "bizos-strmut-"));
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
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(base, { waitUntil: "load" });
const go = async (id, p = {}) => { await page.evaluate(([x, y]) => window.__go(x, y), [id, p]); await page.locator(`[data-testid="${id}"]`).waitFor({ state: "attached", timeout: 8000 }); await page.waitForTimeout(250); };
const txt = () => page.locator(".zk").first().evaluate((el) => el.innerText);
const hasText = async (t, ms = 4000) => { try { await page.getByText(t).first().waitFor({ state: "visible", timeout: ms }); return true; } catch { return false; } };
const onHand = (branch) => page.evaluate(async (b) => (await window.__raw("GET", "/api/v8/org/store/stock", "S-A", null)).body.stock.find((x) => x.sku === "SOAP1" && x.branch === b)?.on_hand ?? null, branch);
const posts = (suffix) => page.evaluate((x) => window.__calls.filter((c) => !c.test && c.method === "POST" && c.path.endsWith(x)).length, suffix);

// ---- STR005 transfer (owner)
await go("STR005");
await page.getByLabel("Item SKU").fill("SOAP1"); await page.getByLabel("From branch").fill("MAIN"); await page.getByLabel("To branch").fill("MAIN"); await page.getByLabel("Quantity").fill("5");
await page.getByRole("button", { name: "Save" }).click();
ok("STR005 refuses a transfer to the same branch (server 400, shown in words)", await hasText("Choose two different branches."));
ok("the refused transfer changed no stock (MAIN still 20)", (await onHand("MAIN")) === 20);
await page.getByLabel("To branch").fill("BACK");
await page.getByLabel("Quantity").fill("500");
await page.getByRole("button", { name: "Save" }).click();
ok("STR005 refuses more than is available at the source (server 409, shown in words)", await hasText("Only 20 available at MAIN."));
await page.getByLabel("Quantity").fill("5");
await page.getByRole("button", { name: "Save" }).click();
ok("STR005 records a transfer on the server and confirms it", await hasText("Transfer recorded."));
ok("STR005 moves stock: MAIN 20 → 15 and BACK 0 → 5 on the server", (await onHand("MAIN")) === 15 && (await onHand("BACK")) === 5, `MAIN=${await onHand("MAIN")} BACK=${await onHand("BACK")}`);

// ---- STR006 adjustment (owner)
await go("STR006");
await page.getByLabel("Item SKU").fill("SOAP1"); await page.getByLabel("Branch code").fill("MAIN"); await page.getByLabel(/Change \(use/).fill("0"); await page.getByLabel("Reason").fill("Broken packs");
await page.getByRole("button", { name: "Save" }).click();
ok("STR006 refuses a zero change (server 400, shown in words)", await hasText("Check the change."));
await page.getByLabel(/Change \(use/).fill("-3");
await page.getByRole("button", { name: "Save" }).click();
ok("STR006 records a damage adjustment and confirms it", await hasText("Adjustment recorded."));
ok("STR006 reduces MAIN by 3 on the server (15 → 12)", (await onHand("MAIN")) === 12, `MAIN=${await onHand("MAIN")}`);
await page.getByLabel("Item SKU").fill("SOAP1"); await page.getByLabel("Branch code").fill("MAIN"); await page.getByLabel("Reason").fill("Count correction");
await page.getByLabel(/Change \(use/).fill("-50");
await page.getByRole("button", { name: "Save" }).click();
ok("STR006 refuses a reduction below zero (server 409, shown in words)", await hasText("Only 12 on hand at MAIN."));
ok("the refused reduction changed no stock (MAIN still 12)", (await onHand("MAIN")) === 12);

// ---- ledger shows both movements
await go("STR010");
ok("STR010 ledger shows the transfer and the adjustment with the server's movement kinds", await hasText("Transfer out · Soap bar") && await hasText("Adjustment · Soap bar"));

// ---- cashier-role seller (404): stock.view only
await page.evaluate(() => window.__setUser(404)); await page.waitForTimeout(150);
await go("STR005");
await page.getByLabel("Item SKU").fill("SOAP1"); await page.getByLabel("From branch").fill("MAIN"); await page.getByLabel("To branch").fill("BACK"); await page.getByLabel("Quantity").fill("1");
await page.getByRole("button", { name: "Save" }).click();
ok("seller cannot transfer stock: server 403 NOT_ALLOWED shown in words", await hasText("Your role cannot do this."));
ok("the seller's refused transfer changed no stock (MAIN still 12)", (await onHand("MAIN")) === 12);

// ---- offline: nothing is sent
await page.evaluate(() => window.__setUser(101)); await page.waitForTimeout(150);
await go("STR006");
await page.getByLabel("Item SKU").fill("SOAP1"); await page.getByLabel("Branch code").fill("MAIN"); await page.getByLabel(/Change \(use/).fill("-1"); await page.getByLabel("Reason").fill("Count correction");
await ctx.setOffline(true);
const before = await page.evaluate(() => window.__calls.length);
await page.getByRole("button", { name: "Save" }).click();
ok("offline adjustment sends nothing and tells the user", await hasText("Offline") && (await page.evaluate(() => window.__calls.length)) === before);
await ctx.setOffline(false);

// ---- responsive
for (const width of [390, 768, 1280, 1440]) {
  await page.setViewportSize({ width, height: 900 });
  const bad = [];
  for (const id of ["STR005", "STR006"]) { await go(id); const o = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); if (o > 0) bad.push(`${id}:${o}`); }
  ok(`no horizontal scroll on STR005 and STR006 at ${width}px`, bad.length === 0, bad.join(" "));
}
ok("no page errors", errs.length === 0, errs.join(" | ").slice(0, 300));
console.log(results.join("\n"));
await browser.close(); srv.close(); fs.rmSync(out, { recursive: true, force: true });
const pass = results.filter((r) => r.startsWith("PASS")).length;
console.log(`RESULT: ${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
