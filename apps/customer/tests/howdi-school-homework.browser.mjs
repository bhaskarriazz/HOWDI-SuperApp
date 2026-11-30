// EDU016 teacher homework workflow with synthetic responses only.
//   PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node apps/customer/tests/howdi-school-homework.browser.mjs
// This is not authenticated or PostgreSQL acceptance.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL("../../../", import.meta.url)).replaceAll("\\", "/");
const tmp = await mkdtemp(path.join(tmpdir(), "howdi-school-homework-"));
const { createServer } = await import(pathToFileURL(require.resolve("vite")).href);
const { default: react } = await import(pathToFileURL(require.resolve("@vitejs/plugin-react")).href);
let playwright = process.env.PLAYWRIGHT_MODULE || "/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs";
if (path.isAbsolute(playwright)) playwright = pathToFileURL(playwright).href;
const { chromium } = await import(playwright);
const reactDir = path.dirname(require.resolve("react/package.json"));
const reactDomDir = path.dirname(require.resolve("react-dom/package.json"));

await writeFile(path.join(tmp, "index.html"), `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>SC School homework fixture</title></head><body><div id="root"></div><script type="module" src="/fixture.jsx"></script></body></html>`);
await writeFile(path.join(tmp, "fixture.jsx"), `
import React from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {EDU016,STU002} from '${root}/apps/customer/src/v8/zen/learn/SchoolMore.jsx';
window.actor='teacher';window.calls=[];window.code='HW-ABC234';window.homework=null;window.reviewCount=0;window.submitCount=0;
window.rows=[
 {admission_no:'ADM-101',name:'Student One',status:'submitted',late:false,body:'2x = 10',feedback:'',submitted_at:'2026-11-30T09:00:00.000Z'},
 {admission_no:'ADM-102',name:'Student Two',status:'submitted',late:true,body:'5 * 6 = 30',feedback:'',submitted_at:'2026-11-30T09:15:00.000Z'},
 {admission_no:'ADM-103',name:'Student Three',status:'not_submitted',late:false,body:null,feedback:'',submitted_at:null}
];
const caps={teacher:['homework.manage'],student:['self.view']};
function api(route,options={}){
 const url=new URL(route,'http://fixture.invalid'),p=url.pathname,method=options.method||'GET',body=options.body||{};
 window.calls.push({path:p,method,search:url.search,body,actor:window.actor,headers:options.headers||{}});
 if(p==='/api/v8/org/spaces')return Promise.resolve({spaces:[{code:'SCH-A',kind:'school',name:'School A'},{code:'SCH-B',kind:'school',name:'School B'}]});
 if(p==='/api/v8/org/roles')return Promise.resolve({space:options.headers?.['X-HOWDI-Space']||'SCH-A',effective_capabilities:caps[window.actor]});
 if(p==='/api/v8/school/classes')return Promise.reject(Object.assign(new Error('Not allowed'),{status:403,code:'NOT_ALLOWED'}));
 if(p==='/api/v8/school/me/classes')return Promise.resolve({classes:options.headers?.['X-HOWDI-Space']==='SCH-B'?[{year:'2025-26',class:'Class 9',section:'B',is_class_teacher:true,students:2}]:[{year:'2026-27',class:'Class 8',section:'A',is_class_teacher:true,students:3}],subjects:options.headers?.['X-HOWDI-Space']==='SCH-B'?[{class:'Class 9',section:'B',subject:'SCI'}]:[{class:'Class 8',section:'A',subject:'MATH'}]});
 if(p==='/api/v8/school/homework'&&method==='GET')return Promise.reject(Object.assign(new Error('Not allowed'),{status:403,code:'NOT_ALLOWED'}));
 if(p==='/api/v8/school/homework'&&method==='POST'){window.homework={...body,code:window.code};return Promise.resolve({code:window.code,year:body.year,class:body.class,section:body.section,subject:body.subject,title:body.title,due_on:body.due_on});}
 const submissions=p==='/api/v8/school/homework/'+window.code+'/submissions';
 if(submissions&&method==='GET')return Promise.resolve({homework:window.code,title:window.homework?.title||'Worksheet 1',due_on:window.homework?.due_on||'2026-12-01',submitted:window.rows.filter(r=>r.status!=='not_submitted').length,students:window.rows.length,submissions:window.rows.map(r=>({...r}))});
 const review=p==='/api/v8/school/homework/'+window.code+'/review';
 if(review&&method==='POST'){window.reviewCount++;const row=window.rows.find(r=>r.admission_no===body.student);if(!row)return Promise.reject(Object.assign(new Error('Not found'),{status:404}));row.status=body.decision;row.feedback=body.feedback;return Promise.resolve({homework:window.code,student:body.student,status:body.decision});}
 const submit=p==='/api/v8/school/homework/'+window.code+'/submit';
 if(submit&&method==='POST'){window.submitCount++;const row=window.rows[0];row.status='submitted';row.body=body.body;return Promise.resolve({homework:window.code,status:'submitted',late:false,resubmitted:true});}
 return Promise.reject(Object.assign(new Error('Unexpected synthetic route '+method+' '+p),{status:500,code:'FIXTURE_UNEXPECTED'}));
}
function context(actor){return {user:{full_name:'Synthetic '+actor},sessionBoundary:'fixture-'+actor,authEpoch:actor,api,requireLogin:()=>{}};}
let ctx=context(window.actor);const app=createRoot(document.getElementById('root'));
function renderTeacher(){flushSync(()=>app.render(<EDU016 ctx={ctx} back={()=>{}} go={()=>{}}/>));}
window.openStudent=()=>{window.actor='student';ctx=context('student');flushSync(()=>app.render(<STU002 ctx={ctx} params={{code:window.code,title:'Worksheet 1',subject:'MATH'}} back={()=>{}} go={()=>{}}/>));};
window.summary=()=>({calls:window.calls,homework:window.homework,rows:window.rows,reviewCount:window.reviewCount,submitCount:window.submitCount});
renderTeacher();window.fixtureReady=true;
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
  await page.waitForFunction(() => window.fixtureReady && document.body.textContent.includes("Set homework"));

  await page.getByText("Class 8 A", { exact: true }).waitFor();
  assert.equal(await page.getByText("Your role can set and review work for assigned sections.").count(), 1, "teacher sees the honest homework.view limitation without losing manage access");
  assert.equal((await page.evaluate(() => window.summary())).calls.filter((call) => call.path === "/api/v8/school/classes").length, 1, "teacher class catalogue denial falls back to their own assignments");
  await page.getByLabel(/Subject code/).fill("MATH");
  await page.getByLabel("Title", { exact: true }).fill("Worksheet 1");
  await page.getByLabel("Details (optional)").fill("Solve the equations.");
  await page.getByLabel("Due on").fill("2026-12-01");
  await page.getByRole("button", { name: "Set homework" }).click();
  await page.getByLabel("Homework code").waitFor();
  await page.getByLabel("Homework code").inputValue().then((value) => assert.equal(value, "HW-ABC234"));
  await page.getByText("Student work:").first().waitFor();
  await page.getByText("2x = 10", { exact: false }).waitFor();
  await page.getByText("5 * 6 = 30", { exact: false }).waitFor();

  await page.getByRole("button", { name: "Return", exact: true }).first().click();
  const returnButton = page.getByRole("button", { name: "Return for correction" });
  assert.equal(await returnButton.isDisabled(), true, "return requires a reason before calling the backend");
  await page.getByLabel("What should Student One fix?").fill("Show each step.");
  await returnButton.click();
  await page.getByText("Teacher feedback:").waitFor();
  await page.getByText("Show each step.", { exact: false }).waitFor();

  await page.getByRole("button", { name: "Mark reviewed" }).click();
  await page.getByText("Reviewed", { exact: false }).waitFor();
  let state = await page.evaluate(() => window.summary());
  assert.equal(state.reviewCount, 2, "one return and one review request were sent");
  assert.deepEqual(state.homework, { year: "2026-27", class: "Class 8", section: "A", subject: "MATH", title: "Worksheet 1", details: "Solve the equations.", due_on: "2026-12-01", code: "HW-ABC234" });

  const submissionsBeforeSwitch = state.calls.filter((call) => call.path.endsWith("/submissions")).length;
  await page.getByRole("radio", { name: "School B" }).click();
  await page.getByText("Set homework for Class 9 B · 2025-26", { exact: true }).waitFor();
  assert.equal(await page.getByLabel("Homework code").inputValue(), "", "the created School A code is cleared on School B");
  assert.equal(await page.getByText("Student work:").count(), 0, "the School A submissions panel is removed on School B");
  state = await page.evaluate(() => window.summary());
  assert.equal(state.calls.filter((call) => call.path.endsWith("/submissions")).length, submissionsBeforeSwitch, "switching schools does not refetch the old homework code");
  await page.getByRole("radio", { name: "School A" }).click();
  await page.getByText("Set homework for Class 8 A · 2026-27", { exact: true }).waitFor();
  assert.equal(await page.getByLabel("Homework code").inputValue(), "", "returning to School A does not restore the previous code");

  await page.evaluate(() => window.openStudent());
  await page.getByLabel("Your answer or submission notes").fill("Corrected work with each step shown.");
  assert.equal(await page.getByLabel("Your answer or submission notes").getAttribute("maxlength"), "2000", "student input matches the backend limit");
  await page.getByRole("button", { name: "Submit", exact: true }).click();
  await page.getByText("Submitted successfully.").waitFor();
  state = await page.evaluate(() => window.summary());
  assert.equal(state.submitCount, 1, "the student correction was submitted once");
  assert.equal(state.rows[0].body, "Corrected work with each step shown.");
  assert.ok(state.calls.filter((call) => call.path.startsWith("/api/v8/school/")).every((call) => ["SCH-A", "SCH-B"].includes(call.headers["X-HOWDI-Space"])), "all School calls retain a selected-space header");
  assert.ok(state.calls.filter((call) => call.path.startsWith("/api/v8/school/")).some((call) => call.headers["X-HOWDI-Space"] === "SCH-B"), "School B requests stay bound to School B");
  assert.equal(state.calls.some((call) => call.path === "/api/v8/school/homework" && call.method === "GET"), false, "the teacher role does not probe a homework list it cannot view");
  assert.equal(state.calls.some((call) => call.path === "/api/v8/school/subjects"), false, "the teacher uses own subject assignments without requesting the restricted catalog");
  assert.deepEqual(pageErrors, []);
  for (const width of [390, 768, 1280]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${width}px has no horizontal overflow`);
  }
  console.log("PASS EDU016 synthetic browser journey: own-class fallback, create receipt/code, student-work review, feedback return, reviewed status, School A→B code/panel reset, student resubmission, selected-space headers, and 390/768/1280px layout. Not authenticated PostgreSQL acceptance.");
} finally {
  await browser?.close();
  await server.close();
}
