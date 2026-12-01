// School-to-audit entry path using the existing ORG017 screen and synthetic responses only.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL("../../../", import.meta.url)).replaceAll("\\", "/");
const tmp = await mkdtemp(path.join(tmpdir(), "howdi-school-audit-entry-"));
const { createServer } = await import(pathToFileURL(require.resolve("vite")).href);
const { default: react } = await import(pathToFileURL(require.resolve("@vitejs/plugin-react")).href);
let playwright = process.env.PLAYWRIGHT_MODULE || "playwright";
if (path.isAbsolute(playwright)) playwright = pathToFileURL(playwright).href;
const { chromium } = await import(playwright);
const reactDir = path.dirname(require.resolve("react/package.json"));
const reactDomDir = path.dirname(require.resolve("react-dom/package.json"));

await writeFile(path.join(tmp, "index.html"), `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>School audit fixture</title></head><body><div id="root"></div><script type="module" src="/fixture.jsx"></script></body></html>`);
await writeFile(path.join(tmp, "fixture.jsx"), `
import React from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {EDU001} from '${root}/apps/customer/src/v8/zen/learn/SchoolMore.jsx';
import {ORG017} from '${root}/apps/customer/src/v8/zen/home/extra/org.jsx';
window.actor='principal';window.calls=[];window.navigation=[];window.current='EDU001';window.params={};
function api(route,options={}){
 const url=new URL(route,'http://fixture.invalid'),p=url.pathname;
 window.calls.push({path:p,search:url.search,actor:window.actor,method:options.method||'GET',headers:options.headers||{}});
 if(p==='/api/v8/org/spaces')return Promise.resolve({spaces:[{code:'SCH-SHARED',kind:'school',name:'Shared School (fixture)',role:window.actor,role_label:window.actor==='principal'?'Principal':'Head of department'}]});
 if(p==='/api/v8/school/overview')return Promise.resolve({space:'SCH-SHARED',year:'2026-27',students:84,sections:4,staff:9,fees:{collection:'not_connected'}});
 if(p==='/api/v8/org/audit'){
   if(window.actor==='hod')return Promise.reject(Object.assign(new Error('Your role cannot do this.'),{status:403,code:'NOT_ALLOWED'}));
   return Promise.resolve({space:'SCH-SHARED',chain:{ok:true,count:2},more:false,events:[{seq:'2',at:'2026-12-01T00:00:00.000Z',action:'school.timetable_set',subject_type:'section',by:'@principal',role:null}]});
 }
 return Promise.reject(Object.assign(new Error('Unexpected synthetic route '+p),{status:500,code:'FIXTURE_UNEXPECTED'}));
}
let ctx,app;
function render(){flushSync(()=>app.render(window.current==='EDU001'
 ? <EDU001 ctx={ctx} back={()=>{}} go={()=>{}} />
 : <ORG017 ctx={ctx} params={window.params} back={()=>{}} />));}
function context(actor,boundary){return {user:{public_username:actor,full_name:'Synthetic '+actor},sessionBoundary:boundary,authEpoch:boundary,api,requireLogin:()=>{},openArea:()=>{},isLiveInstance:()=>window.boundary===boundary,isCurrentBoundary:(candidate)=>candidate===window.boundary,openZen:(area,screen,params)=>{
 window.navigation.push({area,screen,params});
 if(area==='home'&&screen==='ORG017'){window.current='ORG017';window.params=params||{};setTimeout(render,0);}
}};}
window.boundary='session-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';ctx=context('principal',window.boundary);app=createRoot(document.getElementById('root'));render();
window.switchToSchool=(actor,boundary)=>{window.actor=actor;window.boundary=boundary;window.current='EDU001';window.params={};ctx=context(actor,boundary);render();};
window.fixtureData=()=>({calls:window.calls,navigation:window.navigation,current:window.current,actor:window.actor});
window.addEventListener('error',e=>{window.fixtureError=e.message;});window.fixtureReady=true;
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
  await page.getByText("84 students · 4 sections · 9 staff", { exact: true }).waitFor();
  await page.getByRole("button", { name: /Audit activity/ }).waitFor();
  for (const width of [390, 768, 1280, 1440]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${width}px School landing has no horizontal overflow`);
  }
  await page.getByRole("button", { name: /Audit activity/ }).click();
  await page.waitForTimeout(500);
  await page.getByText("The record is intact: 2 events checked and none altered.", { exact: true }).waitFor();
  await page.getByText("@principal School timetable set", { exact: true }).waitFor();
  let state = await page.evaluate(() => window.fixtureData());
  assert.deepEqual(state.navigation.at(-1), { area: "home", screen: "ORG017", params: { space: "SCH-SHARED" } }, "the School entry opens the existing audit screen with the selected Space");
  assert.ok(state.calls.some((call) => call.path === "/api/v8/school/overview" && call.headers["X-HOWDI-Space"] === "SCH-SHARED"));
  assert.ok(state.calls.some((call) => call.path === "/api/v8/org/audit" && call.actor === "principal" && call.headers["X-HOWDI-Space"] === "SCH-SHARED"), "the existing audit endpoint is called in the selected School scope");

  // A different member of the same School can reach the page, but the server's 403 is shown without exposing the prior principal's event.
  await page.evaluate(() => window.switchToSchool("hod","session-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"));
  await page.getByText("84 students · 4 sections · 9 staff", { exact: true }).waitFor();
  await page.getByRole("button", { name: /Audit activity/ }).click();
  await page.getByText("Your role here doesn't include audit activity.", { exact: true }).waitFor();
  assert.equal(await page.getByText("@principal School timetable set", { exact: true }).count(), 0, "a member without audit.view sees no previous audit rows");
  state = await page.evaluate(() => window.fixtureData());
  assert.ok(state.calls.some((call) => call.path === "/api/v8/org/audit" && call.actor === "hod" && call.headers["X-HOWDI-Space"] === "SCH-SHARED"), "the denied request remains server-scoped to the same School");
  assert.equal(state.calls.some((call) => call.method !== "GET"), false, "the entry and audit view perform no writes");
  assert.deepEqual(pageErrors, []);
  console.log("PASS School audit entry browser regression: EDU001 opens existing ORG017 with the selected School; principal event and chain state render; same-school HOD receives the backend 403 with no audit rows; 390/768/1280/1440px landing checks pass; zero browser errors or writes. Synthetic fixture only, not authenticated PostgreSQL acceptance.");
} finally {
  await browser?.close();
  await server.close();
}
