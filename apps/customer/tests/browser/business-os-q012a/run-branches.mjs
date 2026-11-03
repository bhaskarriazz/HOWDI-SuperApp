// Q-012A STR-001 branch capability presentation against the Codex contract (cbe509b): GET /api/v8/org/branches returns
// { space, can_manage, branches }, can_manage = caller holds structure.manage; the read needs structure.view; a refused read has no
// can_manage. The UI shows branch management only for can_manage === true. Mock-backed only (contract double), not a real backend run.
//   PLAYWRIGHT=/opt/node-tools/node_modules/playwright/index.mjs node apps/customer/tests/browser/business-os-q012a/run-branches.mjs
// Accounts in S-A: 101 owner, 606 manager, 707 catalog, 404 seller. 202 owns S-B only.
import { build } from "vite";
import react from "@vitejs/plugin-react";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const out = fs.mkdtempSync(path.join(os.tmpdir(), "bizos-branches-"));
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
const go = async (id, p = {}) => { await page.evaluate(([x, y]) => window.__go(x, y), [id, p]); await page.locator(`[data-testid="${id}"]`).waitFor({ state: "attached", timeout: 8000 }); await wait(400); };
const as = async (uid) => { await page.evaluate((u) => window.__setUser(u), uid); await wait(300); };
const raw = (m, p, sp, b) => page.evaluate(([x, y, z, w]) => window.__raw(x, y, z, w), [m, p, sp, b]);
const hasText = async (t, ms = 4000) => { try { await page.getByText(t).first().waitFor({ state: "visible", timeout: ms }); return true; } catch { return false; } };
const addForm = () => page.getByText("Add a branch").count();
const closeBtns = () => page.getByRole("button", { name: "Close" }).count();
// Each screen check starts from another account so the branch list is fetched again for the account under test.
const view = async (uid) => { await as(uid === 101 ? 606 : 101); await as(uid); await go("STR001", { space: "S-A" }); };

// Contract (server side of the double, read through the same transport the screen uses)
await as(101); const own = await raw("GET", "/api/v8/org/branches", "S-A", null);
ok("contract owner: 200 with can_manage true and the branch list", own.status === 200 && own.body.can_manage === true && Array.isArray(own.body.branches) && own.body.space === "S-A");
await as(606); const mgr = await raw("GET", "/api/v8/org/branches", "S-A", null);
ok("contract manager: 200 with can_manage false and the same list", mgr.status === 200 && mgr.body.can_manage === false && mgr.body.branches.length === own.body.branches.length);
await as(707); const cat = await raw("GET", "/api/v8/org/branches", "S-A", null);
ok("contract catalog: 403 and no can_manage in the refusal", cat.status === 403 && !Object.hasOwn(cat.body, "can_manage"));
await as(202); const cross = await raw("GET", "/api/v8/org/branches", "S-A", null);
ok("contract other organisation: 403 and no can_manage", cross.status === 403 && !Object.hasOwn(cross.body, "can_manage"));
await as(606); ok("contract manager: creating a branch is still refused by the server (403)", (await raw("POST", "/api/v8/org/branches", "S-A", { code: "MGR", name: "Not allowed" })).status === 403);
await as(707); ok("contract catalog: creating a branch is refused by the server (403)", (await raw("POST", "/api/v8/org/branches", "S-A", { code: "CAT", name: "No access" })).status === 403);

// Screen
await view(101);
ok("owner (can_manage true): list, add form and close control shown", (await hasText("Main shop")) && (await addForm()) > 0 && (await closeBtns()) > 0);
await view(606);
ok("manager (can_manage false): list shown", await hasText("Main shop"));
ok("manager (can_manage false): no add form and no close control", (await addForm()) === 0 && (await closeBtns()) === 0);
await view(707);
ok("catalog (denied read): refusal shown in words", await hasText("Your role here doesn't include branches."));
ok("catalog (denied read): no list and no management controls", (await page.getByText("Main shop").count()) === 0 && (await addForm()) === 0 && (await closeBtns()) === 0);
await view(404);
ok("seller (denied read): refusal shown in words, no controls", (await hasText("Your role here doesn't include branches.")) && (await addForm()) === 0 && (await closeBtns()) === 0);

await page.evaluate(() => { window.__omitCanManage = true; });
await view(101);
ok("missing can_manage: owner sees the list but no management controls", (await hasText("Main shop")) && (await addForm()) === 0 && (await closeBtns()) === 0);
await page.evaluate(() => { window.__omitCanManage = false; });
for (const [label, value] of [["string \"true\"", "true"], ["number 1", 1], ["null", null], ["object", { yes: true }], ["array", [true]]]) {
  await page.evaluate((v) => { window.__canManageOverride = v; }, value);
  await view(101);
  ok(`malformed can_manage (${label}): no management controls`, (await hasText("Main shop")) && (await addForm()) === 0 && (await closeBtns()) === 0);
}
await page.evaluate(() => { delete window.__canManageOverride; });
await view(101);
ok("explicit true again: controls return (the override is the only change)", (await addForm()) > 0 && (await closeBtns()) > 0);
ok("no page errors", errs.length === 0, errs.join(" | ").slice(0, 300));
console.log(results.join("\n"));
await browser.close(); srv.close(); fs.rmSync(out, { recursive: true, force: true });
const pass = results.filter((r) => r.startsWith("PASS")).length;
console.log(`RESULT: ${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
