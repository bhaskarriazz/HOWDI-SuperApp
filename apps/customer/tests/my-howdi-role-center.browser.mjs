// Mounted G06/G07/G09 interaction and responsive evidence. API responses are synthetic fixtures only;
// this verifies current React consumers and session guards, not live authenticated service acceptance.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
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
window.navigation=[]; window.requests=[]; window.deferRoles=false; window.roleFixture=[]; window.riderFixture=[];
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
      if(window.deferRoles)return new Promise(resolve=>window.requests.push({account:origin.account,resolve}));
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
window.answerRoles=(account,roles)=>{for(const r of window.requests){if(r.account===account&&!r.done){r.done=true;r.resolve({status:'success',roles});}}};
window.setRoles=(roles)=>{window.roleFixture=roles;};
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
  await test("Rider source without public-badge metadata is never labeled a public capability",async()=>{
    const card=page.locator('[data-testid="G06-capabilities"]');
    assert.doesNotMatch(await card.locator('section').nth(0).innerText(),/Rider/);
    assert.match(await card.innerText(),/Other active role access[\s\S]*Rider[\s\S]*public badge setting not provided/);
  });
  await page.evaluate(()=>{window.riderFixture=[];window.mountFresh('G06');});
  await page.evaluate(()=>window.mount('G07'));
  await page.waitForFunction(()=>document.querySelector('[data-testid="G07"]')?.textContent.includes('Explore roles'));
  await test("G07 separates active public, other active, application lifecycle and available roles",async()=>{
    const text=await rootText();
    assert.match(text,/Active public capabilities[\s\S]*Creator/);
    assert.match(text,/Other active role access[\s\S]*Student \/ Campus/);
    assert.match(text,/Changes requested/);
    assert.match(text,/Review note: Update your business category/);
    assert.match(text,/Worker[\s\S]*Approved · verification pending/);
    assert.match(text,/uploaded qualification needs correction[\s\S]*Not approved/);
    assert.match(text,/Inactive role access[\s\S]*SUSPENDED/);
    assert.match(text,/Application reference numbers are not provided/);
    assert.doesNotMatch(text,/applicationCode|publicIdentity|userId|\bUUID\b/i);
  });
  await page.screenshot({path:path.join(evidence,'my-roles-390-light.png'),fullPage:true});
  await page.evaluate(()=>document.documentElement.setAttribute('data-theme','dark'));
  await page.screenshot({path:path.join(evidence,'my-roles-390-dark.png'),fullPage:true});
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
  await page.evaluate(()=>window.answerRoles('A',[{code:'VENDOR',status:'REJECTED',publicBadge:true,rejectionReason:'ACCOUNT_A_PRIVATE_NOTE'}]));
  await page.evaluate(()=>window.answerRoles('B',[{code:'CREATOR',status:'ACTIVE',publicBadge:true}]));
  await page.waitForFunction(()=>document.querySelector('[data-testid="G07"]')?.textContent.includes('Creator'));
  await test("delayed role status from account A is not rendered after account B signs in",async()=>assert.doesNotMatch(await rootText(),/ACCOUNT_A_PRIVATE_NOTE/));
  await test("browser runtime has no uncaught React errors",async()=>assert.deepEqual(pageErrors,[]));
  await writeFile(path.join(evidence,'results.json'),JSON.stringify({cases,syntheticApiFixtures:true,authenticatedBackendAcceptance:false,screenshots:[...[390,768,1280,1440].flatMap((w)=>[`my-howdi-${w}-light.png`,`my-howdi-${w}-dark.png`,`my-roles-${w}-light.png`,`my-roles-${w}-dark.png`])],notes:["The React screens and callbacks were mounted in Chromium with synthetic responses shaped from the existing endpoint source. This is client-behavior evidence only; it does not verify authenticated persistence or server-side authorization."]},null,2));
  await page.close();
} finally { await browser?.close(); await server.close(); }
console.log(`My HOWDI role-center mounted browser: ${cases.length}/${cases.length} passed; evidence ${evidence}`);
