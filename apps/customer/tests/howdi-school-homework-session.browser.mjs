// EDU016 account/session isolation with both accounts in the same school.
//   PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node apps/customer/tests/howdi-school-homework-session.browser.mjs
// Uses synthetic responses only; this is not authenticated or PostgreSQL acceptance.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL("../../../", import.meta.url)).replaceAll("\\", "/");
const tmp = await mkdtemp(path.join(tmpdir(), "howdi-homework-session-"));
const { createServer } = await import(pathToFileURL(require.resolve("vite")).href);
const { default: react } = await import(pathToFileURL(require.resolve("@vitejs/plugin-react")).href);
let playwright = process.env.PLAYWRIGHT_MODULE || "/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs";
if (path.isAbsolute(playwright)) playwright = pathToFileURL(playwright).href;
const { chromium } = await import(playwright);
const reactDir = path.dirname(require.resolve("react/package.json"));
const reactDomDir = path.dirname(require.resolve("react-dom/package.json"));

await writeFile(path.join(tmp, "index.html"), `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>EDU016 account switch fixture</title></head><body><div id="root"></div><script type="module" src="/fixture.jsx"></script></body></html>`);
await writeFile(path.join(tmp, "fixture.jsx"), `
import React, {useEffect, useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {EDU016} from '${root}/apps/customer/src/v8/zen/learn/SchoolMore.jsx';
window.calls=[];window.rows=[
 {admission_no:'ADM-101',name:'Student One',status:'returned',late:false,body:'A-only student work',feedback:'A-only teacher feedback',submitted_at:'2026-11-30T09:00:00.000Z'},
 {admission_no:'ADM-102',name:'Student Two',status:'submitted',late:false,body:'A-only second submission',feedback:'',submitted_at:'2026-11-30T09:15:00.000Z'},
 {admission_no:'ADM-103',name:'Student Three',status:'submitted',late:false,body:'A-only third submission',feedback:'',submitted_at:'2026-11-30T09:30:00.000Z'}
];
const homeworkCode='HW-ABCDEF';
function context(account){
 const sessionBoundary='synthetic-session-'+account;
 return {user:{full_name:'Teacher '+account,public_username:'teacher_'+account},sessionBoundary,authEpoch:account==='A'?1:2,requireLogin:()=>{},api:async(route,options={})=>{
  const url=new URL(route,'http://fixture.invalid'),p=url.pathname,method=options.method||'GET',body=options.body||{},space=options.headers?.['X-HOWDI-Space']||null;
  window.calls.push({account,path:p,method,body,space});
  if(p==='/api/v8/org/spaces')return {spaces:[{code:'SCH-SHARED',kind:'school',name:'Shared School'}]};
  if(p==='/api/v8/org/roles')return {space,effective_capabilities:['homework.manage']};
  if(p==='/api/v8/school/classes')return Promise.reject(Object.assign(new Error('Not allowed'),{status:403,code:'NOT_ALLOWED'}));
  if(p==='/api/v8/school/me/classes')return {classes:account==='A'?[{year:'2026-27',class:'Class 8',section:'A',is_class_teacher:true,students:3}]:[{year:'2025-26',class:'Class 9',section:'B',is_class_teacher:true,students:2}],subjects:account==='A'?[{class:'Class 8',section:'A',subject:'MATH'}]:[{class:'Class 9',section:'B',subject:'SCI'}]};
  if(p==='/api/v8/school/homework'&&method==='POST')return {code:homeworkCode,year:body.year,class:body.class,section:body.section,subject:body.subject,title:body.title,due_on:body.due_on};
  if(p==='/api/v8/school/homework/'+homeworkCode+'/submissions'&&method==='GET'){
   if(account!=='A')return Promise.reject(Object.assign(new Error('Not found'),{status:404,code:'NOT_FOUND'}));
   return {homework:homeworkCode,title:'Worksheet for A',due_on:'2026-12-01',submitted:3,students:3,submissions:window.rows.map(row=>({...row}))};
  }
  if(p==='/api/v8/school/homework/'+homeworkCode+'/review'&&method==='POST'){
   if(account!=='A')return Promise.reject(Object.assign(new Error('Not allowed'),{status:403,code:'NOT_ALLOWED'}));
   const row=window.rows.find(item=>item.admission_no===body.student);if(!row)return Promise.reject(Object.assign(new Error('Not found'),{status:404}));
   row.status=body.decision;row.feedback=body.feedback;return {homework:homeworkCode,student:body.student,status:body.decision};
  }
  return Promise.reject(Object.assign(new Error('Unexpected synthetic route '+method+' '+p),{status:500,code:'FIXTURE_UNEXPECTED'}));
 }};
}
let ctx=context('A');const rootNode=createRoot(document.getElementById('root'));
window.mounts=0;window.unmounts=0;
function MountedHomework({value}){const mounted=useRef(false);if(!mounted.current){mounted.current=true;window.mounts++;}useEffect(()=>()=>{window.unmounts++;},[]);return <EDU016 ctx={value} back={()=>{}} go={()=>{}}/>;}
function render(){flushSync(()=>rootNode.render(<MountedHomework value={ctx}/>));}
window.switchToB=()=>{ctx=context('B');render();};
window.summary=()=>({calls:window.calls,rows:window.rows,mounts:window.mounts,unmounts:window.unmounts});
render();window.fixtureReady=true;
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
  await page.waitForFunction(() => window.fixtureReady && document.body.textContent.includes("Set homework for Class 8 A"));

  await page.getByLabel(/Subject code/).fill("MATH");
  await page.getByLabel("Title", { exact: true }).fill("Account A worksheet");
  await page.getByLabel("Details (optional)").fill("Private Account A assignment details.");
  await page.getByLabel("Due on").fill("2026-12-01");
  await page.getByRole("button", { name: "Set homework" }).click();
  await page.getByLabel("Homework code").waitFor();
  await page.getByLabel("Homework code").inputValue().then(value=>assert.equal(value,"HW-ABCDEF"));
  await page.getByText("Student work:").first().waitFor();
  await page.getByText("A-only teacher feedback", { exact: false }).waitFor();

  await page.getByRole("button", { name: "Mark reviewed" }).first().click();
  await page.getByText("Saved.", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Return", exact: true }).click();
  await page.getByLabel("What should Student Three fix?").fill("A-only pending return feedback");
  assert.equal(await page.getByText("Homework set. Code: HW-ABCDEF", { exact: false }).count(), 1, "A has a successful create message");
  assert.equal(await page.getByText("Saved.", { exact: true }).count(), 1, "A has a completed review action message");
  assert.equal(await page.getByLabel("What should Student Three fix?").inputValue(), "A-only pending return feedback", "A has a pending return draft");

  const beforeSwitch = await page.evaluate(() => window.summary());
  assert.ok(beforeSwitch.calls.some(call=>call.account==='A'&&call.path==='/api/v8/org/spaces'&&call.space===null), "Account A loaded its school list");
  assert.ok(beforeSwitch.calls.some(call=>call.account==='A'&&call.space==='SCH-SHARED'&&call.path.endsWith('/submissions')), "Account A loaded submissions in the shared school");
  await page.evaluate(() => window.switchToB());
  await page.waitForFunction(() => document.body.textContent.includes("Set homework for Class 9 B · 2025-26"));

  const afterSwitch = await page.evaluate(() => window.summary());
  assert.equal(afterSwitch.mounts, 1, "the Homework screen host stayed mounted across the account switch");
  assert.equal(afterSwitch.unmounts, 0, "the Homework screen was not replaced to simulate the account switch");
  assert.ok(afterSwitch.calls.some(call=>call.account==='B'&&call.path==='/api/v8/org/spaces'&&call.space===null), "Account B loaded its own school list");
  assert.ok(afterSwitch.calls.some(call=>call.account==='B'&&call.space==='SCH-SHARED'&&call.path==='/api/v8/school/me/classes'), "Account B loaded assignments in that same school");
  assert.equal(await page.getByLabel("Homework code").inputValue(), "", "A's created homework code is not carried into B");
  const visible = await page.locator("body").innerText();
  for (const privateText of [
    "HW-ABCDEF", "Homework set. Code:", "Student work:", "A-only student work", "A-only teacher feedback",
    "Saved.", "A-only pending return feedback", "What should Student Three fix?",
  ]) assert.equal(visible.includes(privateText), false, `B cannot see A's ${privateText}`);
  assert.equal(afterSwitch.calls.some(call=>call.account==='B'&&call.path.endsWith('/submissions')&&call.path.includes('HW-ABCDEF')), false, "B did not fetch A's submission panel by code");
  assert.equal(afterSwitch.calls.some(call=>call.account==='B'&&call.path.endsWith('/review')&&call.path.includes('HW-ABCDEF')), false, "B did not inherit A's pending review action");
  assert.ok(afterSwitch.calls.filter(call=>call.account==='B'&&call.path.startsWith('/api/v8/school/')).every(call=>call.space==='SCH-SHARED'), "B's School requests remain bound to the same explicitly authorized school");
  assert.deepEqual(pageErrors, []);
  console.log("PASS EDU016 synthetic mounted Account A→B regression: both accounts access SCH-SHARED; A's code, submissions, student work, teacher feedback, success message and pending return draft are cleared; no old code request is sent as B. Not authenticated PostgreSQL acceptance.");
} finally {
  await browser?.close();
  await server.close();
}
