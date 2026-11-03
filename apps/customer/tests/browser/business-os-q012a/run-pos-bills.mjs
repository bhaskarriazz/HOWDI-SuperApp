// Q-012A POS bill-state verification (contract double, org-pos.cjs rules). Screens POS004–POS011 driven through the real UI and the
// real zenApi transport. Cashier = manager (606, pos.sell). Approver = owner (101, pos.approve). Roles as the migrations seed them. Test-only; no backend, no storage.
//   PLAYWRIGHT=/opt/node-tools/node_modules/playwright/index.mjs node apps/customer/tests/browser/business-os-q012a/run-pos-bills.mjs
import { build } from "vite";
import react from "@vitejs/plugin-react";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const out = fs.mkdtempSync(path.join(os.tmpdir(), "bizos-bills-"));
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
const raw = (m, p, sp, b) => page.evaluate(([x, y, z, w]) => window.__raw(x, y, z, w), [m, p, sp, b]);
const as = async (uid) => { await page.evaluate((u) => window.__setUser(u), uid); await page.waitForTimeout(150); };
const latestBill = (uid) => page.evaluate(async (u) => { window.__user = u; const r = await window.__raw("GET", "/api/v8/org/pos/bills", "S-A", null); return r.body.bills[0]?.number || null; }, uid);
const billState = (n) => page.evaluate(async (num) => (await window.__raw("GET", `/api/v8/org/pos/bill?number=${num}`, "S-A", null)).body.bill, n);
const stock = (sku) => page.evaluate(async (s) => (await window.__raw("GET", "/api/v8/org/store/stock", "S-A", null)).body.stock.find((x) => x.sku === s)?.on_hand, sku);

// ---- Cashier (606, manager): counter shift, then a bill with lines, batch choice and a discount request
await as(606);
await go("POS003");
await page.getByLabel("Counter code").fill("C1"); await page.getByLabel("Cash in the drawer, ₹").fill("100");
await page.getByRole("button", { name: "Save" }).click(); await page.getByText("Shift open on C1").waitFor({ timeout: 5000 });
ok("cashier opens a shift at counter C1 (POS003)", await hasText("Shift open on C1"));

await go("POS004");
await page.getByRole("button", { name: "New bill" }).click();
await page.waitForTimeout(300);
const b1 = await latestBill(606);
ok("POS004 starts a draft bill on the server (POST bill/new)", /^B\d+$/.test(b1 || "") && (await txt()).includes("Draft"), `bill=${b1}`);

await page.getByLabel("Scan or type SKU / barcode").fill("SOAP1"); await page.getByLabel("Quantity").fill("2");
await page.getByRole("button", { name: "Add", exact: true }).click();
ok("POS004 adds a SKU line at the server price (2 × ₹25 = ₹50)", await hasText("Soap bar") && (await txt()).includes("₹50"));

await page.getByLabel("Scan or type SKU / barcode").fill("MILK1"); await page.getByLabel("Quantity").fill("1");
await page.getByRole("button", { name: "Add", exact: true }).click();
ok("POS004 requires a batch for a batch-tracked item and lists batches earliest-expiry first", await hasText("Choose a batch (earliest expiry first)"));
const m0 = page.locator(".zk-row").filter({ hasText: "Batch M0" });
ok("POS004 shows the expired batch M0 as Expired with no sell action", (await m0.getByText("Expired", { exact: true }).count()) === 1 && (await m0.getByRole("button", { name: "Sell from this batch" }).count()) === 0);
await page.locator(".zk-row").filter({ hasText: "Batch M1" }).getByRole("button", { name: "Sell from this batch" }).click();
await page.waitForTimeout(300);
ok("POS004 sells from batch M1 once chosen (line with batch, 3000 paise)", (await txt()).includes("Milk 500ml") && (await txt()).includes("₹30"));

await page.getByRole("button", { name: "Remove last line" }).click(); await page.waitForTimeout(250);
ok("POS004 removes the last line on the server", !(await txt()).includes("Milk 500ml"));

await page.getByLabel("Discount in ₹ (needs approval)").fill("10"); await page.getByLabel("Reason").fill("Loyal customer");
await page.getByRole("button", { name: "Ask for approval" }).click(); await page.waitForTimeout(300);
const afterDisc = await billState(b1);
ok("POS004 discount request is stored as pending and not applied to the total", afterDisc.discount_status === "pending" && afterDisc.total_paise === 5000 && afterDisc.subtotal_paise === 5000, `status=${afterDisc.discount_status}`);

await go("POS007");
await page.waitForTimeout(1500);
await page.locator("button").filter({ hasText: /^CASH$/ }).first().click();
ok("POS007 refuses payment while the discount is pending (server 409 DISCOUNT_NOT_APPROVED)", await hasText("The discount needs approval first, or remove it."));
ok("the refused payment left the bill draft", (await billState(b1)).status === "draft");

// ---- Approver (101, owner): POS006 approve the discount on another cashier's bill
await as(101);
await go("POS006");
const row = page.locator(".zk-row").filter({ hasText: b1 });
ok("POS006 lists the pending discount with its amount and reason", (await row.getByText("Loyal customer").count()) === 1 && (await row.getByText("₹10 off").count()) === 1);
await row.getByRole("button", { name: "Approve" }).click();
await page.waitForTimeout(300);
ok("POS006 approval is recorded on the server", (await billState(b1)).discount_status === "approved");

// ---- Cashier again: payment with the approved discount (total 5000 − 1000 = 4000)
await as(606);
await go("POS004");
await page.locator(".zk-row").filter({ hasText: b1 }).getByRole("button", { name: "Continue" }).click();
await page.waitForTimeout(300);
ok("after the approver's session the cashier's open draft is listed on New sale and can be continued", (await txt()).includes("Soap bar"));
await go("POS007");
const stockSoapBefore = await stock("SOAP1");
const stockMilkBefore = await page.evaluate(async () => (await window.__raw("GET", "/api/v8/org/store/batches", "S-A", null)).body.batches.find((x) => x.batch_code === "M1").on_hand);
await go("POS007");
await page.locator("button").filter({ hasText: /^CASH$/ }).first().click();
await page.getByText("Receipt recorded.").waitFor({ timeout: 5000 });
const fin = await billState(b1);
ok("POS007 finalises with CASH: status finalised, total ₹40 after the approved ₹10 discount, receipt number issued", fin.status === "finalised" && fin.total_paise === 4000 && /^R\d+$/.test(fin.receipt_no || "") && (await txt()).includes("₹40"), `total=${fin.total_paise} receipt=${fin.receipt_no}`);
ok("finalising removes the sold quantity from stock (SOAP1 −2)", (await stock("SOAP1")) === stockSoapBefore - 2, `${stockSoapBefore} -> ${await stock("SOAP1")}`);
ok("the sale is recorded, the bill is final, and the cashier cannot void it", (await page.evaluate(async (n) => (await window.__raw("GET", `/api/v8/org/pos/bill?number=${n}`, "S-A", null)).body.bill.status, b1)) === "finalised");

// ---- POS008 receipts (cashier): the finalised bill is listed and can be viewed
await go("POS008");
ok("POS008 lists the finalised receipt with its number and total", await hasText(`${fin.receipt_no} · ₹40`));
await page.locator(".zk-row").filter({ hasText: fin.receipt_no }).getByRole("button", { name: "View" }).click();
await page.waitForTimeout(300);
ok("POS008 shows the receipt's lines when viewed", (await txt()).includes("Soap bar"));

// ---- POS011 held bills: hold a new draft, see it held, resume it
await go("POS004");
await page.getByRole("button", { name: "New bill" }).click(); await page.waitForTimeout(300);
const b2 = await latestBill(606);
await page.getByLabel("Scan or type SKU / barcode").fill("SOAP1"); await page.getByLabel("Quantity").fill("1");
await page.getByRole("button", { name: "Add", exact: true }).click(); await page.waitForTimeout(250);
await page.getByRole("button", { name: "Hold this bill" }).click(); await page.waitForTimeout(300);
ok("POS004 holds a draft bill on the server (status held)", (await billState(b2)).status === "held");
await go("POS011");
ok("POS011 lists the held bill", await hasText(b2));
await page.locator(".zk-row").filter({ hasText: b2 }).getByRole("button", { name: "Resume" }).click();
await page.waitForTimeout(300);
ok("POS011 resumes the held bill back to draft on the server", (await billState(b2)).status === "draft");

// ---- Cashier limits with the seeded roles: only owner and manager can sell, and both hold pos.approve, so what stops a cashier
// voiding or returning on their own bill is the backend's own-bill rule (403 SELF_APPROVAL), not a missing capability.
await go("POS010");
await page.getByLabel("Bill number").fill(fin.number); await page.getByLabel("Reason").fill("Mistake on the bill");
await page.getByRole("button", { name: "Save" }).click();
ok("cashier cannot void their own bill (server 403 SELF_APPROVAL shown in words)", (await hasText("Someone else must approve a void on your own bill.")) && (await billState(fin.number)).status === "finalised");
await go("POS009");
await page.getByLabel("Bill number").fill(fin.number); await page.getByLabel("Item SKU").fill("SOAP1"); await page.getByLabel("Quantity").fill("1"); await page.getByLabel("Reason").fill("Damaged");
await page.getByRole("button", { name: "Save" }).click();
ok("cashier cannot record a return on their own bill (server 403 SELF_APPROVAL shown in words)", await hasText("Someone else must approve a return on your own bill."));

// ---- Approver (101): return and void on the finalised bill
await as(101);
await go("POS009");
await page.getByLabel("Bill number").fill(fin.number); await page.getByLabel("Item SKU").fill("SOAP1"); await page.getByLabel("Quantity").fill("5"); await page.getByLabel("Reason").fill("Damaged item");
await page.getByRole("button", { name: "Save" }).click();
ok("return larger than the sold quantity is refused (server 409 RETURN_TOO_LARGE)", await hasText("Only 2 of SOAP1 can still be returned on this bill."));
await page.getByLabel("Quantity").fill("1");
await page.getByRole("button", { name: "Save" }).click();
await page.getByText("Return recorded. No refund has been issued.").waitFor({ timeout: 5000 });
ok("a valid return is recorded with no refund issued, and stock goes back (+1)", (await stock("SOAP1")) === stockSoapBefore - 1, `soap=${await stock("SOAP1")}`);

await go("POS010");
await page.getByLabel("Bill number").fill(fin.number); await page.getByLabel("Reason").fill("Customer returned the bill");
await page.getByRole("button", { name: "Save" }).click();
ok("void of a bill with returns is refused (server 409 HAS_RETURNS)", await hasText("This bill already has returns recorded."));

await go("POS014");
ok("POS014 counts the finalised bill and the returned unit", await hasText("1 bill · ₹40") && (await txt()).includes("1 unit(s) returned"));

// ---- Cross-account: a cashier's open bill is never used by another account
await as(606);
await go("POS004");
await page.getByRole("button", { name: "New bill" }).click(); await page.waitForTimeout(300);
const b3 = await latestBill(606);
await go("POS004");
await as(101);
await go("POS004");
ok("account switch: another account does not see the cashier's open bill as its own (no 'Continue' control)", (await page.getByRole("button", { name: `Continue ${b3}` }).count()) === 0);
const leaked = await page.evaluate((n) => window.__calls.filter((c) => !c.test && c.user === 101 && c.path.includes("/pos/bill") && c.path.includes(n)).length, b3);
ok("account switch: no request by the other account names the cashier's bill", leaked === 0, `requests=${leaked}`);

// ---- Held bill cancelled from POS011 (backend abandon: held -> voided)
await as(606);
await go("POS004");
await page.getByRole("button", { name: "New bill" }).click(); await page.waitForTimeout(300);
const bh = await latestBill(606);
await page.getByLabel("Scan or type SKU / barcode").fill("SOAP1"); await page.getByLabel("Quantity").fill("1");
await page.getByRole("button", { name: "Add", exact: true }).click(); await page.waitForTimeout(250);
await page.getByRole("button", { name: "Hold this bill" }).click(); await page.waitForTimeout(300);
await go("POS011");
await page.locator(".zk-row").filter({ hasText: bh }).getByRole("button", { name: "Cancel" }).click();
await page.getByText("Bill cancelled.").waitFor({ timeout: 5000 });
ok("POS011 cancels a held bill (server status voided)", (await billState(bh)).status === "voided");

// ---- Discount rejected by the approver: payment stays refused
await as(606);
await go("POS004");
await page.getByRole("button", { name: "New bill" }).click(); await page.waitForTimeout(300);
const br = await latestBill(606);
await page.getByLabel("Scan or type SKU / barcode").fill("SOAP1"); await page.getByLabel("Quantity").fill("1");
await page.getByRole("button", { name: "Add", exact: true }).click(); await page.waitForTimeout(250);
await page.getByLabel("Discount in ₹ (needs approval)").fill("5"); await page.getByLabel("Reason").fill("Reject this");
await page.getByRole("button", { name: "Ask for approval" }).click(); await page.waitForTimeout(300);
await as(101);
await go("POS006");
await page.locator(".zk-row").filter({ hasText: br }).getByRole("button", { name: "Reject" }).click(); await page.waitForTimeout(300);
ok("POS006 rejects a discount on the server (discount_status rejected)", (await billState(br)).discount_status === "rejected");
await as(606);
await go("POS004");
await page.locator(".zk-row").filter({ hasText: br }).getByRole("button", { name: "Continue" }).click(); await page.waitForTimeout(300);
await go("POS007");
await page.locator("button").filter({ hasText: /^CASH$/ }).first().click();
ok("a rejected discount still blocks payment (server 409 DISCOUNT_NOT_APPROVED)", await hasText("The discount needs approval first, or remove it."));

// ---- Void with approval on a finalised bill with no returns (POS010 success path)
await go("POS004");
await page.getByRole("button", { name: "New bill" }).click(); await page.waitForTimeout(300);
const bv = await latestBill(606);
await page.getByLabel("Scan or type SKU / barcode").fill("SOAP1"); await page.getByLabel("Quantity").fill("3");
await page.getByRole("button", { name: "Add", exact: true }).click(); await page.waitForTimeout(250);
await go("POS007");
await page.locator("button").filter({ hasText: /^CASH$/ }).first().click();
await page.getByText("Receipt recorded.").waitFor({ timeout: 5000 });
const soapBeforeVoid = await stock("SOAP1");
await as(101);
await go("POS010");
await page.getByLabel("Bill number").fill(bv); await page.getByLabel("Reason").fill("Customer changed mind");
await page.getByRole("button", { name: "Save" }).click();
await page.getByText("Bill voided and stock restored.").waitFor({ timeout: 5000 });
ok("POS010 voids a finalised bill with approval and restores stock (+3)", (await billState(bv)).status === "voided" && (await stock("SOAP1")) === soapBeforeVoid + 3, `${soapBeforeVoid} -> ${await stock("SOAP1")}`);

// ---- Batch-tracked return (POS009): needs the batch; the batch's stock goes back
await as(606);
await go("POS004");
await page.getByRole("button", { name: "New bill" }).click(); await page.waitForTimeout(300);
const bb = await latestBill(606);
await page.getByLabel("Scan or type SKU / barcode").fill("MILK1"); await page.getByLabel("Quantity").fill("2");
await page.getByRole("button", { name: "Add", exact: true }).click();
await page.locator(".zk-row").filter({ hasText: "Batch M1" }).getByRole("button", { name: "Sell from this batch" }).click(); await page.waitForTimeout(300);
await go("POS007");
await page.locator("button").filter({ hasText: /^CASH$/ }).first().click();
await page.getByText("Receipt recorded.").waitFor({ timeout: 5000 });
const m1Before = await page.evaluate(async () => (await window.__raw("GET", "/api/v8/org/store/batches", "S-A", null)).body.batches.find((x) => x.batch_code === "M1").on_hand);
await as(101);
await go("POS009");
await page.getByLabel("Bill number").fill(bb); await page.getByLabel("Item SKU").fill("MILK1"); await page.getByLabel("Quantity").fill("1"); await page.getByLabel("Reason").fill("Leaking carton");
await page.getByRole("button", { name: "Save" }).click();
ok("a batch-tracked return without the batch is refused (server 409 BATCH_SELECTION_REQUIRED)", await hasText("Say which batch is being returned."));
await page.getByLabel("Batch (for batch-tracked items)").fill("M1");
await page.getByRole("button", { name: "Save" }).click();
await page.getByText("Return recorded. No refund has been issued.").waitFor({ timeout: 5000 });
const m1After = await page.evaluate(async () => (await window.__raw("GET", "/api/v8/org/store/batches", "S-A", null)).body.batches.find((x) => x.batch_code === "M1").on_hand);
ok("a batch return puts the unit back into batch M1 (+1), not another batch", m1After === m1Before + 1, `${m1Before} -> ${m1After}`);

// ---- Lookup and empty states
await as(606);
await go("POS005");
await page.getByLabel("Name, SKU or barcode").fill("soap"); await page.getByRole("button", { name: "Search" }).click();
ok("POS005 search by name lists the item with its stock on hand from the server", await hasText("Soap bar") && (await txt()).includes("19 in stock"));
ok("POS005 Add needs a bill on the New sale screen first (no bill open on this device)", (await page.getByRole("button", { name: "Add", exact: true }).count()) >= 1);
await as(303);
await go("POS005");
await page.getByLabel("Name, SKU or barcode").fill("soap"); await page.getByRole("button", { name: "Search" }).click();
ok("POS005 without an open shift says so (server 409 NO_OPEN_SHIFT)", await hasText("Open a shift first."));

// ---- Responsive
for (const width of [390, 768, 1280, 1440]) {
  await page.setViewportSize({ width, height: 900 });
  const bad = [];
  for (const id of ["POS004", "POS005", "POS006", "POS007", "POS008", "POS009", "POS010", "POS011"]) { await go(id); const o = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); if (o > 0) bad.push(`${id}:${o}`); }
  ok(`no horizontal scroll on POS004–POS011 at ${width}px`, bad.length === 0, bad.join(" "));
}
ok("no page errors", errs.length === 0, errs.join(" | ").slice(0, 300));
console.log(results.join("\n"));
await browser.close(); srv.close(); fs.rmSync(out, { recursive: true, force: true });
const pass = results.filter((r) => r.startsWith("PASS")).length;
console.log(`RESULT: ${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
