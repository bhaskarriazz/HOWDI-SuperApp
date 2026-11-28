// Mounted G06/G07/G09 interaction and responsive evidence. API responses are synthetic fixtures only;
// this verifies current React consumers and session guards, not live authenticated service acceptance.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL("../../../", import.meta.url)).replaceAll("\\", "/");
const tmp = await mkdtemp(path.join(tmpdir(), "howdi-my-role-center-"));
const evidence = process.env.MY_ROLE_EVIDENCE || path.join(tmp, "evidence");
await mkdir(evidence, { recursive: true });
const { createServer } = await import(pathToFileURL(require.resolve("vite")).href);
const { default: react } = await import(pathToFileURL(require.resolve("@vitejs/plugin-react")).href);
let playwright = process.env.PLAYWRIGHT_MODULE || "playwright";
if (path.isAbsolute(playwright)) playwright = pathToFileURL(playwright).href;
const { chromium } = await import(playwright);
const reactDir = path.dirname(require.resolve("react/package.json"));
const reactDomDir = path.dirname(require.resolve("react-dom/package.json"));

await writeFile(path.join(tmp, "index.html"), `<!doctype html><html lang="en" data-theme="light"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>My HOWDI role status fixture</title></head><body><div id="root"></div><script type="module" src="/fixture.jsx"></script></body></html>`);
await writeFile(path.join(tmp, "fixture.jsx"), `
import React from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {G06,G07,G09} from '${root}/apps/customer/src/v8/zen/home/HomeAccount.jsx';
window.live={account:'A',epoch:1,boundary:'A:1',signedIn:true};
window.navigation=[]; window.requests=[]; window.deferRoles=false; window.roleFixture=[]; window.riderFixture=[]; window.responseOverride=null; window.unauthorized=false;
window.fixture={roles:[
  {code:'CREATOR',label:'Creator',description:'Creator tools',mode:'INSTANT',status:'ACTIVE',publicBadge:true},
  {code:'LEARNER',label:'Learner',description:'Learning',mode:'INSTANT',status:'ACTIVE',publicBadge:false},
  {code:'VENDOR',label:'Vendor',description:'Shop',mode:'ONBOARDING',status:'PENDING',publicBadge:true,onboardingState:'CHANGES_REQUIRED',rejectionReason:'Update your business category.',requestedAt:'2026-11-20T12:00:00Z'},
  {code:'WORKER',label:'Worker',description:'Work',mode:'ONBOARDING',status:'PENDING',publicBadge:true,onboardingState:'VERIFICATION',requestedAt:'2026-11-21T12:00:00Z'},
  {code:'TEACHER',label:'Teacher',description:'Teach',mode:'ONBOARDING',status:'REJECTED',publicBadge:true,rejectionReason:'The uploaded qualification needs correction.',decidedAt:'2026-11-22T12:00:00Z'},
  {code:'GUARDIAN',label:'Guardian',description:'Family',mode:'ONBOARDING',status:'SUSPENDED',publicBadge:false}
]}; window.roleFixture=window.fixture.roles;
function context(origin){return {
  user:origin.signedIn?{full_name:'Ravi Kumar',public_username:'ravi'}:null,
  authPhase:origin.signedIn?'signed_in':'signed_out',sessionBoundary:origin.boundary,authEpoch:origin.epoch,
  isLiveInstance:()=>window.live.signedIn&&window.live.boundary===origin.boundary,
  isCurrentBoundary:(b)=>window.live.signedIn&&window.live.boundary===b,
  isLiveGuest:()=>!window.live.signedIn&&window.live.epoch===origin.epoch,
  api:(route)=>{
    if(route==='/api/my-howdi/roles'){
      if(window.unauthorized)return Promise.reject(Object.assign(new Error('Unauthorized fixture'),{status:401}));
      if(window.deferRoles)return new Promise(resolve=>window.requests.push({account:origin.account,resolve}));
      if(window.responseOverride)return Promise.resolve(structuredClone(window.responseOverride));
      return Promise.resolve({status:'success',roles:structuredClone(window.roleFixture)});
    }
    if(route==='/api/v8/rides')return Promise.resolve({applications:structuredClone(window.riderFixture)});
    return Promise.reject(new Error('Unexpected fixture route '+route));
  },
  openArea:(...args)=>window.navigation.push(['area',...args]),
  openZen:(...args)=>window.navigation.push(['zen',...args]),
  requireLogin:()=>window.navigation.push(['login']),
  signOut:async()=>true,
};}
const app=createRoot(document.getElementById('root'));
let currentContext=context({...window.live});
function mount(kind='G06',params={}){
  const ctx=currentContext; const common={ctx,back:()=>window.navigation.push(['back']),go:(...args)=>window.navigation.push(['go',...args])};
  const Screen=kind==='G07'?G07:kind==='G09'?G09:G06;
  flushSync(()=>app.render(<Screen {...common} params={params} say={(x)=>window.navigation.push(['say',x])}/>));
}
window.mount=mount;
window.mountFresh=(kind='G06',params={})=>{currentContext=context({...window.live});mount(kind,params);};
window.switchAccount=(account,epoch)=>{window.live={account,epoch,boundary:account+':'+epoch,signedIn:true};currentContext=context({...window.live});mount('G07');};
window.answerRoles=(account,response)=>{for(const r of window.requests){if(r.account===account&&!r.done){r.done=true;r.resolve(Array.isArray(response)?{status:'success',roles:response}:response);}}};
window.setRoles=(roles)=>{window.roleFixture=roles;};
window.setPayload=(payload)=>{window.responseOverride=payload;window.unauthorized=false;};
window.setUnauthorized=()=>{window.responseOverride=null;window.unauthorized=true;};
mount('G06'); window.fixtureReady=true;
`);

const server = await createServer({ configFile: false, root: tmp, plugins: [react()], resolve: { alias: { react: reactDir, "react-dom": reactDomDir } }, server: { host: "127.0.0.1", port: 0, fs: { allow: [root, tmp, reactDir, reactDomDir] } }, logLevel: "error" });
let browser;
const cases = [];
const test = async (name, fn) => { await fn(); cases.push({ name, pass: true }); console.log(`PASS ${name}`); };
try {
  await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"], ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const pageErrors=[]; page.on("pageerror", (e)=>pageErrors.push(e.message));
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/,(r)=>r.abort());
  await page.goto(origin); await page.waitForFunction(()=>window.fixtureReady===true);
  await page.waitForFunction(()=>document.querySelector('[data-testid="G06-capabilities"]')?.textContent.includes('Creator'),{timeout:8000}).catch(async()=>{throw new Error(`G06 fixture did not load; body=${await page.locator('body').innerText()} runtime=${pageErrors.join('|')}`);});
  const rootText=()=>page.locator('body').innerText();
  await test("G06 public capabilities use only the API publicBadge flag; nonpublic active access is separate",async()=>{
    const card=page.locator('[data-testid="G06-capabilities"]');
    assert.match(await card.locator('section').nth(0).innerText(),/Creator/);
    assert.doesNotMatch(await card.locator('section').nth(0).innerText(),/Learner/);
    assert.match(await card.innerText(),/Other active role access[\s\S]*Student \/ Campus/);
    assert.match(await card.innerText(),/Role applications[\s\S]*Seller[\s\S]*Worker[\s\S]*Teacher/);
  });
  await page.evaluate(()=>{window.riderFixture=[{state:'approved'}];window.mountFresh('G06');});
  await page.waitForFunction(()=>document.querySelector('[data-testid="G06-capabilities"]')?.textContent.includes('Rider'));
  await test("approved Rider application is not an active capability without a separate role grant",async()=>{
    const card=page.locator('[data-testid="G06-capabilities"]');
    assert.doesNotMatch(await card.locator('section').nth(0).innerText(),/Rider/);
    assert.match(await card.innerText(),/Role applications[\s\S]*Rider[\s\S]*Approved · not active/);
  });
  await page.evaluate(()=>{window.riderFixture=[];window.mountFresh('G06');});
  await page.evaluate(()=>window.mount('G07'));
  await page.waitForFunction(()=>document.querySelector('[data-testid="G07"]')?.textContent.includes('Explore roles'));
  await test("G07 separates active public, other active, application lifecycle and available roles",async()=>{
    const text=await rootText();
    assert.match(text,/Active public capabilities[\s\S]*Creator/);
    assert.match(text,/Other active role access[\s\S]*Student \/ Campus/);
    assert.match(text,/Changes requested/);
    assert.match(text,/Reason: Update your business category/);
    assert.match(text,/Worker[\s\S]*Approved · not active/);
    assert.match(text,/uploaded qualification needs correction[\s\S]*Rejected/);
    assert.match(text,/Inactive role access[\s\S]*SUSPENDED/);
    assert.doesNotMatch(text,/applicationCode|publicIdentity|userId|\bUUID\b/i);
  });
  const c28Payload={
    status:'success',
    roles:[
      {code:'WORKER',status:'NEEDS_INFORMATION',publicBadge:false,application:{role:'WORKER',status:'needs_information',sourceStatus:'info_requested',publicReference:'WAP-A1B2C3D4E5F6',correctionRequired:true,reviewerReason:'Please add your service area.',resubmissionEligible:true,activated:false,nextAction:{code:'provide_corrections',destination:{area:'works',view:'become'}}}},
      {code:'VENDOR',status:'APPROVED',application:{role:'VENDOR',status:'approved',publicReference:'HOWDI-VA-ONLY-FROM-API',approved:true,activated:false,nextAction:{code:'complete_verification',destination:{area:'shop',view:'vendor'}}}},
      {code:'TEACHER',status:'UNRECOGNIZED_ROLE_STATUS',rejectionReason:'PRIVATE_REVIEW_NOTE',application:{role:'TEACHER',status:'bad-new-status',reviewerReason:null}},
    ],
    applications:[
      {requestedRole:'WORKER',status:'needs_information',publicReference:'WAP-A1B2C3D4E5F6',reviewerReason:'Please add your service area.',correctionRequired:true,resubmissionEligible:true,nextAction:{code:'provide_corrections',destination:{area:'works',view:'become'}}},
      {requestedRole:'VENDOR',status:'approved',publicReference:'HOWDI-VA-ONLY-FROM-API',approved:true,activated:false,nextAction:{code:'complete_verification',destination:{area:'shop',view:'vendor'}}},
      {requestedRole:'TEACHER',status:'bad-new-status',reviewerReason:null},
    ],
    memberships:[{publicOrganisationCode:'ORG-PUBLIC-01',kind:'school',role:'OWNER',roleLabel:'Owner',active:true}],
    applicationSources:{rider:'schema_unavailable',learn:'available',organisation:'available',vendor:'available',worker:'available',teacher:'available'},
  };
  await page.evaluate((payload)=>{window.setPayload(payload);window.mountFresh('G07');},c28Payload);
  await page.waitForFunction(()=>document.querySelector('[data-testid="G07"]')?.textContent.includes('WAP-A1B2C3D4E5F6'));
  await test("C28 role summaries show correction state, public reference, applicant-visible reason, membership, and source availability",async()=>{
    const text=await rootText();
    assert.match(text,/Correction required/);
    assert.match(text,/Reference WAP-A1B2C3D4E5F6/);
    assert.match(text,/Reason: Please add your service area\./);
    assert.match(text,/ORG-PUBLIC-01/);
    assert.match(text,/Rider application history is unavailable/);
    assert.doesNotMatch(text,/PRIVATE_REVIEW_NOTE/);
  });
  await page.evaluate(()=>window.mount('G06'));
  await page.waitForFunction(()=>document.querySelector('[data-testid="G06-capabilities"]')?.textContent.includes('Organisation memberships'));
  await test("G06 consumes top-level application, membership and source state without treating it as an empty history",async()=>{
    const text=await page.locator('[data-testid="G06-capabilities"]').innerText();
    assert.match(text,/Role applications[\s\S]*Worker[\s\S]*Correction required[\s\S]*WAP-A1B2C3D4E5F6/);
    assert.match(text,/Organisation memberships[\s\S]*ORG-PUBLIC-01/);
    assert.match(text,/Rider application history is unavailable/);
  });
  await page.screenshot({path:path.join(evidence,'c28-my-howdi-390-light.png'),fullPage:true});
  await page.evaluate(()=>window.mount('G07'));
  await page.waitForFunction(()=>document.querySelector('[data-testid="G07"]')?.textContent.includes('WAP-A1B2C3D4E5F6'));
  await page.evaluate(()=>document.documentElement.setAttribute('data-theme','light'));
  await page.screenshot({path:path.join(evidence,'c28-roles-390-light.png'),fullPage:true});
  await page.evaluate(()=>document.documentElement.setAttribute('data-theme','dark'));
  await page.screenshot({path:path.join(evidence,'c28-roles-390-dark.png'),fullPage:true});
  await page.evaluate(()=>document.documentElement.setAttribute('data-theme','light'));
  await page.evaluate(()=>window.navigation=[]);
  await page.getByRole('button',{name:/Worker/}).first().click();
  await page.evaluate(()=>window.mount('G09',{role:'worker'}));
  await page.waitForFunction(()=>document.querySelector('[data-testid="G09"]')?.textContent.includes('Provide corrections'));
  await page.screenshot({path:path.join(evidence,'c28-worker-correction-390-light.png'),fullPage:true});
  await page.getByRole('button',{name:'Provide corrections'}).click();
  await test("verified nextAction routes the applicant to the existing Worker correction destination",async()=>{
    assert.deepEqual(await page.evaluate(()=>window.navigation.at(-1)),['area','works','become']);
  });
  await page.evaluate(()=>window.mount('G09',{role:'seller'}));
  await page.waitForFunction(()=>document.querySelector('[data-testid="G09"]')?.textContent.includes('Continue verification'));
  await page.screenshot({path:path.join(evidence,'c28-vendor-approved-inactive-390-light.png'),fullPage:true});
  await page.getByRole('button',{name:'Continue verification'}).click();
  await test("approved but inactive vendor follows only the verified completion destination",async()=>{
    assert.deepEqual(await page.evaluate(()=>window.navigation.at(-1)),['area','shop','vendor']);
    assert.match(await rootText(),/approved, but this role is not active yet/);
  });
  await page.evaluate(()=>{
    window.setPayload({status:'success',roles:[{code:'VENDOR',status:'APPROVED',application:{role:'VENDOR',status:'approved',approved:true,activated:false,nextAction:{code:'open_workspace',destination:{area:'shop',view:'vendor'}}}}],applications:[],applicationSources:{vendor:'available'}});
    window.mountFresh('G09',{role:'seller'});
  });
  await page.waitForFunction(()=>document.querySelector('[data-testid="G09"]')?.textContent.includes('Verification pending'));
  await page.screenshot({path:path.join(evidence,'c28-workspace-activation-denied-390-light.png'),fullPage:true});
  await test("open_workspace nextAction is denied when the actual active role grant is absent",async()=>{
    assert.equal(await page.getByRole('button',{name:'Verification pending'}).isDisabled(),true);
    assert.doesNotMatch(await rootText(),/Open your role home/);
  });
  await page.evaluate(()=>{
    window.setPayload({status:'success',roles:[{code:'VENDOR',status:'UNRECOGNIZED_ROLE_STATUS',application:{role:'VENDOR',status:'bad-status'}}],applications:[],applicationSources:{vendor:'available'}});
    window.mountFresh('G07');
  });
  await page.waitForFunction(()=>document.querySelector('[data-testid="G07"]')?.textContent.includes('Status unavailable'));
  await test("malformed application and role statuses stay unknown instead of becoming available",async()=>{
    assert.match(await rootText(),/Status unavailable/);
    assert.doesNotMatch(await rootText(),/Seller \/ Business[\s\S]*Not active/);
  });
  await page.evaluate(()=>{
    window.setPayload({status:'success',roles:[],applications:[],memberships:[],applicationSources:{worker:'schema_unavailable',learn:'available'}});
    window.mountFresh('G07');
  });
  await page.waitForFunction(()=>document.querySelector('[data-testid="G07"]')?.textContent.includes('Worker application history is unavailable'));
  await test("unavailable application source is not displayed as an empty history",async()=>{
    assert.match(await rootText(),/Worker application history is unavailable[\s\S]*This does not mean no application exists/);
    assert.doesNotMatch(await rootText(),/No role applications are recorded/);
  });
  await page.evaluate(()=>{window.setUnauthorized();window.mountFresh('G07');});
  await page.waitForFunction(()=>document.querySelector('[data-testid="G07"]')?.textContent.includes('no longer authorized'));
  await test("401 role-status response is shown as unauthorized rather than empty",async()=>{
    assert.match(await rootText(),/session is no longer authorized/);
  });
  await page.evaluate(()=>{window.riderFixture=[];window.setPayload(null);window.mountFresh('G06');});
  await page.waitForFunction(()=>document.querySelector('[data-testid="G06-capabilities"]'));
  await page.screenshot({path:path.join(evidence,'my-roles-390-light.png'),fullPage:true});
  await page.evaluate(()=>document.documentElement.setAttribute('data-theme','dark'));
  await page.screenshot({path:path.join(evidence,'my-roles-390-dark.png'),fullPage:true});
  await page.evaluate(()=>window.mount('G07'));
  await page.waitForFunction(()=>document.querySelector('[data-testid="G07"]'));
  await page.getByRole('button',{name:/Creator/}).last().click();
  await test("active role selection opens the existing creator destination",async()=>assert.deepEqual(await page.evaluate(()=>window.navigation.at(-1)),['area','connect','creator-v2']));
  await page.evaluate(()=>window.navigation=[]);
  await page.getByRole('button',{name:/Seller \/ Business/}).click();
  await test("application row opens its existing status route rather than activating the role",async()=>assert.deepEqual(await page.evaluate(()=>window.navigation.at(-1)),['go','G09',{role:'seller'}]));
  await page.evaluate(()=>window.mount('G09',{role:'seller'}));
  await page.waitForFunction(()=>document.querySelector('[data-testid="G09"]')?.textContent.includes('Continue to requested changes'));
  await test("requested correction opens the existing seller application flow",async()=>{
    assert.match(await rootText(),/The reviewer requested changes: Update your business category/);
    await page.getByRole('button',{name:'Continue to requested changes'}).click();
    assert.deepEqual(await page.evaluate(()=>window.navigation.at(-1)),['zen','roles','BZ01']);
  });
  await page.evaluate(()=>window.mount('G09',{role:'worker'}));
  await page.waitForFunction(()=>document.querySelector('[data-testid="G09"]')?.textContent.includes('Verification pending'));
  await test("approved but unverified Worker remains nonactive and cannot open the role workspace",async()=>{
    assert.equal(await page.getByRole('button',{name:'Verification pending'}).isDisabled(),true);
    assert.match(await rootText(),/approved, but this role is not active yet/);
  });
  await page.evaluate(()=>window.mount('G09',{role:'teacher'}));
  await page.waitForFunction(()=>document.querySelector('[data-testid="G09"]')?.textContent.includes('Review application'));
  await page.getByRole('button',{name:'Review application'}).click();
  await test("rejected role offers only its existing application route",async()=>assert.deepEqual(await page.evaluate(()=>window.navigation.at(-1)),['area','learn','apply/teacher']));
  await page.evaluate(()=>window.mount('G09',{role:'guardian'}));
  await page.waitForFunction(()=>document.querySelector('[data-testid="G09"]')?.textContent.includes('Role action unavailable'));
  await test("suspended role does not expose an activation or resubmission action",async()=>assert.equal(await page.getByRole('button',{name:'Role action unavailable'}).isDisabled(),true));

  // Capture real React My HOWDI screens at the four requested widths and both token themes.
  for (const width of [390,768,1280,1440]) {
    await page.setViewportSize({width,height:900});
    await page.evaluate(()=>window.mount('G06'));
    await page.waitForFunction(()=>document.querySelector('[data-testid="G06-capabilities"]'));
    for (const theme of ['light','dark']) {
      await page.evaluate((t)=>document.documentElement.setAttribute('data-theme',t),theme);
      await page.screenshot({path:path.join(evidence,`my-howdi-${width}-${theme}.png`),fullPage:true});
    }
    await page.evaluate(()=>window.mount('G07'));
    await page.waitForFunction(()=>document.querySelector('[data-testid="G07"]'));
    for (const theme of ['light','dark']) {
      await page.evaluate((t)=>document.documentElement.setAttribute('data-theme',t),theme);
      await page.screenshot({path:path.join(evidence,`my-roles-${width}-${theme}.png`),fullPage:true});
    }
  }
  await test("My HOWDI and Roles controls stay within the viewport at all requested widths",async()=>{
    for (const width of [390,768,1280,1440]) {
      for (const screen of ['G06','G07']) {
        await page.setViewportSize({width,height:900});
        await page.evaluate((s)=>window.mount(s),screen);
        const metrics=await page.evaluate((s)=>({scroll:document.documentElement.scrollWidth,client:document.documentElement.clientWidth,smallestRow:Math.min(...[...document.querySelectorAll(`[data-testid="${s}"] .zk-row`)].map(x=>x.getBoundingClientRect().height).filter(x=>x>0))}),screen);
        assert.ok(metrics.scroll<=metrics.client+1,`${screen} ${width}px overflow ${metrics.scroll}/${metrics.client}`);
        if (metrics.smallestRow) assert.ok(metrics.smallestRow>=40,`${screen} ${width}px minimum row target ${metrics.smallestRow}`);
      }
    }
  });

  // Delayed previous-account results must not replace the current account's role state.
  await page.evaluate(()=>{window.deferRoles=true;window.switchAccount('A',2);});
  await page.waitForFunction(()=>window.requests.some(x=>x.account==='A'));
  await page.evaluate(()=>window.switchAccount('B',3));
  await page.waitForFunction(()=>window.requests.some(x=>x.account==='B'));
  await page.evaluate(()=>window.answerRoles('A',{status:'success',roles:[{code:'VENDOR',status:'REJECTED',application:{role:'VENDOR',status:'rejected',reviewerReason:'ACCOUNT_A_PRIVATE_NOTE',publicReference:'A-ONLY-REFERENCE'}}],applications:[{role:'VENDOR',status:'rejected',reviewerReason:'ACCOUNT_A_PRIVATE_NOTE',publicReference:'A-ONLY-REFERENCE'}],applicationSources:{vendor:'available'}}));
  await page.evaluate(()=>window.answerRoles('B',{status:'success',roles:[{code:'CREATOR',status:'ACTIVE',publicBadge:true}],applications:[],memberships:[],applicationSources:{vendor:'available'}}));
  await page.waitForFunction(()=>document.querySelector('[data-testid="G07"]')?.textContent.includes('Creator'));
  await test("delayed role status from account A is not rendered after account B signs in",async()=>assert.doesNotMatch(await rootText(),/ACCOUNT_A_PRIVATE_NOTE/));
  await test("browser runtime has no uncaught React errors",async()=>assert.deepEqual(pageErrors,[]));
  await writeFile(path.join(evidence,'results.json'),JSON.stringify({cases,syntheticApiFixtures:true,authenticatedBackendAcceptance:false,screenshots:[...[390,768,1280,1440].flatMap((w)=>[`my-howdi-${w}-light.png`,`my-howdi-${w}-dark.png`,`my-roles-${w}-light.png`,`my-roles-${w}-dark.png`])],notes:["The React screens and callbacks were mounted in Chromium with synthetic responses shaped from the existing endpoint source. This is client-behavior evidence only; it does not verify authenticated persistence or server-side authorization."]},null,2));
  const resultsPath=path.join(evidence,'results.json');
  const results=JSON.parse(await readFile(resultsPath,'utf8'));
  for(const name of ['c28-roles-390-light.png','c28-roles-390-dark.png','c28-my-howdi-390-light.png','c28-worker-correction-390-light.png','c28-vendor-approved-inactive-390-light.png','c28-workspace-activation-denied-390-light.png'])if(!results.screenshots.includes(name))results.screenshots.push(name);
  await writeFile(resultsPath,JSON.stringify(results,null,2));
  await page.close();
} finally { await browser?.close(); await server.close(); }
console.log(`My HOWDI role-center mounted browser: ${cases.length}/${cases.length} passed; evidence ${evidence}`);
