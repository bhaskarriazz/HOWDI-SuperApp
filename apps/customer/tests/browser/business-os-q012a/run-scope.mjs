// Q-012A account and organisation boundaries (contract double through the real UI and the real zenApi transport).
// Reproduction and regression for P1-01 (POS bill pointer restored by a late response) and P1-02 (stale organisation rows).
// Every late response is followed by a forced re-render of the screen, because a module-level pointer is only read on render.
// Every switch window is sampled frame by frame (requestAnimationFrame), so a stale frame is caught even if it is short-lived.
// Mock-backed only. Not authenticated HTTP, PostgreSQL, RLS or financial acceptance.
//   PLAYWRIGHT=/opt/node-tools/node_modules/playwright/index.mjs node apps/customer/tests/browser/business-os-q012a/run-scope.mjs
// Accounts: 101 owner of S-A (owner_a), 404 seller of S-A, 202 owner of S-B (owner_b), 505 owner of S-A and S-B (owner_x).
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
let last = { id: null, params: {} };
const go = async (id, p = {}) => { last = { id, params: p }; await page.evaluate(([x, y]) => window.__go(x, y), [id, p]); await page.locator(`[data-testid="${id}"]`).waitFor({ state: "attached", timeout: 8000 }); await wait(250); };
// Forces a render of the current screen without changing its scope: the module-level pointer is then read again.
// `params` is the organisation the user has selected, so the screen keeps that selection.
const rerender = async (params = last.params) => { await page.evaluate(([x, y]) => window.__go(x, y), [last.id, params]); await wait(250); };
const screen = () => page.locator(".zk").first().evaluate((el) => el.innerText);
const bills = (text) => (text.match(/\bB\d{3}\b/g) || []);
const continueTopCount = () => page.getByRole("button", { name: /^Continue B\d+$/ }).count();
const hasText = async (t, ms = 4000) => { try { await page.getByText(t).first().waitFor({ state: "visible", timeout: ms }); return true; } catch { return false; } };
const raw = (m, p, sp, b) => page.evaluate(([x, y, z, w]) => window.__raw(x, y, z, w), [m, p, sp, b]);
const as = async (uid) => { await page.evaluate((u) => window.__setUser(u), uid); await wait(200); };
const signInAs = async (uid) => { await page.evaluate((u) => window.__signInAs(u), uid); await wait(200); };
const calls = () => page.evaluate(() => window.__calls.filter((c) => !c.test));
const chip = (code) => page.getByRole("button", { name: `Organisation ${code}` });
const form = (title) => page.locator("form").filter({ hasText: title });
const delay = (path, method, ms) => page.evaluate(([p, m, t]) => { window.__delayPath = { path: p, method: m, ms: t }; }, [path, method, ms]);

// Frame sampler. Records, for every animation frame: the signed-in account, the organisation chip that is pressed, the screen text and the probe text.
const startSampling = () => page.evaluate(() => {
  window.__samples = []; window.__sampling = true;
  const tick = () => {
    if (!window.__sampling) return;
    const chips = [...document.querySelectorAll("button[aria-pressed='true']")].map((b) => b.innerText).join("|");
    const zk = document.querySelector(".zk");
    const probe = document.querySelector('[data-testid="PROBE"]');
    window.__samples.push({ user: window.__user, chips, text: zk ? zk.innerText : "", probe: probe ? probe.innerText : "", probeSpace: window.__probeSpace || null });
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
const stopSampling = () => page.evaluate(() => { window.__sampling = false; return window.__samples.slice(); });

// ---- setup: a shift for each cashier at a counter in each organisation (through the same API the screens use)
await as(101); ok("setup: owner A opens a shift at C1 in S-A", (await raw("POST", "/api/v8/org/pos/shift/open", "S-A", { counter: "C1", opening_float_paise: 0 })).status === 201);
await as(202); ok("setup: owner B creates counter C2 in S-B", (await raw("POST", "/api/v8/org/pos/counters", "S-B", { code: "C2", name: "Till B", branch: "MAIN" })).status === 201);
ok("setup: owner B opens a shift at C2 in S-B", (await raw("POST", "/api/v8/org/pos/shift/open", "S-B", { counter: "C2", opening_float_paise: 0 })).status === 201);
await as(505);
ok("setup: owner X opens a shift at C1 in S-A", (await raw("POST", "/api/v8/org/pos/shift/open", "S-A", { counter: "C1", opening_float_paise: 0 })).status === 201);
ok("setup: owner X opens a shift at C2 in S-B", (await raw("POST", "/api/v8/org/pos/shift/open", "S-B", { counter: "C2", opening_float_paise: 0 })).status === 201);

// ---- 1. P1-01 account A -> B while a New bill response is in flight; re-rendered after it arrives; every frame sampled
try {
await as(101); await go("POS004", { space: "S-A" });
await delay("/api/v8/org/pos/bill/new", "POST", 1500);
await startSampling();
await page.getByRole("button", { name: "New bill" }).click();
await as(202); await wait(2500); await rerender();
const s1 = await stopSampling();
const leakAB = s1.filter((s) => s.user === 202).flatMap((s) => bills(s.text));
ok("A->B: no sampled frame on account B shows a bill number", s1.some((s) => s.user === 202) && leakAB.length === 0, `frames=${s1.filter((s) => s.user === 202).length} leaked=${leakAB.join(",")}`);
ok("A->B: after the late response and a re-render, account B shows no Continue control", (await continueTopCount()) === 0);
ok("A->B: account A's request did reach the server (so the check is meaningful)", (await calls()).some((c) => c.method === "POST" && c.path.endsWith("/pos/bill/new") && c.user === 101 && c.space === "S-A"));
await go("POS005", { space: "S-B" });
await page.getByLabel("Name, SKU or barcode").fill("Tea"); await page.getByRole("button", { name: "Search" }).click();
await page.getByRole("button", { name: "Add" }).first().waitFor({ state: "visible", timeout: 4000 });
await page.getByRole("button", { name: "Add" }).first().click(); await wait(300);
ok("A->B: account B cannot add to account A's pointer (refused, no line sent)", await hasText("Start a bill on the New sale screen first."));
ok("A->B: no bill-line request was sent from account B", (await calls()).filter((c) => c.method === "POST" && c.path.endsWith("/pos/bill/line") && c.user === 202).length === 0);

} catch (e) { ok("block completed without an error: 1.", false, String((e && e.message) || e).split("\n")[0].slice(0, 200)); }
// ---- 1b. P1-01 account A -> B -> A quickly, with A's New bill response still in flight
try {
await as(101); await go("POS004", { space: "S-A" });
await delay("/api/v8/org/pos/bill/new", "POST", 1500);
await page.getByRole("button", { name: "New bill" }).click();
await as(202); await as(101); await wait(2500); await rerender();
ok("A->B->A: the returning account A shows no top-level Continue for the late bill", (await continueTopCount()) === 0);

} catch (e) { ok("block completed without an error: 1b.", false, String((e && e.message) || e).split("\n")[0].slice(0, 200)); }
// ---- 2. P1-01 organisation X -> Y while a New bill response is in flight (same account), frames sampled
try {
await as(505); await go("POS004", { space: "S-A" });
await delay("/api/v8/org/pos/bill/new", "POST", 1500);
await page.getByRole("button", { name: "New bill" }).click();
await startSampling();
await chip("S-B").click(); await wait(2500); await rerender({ space: "S-B" });
const s2 = await stopSampling();
const yFrames = s2.filter((s) => s.chips.includes("Organisation S-B"));
const leakXY = yFrames.flatMap((s) => bills(s.text));
ok("X->Y: no sampled frame with organisation Y selected shows a bill number", yFrames.length > 0 && leakXY.length === 0, `frames=${yFrames.length} leaked=${leakXY.join(",")}`);
ok("X->Y: organisation Y is the one selected", (await chip("S-B").getAttribute("aria-pressed")) === "true");
ok("X->Y: after the late response and a re-render, no Continue control carries over", (await continueTopCount()) === 0);
await go("POS005", { space: "S-B" });
await page.getByLabel("Name, SKU or barcode").fill("Tea"); await page.getByRole("button", { name: "Search" }).click();
await page.getByRole("button", { name: "Add" }).first().waitFor({ state: "visible", timeout: 4000 });
await page.getByRole("button", { name: "Add" }).first().click(); await wait(300);
ok("X->Y: organisation Y cannot add to organisation X's pointer", await hasText("Start a bill on the New sale screen first."));

} catch (e) { ok("block completed without an error: 2.", false, String((e && e.message) || e).split("\n")[0].slice(0, 200)); }
// ---- 3. P1-01 Continue on a draft in organisation X, switching to Y while the bill loads
try {
await go("POS004", { space: "S-A" }); await chip("S-A").click(); await wait(400);
await page.getByRole("button", { name: "New bill" }).click(); await wait(400);
const xBill = bills(await screen())[0];
ok("X: a draft bill exists in organisation X before the switch", !!xBill, xBill || "");
await page.getByRole("button", { name: "Switch bill" }).click(); await wait(300);
await delay("/api/v8/org/pos/bill", "GET", 1500);
await startSampling();
await page.getByRole("button", { name: "Continue", exact: true }).first().click();
await chip("S-B").click(); await wait(2500); await rerender({ space: "S-B" });
const s3 = await stopSampling();
const leakCont = s3.filter((s) => s.chips.includes("Organisation S-B")).flatMap((s) => bills(s.text));
ok("Continue X->Y: no sampled frame in organisation Y shows organisation X's bill", leakCont.length === 0, leakCont.join(","));
ok("Continue X->Y: no Continue control for organisation X's bill in Y", (await continueTopCount()) === 0);

} catch (e) { ok("block completed without an error: 3.", false, String((e && e.message) || e).split("\n")[0].slice(0, 200)); }
// ---- 4. P1-02 / P1-01 rapid X -> Y -> X with slow reads, every frame sampled
try {
await page.evaluate(() => { window.__delayMs = 300; });
await startSampling();
await chip("S-A").click(); await chip("S-B").click(); await chip("S-A").click();
await wait(1500);
await page.evaluate(() => { window.__delayMs = 0; });
const s4 = await stopSampling();
ok("X->Y->X: organisation X is selected again", (await chip("S-A").getAttribute("aria-pressed")) === "true");
const afterRapid = await screen();
ok("X->Y->X: X's own draft list is shown (the server's row)", /\bB\d{3} · /.test(afterRapid) && !afterRapid.includes("Tea"));
ok("X->Y->X: the device pointer was dropped by the scope change (no top-level Continue)", (await continueTopCount()) === 0);
const yLeak4 = s4.filter((s) => s.chips.includes("Organisation S-B")).flatMap((s) => bills(s.text));
ok("X->Y->X: no sampled frame in organisation Y shows organisation X's bill numbers", yLeak4.length === 0, yLeak4.join(","));

} catch (e) { ok("block completed without an error: 4.", false, String((e && e.message) || e).split("\n")[0].slice(0, 200)); }
// ---- 5. Errors and retries in the open-bills list
try {
await page.evaluate(() => { window.__failNext = { match: "/pos/bills", status: 500 }; });
await go("POS004", { space: "S-A" });
ok("error: the open-bills list shows its own error", await hasText("Your open bills didn't load."));
await page.getByText("Try again").first().click({ timeout: 3000 }).catch(() => {}); await wait(400);
ok("retry: the open-bills list loads after Try again", /\bB\d{3} · /.test(await screen()));

} catch (e) { ok("block completed without an error: 5.", false, String((e && e.message) || e).split("\n")[0].slice(0, 200)); }
// ---- 6. Sign-out and sign-in: a late response in flight across sign-out cannot restore the pointer
try {
await as(505); await go("POS004", { space: "S-A" });
await page.getByRole("button", { name: "New bill" }).click(); await wait(400);
const signed = bills(await screen())[0];
ok("sign-out: a bill is open before sign-out", !!signed, signed || "");
await delay("/api/v8/org/pos/bill/new", "POST", 1500);
await page.getByRole("button", { name: "Switch bill" }).click(); await wait(200);
await page.getByRole("button", { name: "New bill" }).click();
await page.evaluate(() => document.getElementById("out").click()); await wait(200);
ok("sign-out: the screen shows the sign-in state", await hasText("Sign in to see your organisation"));
await wait(1700);
await signInAs(505); await go("POS004", { space: "S-A" }); await rerender();
ok("sign-out with a late response: no Continue control for the signed-out bill", (await continueTopCount()) === 0);
ok("sign-out then sign-in: the server draft is still listed", (await screen()).includes(signed));

} catch (e) { ok("block completed without an error: 6.", false, String((e && e.message) || e).split("\n")[0].slice(0, 200)); }
// ---- 7. P1-02 stale rows: a render never receives the other organisation's rows, and no sampled frame shows them
try {
await as(505); await go("STR002", { space: "S-A" });
ok("stale rows: S-A's stock is shown first", await hasText("Rice 1kg"));
await startSampling();
await chip("S-B").click(); await wait(800);
const s7 = await stopSampling();
const rowsInB = s7.filter((s) => s.chips.includes("Organisation S-B") && s.text.includes("Rice 1kg")).length;
ok("stale rows (chip switch): no sampled frame with organisation B selected shows A's rows", rowsInB === 0, `frames=${rowsInB}`);
ok("stale rows (chip switch): organisation B's own stock is shown", await hasText("Tea"));

await as(505); await go("PROBE", { space: "S-A" }); await wait(500);
await page.evaluate(() => { window.__probe = []; });
await startSampling();
await go("PROBE", { space: "S-B" }); await wait(300);
await go("PROBE", { space: "S-A" }); await wait(300);
await go("PROBE", { space: "S-B" }); await wait(500);
const s7b = await stopSampling();
const probe = await page.evaluate(() => window.__probe.slice());
const staleRenders = probe.filter((e) => (e.space === "S-B" && e.hasRice) || (e.space === "S-A" && e.hasTea)).length;
ok("render probe A->B->A->B: no render was handed the other organisation's rows", staleRenders === 0, `renders=${probe.length} stale=${staleRenders}`);
const staleFrames = s7b.filter((s) => (s.probeSpace === "S-B" && s.probe.includes("Rice")) || (s.probeSpace === "S-A" && s.probe.includes("Tea"))).length;
ok("sampled frames A->B->A->B: no frame showed the other organisation's rows under the selected one", staleFrames === 0, `frames=${s7b.length} stale=${staleFrames}`);

} catch (e) { ok("block completed without an error: 7.", false, String((e && e.message) || e).split("\n")[0].slice(0, 200)); }
// ---- 8. STR-001: branch controls depend only on the server's can_manage
try {
await as(101); await go("STR001", { space: "S-A" });
ok("STR-001 owner: branch list shows MAIN", await hasText("Main shop"));
ok("STR-001 owner: add-branch form appears when can_manage is true", await hasText("Add a branch"));
ok("STR-001 owner: close control appears when can_manage is true", (await page.getByRole("button", { name: "Close" }).count()) > 0);
await as(404); await go("STR001", { space: "S-A" });
ok("STR-001 seller: the read is refused in words (no structure.view, as the backend grants)", await hasText("Your role here doesn't include branches.") && (await page.getByText("Main shop").count()) === 0);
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

} catch (e) { ok("block completed without an error: 8.", false, String((e && e.message) || e).split("\n")[0].slice(0, 200)); }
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
