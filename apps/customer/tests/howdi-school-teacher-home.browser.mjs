// CA03 mounted teacher workspace with synthetic School API responses only.
// This checks the actual React screen, the scoped /me/classes read, account switching, and narrow layouts.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL("../../../", import.meta.url)).replaceAll("\\", "/");
const tmp = await mkdtemp(path.join(tmpdir(), "howdi-school-ca03-"));
const { createServer } = await import(pathToFileURL(require.resolve("vite")).href);
const { default: react } = await import(pathToFileURL(require.resolve("@vitejs/plugin-react")).href);
let playwright = process.env.PLAYWRIGHT_MODULE || "playwright";
if (path.isAbsolute(playwright)) playwright = pathToFileURL(playwright).href;
const { chromium } = await import(playwright);
const reactDir = path.dirname(require.resolve("react/package.json"));
const reactDomDir = path.dirname(require.resolve("react-dom/package.json"));

await writeFile(path.join(tmp, "index.html"), `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>CA03 teacher fixture</title></head><body><div id="root"></div><script type="module" src="/fixture.jsx"></script></body></html>`);
await writeFile(path.join(tmp, "fixture.jsx"), `
import React from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {CA03} from '${root}/apps/customer/src/v8/zen/learn/SchoolScreens.jsx';
window.calls=[]; window.actor='A'; window.pendingA=null; window.delayNextA=false; window.routes=[];
const data={
 A:{classes:[
   {year:'2026-27',class:'Class 8',section:'A',is_class_teacher:true,students:42},
   {year:'2025-26',class:'Class 8',section:'A',is_class_teacher:false,students:38},
 ],subjects:[{class:'Class 8',section:'A',subject:'MATH'},{class:'Class 8',section:'A',subject:'SCI'}]},
 B:{classes:[{year:'2026-27',class:'Class 10',section:'C',is_class_teacher:false,students:27}],subjects:[{class:'Class 10',section:'C',subject:'BIO'}]},
};
function api(route,options={}){
 const url=new URL(route,'http://fixture.invalid'), path=url.pathname;
 window.calls.push({path,actor:window.actor,headers:options.headers||{},method:options.method||'GET'});
 if(path==='/api/v8/org/spaces')return Promise.resolve({spaces:[{code:'SCH-SHARED',kind:'school',name:'Shared School (fixture)'}]});
 if(path==='/api/v8/school/me/classes'){
   if(window.actor==='A'&&window.delayNextA){window.delayNextA=false;return new Promise(resolve=>{window.pendingA=()=>resolve(data.A);});}
   return Promise.resolve(data[window.actor]);
 }
 return Promise.reject(Object.assign(new Error('Unexpected synthetic route '+path),{status:500,code:'FIXTURE_UNEXPECTED'}));
}
function context(actor,boundary){return {user:{full_name:'Synthetic '+actor},sessionBoundary:boundary,authEpoch:boundary,api,requireLogin:()=>{},openArea:()=>{},openZen:()=>{}};}
let ctx=context('A','account-a');const app=createRoot(document.getElementById('root'));
function render(){flushSync(()=>app.render(<CA03 ctx={ctx} back={()=>{}} go={(...args)=>window.routes.push(args)}/>));}
window.switchSession=(actor,boundary)=>{window.actor=actor;ctx=context(actor,boundary);render();};
window.releaseA=()=>window.pendingA?.();
window.fixtureData=()=>({calls:window.calls,routes:window.routes,actor:window.actor});
window.addEventListener('error',e=>{window.fixtureError=e.message;});render();window.fixtureReady=true;
`);

const server = await createServer({ configFile: false, root: tmp, plugins: [react()], resolve: { alias: { react: reactDir, "react-dom": reactDomDir } }, server: { host: "127.0.0.1", port: 0, fs: { allow: [root, tmp, reactDir, reactDomDir] } }, logLevel: "error" });
let browser;
try {
  await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium", headless: true, args: ["--no-sandbox"] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
  await page.goto(origin, { waitUntil: "networkidle" });
  await page.getByText("2026-27 · 42 students · Class teacher", { exact: true }).waitFor();
  await page.getByText("2025-26 · 38 students · Subject teacher", { exact: true }).waitFor();
  await page.getByText("MATH · Class 8 A", { exact: true }).waitFor();
  await page.getByText("The subject-assignment response has no academic year", { exact: false }).waitFor();
  for (const label of ["Mark attendance", "Homework and assignments", "Study notes and exam prep", "Timetable"]) await page.getByText(label, { exact: true }).waitFor();
  const first = await page.evaluate(() => window.fixtureData());
  assert.ok(first.calls.some((call) => call.path === "/api/v8/school/me/classes" && call.actor === "A" && call.headers["X-HOWDI-Space"] === "SCH-SHARED"), "CA03 reads only the selected school's server-scoped assignments");
  assert.equal(first.calls.some((call) => call.method !== "GET"), false, "the teacher overview is read-only");

  // Account A -> B uses the same School while A has a delayed response in flight.
  await page.evaluate(() => { window.delayNextA=true; window.switchSession("A","account-a-next"); });
  await page.waitForFunction(() => window.fixtureData().calls.filter((call) => call.path === "/api/v8/school/me/classes" && call.actor === "A").length >= 2 && window.pendingA);
  await page.evaluate(() => window.switchSession("B","account-b"));
  await page.getByText("2026-27 · 27 students · Subject teacher", { exact: true }).waitFor();
  assert.equal(await page.getByText("Class 8 · Section A", { exact: true }).count(), 0, "Account B never sees Account A class rows");
  await page.evaluate(() => window.releaseA());
  await page.waitForTimeout(100);
  assert.equal(await page.getByText("Class 8 · Section A", { exact: true }).count(), 0, "a delayed Account A response cannot restore its rows after the switch");
  assert.ok((await page.evaluate(() => window.fixtureData())).calls.filter((call) => call.path === "/api/v8/school/me/classes" && call.actor === "B").every((call) => call.headers["X-HOWDI-Space"] === "SCH-SHARED"), "Account B request retains the same selected School scope");

  for (const width of [390, 768, 1280, 1440]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${width}px has no horizontal overflow`);
  }
  assert.deepEqual(pageErrors, []);
  const final = await page.evaluate(() => window.fixtureData());
  assert.equal(final.calls.filter((call) => call.method !== "GET").length, 0);
  console.log("PASS CA03 synthetic browser regression: assigned classes/subjects render from the existing API; academic years remain distinct; Account A→B same-school isolation rejects a delayed A response; existing teaching links remain; 390/768/1280/1440px layouts have no horizontal overflow; 0 browser errors. Synthetic fixture only, not authenticated PostgreSQL acceptance.");
} finally {
  await browser?.close();
  await server.close();
}
