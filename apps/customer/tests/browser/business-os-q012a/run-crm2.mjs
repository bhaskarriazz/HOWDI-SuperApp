// Q-012A CRM013 territories and CRM014 targets: mutations, contract double (org-crm2.cjs checks and messages) through the real UI and zenApi.
// Owner (101, crm.manage). Seller (404, crm.sell) is refused manage actions. Test-only; no backend, no storage writes.
//   PLAYWRIGHT=/opt/node-tools/node_modules/playwright/index.mjs node apps/customer/tests/browser/business-os-q012a/run-crm2.mjs
import { build } from "vite";
import react from "@vitejs/plugin-react";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const out = fs.mkdtempSync(path.join(os.tmpdir(), "bizos-crm2-"));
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
const form = (title) => page.locator("form").filter({ hasText: title });
const posts = (suffix) => page.evaluate((x) => window.__calls.filter((c) => !c.test && c.method === "POST" && c.path.endsWith(x)).length, suffix);
const raw = (m, p, sp, b) => page.evaluate(([x, y, z, w]) => window.__raw(x, y, z, w), [m, p, sp, b]);

// ---- CRM013 territories (owner)
await go("CRM013");
ok("CRM013 lists the territory NORTH with its sellers from the server", (await txt()).includes("North zone (NORTH)") && (await txt()).includes("1 sellers (owner_a)"));
await form("Add a territory").getByLabel("Name").fill("South zone");
await form("Add a territory").getByRole("button", { name: "Save" }).click();
ok("CRM013 adds a territory on the server and shows it with a server-issued code", await hasText("Territory added.") && (await txt()).includes("South zone (TR"));
await form("Add a territory").getByLabel("Name").fill("North zone");
await form("Add a territory").getByRole("button", { name: "Save" }).click();
ok("CRM013 refuses a duplicate territory name (server 409, shown in words)", await hasText("A territory with that name exists."));

await form("Add or remove a seller").getByLabel("Territory code").fill("NORTH");
await form("Add or remove a seller").getByLabel("Seller @handle").fill("seller_a");
await form("Add or remove a seller").getByRole("button", { name: "Save" }).click();
ok("CRM013 adds a seller to a territory on the server", await hasText("Saved.") && (await txt()).includes("2 sellers (owner_a, seller_a)"));
await form("Add or remove a seller").getByLabel("Territory code").fill("NORTH");
await form("Add or remove a seller").getByLabel("Seller @handle").fill("nobody-here");
await form("Add or remove a seller").getByRole("button", { name: "Save" }).click();
ok("CRM013 refuses an unknown @handle (server 404, shown in words)", await hasText("No HOWDI member has that @handle."));

const leadNo = await page.evaluate(async () => (await window.__raw("POST", "/api/v8/org/crm/leads", "S-A", { name: "Route me" })).body.item.code);
await form("Put a lead in a territory").getByLabel("Lead number").fill(leadNo);
await form("Put a lead in a territory").getByLabel("Territory code").fill("NORTH");
await form("Put a lead in a territory").getByRole("button", { name: "Save" }).click();
ok("CRM013 routes an unassigned lead to the territory's least-busy seller (server assigns)", await hasText("Lead routed.") && (await raw("GET", `/api/v8/org/crm/lead?number=${leadNo}`, "S-A", null)).body.item.assigned_handle === "owner_a");

await page.evaluate(() => window.__setUser(404)); await page.waitForTimeout(150);
await go("CRM013");
await form("Add a territory").getByLabel("Name").fill("Seller zone");
await form("Add a territory").getByRole("button", { name: "Save" }).click();
ok("seller cannot add a territory (server 403, shown in words)", await hasText("Your role cannot do this."));
await page.evaluate(() => window.__setUser(101)); await page.waitForTimeout(150);

await go("CRM013");
await page.locator(".zk-row").filter({ hasText: "North zone (NORTH)" }).getByRole("button", { name: "Close" }).click();
await page.waitForTimeout(300);
ok("CRM013 closes a territory (server status closed)", (await raw("GET", "/api/v8/org/crm2/territories", "S-A", null)).body.rows.find((t) => t.code === "NORTH").status === "closed");
await form("Put a lead in a territory").getByLabel("Lead number").fill(leadNo);
await form("Put a lead in a territory").getByLabel("Territory code").fill("NORTH");
await form("Put a lead in a territory").getByRole("button", { name: "Save" }).click();
ok("a closed territory refuses routing (server 409, shown in words)", await hasText("That territory is closed."));

// ---- CRM014 targets (owner)
await go("CRM014");
ok("CRM014 lists the owner's target with server progress", (await txt()).includes("owner_a · Leads won") && (await txt()).includes("0 of 3 (0%)"));
// The seeded target T1 (owner_a, leads_won, 2026-11-01..30) occupies that period, so the success case uses December.
await form("Set a target").getByLabel("Seller @handle").fill("owner_a");
await form("Set a target").getByLabel("Measure").selectOption("leads_won");
await form("Set a target").getByLabel(/Goal/).fill("5");
await form("Set a target").getByLabel("From").fill("2026-12-01");
await form("Set a target").getByLabel("To").fill("2026-12-31");
await form("Set a target").getByRole("button", { name: "Save" }).click();
ok("CRM014 sets a target on the server and shows it", await hasText("Target set.") && (await txt()).includes("0 of 5 (0%)"));
await form("Set a target").getByLabel("Seller @handle").fill("owner_a");
await form("Set a target").getByLabel("Measure").selectOption("leads_won");
await form("Set a target").getByLabel(/Goal/).fill("5");
await form("Set a target").getByLabel("From").fill("2026-11-01");
await form("Set a target").getByLabel("To").fill("2026-11-30");
await form("Set a target").getByRole("button", { name: "Save" }).click();
ok("CRM014 refuses a duplicate target for the same period (server 409, shown in words)", await hasText("That person already has this target for the period. Cancel it first to replace it."));
await form("Set a target").getByLabel("Seller @handle").fill("owner_a");
await form("Set a target").getByLabel("Measure").selectOption("activities");
await form("Set a target").getByLabel(/Goal/).fill("3");
await form("Set a target").getByLabel("From").fill("2026-11-30");
await form("Set a target").getByLabel("To").fill("2026-11-01");
await form("Set a target").getByRole("button", { name: "Save" }).click();
ok("CRM014 refuses an end date before the start (server 400, shown in words)", await hasText("The end is before the start."));
await page.locator(".zk-row").filter({ hasText: "Leads won" }).filter({ hasText: "0 of 5" }).getByRole("button", { name: "Cancel" }).click();
await page.waitForTimeout(300);
ok("CRM014 cancels a target (server status cancelled)", (await raw("GET", "/api/v8/org/crm2/targets", "S-A", null)).body.rows.some((t) => t.status === "cancelled"));

// ---- seller: targets are refused for setting
await page.evaluate(() => window.__setUser(404)); await page.waitForTimeout(150);
await go("CRM014");
await form("Set a target").getByLabel("Seller @handle").fill("owner_a");
await form("Set a target").getByLabel(/Goal/).fill("2");
await form("Set a target").getByLabel("From").fill("2026-11-01");
await form("Set a target").getByLabel("To").fill("2026-11-30");
await form("Set a target").getByRole("button", { name: "Save" }).click();
ok("seller cannot set a target (server 403, shown in words)", await hasText("Your role cannot do this."));

// ---- responsive
for (const width of [390, 768, 1280, 1440]) {
  await page.setViewportSize({ width, height: 900 });
  const bad = [];
  for (const id of ["CRM013", "CRM014"]) { await go(id); const o = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); if (o > 0) bad.push(`${id}:${o}`); }
  ok(`no horizontal scroll on CRM013 and CRM014 at ${width}px`, bad.length === 0, bad.join(" "));
}
ok("no page errors", errs.length === 0, errs.join(" | ").slice(0, 300));
console.log(results.join("\n"));
await browser.close(); srv.close(); fs.rmSync(out, { recursive: true, force: true });
const pass = results.filter((r) => r.startsWith("PASS")).length;
console.log(`RESULT: ${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
