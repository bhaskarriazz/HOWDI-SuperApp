// SC03 mounted Results journey with synthetic HTTP responses only.
// This is browser fixture verification, not authenticated or PostgreSQL acceptance.
//   node apps/customer/tests/howdi-school-results.browser.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL("../../../", import.meta.url)).replaceAll("\\", "/");
const tmp = await mkdtemp(path.join(tmpdir(), "howdi-school-results-"));
const { createServer } = await import(pathToFileURL(require.resolve("vite")).href);
const { default: react } = await import(pathToFileURL(require.resolve("@vitejs/plugin-react")).href);
let playwright = process.env.PLAYWRIGHT_MODULE || "playwright";
if (path.isAbsolute(playwright)) playwright = pathToFileURL(playwright).href;
const { chromium } = await import(playwright);
const reactDir = path.dirname(require.resolve("react/package.json"));
const reactDomDir = path.dirname(require.resolve("react-dom/package.json"));

await writeFile(path.join(tmp, "index.html"), `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>SC03 Results fixture</title></head><body><div id="root"></div><script type="module" src="/fixture.jsx"></script></body></html>`);
await writeFile(path.join(tmp, "fixture.jsx"), `
import React from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {SC03} from '${root}/apps/customer/src/v8/zen/learn/SchoolTools.jsx';
window.calls=[]; window.actor='teacher'; window.sessionVersion=0; window.assessment=null; window.detailYears=[]; window.latestMarks={}; window.markVersions={}; window.writeCount={create:0,enter:0,submit:0,review:0,approve:0,publish:0};
const caps={teacher:['members.view','marks.enter'],hod:['members.view','marks.enter','marks.review'],principal:['members.view','marks.enter','marks.approve','marks.publish']};
const roster=[{admission_no:'ADM-101',name:'Student One',class:'Class 8',section:'A',status:'active'},{admission_no:'ADM-102',name:'Student Two',class:'Class 8',section:'A',status:'roster'}];
function body(route,options){return options?.body||{};}
function api(route,options={}){
 const url=new URL(route,'http://fixture.invalid'), p=url.pathname, method=options.method||'GET', b=body(route,options);
 window.calls.push({path:p,method,search:url.search,body:b,actor:window.actor,headers:options.headers||{}});
 if(p==='/api/v8/org/spaces')return Promise.resolve({spaces:[{code:'SCH-FIXTURE',kind:'school',name:'Fixture School'}]});
 if(p==='/api/v8/org/roles')return Promise.resolve({space:'SCH-FIXTURE',effective_capabilities:caps[window.actor]});
 if(p==='/api/v8/school/years')return Promise.resolve({years:[{name:'2026-27',status:'active'}]});
 if(p==='/api/v8/school/me/classes')return Promise.resolve({classes:[{year:'2026-27',class:'Class 8',section:'A',is_class_teacher:true,students:2}],subjects:[]});
 if(p==='/api/v8/school/subjects')return Promise.resolve({year:'2026-27',subjects:[{code:'MATH',name:'Mathematics'}]});
 if(p==='/api/v8/school/students')return Promise.resolve({students:roster,next_cursor:null});
 if(p==='/api/v8/school/assessments'&&method==='GET')return Promise.resolve({assessments:window.assessment?[{code:window.assessment.code,year:window.assessment.year,class:window.assessment.class,section:window.assessment.section,subject:window.assessment.subject,name:window.assessment.name,max_marks:window.assessment.max_marks,state:window.assessment.state,published_at:window.assessment.state==='published'?'2026-11-30T00:00:00Z':null}]:[],next_cursor:null});
 if(p==='/api/v8/school/assessments'&&method==='POST'){window.writeCount.create++;window.assessment={...b,code:'ASM-ABC234',state:'draft'};return Promise.resolve(window.assessment);}
 const marks=p.match(new RegExp('^/api/v8/school/assessments/(ASM-[A-Z2-7]{6})/marks$'));
 if(marks&&method==='GET')return Promise.resolve({code:window.assessment.code,year:window.detailYears.length?window.detailYears.shift():window.assessment.year,name:window.assessment.name,max_marks:window.assessment.max_marks,state:window.assessment.state,marks:Object.entries(window.latestMarks).map(([admission_no,value])=>({admission_no,name:roster.find(s=>s.admission_no===admission_no)?.name||'Student',score:value.score,version:value.version}))});
 if(marks&&method==='POST'){window.writeCount.enter++;const unknown=[];let saved=0;for(const mark of b.marks||[]){const student=roster.find(row=>row.admission_no===mark.student);if(!student){unknown.push(mark.student);continue;}const version=(window.markVersions[mark.student]||0)+1;window.markVersions[mark.student]=version;window.latestMarks[mark.student]={score:mark.score,version};saved++;}if(window.assessment.state==='returned'||window.assessment.state==='published')window.assessment.state='draft';return Promise.resolve({code:window.assessment.code,saved,unknown,state:window.assessment.state});}
 const submit=p.match(new RegExp('^/api/v8/school/assessments/(ASM-[A-Z2-7]{6})/submit$'));
 if(submit&&method==='POST'){window.writeCount.submit++;window.assessment.state='submitted';return Promise.resolve({code:window.assessment.code,state:'submitted'});}
 const review=p.match(new RegExp('^/api/v8/school/assessments/(ASM-[A-Z2-7]{6})/review$'));
 if(review&&method==='POST'){window.writeCount.review++;window.assessment.state=b.decision==='approve'?'hod_approved':'returned';return Promise.resolve({code:window.assessment.code,state:window.assessment.state});}
 const approve=p.match(new RegExp('^/api/v8/school/assessments/(ASM-[A-Z2-7]{6})/approve$'));
 if(approve&&method==='POST'){window.writeCount.approve++;window.assessment.state='principal_approved';return Promise.resolve({code:window.assessment.code,state:window.assessment.state});}
 const publish=p.match(new RegExp('^/api/v8/school/assessments/(ASM-[A-Z2-7]{6})/publish$'));
 if(publish&&method==='POST'){window.writeCount.publish++;window.assessment.state='published';return Promise.resolve({code:window.assessment.code,state:'published'});}
 return Promise.reject(Object.assign(new Error('Unexpected synthetic route '+method+' '+p),{status:500,code:'FIXTURE_UNEXPECTED'}));
}
function context(actor){return {user:{full_name:'Synthetic '+actor},sessionBoundary:'fixture-'+actor,authEpoch:actor+'-'+window.sessionVersion,api,requireLogin:()=>{},openArea:()=>{},openZen:()=>{}};}
let ctx=context(window.actor);const app=createRoot(document.getElementById('root'));
function render(){flushSync(()=>app.render(<SC03 ctx={ctx} back={()=>{}} go={()=>{}}/>));}
window.switchActor=(actor)=>{window.actor=actor;window.sessionVersion++;ctx=context(actor);render();};
window.fixtureData=()=>({calls:window.calls,writeCount:window.writeCount,assessment:window.assessment,marks:window.latestMarks,detailYears:window.detailYears});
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
  await page.waitForFunction(() => window.fixtureReady && document.body.textContent.includes("Create an assessment"));
  await page.getByRole("button", { name: "Create an assessment" }).click();
  await page.getByLabel("Subject", { exact: true }).selectOption("MATH");
  await page.getByPlaceholder("Unit test 1").fill("Unit test 1");
  await page.getByLabel("Maximum marks", { exact: true }).fill("50");
  await page.getByRole("button", { name: "Create and enter marks" }).click();
  await page.getByLabel("Score for Student One").fill("48.5");
  await page.getByRole("button", { name: "Mark Student Two absent" }).click();
  await page.getByRole("button", { name: "Save marks" }).click();
  await page.getByText("The latest marks were read back from the school.").waitFor();
  assert.equal(await page.getByRole("button", { name: "Submit for review" }).isEnabled(), true);
  const saved = await page.evaluate(() => window.fixtureData());
  assert.deepEqual(saved.marks, { "ADM-101": { score: 48.5, version: 1 }, "ADM-102": { score: null, version: 1 } });
  assert.equal(saved.writeCount.create, 1);
  assert.equal(saved.writeCount.enter, 1);
  assert.deepEqual(saved.calls.filter((call) => call.method === "POST" && call.path.endsWith("/marks")).map((call) => call.body.marks), [[{ student: "ADM-101", score: 48.5 }, { student: "ADM-102", score: null }]]);
  await page.getByRole("button", { name: "Submit for review" }).click();
  await page.waitForFunction(() => window.fixtureData().assessment.state === "submitted");
  assert.equal((await page.evaluate(() => window.fixtureData())).writeCount.submit, 1);

  await page.evaluate(() => window.switchActor("hod"));
  await page.getByRole("button", { name: "Open" }).click();
  assert.equal(await page.getByRole("button", { name: "Approve as principal" }).count(), 0, "HOD cannot see the principal approval action");
  await page.getByRole("button", { name: "Approve as HOD" }).click();
  await page.waitForFunction(() => window.fixtureData().assessment.state === "hod_approved");
  assert.equal((await page.evaluate(() => window.fixtureData())).writeCount.review, 1);

  await page.evaluate(() => window.switchActor("principal"));
  await page.getByRole("button", { name: "Open" }).click();
  assert.equal(await page.getByRole("button", { name: "Approve as HOD" }).count(), 0, "principal cannot see the HOD review action");
  await page.getByRole("button", { name: "Approve as principal" }).click();
  await page.waitForFunction(() => window.fixtureData().assessment.state === "principal_approved");
  await page.getByRole("button", { name: "Open" }).click();
  await page.getByRole("button", { name: "Publish to families" }).click();
  await page.waitForFunction(() => window.fixtureData().assessment.state === "published");
  const final = await page.evaluate(() => window.fixtureData());
  assert.deepEqual(final.writeCount, { create: 1, enter: 1, submit: 1, review: 1, approve: 1, publish: 1 });
  assert.ok(final.calls.filter((call) => call.path.startsWith("/api/v8/school/")).every((call) => call.headers["X-HOWDI-Space"] === "SCH-FIXTURE"), "all School API calls retain the selected-space header");
  await page.evaluate(() => { window.detailYears=["2026-27","2025-26"];window.switchActor("teacher"); });
  await page.getByRole("button", { name: "Open" }).click();
  await page.getByRole("button", { name: "Enter or correct marks" }).waitFor();
  const beforeDetailMismatch = await page.evaluate(() => window.fixtureData().calls.filter((call) => call.path === "/api/v8/school/students").length);
  await page.getByRole("button", { name: "Enter or correct marks" }).click();
  await page.getByText("assessment year in the results list and marks details does not match", { exact: false }).waitFor();
  assert.equal(await page.getByLabel("Score for Student One").count(), 0, "entry reloads and checks detail again before showing a roster-bound editor");
  assert.equal((await page.evaluate(() => window.fixtureData())).calls.filter((call) => call.path === "/api/v8/school/students").length, beforeDetailMismatch,
    "a year change between result detail and editor prevents any roster read");
  await page.getByLabel("Close").click();

  await page.evaluate(() => window.switchActor("teacher"));
  await page.getByRole("button", { name: "Open" }).click();
  await page.getByRole("button", { name: "Enter or correct marks" }).waitFor();
  const currentYearReads = await page.evaluate(() => window.fixtureData().calls.filter((call) => call.path === "/api/v8/school/students").length);
  await page.getByRole("button", { name: "Enter or correct marks" }).click();
  await page.getByLabel("Score for Student One").waitFor();
  let yearCalls = await page.evaluate(() => window.fixtureData().calls.filter((call) => call.path === "/api/v8/school/students").map((call) => call.search));
  assert.equal(yearCalls.length, currentYearReads + 1);
  assert.match(yearCalls.at(-1), /year=2026-27/, "current-year editing reads the roster for the server-listed year");
  await page.getByLabel("Close").click();

  await page.evaluate(() => {
    window.assessment={...window.assessment,code:'ASM-HIS234',year:'2024-25',name:'Historical test',max_marks:50,state:'returned'};
    window.latestMarks={};window.switchActor('teacher');
  });
  await page.getByRole("button", { name: "Open" }).click();
  await page.getByRole("button", { name: "Enter or correct marks" }).waitFor();
  const historicalRosterCount = await page.evaluate(() => window.fixtureData().calls.filter((call) => call.path === "/api/v8/school/students").length);
  await page.getByRole("button", { name: "Enter or correct marks" }).click();
  await page.getByLabel("Score for Student One").waitFor();
  yearCalls = await page.evaluate(() => window.fixtureData().calls.filter((call) => call.path === "/api/v8/school/students").map((call) => call.search));
  assert.equal(yearCalls.length, historicalRosterCount + 1);
  assert.match(yearCalls.at(-1), /year=2024-25/, "historical editing uses the assessment's stored year");
  await page.getByLabel("Close").click();

  await page.evaluate(() => { window.detailYears=['2023-24'];window.switchActor('teacher'); });
  await page.getByRole("button", { name: "Open" }).click();
  await page.getByText("assessment year in the results list and marks details does not match", { exact: false }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Enter or correct marks" }).count(), 0, "a list/detail year mismatch keeps roster-bound editing locked");
  const rosterReadsBeforeMismatchEdit = await page.evaluate(() => window.fixtureData().calls.filter((call) => call.path === "/api/v8/school/students").length);
  await page.getByLabel("Close").click();

  await page.evaluate(() => {
    window.assessment={...window.assessment,state:'submitted'};
    window.detailYears=['2023-24'];window.switchActor('hod');
  });
  await page.getByRole("button", { name: "Open" }).click();
  await page.getByRole("button", { name: "Approve as HOD" }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Enter or correct marks" }).count(), 0);
  assert.equal((await page.evaluate(() => window.fixtureData())).calls.filter((call) => call.path === "/api/v8/school/students").length, rosterReadsBeforeMismatchEdit,
    "a year mismatch does not read a roster or block the HOD's valid review action");
  await page.getByRole("button", { name: "Approve as HOD" }).click();
  await page.waitForFunction(() => window.fixtureData().assessment.state === "hod_approved");
  const mismatchReviewed = await page.evaluate(() => window.fixtureData());
  assert.equal(mismatchReviewed.writeCount.review, 2, "HOD review proceeds even when the year labels disagree");
  assert.deepEqual(pageErrors, []);
  for (const width of [390, 768, 1280]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${width}px page has no horizontal overflow`);
  }
  console.log("PASS SC03 synthetic browser journey: create, roster marks, readback, submit, HOD review, principal approval and publication; current/historical year entry, mismatch lock before roster reads, HOD review under mismatch, one request per write, and 390/768/1280px overflow checks passed. Not authenticated PostgreSQL acceptance.");
} finally {
  await browser?.close();
  await server.close();
}
