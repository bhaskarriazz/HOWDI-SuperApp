// Focused synthetic-browser regressions for the existing authenticated BZ01 vendor flow.
// The production React component is mounted unchanged. No real account, API, or database is used.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL("../../../", import.meta.url)).replaceAll("\\", "/");
const tmp = await mkdtemp(path.join(tmpdir(), "howdi-vendor-session-"));
const evidence = path.resolve(process.env.EVIDENCE_DIR || path.join(tmp, "evidence"));
await mkdir(evidence, { recursive: true });
const { createServer } = await import(pathToFileURL(require.resolve("vite")).href);
const { default: react } = await import(pathToFileURL(require.resolve("@vitejs/plugin-react")).href);
let playwright = process.env.PLAYWRIGHT_MODULE || "playwright";
if (path.isAbsolute(playwright)) playwright = pathToFileURL(playwright).href;
const { chromium } = await import(playwright);
const reactDir = path.dirname(require.resolve("react/package.json"));
const reactDomDir = path.dirname(require.resolve("react-dom/package.json"));

await writeFile(path.join(tmp, "index.html"), `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Vendor application fixture</title></head><body><div id="root"></div><script type="module" src="/fixture.jsx"></script></body></html>`);
await writeFile(path.join(tmp, "fixture.jsx"), `
import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { BZ01 } from '${root}/apps/customer/src/v8/zen/roles/ZenBizA.jsx';
import '${root}/apps/customer/src/howdi-theme-v8.css';
import '${root}/apps/customer/src/v8/zen/zen-kit.css';
let account='a', epoch=1, boundary='fixture-a-1';
const root=createRoot(document.getElementById('root'));
function makeCtx(){
  const origin={account,epoch,boundary};
  return {
    user:origin.account?{public_username:origin.account}:null,
    authPhase:origin.account?'signed_in':'signed_out', authReason:origin.account?'login':'logout',
    sessionBoundary:origin.account?origin.boundary:null, authEpoch:origin.epoch, apiBase:location.origin,
    isLiveInstance:()=>Boolean(origin.account&&account===origin.account&&boundary===origin.boundary),
    isCurrentBoundary:(b)=>Boolean(origin.account&&account===origin.account&&boundary===origin.boundary&&b===origin.boundary),
    isLiveGuest:()=>Boolean(!origin.account&&!account&&epoch===origin.epoch),
    api:async(path,options={})=>{
      const response=await fetch(path,{method:options.method||'GET',headers:{'content-type':'application/json',authorization:origin.account?'Bearer SYNTHETIC-'+origin.account:''},...(options.body?{body:options.body}:{})});
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw Object.assign(new Error(data.message||'Request failed'),{status:response.status});
      return data;
    },
    requireLogin:()=>window.loginRequired=(window.loginRequired||0)+1,
    openArea:()=>{}, openZen:()=>{}, area:'shop', exit:()=>{}, hasExit:false,
  };
}
function render(){flushSync(()=>root.render(<BZ01 key={account+':'+epoch+':'+boundary} ctx={makeCtx()} go={()=>{}} back={()=>{}} replace={()=>{}} say={()=>{}}/>));}
window.fixture={switch(next){account=next;epoch++;boundary=(next||'guest')+'-'+epoch;render();},render};
render();
`);

const server = await createServer({ configFile: false, root: tmp, plugins: [react()], resolve: { alias: { react: reactDir, "react-dom": reactDomDir } }, server: { host: "127.0.0.1", port: 0, fs: { allow: [root, tmp, reactDir, reactDomDir] } }, logLevel: "error" });
let browser;
const results = [];
const record = (name, pass, extra = {}) => results.push({ name, pass, ...extra });
const response = (route, body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

try {
  await server.listen();
  const base = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ["--no-sandbox"] });

  // A delayed Account A draft must not overwrite the current Account B draft.
  {
    const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
    page.setDefaultTimeout(10000);
    const pageErrors = [];
    const seenRequests = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    let releaseA;
    let sawA;
    const aSeen = new Promise((resolve) => { sawA = resolve; });
    await page.route("**/api/**", async (route) => {
      const req = route.request();
      const account = req.headers().authorization?.endsWith("-b") ? "b" : "a";
      const pathname = new URL(req.url()).pathname;
      seenRequests.push({ account, pathname, method: req.method() });
      if (pathname === "/api/my-howdi/roles") return response(route, { roles: [] });
      if (pathname === "/api/vendor/me") return response(route, { vendor: null });
      if (pathname === "/api/onboarding/vendor/draft") {
        if (account === "a") {
          sawA();
          await new Promise((resolve) => { releaseA = resolve; });
          return response(route, { draft: { role: "vendor", step: 1, updatedAt: "2026-11-28T10:00:00Z", fields: { businessName: "PRIVATE_A_SHOP" } } });
        }
        return response(route, { draft: { role: "vendor", step: 1, updatedAt: "2026-11-28T11:00:00Z", fields: { businessName: "PRIVATE_B_SHOP" } } });
      }
      return response(route, { status: "success" });
    });
    await page.goto(base);
    await aSeen;
    await page.getByRole("status").getByText("Checking your saved shop application…").waitFor();
    assert.equal(await page.getByRole("button", { name: "Continue", exact: true }).count(), 0, "form stays hidden while the saved draft is loading");
    await page.evaluate(() => fixture.switch("b"));
    await page.getByPlaceholder("e.g. Lakshmi's Stitches").waitFor();
    await page.waitForFunction(() => document.querySelector('input[placeholder="e.g. Lakshmi\'s Stitches"]')?.value === "PRIVATE_B_SHOP");
    releaseA();
    await page.waitForTimeout(80);
    assert.equal(await page.getByPlaceholder("e.g. Lakshmi's Stitches").inputValue(), "PRIVATE_B_SHOP");
    assert.equal(await page.getByText("PRIVATE_A_SHOP", { exact: false }).count(), 0);
    assert.deepEqual(pageErrors, []);
    assert(seenRequests.some((request) => request.account === "a" && request.pathname === "/api/onboarding/vendor/draft"));
    assert(seenRequests.some((request) => request.account === "b" && request.pathname === "/api/onboarding/vendor/draft"));
    record("Account A late draft cannot replace Account B; saved application loads before editing", true);
    await page.close();
  }

  // Draft load outage is explicit and retryable; no submit can be sent before the status read succeeds.
  {
    const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
    let draftGets = 0;
    const writes = [];
    await page.route("**/api/**", async (route) => {
      const req = route.request();
      const pathname = new URL(req.url()).pathname;
      if (req.method() !== "GET") writes.push({ pathname, method: req.method() });
      if (pathname === "/api/my-howdi/roles") return response(route, { roles: [] });
      if (pathname === "/api/vendor/me") return response(route, { vendor: null });
      if (pathname === "/api/onboarding/vendor/draft") {
        draftGets += 1;
        if (draftGets === 1) return response(route, { status: "error", message: "Synthetic draft service outage" }, 503);
        return response(route, { draft: { role: "vendor", step: 2, updatedAt: "2026-11-28T11:00:00Z", fields: { businessName: "Recovered shop", pickup: "Synthetic pickup address" } } });
      }
      return response(route, { status: "success" });
    });
    await page.goto(base);
    await page.getByText(/We couldn't load your saved application/).waitFor();
    assert.equal(await page.getByRole("button", { name: "Continue", exact: true }).count(), 0);
    assert.equal(writes.length, 0);
    await page.getByRole("button", { name: "Try again", exact: true }).click();
    await page.getByPlaceholder("House, street, area, pincode").waitFor();
    assert.equal(await page.getByPlaceholder("House, street, area, pincode").inputValue(), "Synthetic pickup address");
    await page.locator('[data-testid="BZ01"] button').filter({ hasText: /^Back$/ }).last().click();
    assert.equal(await page.getByPlaceholder("e.g. Lakshmi's Stitches").inputValue(), "Recovered shop");
    record("Draft load failure is visible, retry restores server draft, and no write occurs while unavailable", draftGets === 2 && writes.length === 0, { draftGets, writes: writes.length });
    await page.close();
  }

  // Existing server status prevents duplicate submissions.
  {
    const page = await browser.newPage({ viewport: { width: 768, height: 980 } });
    await page.route("**/api/**", async (route) => {
      const pathname = new URL(route.request().url()).pathname;
      if (pathname === "/api/my-howdi/roles") return response(route, { roles: [{ code: "VENDOR", status: "PENDING", onboardingState: "SUBMITTED" }] });
      if (pathname === "/api/vendor/me") return response(route, { vendor: null });
      if (pathname === "/api/onboarding/vendor/draft") return response(route, { draft: { role: "vendor", step: 1, updatedAt: null, fields: {} } });
      return response(route, { status: "success" });
    });
    await page.goto(base);
    await page.getByText("Application in review", { exact: true }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Send application", exact: true }).count(), 0);
    record("Server-pending seller application cannot be duplicated", true);
    await page.close();
  }

  {
    const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
    let writes = 0;
    await page.route("**/api/**", async (route) => {
      const pathname = new URL(route.request().url()).pathname;
      if (route.request().method() !== "GET") writes += 1;
      if (pathname === "/api/my-howdi/roles") return response(route, { status: "success" });
      if (pathname === "/api/vendor/me") return response(route, { vendor: null });
      if (pathname === "/api/onboarding/vendor/draft") return response(route, { draft: { role: "vendor", step: 1, updatedAt: null, fields: {} } });
      return response(route, { status: "success" });
    });
    await page.goto(base);
    await page.getByText(/couldn't confirm whether a shop application already exists/).waitFor();
    assert.equal(await page.getByRole("button", { name: "Continue", exact: true }).count(), 0);
    assert.equal(writes, 0);
    record("Malformed current-role response fails closed and sends no application write", true);
    await page.close();
  }

  for (const width of [390, 768, 1280, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 980 } });
    const writes = [];
    await page.route("**/api/**", async (route) => {
      const req = route.request();
      const pathname = new URL(req.url()).pathname;
      if (req.method() !== "GET") writes.push({ pathname, method: req.method(), body: req.postDataJSON() });
      if (pathname === "/api/my-howdi/roles") return response(route, { roles: [] });
      if (pathname === "/api/vendor/me") return response(route, { vendor: null });
      if (pathname === "/api/onboarding/vendor/draft") return response(route, { draft: { role: "vendor", step: 1, updatedAt: null, fields: {} } });
      return response(route, { status: "success" });
    });
    await page.goto(base);
    await page.getByPlaceholder("e.g. Lakshmi's Stitches").waitFor();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
    await page.screenshot({ path: path.join(evidence, `vendor-application-${width}.png`), fullPage: true });
    record(`BZ01 existing design fits ${width}px without horizontal overflow`, !overflow, { overflow });
    await page.getByPlaceholder("e.g. Lakshmi's Stitches").fill("Synthetic shop");
    await page.getByLabel("Your name", { exact: true }).fill("Synthetic applicant");
    await page.getByLabel(/Phone/).fill("9000000000");
    await page.getByLabel("City", { exact: true }).fill("Synthetic city");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByText("Where do orders leave from?", { exact: true }).waitFor();
    assert.equal(writes.length, 1);
    assert.equal(writes[0].pathname, "/api/onboarding/vendor/draft");
    assert.equal(writes[0].method, "PUT");
    assert.equal(writes[0].body.step, 2);
    assert.equal(writes[0].body.fields.businessName, "Synthetic shop");
    record(`BZ01 saves draft progress through the existing authenticated API at ${width}px`, true);
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}

await writeFile(path.join(evidence, "results.json"), JSON.stringify(results, null, 2));
const failed = results.filter((r) => !r.pass);
console.log(JSON.stringify({ pass: results.length - failed.length, fail: failed.length, results }, null, 2));
if (failed.length) process.exitCode = 1;
