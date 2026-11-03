// Q-012A CRM and organisation-discovery form isolation (contract double through the real UI and the real zenApi transport).
// Typed text, selections and pending saves must not cross an account (A->B) or organisation (X->Y) boundary.
// Late responses are followed by a forced re-render; switch windows are sampled on every animation frame.
// Mock-backed only. Not authenticated HTTP, PostgreSQL, RLS or financial acceptance.
//   PLAYWRIGHT=/opt/node-tools/node_modules/playwright/index.mjs node apps/customer/tests/browser/business-os-q012a/run-crm-scope.mjs
// Accounts: 101 owner of S-A, 404 seller of S-A, 202 owner of S-B, 505 owner of S-A and S-B.
import { build } from "vite";
import react from "@vitejs/plugin-react";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const out = fs.mkdtempSync(path.join(os.tmpdir(), "bizos-crmscope-"));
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
const go = async (id, p = {}) => { last = { id, params: p }; await page.evaluate(([x, y]) => window.__go(x, y), [id, p]); await page.locator(`[data-testid="${id}"]`).waitFor({ state: "attached", timeout: 8000 }); await wait(300); };
const rerender = async (params = last.params) => { await page.evaluate(([x, y]) => window.__go(x, y), [last.id, params]); await wait(250); };
const hasText = async (t, ms = 4000) => { try { await page.getByText(t).first().waitFor({ state: "visible", timeout: ms }); return true; } catch { return false; } };
const raw = (m, p, sp, b) => page.evaluate(([x, y, z, w]) => window.__raw(x, y, z, w), [m, p, sp, b]);
const as = async (uid) => { await page.evaluate((u) => window.__setUser(u), uid); await wait(400); };
const calls = () => page.evaluate(() => window.__calls.filter((c) => !c.test));
const chip = (code) => page.getByRole("button", { name: `Organisation ${code}` });
const form = (title) => page.locator("form").filter({ hasText: title });
const delay = (p, method, ms) => page.evaluate(([a, m, t]) => { window.__delayPath = { path: a, method: m, ms: t }; }, [p, method, ms]);
const inputsContaining = (t) => page.evaluate((x) => [...document.querySelectorAll("input, textarea, select")].filter((i) => String(i.value).includes(x)).length, t);
const startSampling = () => page.evaluate(() => {
  window.__samples = []; window.__sampling = true;
  const tick = () => {
    if (!window.__sampling) return;
    const chips = [...document.querySelectorAll("button[aria-pressed='true']")].map((b) => b.innerText).join("|");
    const values = [...document.querySelectorAll("input, textarea")].map((i) => i.value).join("\u0001");
    window.__samples.push({ user: window.__user, chips, text: document.body.innerText, values });
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
const stopSampling = () => page.evaluate(() => { window.__sampling = false; return window.__samples.slice(); });
const block = async (name, fn) => { try { await fn(); } catch (e) { ok(`block completed without an error: ${name}`, false, String((e && e.message) || e).split("\n")[0].slice(0, 200)); } };

// ---- ORG001 (account level): typed join code, the organisation list and a pending join request across account A -> B
await block("ORG001 typed code", async () => {
  await as(101); await go("ORG001");
  ok("ORG001: account A sees its organisation list", await hasText("Organisation S-A"));
  await page.getByLabel("Organisation code (looks like ORG-ABC234)").fill("ORG-ABC234");
  await startSampling(); await as(202); await wait(800);
  const s = await stopSampling();
  const bFrames = s.filter((x) => x.user === 202);
  ok("ORG001 A->B: no sampled frame on account B lists account A's organisation", bFrames.length > 0 && bFrames.every((x) => !x.text.includes("Organisation S-A")), `frames=${bFrames.length} leaked=${bFrames.filter((x) => x.text.includes("Organisation S-A")).length}`);
  ok("ORG001 A->B: no sampled frame on account B holds account A's typed code", bFrames.every((x) => !x.values.includes("ORG-ABC234")), `leaked=${bFrames.filter((x) => x.values.includes("ORG-ABC234")).length}`);
  ok("ORG001 A->B: account B sees its own organisation", await hasText("Organisation S-B"));
});
await block("ORG001 pending join", async () => {
  await as(101); await go("ORG001");
  await page.getByLabel("Organisation code (looks like ORG-ABC234)").fill("ORG-XYZ789");
  await delay("/api/v8/org/join", "POST", 1500);
  await page.getByRole("button", { name: "Send request" }).click();
  await startSampling(); await as(202); await wait(2500); await rerender();
  const s = await stopSampling();
  const bFrames = s.filter((x) => x.user === 202);
  ok("ORG001 A->B pending: account B never shows account A's 'Request sent.'", bFrames.length > 0 && bFrames.every((x) => !x.text.includes("Request sent.")), `leaked=${bFrames.filter((x) => x.text.includes("Request sent.")).length}`);
  ok("ORG001 A->B pending: account B never shows account A's requested code", bFrames.every((x) => !x.text.includes("ORG-XYZ789")));
  ok("ORG001 A->B pending: account A's request did reach the server", (await calls()).some((c) => c.method === "POST" && c.path === "/api/v8/org/join" && c.user === 101));
});

// ---- CRM002 lead capture across account A -> B (same organisation S-A)
await block("CRM002 account", async () => {
  await as(101); await go("CRM002", { space: "S-A" });
  await form("Capture a lead").getByLabel("Name").fill("Secret lead A");
  await startSampling(); await as(404); await wait(800);
  const s = await stopSampling();
  ok("CRM002 A->B: no sampled frame on account B holds account A's typed lead name", s.filter((x) => x.user === 404).every((x) => !x.values.includes("Secret lead A")));
  ok("CRM002 A->B: account B's form is empty", (await inputsContaining("Secret lead A")) === 0);
  await as(101); await go("CRM002", { space: "S-A" });
  await form("Capture a lead").getByLabel("Name").fill("Late lead A");
  await delay("/api/v8/org/crm/leads", "POST", 1500);
  await form("Capture a lead").getByRole("button", { name: "Save" }).click();
  await startSampling(); await as(404); await wait(2500); await rerender();
  const s2 = await stopSampling();
  ok("CRM002 A->B pending: account B never shows account A's 'Lead saved.'", s2.filter((x) => x.user === 404).every((x) => !x.text.includes("Lead saved.")));
  ok("CRM002 A->B pending: account A's save did reach the server", (await calls()).some((c) => c.method === "POST" && c.path === "/api/v8/org/crm/leads" && c.user === 101));
});

// ---- CRM013 territories across organisation X -> Y (same account 505)
await block("CRM013 org", async () => {
  await as(505); await go("CRM013", { space: "S-A" });
  await form("Add a territory").getByLabel("Name").fill("Draft X only");
  await startSampling(); await chip("S-B").click(); await wait(800);
  const s = await stopSampling();
  const y = s.filter((x) => x.chips.includes("Organisation S-B"));
  ok("CRM013 X->Y: no sampled frame in organisation Y holds X's typed territory name", y.length > 0 && y.every((x) => !x.values.includes("Draft X only")), `frames=${y.length}`);
  ok("CRM013 X->Y: organisation Y's form is empty", (await inputsContaining("Draft X only")) === 0);

  await go("CRM013", { space: "S-A" }); await chip("S-A").click(); await wait(400);
  await form("Add a territory").getByLabel("Name").fill("Late territory X");
  await delay("/api/v8/org/crm2/territories", "POST", 1500);
  await form("Add a territory").getByRole("button", { name: "Save" }).click();
  await startSampling(); await chip("S-B").click(); await wait(2500); await rerender({ space: "S-B" });
  const s2 = await stopSampling();
  const y2 = s2.filter((x) => x.chips.includes("Organisation S-B"));
  ok("CRM013 X->Y pending: organisation Y never shows X's 'Territory added.'", y2.length > 0 && y2.every((x) => !x.text.includes("Territory added.")), `leaked=${y2.filter((x) => x.text.includes("Territory added.")).length}`);
  ok("CRM013 X->Y pending: organisation Y never shows X's territory", y2.every((x) => !x.text.includes("Late territory X")));
  const xt = await raw("GET", "/api/v8/org/crm2/territories", "S-A", null);
  ok("CRM013 X->Y pending: the territory was saved in organisation X only", JSON.stringify(xt.body).includes("Late territory X") && !JSON.stringify((await raw("GET", "/api/v8/org/crm2/territories", "S-B", null)).body).includes("Late territory X"));

  await go("CRM013", { space: "S-A" }); await chip("S-A").click(); await wait(400);
  await form("Add a territory").getByLabel("Name").fill("Draft rapid");
  await chip("S-B").click(); await chip("S-A").click(); await wait(600);
  ok("CRM013 X->Y->X: returning to X starts with an empty form", (await inputsContaining("Draft rapid")) === 0);
});

// ---- CRM014 selection across organisation X -> Y
await block("CRM014 selection", async () => {
  await as(505); await go("CRM014", { space: "S-A" }); await chip("S-A").click(); await wait(400);
  const measure = form("Set a target").getByLabel("Measure");
  const initial = await measure.inputValue();
  const other = initial === "activities" ? "leads_won" : "activities";
  await measure.selectOption(other);
  ok("CRM014: the selection changed in organisation X", (await measure.inputValue()) === other);
  await chip("S-B").click(); await wait(800);
  ok("CRM014 X->Y: organisation Y's selection is back to its default", (await form("Set a target").getByLabel("Measure").inputValue()) === initial, `initial=${initial}`);
});

// ---- CRM rows across X -> Y (useGet stays keyed; regression guard)
await block("CRM rows", async () => {
  await as(505); await go("CRM005", { space: "S-A" }); await chip("S-A").click();
  ok("CRM rows: organisation X's lead is listed", await hasText("Asha Traders"));
  await startSampling(); await chip("S-B").click(); await wait(800);
  const s = await stopSampling();
  ok("CRM rows X->Y: no sampled frame in organisation Y lists X's lead", s.filter((x) => x.chips.includes("Organisation S-B")).every((x) => !x.text.includes("Asha Traders")));
  ok("CRM rows X->Y: organisation Y's own lead is listed", await hasText("Bharat Foods"));
});

ok("no page errors", errs.length === 0, errs.join(" | ").slice(0, 300));
console.log(results.join("\n"));
await browser.close(); srv.close(); fs.rmSync(out, { recursive: true, force: true });
const pass = results.filter((r) => r.startsWith("PASS")).length;
console.log(`RESULT: ${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
