// EDU001 -> INS008 School reports; the only API responses in this fixture are synthetic.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL("../../../", import.meta.url)).replaceAll("\\", "/");
const tmp = await mkdtemp(path.join(tmpdir(), "howdi-school-reports-entry-"));
const { createServer } = await import(pathToFileURL(require.resolve("vite")).href);
const { default: react } = await import(pathToFileURL(require.resolve("@vitejs/plugin-react")).href);
let playwright = process.env.PLAYWRIGHT_MODULE || "playwright";
if (path.isAbsolute(playwright)) playwright = pathToFileURL(playwright).href;
const { chromium } = await import(playwright);
const reactDir = path.dirname(require.resolve("react/package.json"));
const reactDomDir = path.dirname(require.resolve("react-dom/package.json"));

await writeFile(path.join(tmp, "index.html"), `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>School reports fixture</title></head><body><div id="root"></div><script type="module" src="/fixture.jsx"></script></body></html>`);
await writeFile(path.join(tmp, "fixture.jsx"), `
import React from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {EDU001,INS008} from '${root}/apps/customer/src/v8/zen/learn/SchoolMore.jsx';
window.actor='principal';window.boundary='session-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';window.current='EDU001';window.calls=[];window.navigation=[];
function api(route,options={}){
 const url=new URL(route,'http://fixture.invalid'),p=url.pathname,method=options.method||'GET';
 window.calls.push({path:p,actor:window.actor,method,headers:options.headers||{}});
 if(p==='/api/v8/org/spaces')return Promise.resolve({spaces:[{code:'SCH-REPORTS',kind:'school',name:'Reports School (fixture)',role:window.actor,role_label:window.actor==='principal'?'Principal':'Head of department'}]});
 if(p==='/api/v8/school/overview')return Promise.resolve({space:'SCH-REPORTS',year:'2026-27',students:84,sections:4,staff:9,fees:{collection:'not_connected'}});
 if(p==='/api/v8/school/reports/attendance')return Promise.resolve({from:null,to:null,sections:[{class:'Class 8',section:'A',marked:10,present:8,late:1,absent:1,excused:0,percent:90}],below_75_percent:[]});
 if(p==='/api/v8/school/reports/marks')return Promise.resolve({assessments:[{code:'ASM-TEST',class:'Class 8',section:'A',subject:'SCI',name:'Unit Test 1',max_marks:50,state:'published',entered:20,scored:19,absent:1,average:38,lowest:20,highest:49,average_percent:76}]});
 if(p==='/api/v8/school/reports/fees'){
   if(window.actor==='hod')return Promise.reject(Object.assign(new Error('Your role cannot read fee reports.'),{status:403,code:'NOT_ALLOWED'}));
   return Promise.resolve({by_status:[{status:'issued',records:2,amount:2500}],by_term:[{term:'Term 1',records:2,open_amount:2500,overdue_records:1}],collection:'Records only — the payment gateway is not connected.'});
 }
 return Promise.reject(Object.assign(new Error('Unexpected synthetic route '+p),{status:500,code:'FIXTURE_UNEXPECTED'}));
}
function context(actor,boundary){return {user:{public_username:actor,full_name:'Synthetic '+actor},sessionBoundary:boundary,authEpoch:boundary,api,requireLogin:()=>{},isLiveInstance:()=>window.boundary===boundary,isCurrentBoundary:(candidate)=>candidate===window.boundary};}
let ctx=context(window.actor,window.boundary),app;
function go(id,params){window.navigation.push({screen:id,params});window.current=id;window.params=params||{};setTimeout(render,0);}
function render(){flushSync(()=>app.render(window.current==='EDU001'?<EDU001 ctx={ctx} back={()=>{}} go={go}/>:<INS008 ctx={ctx} params={window.params} back={()=>{}} go={go}/>));}
app=createRoot(document.getElementById('root'));render();
window.switchActor=(actor,boundary)=>{window.actor=actor;window.boundary=boundary;window.current='EDU001';window.params={};ctx=context(actor,boundary);render();};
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
  page.on("console", (message) => { if (message.type() === "error") pageErrors.push(message.text()); });
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
  await page.goto(origin, { waitUntil: "networkidle" });
  await page.getByText("84 students · 4 sections · 9 staff", { exact: true }).waitFor();
  for (const width of [390, 768, 1280, 1440]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${width}px Institute landing has no horizontal overflow`);
  }

  await page.getByRole("button", { name: /School reports/ }).click();
  await page.getByText(/Class: Class 8/).waitFor();
  let state = await page.evaluate(() => window.fixtureData());
  assert.equal(state.current, "INS008");
  assert.equal(state.navigation.at(-1).screen, "INS008");
  for (const width of [390, 768, 1280, 1440]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${width}px Attendance report has no horizontal overflow`);
  }
  await page.getByRole("radio", { name: "Marks", exact: true }).click();
  await page.getByText("Unit Test 1", { exact: true }).waitFor();
  await page.getByRole("radio", { name: "Fees", exact: true }).click();
  await page.getByText(/Records only — the payment gateway is not connected/).waitFor();
  await page.getByText(/Amount: 2500/).waitFor();
  state = await page.evaluate(() => window.fixtureData());
  assert.ok(["attendance", "marks", "fees"].every((kind) => state.calls.some((call) => call.path === `/api/v8/school/reports/${kind}` && call.actor === "principal" && call.headers["X-HOWDI-Space"] === "SCH-REPORTS")), "each report uses the selected School space");

  // Same school, new signed-in account: fee totals from the principal must not follow an HOD lacking fees.view.
  await page.evaluate(() => window.switchActor("hod", "session-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"));
  await page.getByText("84 students · 4 sections · 9 staff", { exact: true }).waitFor();
  await page.getByRole("button", { name: /School reports/ }).click();
  await page.getByText(/Class: Class 8/).waitFor();
  await page.getByRole("radio", { name: "Fees", exact: true }).click();
  await page.getByText(/doesn.t include this\./i).waitFor();
  assert.equal(await page.getByText(/Amount: 2500/).count(), 0, "principal fee totals do not persist into the HOD session");
  state = await page.evaluate(() => window.fixtureData());
  assert.ok(state.calls.some((call) => call.path === "/api/v8/school/reports/fees" && call.actor === "hod" && call.headers["X-HOWDI-Space"] === "SCH-REPORTS"), "the HOD receives the backend fee authorization response in the same School scope");
  assert.equal(state.calls.some((call) => call.method !== "GET"), false, "reports and navigation perform no writes");
  assert.deepEqual(pageErrors, []);
  console.log("PASS INS008 reports entry browser regression: EDU001 opens existing INS008; attendance, marks and fee report DTOs render using selected School scope; HOD fee 403 is shown without principal totals following the account; 390/768/1280/1440px Institute and attendance reports have no horizontal overflow; zero console/page errors or writes. Synthetic fixture only, not authenticated PostgreSQL acceptance.");
} finally {
  await browser?.close();
  await server.close();
}
