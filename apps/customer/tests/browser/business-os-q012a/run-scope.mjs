// Q-012A P1 account and organisation boundaries (contract double through the real UI and the real zenApi transport).
// Delayed responses prove that a late answer from a previous account or organisation never sets the bill pointer, shows a bill,
// shows a Continue control or renders rows. STR-001 branch controls appear only with the server's can_manage === true.
//   PLAYWRIGHT=/opt/node-tools/node_modules/playwright/index.mjs node apps/customer/tests/browser/business-os-q012a/run-scope.mjs
// Accounts: 101 owner of S-A (owner_a), 404 seller of S-A, 202 owner of S-B (owner_b), 505 owner of S-A and S-B (owner_x).
// Mock-backed only. Not authenticated HTTP, PostgreSQL, RLS or financial acceptance.
import { build } from "vite";
import react from "@vitejs/plugin-react";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const out = fs.mkdtempSync(path.join(os.tmpdir(), "bizos-scope-"));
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
const wait = (ms) => page.waitForTimeout(ms);
const go = async (id, p = {}) => { await page.evaluate(([x, y]) => window.__go(x, y), [id, p]); await page.locator(`[data-testid="${id}"]`).waitFor({ state: "attached", timeout: 8000 }); await wait(250); };
const screen = () => page.locator(".zk").first().evaluate((el) => el.innerText);
const billNumbersOnScreen = async () => (await screen()).match(/\bB\d{3}\b/g) || [];
const continueTopCount = () => page.getByRole("button", { name: /^Continue B\d+$/ }).count();
const hasText = async (t, ms = 4000) => { try { await page.getByText(t).first().waitFor({ state: "visible", timeout: ms }); return true; } catch { return false; } };
const raw = (m, p, sp, b) => page.evaluate(([x, y, z, w]) => window.__raw(x, y, z, w), [m, p, sp, b]);
const as = async (uid) => { await page.evaluate((u) => window.__setUser(u), uid); await wait(200); };
const signInAs = async (uid) => { await page.evaluate((u) => window.__signInAs(u), uid); await wait(200); };
const calls = () => page.evaluate(() => window.__calls.filter((c) => !c.test));
const chip = (code) => page.getByRole("button", { name: `Organisation ${code}` });
const form = (title) => page.locator("form").filter({ hasText: title });

// ---- setup: a shift for each cashier at a counter in each organisation (through the same API the screens use)
await as(101); ok("setup: owner A opens a shift at C1 in S-A", (await raw("POST", "/api/v8/org/pos/shift/open", "S-A", { counter: "C1", opening_float_paise: 0 })).status === 201);
await as(202); ok("setup: owner B creates counter C2 in S-B", (await raw("POST", "/api/v8/org/pos/counters", "S-B", { code: "C2", name: "Till B", branch: "MAIN" })).status === 201);
ok("setup: owner B opens a shift at C2 in S-B", (await raw("POST", "/api/v8/org/pos/shift/open", "S-B", { counter: "C2", opening_float_paise: 0 })).status === 201);
await as(505);
ok("setup: owner X opens a shift at C1 in S-A", (await raw("POST", "/api/v8/org/pos/shift/open", "S-A", { counter: "C1", opening_float_paise: 0 })).status === 201);
ok("setup: owner X opens a shift at C2 in S-B", (await raw("POST", "/api/v8/org/pos/shift/open", "S-B", { counter: "C2", opening_float_paise: 0 })).status === 201);

// ---- 1. Account A -> B while a New bill response is in flight
await as(101); await go("POS004", { space: "S-A" });
await page.evaluate(() => { window.__delayPath = { path: "/api/v8/org/pos/bill/new", method: "POST", ms: 1500 }; });
await page.getByRole("button", { name: "New bill" }).click();
await as(202); await wait(2500);
const leakAB = await billNumbersOnScreen();
ok("A->B: the late New bill response shows no bill on account B's screen", leakAB.length === 0, leakAB.join(","));
ok("A->B: account B shows no Continue control for account A's bill", (await continueTopCount()) === 0);
ok("A->B: account A's request did reach the server (so the check is meaningful)", (await calls()).some((c) => c.method === "POST" && c.path.endsWith("/pos/bill/new") && c.user === 101 && c.space === "S-A"));
await go("POS005", { space: "S-B" });
await page.getByLabel("Name, SKU or barcode").fill("Tea"); await page.getByRole("button", { name: "Search" }).click();
await page.getByRole("button", { name: "Add" }).first().waitFor({ state: "visible", timeout: 4000 });
await page.getByRole("button", { name: "Add" }).first().click(); await wait(300);
ok("A->B: account B cannot add to account A's pointer (refused, no line sent)", await hasText("Start a bill on the New sale screen first."));
ok("A->B: no bill-line request was sent from account B", (await calls()).filter((c) => c.method === "POST" && c.path.endsWith("/pos/bill/line") && c.user === 202).length === 0);

// ---- 2. Organisation X -> Y while a New bill response is in flight (same account)
await as(505); await go("POS004", { space: "S-A" });
await page.evaluate(() => { window.__delayPath = { path: "/api/v8/org/pos/bill/new", method: "POST", ms: 1500 }; });
await page.getByRole("button", { name: "New bill" }).click();
await chip("S-B").click(); await wait(2500);
const leakXY = await billNumbersOnScreen();
ok("X->Y: the late New bill response shows no bill in organisation Y", leakXY.length === 0, leakXY.join(","));
ok("X->Y: organisation Y is the one showing", (await chip("S-B").getAttribute("aria-pressed")) === "true");
ok("X->Y: no Continue control carries over from organisation X", (await continueTopCount()) === 0);
await go("POS005", { space: "S-B" });
await page.getByLabel("Name, SKU or barcode").fill("Tea"); await page.getByRole("button", { name: "Search" }).click();
await page.getByRole("button", { name: "Add" }).first().waitFor({ state: "visible", timeout: 4000 });
await page.getByRole("button", { name: "Add" }).first().click(); await wait(300);
ok("X->Y: organisation Y cannot add to organisation X's pointer", await hasText("Start a bill on the New sale screen first."));

// ---- 3. Continue on a draft in organisation X, switching to Y while it loads
await go("POS004", { space: "S-A" }); await chip("S-A").click(); await wait(400);
await page.getByRole("button", { name: "New bill" }).click(); await wait(400);
const xBill = (await billNumbersOnScreen())[0];
ok("X: a draft bill exists in organisation X before the switch", !!xBill, xBill || "");
await page.getByRole("button", { name: "Switch bill" }).click(); await wait(300);
await page.evaluate(() => { window.__delayPath = { path: "/api/v8/org/pos/bill", method: "GET", ms: 1500 }; });
await page.getByRole("button", { name: "Continue", exact: true }).first().click();
await chip("S-B").click(); await wait(2500);
const leakContinue = await billNumbersOnScreen();
ok("Continue X->Y: the late bill for organisation X is not shown in Y", leakContinue.length === 0, leakContinue.join(","));
ok("Continue X->Y: no Continue control for organisation X's bill in Y", (await continueTopCount()) === 0);

// ---- 4. Rapid X -> Y -> X with slow reads
await page.evaluate(() => { window.__delayMs = 300; });
await chip("S-A").click(); await chip("S-B").click(); await chip("S-A").click();
await wait(1500);
await page.evaluate(() => { window.__delayMs = 0; });
ok("X->Y->X: organisation X is shown again", (await chip("S-A").getAttribute("aria-pressed")) === "true");
const afterRapid = await screen();
ok("X->Y->X: X's own draft list is shown (the server's row, not a stale result)", /\bB\d{3} · /.test(afterRapid) && !afterRapid.includes("Tea"));
ok("X->Y->X: the device pointer was dropped by the scope change (no top-level Continue)", (await continueTopCount()) === 0);

// ---- 5. Errors and retries in the open-bills list
await page.evaluate(() => { window.__failNext = { match: "/pos/bills", status: 500 }; });
await go("POS004", { space: "S-A" });
ok("error: the open-bills list shows its own error", await hasText("Your open bills didn't load."));
await page.getByText("Try again").first().click(); await wait(400);
ok("retry: the open-bills list loads after Try again", /\bB\d{3} · /.test(await screen()));

// ---- 6. Sign-out clears the pointer through the account boundary, not through a later POS render
await go("POS004", { space: "S-A" });
await page.getByRole("button", { name: "New bill" }).click(); await wait(400);
const signed = (await billNumbersOnScreen())[0];
ok("sign-out: a bill is open before sign-out", !!signed, signed || "");
await page.evaluate(() => document.getElementById("out").click()); await wait(300);
ok("sign-out: the screen shows the sign-in state", await hasText("Sign in to see your organisation"));
await signInAs(505); await go("POS004", { space: "S-A" });
ok("sign-out then sign-in: no Continue control for the signed-out bill", (await continueTopCount()) === 0);
ok("sign-out then sign-in: the server draft is still in the list (not lost)", (await screen()).includes(signed));

// ---- 7. Stale rows: the previous organisation's rows never render after a switch
// Render-level: the hook itself never hands S-A's rows to a render for S-B (this discriminates the old and new useGet).
await as(505); await page.evaluate(() => { window.__probe = []; }); await go("PROBE", { space: "S-A" }); await wait(500);
await page.evaluate(() => { window.__probe = []; }); await go("PROBE", { space: "S-B" }); await wait(800);
const probe = await page.evaluate(() => window.__probe.slice());
const staleRenders = probe.filter((e) => e.space === "S-B" && e.hasRice).length;
ok("stale render: no render for S-B was handed S-A's rows", staleRenders === 0, `renders=${probe.length} stale=${staleRenders} statuses=${[...new Set(probe.filter((e) => e.space === "S-B").map((e) => e.status))].join("/")}`);
ok("stale render: the S-B renders went to loading, then ready with S-B's own state", probe.some((e) => e.space === "S-B" && e.status === "loading") && probe.length > 0 && probe[probe.length - 1].status === "ready" && !probe[probe.length - 1].hasRice);
await go("STR002", { space: "S-A" });
ok("stale rows: S-A's stock is shown first", await hasText("Rice 1kg"));
await page.evaluate(() => {
  window.__leak = 0; window.__armed = false;
  window.__obs = new MutationObserver(() => { const el = document.querySelector(".zk"); if (window.__armed && el && el.innerText.includes("Rice 1kg")) window.__leak += 1; });
  window.__obs.observe(document.body, { subtree: true, childList: true, characterData: true });
  window.__armed = true;
});
await chip("S-B").click(); await wait(800);
const leak = await page.evaluate(() => { window.__obs.disconnect(); return window.__leak; });
ok("stale rows: no DOM state ever showed S-A's rows after the switch to S-B", leak === 0, `frames=${leak}`);
ok("stale rows: S-B's own stock is shown", await hasText("Tea"));

// ---- 8. STR-001: branch controls depend only on the server's can_manage
await as(101); await go("STR001", { space: "S-A" });
ok("STR-001 owner: branch list shows MAIN", await hasText("Main shop"), JSON.stringify((await screen()).slice(0, 240)));
ok("STR-001 owner: add-branch form appears when can_manage is true", await hasText("Add a branch"));
ok("STR-001 owner: close control appears when can_manage is true", (await page.getByRole("button", { name: "Close" }).count()) > 0);
await as(404); await go("STR001", { space: "S-A" });
ok("STR-001 seller: branch list still readable", await hasText("Main shop"));
ok("STR-001 seller: no add-branch form (can_manage false)", (await page.getByText("Add a branch").count()) === 0);
ok("STR-001 seller: no close control (can_manage false)", (await page.getByRole("button", { name: "Close" }).count()) === 0);
await page.evaluate(() => { window.__omitCanManage = true; });
await as(101); await go("STR001", { space: "S-A" });
ok("STR-001 missing field: owner sees no branch controls when can_manage is absent", (await page.getByText("Add a branch").count()) === 0 && (await page.getByRole("button", { name: "Close" }).count()) === 0);
await page.evaluate(() => { window.__omitCanManage = false; });
await as(101); await go("STR001", { space: "S-A" });
await form("Add a branch").getByLabel("Short code").fill("KIOSK");
await form("Add a branch").getByLabel("Name").fill("Kiosk");
await form("Add a branch").getByRole("button", { name: "Save" }).click();
ok("STR-001 owner: adding a branch with can_manage saves on the server", await hasText("Branch added."));
ok("STR-001 owner: the new branch is listed from the server", await hasText("Kiosk"));

// ---- responsive and page errors
for (const width of [390, 1280]) {
  await page.setViewportSize({ width, height: 900 });
  const bad = [];
  for (const [sp, id] of [["S-A", "POS004"], ["S-A", "STR001"]]) { await as(505); await go(id, { space: sp }); const o = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); if (o > 1) bad.push(`${id}@${o}`); }
  ok(`no horizontal scroll on the scope screens at ${width}px`, bad.length === 0, bad.join(" "));
}
ok("no page errors", errs.length === 0, errs.join(" | ").slice(0, 300));
console.log(results.join("\n"));
await browser.close(); srv.close(); fs.rmSync(out, { recursive: true, force: true });
const pass = results.filter((r) => r.startsWith("PASS")).length;
console.log(`RESULT: ${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
