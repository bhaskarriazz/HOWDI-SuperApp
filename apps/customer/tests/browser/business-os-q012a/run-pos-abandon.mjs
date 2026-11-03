// Q-012A POS004 New sale workflows: cancel (abandon) a draft bill and the discount form rules, against org-pos.cjs abandon: pos.sell, own draft or held bill,
// reason 3-200 characters, the bill becomes void, nothing is charged and no stock moves. Contract double through the real UI and zenApi.
//   PLAYWRIGHT=/opt/node-tools/node_modules/playwright/index.mjs node apps/customer/tests/browser/business-os-q012a/run-pos-abandon.mjs
// Mock-backed only. Not authenticated HTTP, PostgreSQL, RLS or financial acceptance.
import { build } from "vite";
import react from "@vitejs/plugin-react";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const out = fs.mkdtempSync(path.join(os.tmpdir(), "bizos-abandon-"));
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
const go = async (id, p = {}) => { last = { id, params: p }; await page.evaluate(([x, y]) => window.__go(x, y), [id, p]); await page.locator(`[data-testid="${id}"]`).waitFor({ state: "attached", timeout: 8000 }); await wait(300); };
const rerender = async (params = last.params) => { await page.evaluate(([x, y]) => window.__go(x, y), [last.id, params]); await wait(250); };
const screen = () => page.locator(".zk").first().evaluate((el) => el.innerText);
const bills = (t) => t.match(/\bB\d{3}\b/g) || [];
const as = async (uid) => { await page.evaluate((u) => window.__setUser(u), uid); await wait(250); };
const raw = (m, p, sp, b) => page.evaluate(([x, y, z, w]) => window.__raw(x, y, z, w), [m, p, sp, b]);
const hasText = async (t, ms = 4000) => { try { await page.getByText(t).first().waitFor({ state: "visible", timeout: ms }); return true; } catch { return false; } };
const chip = (code) => page.getByRole("button", { name: `Organisation ${code}` });
const why = () => page.getByLabel("Why cancel this bill?");
const cancelBtn = () => page.getByRole("button", { name: "Cancel this bill" });
const soap = async () => ((await raw("GET", "/api/v8/org/store/stock", "S-A", null)).body.stock || []).find((x) => x.sku === "SOAP1" && x.branch === "MAIN");
const block = async (name, fn) => { try { await fn(); } catch (e) { ok(`block completed without an error: ${name}`, false, String((e && e.message) || e).split("\n")[0].slice(0, 200)); } };

await as(101); ok("setup: owner A opens a shift at C1 in S-A", (await raw("POST", "/api/v8/org/pos/shift/open", "S-A", { counter: "C1", opening_float_paise: 0 })).status === 201);

await block("cancel a draft", async () => {
  await go("POS004", { space: "S-A" });
  await page.getByRole("button", { name: "New bill" }).click(); await wait(400);
  const n = bills(await screen())[0];
  ok("a draft bill is open", !!n, n || "");
  await page.getByLabel("Scan or type SKU / barcode").fill("SOAP1"); await page.getByLabel("Quantity").fill("2");
  await page.getByRole("button", { name: "Add" }).click(); await wait(400);
  const before = await soap();
  ok("the draft has a line", (await screen()).includes("Soap bar × 2"));
  await why().fill("no");
  ok("Cancel stays disabled for a reason under 3 characters", await cancelBtn().isDisabled());
  await why().fill("Customer left");
  ok("Cancel is enabled with a reason", await cancelBtn().isEnabled());
  await cancelBtn().click(); await wait(500);
  ok("the screen confirms the cancellation and that nothing was charged", await hasText(`Bill ${n} cancelled. Nothing was charged and no stock moved.`));
  const sv = (await raw("GET", `/api/v8/org/pos/bill?number=${n}`, "S-A", null)).body.bill;
  ok("the server has the bill as void", sv && sv.status === "voided", sv ? sv.status : "missing");
  ok("no Continue control for the cancelled bill", (await page.getByRole("button", { name: /^Continue B\d+$/ }).count()) === 0);
  ok("the open-bills list no longer shows the cancelled bill", !(await screen()).includes(`${n} · `));
  const after = await soap();
  ok("stock is unchanged by cancelling a draft", before && after && before.on_hand === after.on_hand, `${before && before.on_hand} -> ${after && after.on_hand}`);
  ok("the server refuses to cancel it again (409, not editable)", (await raw("POST", "/api/v8/org/pos/bill/abandon", "S-A", { number: n, reason: "Again" })).status === 409);
  ok("the server refuses a reason under 3 characters (400)", (await raw("POST", "/api/v8/org/pos/bill/abandon", "S-A", { number: "B999", reason: "x" })).status >= 400);
});

await block("cancel response arrives after an organisation switch", async () => {
  await as(202); await raw("POST", "/api/v8/org/pos/counters", "S-B", { code: "C2", name: "Till B", branch: "MAIN" });
  await as(505);
  await raw("POST", "/api/v8/org/pos/shift/open", "S-A", { counter: "C1", opening_float_paise: 0 });
  await raw("POST", "/api/v8/org/pos/shift/open", "S-B", { counter: "C2", opening_float_paise: 0 });
  await go("POS004", { space: "S-A" }); await chip("S-A").click(); await wait(300);
  await page.getByRole("button", { name: "New bill" }).click(); await wait(400);
  const n = bills(await screen())[0];
  await why().fill("Wrong customer");
  await page.evaluate(() => { window.__delayPath = { path: "/api/v8/org/pos/bill/abandon", method: "POST", ms: 1500 }; });
  await cancelBtn().click();
  await page.evaluate(() => { window.__samples = []; window.__sampling = true; const t = () => { if (!window.__sampling) return; window.__samples.push({ chips: [...document.querySelectorAll("button[aria-pressed='true']")].map((b) => b.innerText).join("|"), text: document.body.innerText }); requestAnimationFrame(t); }; requestAnimationFrame(t); });
  await chip("S-B").click(); await wait(2500); await rerender({ space: "S-B" });
  const s = await page.evaluate(() => { window.__sampling = false; return window.__samples.slice(); });
  const y = s.filter((x) => x.chips.includes("Organisation S-B"));
  ok("X->Y: organisation Y never shows X's cancellation notice or bill", y.length > 0 && y.every((x) => !x.text.includes("cancelled") && !bills(x.text).length), `frames=${y.length}`);
  ok("X->Y: the cancellation still happened in organisation X on the server", (await raw("GET", `/api/v8/org/pos/bill?number=${n}`, "S-A", null)).body.bill.status === "voided");
});

// POS004 discount form against org-pos.cjs requestDiscount: amount > 0 needs a 3-120 character reason and cannot exceed the subtotal;
// an amount of 0 clears the discount without a reason or approval.
await block("discount form rules", async () => {
  await as(101); await go("POS004", { space: "S-A" });
  await page.getByRole("button", { name: "New bill" }).click(); await wait(400);
  const n = bills(await screen())[0];
  await page.getByLabel("Scan or type SKU / barcode").fill("RICE1"); await page.getByLabel("Quantity").fill("1");
  await page.getByRole("button", { name: "Add" }).click(); await wait(400);
  const ask = () => page.getByRole("button", { name: "Ask for approval" });
  await page.getByLabel("Discount in ₹ (needs approval)").fill("10"); await page.getByLabel("Reason (3 to 120 characters)").fill("ok");
  ok("discount: a reason under 3 characters keeps Ask for approval disabled", await ask().isDisabled());
  await page.getByLabel("Reason (3 to 120 characters)").fill("Regular customer");
  ok("discount: a valid amount and reason enable Ask for approval", await ask().isEnabled());
  await page.getByLabel("Discount in ₹ (needs approval)").fill("50");
  ok("discount: more than the subtotal (Rs 45) is flagged and cannot be sent", (await hasText("A discount cannot exceed the bill subtotal.")) && (await ask().isDisabled()));
  await page.getByLabel("Discount in ₹ (needs approval)").fill("0");
  ok("discount: an amount of 0 never asks for approval", await ask().isDisabled());
  await page.getByLabel("Discount in ₹ (needs approval)").fill("10"); await ask().click(); await wait(400);
  const pend = (await raw("GET", `/api/v8/org/pos/bill?number=${n}`, "S-A", null)).body.bill;
  ok("discount: the request is stored as pending on the server", pend.discount_paise === 1000 && pend.discount_status === "pending");
  ok("discount: Remove discount is offered while a discount is on the bill", (await page.getByRole("button", { name: "Remove discount" }).count()) === 1);
  await page.getByRole("button", { name: "Remove discount" }).click(); await wait(400);
  const cleared = (await raw("GET", `/api/v8/org/pos/bill?number=${n}`, "S-A", null)).body.bill;
  ok("discount: Remove discount clears it on the server (amount 0, status none, no reason kept)", cleared.discount_paise === 0 && cleared.discount_status === "none" && Object.hasOwn(cleared, "discount_reason") && cleared.discount_reason === null);
  ok("discount: the bill no longer shows a discount or the remove action", !(await screen()).includes("Discount ₹") && (await page.getByRole("button", { name: "Remove discount" }).count()) === 0);
});

await block("mobile width", async () => {
  await page.setViewportSize({ width: 390, height: 900 });
  await as(101); await go("POS004", { space: "S-A" });
  await page.getByRole("button", { name: "New bill" }).click(); await wait(400);
  const o = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok("no horizontal scroll on New sale with the cancel form at 390px", o <= 1, `overflow=${o}`);
});
ok("no page errors", errs.length === 0, errs.join(" | ").slice(0, 300));
console.log(results.join("\n"));
await browser.close(); srv.close(); fs.rmSync(out, { recursive: true, force: true });
const pass = results.filter((r) => r.startsWith("PASS")).length;
console.log(`RESULT: ${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
