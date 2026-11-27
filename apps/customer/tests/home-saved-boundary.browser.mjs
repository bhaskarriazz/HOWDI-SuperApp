// G14 My HOWDI saved-items session boundary regression. Isolated synthetic APIs only.
// This verifies client state isolation and lifecycle behavior, not authenticated API acceptance.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL("../../../", import.meta.url)).replaceAll("\\", "/");
const tmp = await mkdtemp(path.join(tmpdir(), "howdi-saved-boundary-"));
const evidence = process.env.SAVED_BOUNDARY_EVIDENCE || path.join(tmp, "evidence");
await mkdir(evidence, { recursive: true });
const { createServer } = await import(pathToFileURL(require.resolve("vite")).href);
const { default: react } = await import(pathToFileURL(require.resolve("@vitejs/plugin-react")).href);
let playwright = process.env.PLAYWRIGHT_MODULE || "playwright";
if (path.isAbsolute(playwright)) playwright = pathToFileURL(playwright).href;
const { chromium } = await import(playwright);
const reactDir = path.dirname(require.resolve("react/package.json"));
const reactDomDir = path.dirname(require.resolve("react-dom/package.json"));

await writeFile(path.join(tmp, "index.html"), `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Saved items account boundary fixture</title></head><body><div id="root"></div><script type="module" src="/fixture.jsx"></script></body></html>`);
await writeFile(path.join(tmp, "fixture.jsx"), `
import React from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {G14} from '${root}/apps/customer/src/v8/zen/home/HomeSettings.jsx';
import {G06} from '${root}/apps/customer/src/v8/zen/home/HomeAccount.jsx';
import {G20} from '${root}/apps/customer/src/v8/zen/home/extra/account.jsx';
import {G28} from '${root}/apps/customer/src/v8/zen/home/HomeAccount.jsx';
import {G15} from '${root}/apps/customer/src/v8/zen/home/HomeSettings.jsx';
window.requests=[]; window.live={account:'A',epoch:1,phase:'signed_in',boundary:'boundary-A',valid:true}; window.notices=[]; window.navigation=[]; window.roleFixture=[]; window.roleApiFailures=[]; window.supportFixture={categories:[{id:11,name:'Account',category_code:'ACCOUNT',is_active:true}],tickets:[]};
const tag=(s)=>s.account+':'+s.epoch;
const marker=(s,kind)=>'PRIVATE_'+s.account+'_'+s.epoch+'_'+kind;
function makeContext(origin){ return {
  user:origin.phase==='signed_in'?{full_name:'Fixture customer',public_username:'fixture_'+origin.account.toLowerCase()}:null,
  authPhase:origin.phase,sessionBoundary:origin.boundary,authEpoch:origin.epoch,apiBase:'',
  isLiveInstance:()=>window.live.valid&&window.live.phase==='signed_in'&&window.live.boundary===origin.boundary,
  isCurrentBoundary:(b)=>window.live.valid&&window.live.phase==='signed_in'&&b===origin.boundary&&b===window.live.boundary,
  isLiveGuest:()=>window.live.valid&&origin.phase==='signed_out'&&window.live.phase==='signed_out'&&window.live.epoch===origin.epoch,
  openArea:(...a)=>window.navigation.push(a),openAccount:()=>{},openZen:(...a)=>window.navigation.push(a),requireLogin:()=>window.notices.push('login'),
  api:(route,options={})=>{ const pathname=new URL(route,'http://fixture.invalid').pathname; if(window.roleApiFailures.includes(pathname))return Promise.reject(Object.assign(new Error('Synthetic status failure'),{status:503})); if(pathname==='/api/my-howdi/roles')return Promise.resolve({roles:window.roleFixture}); if(pathname==='/api/v8/rides')return Promise.resolve({applications:[]}); return new Promise((resolve,reject)=>window.requests.push({route,options,origin:{...origin},originTag:tag(origin),resolve,reject,settled:false})); },
}; }
let currentContext=makeContext({...window.live}); const app=createRoot(document.getElementById('root'));
function render(){flushSync(()=>app.render(<G14 ctx={currentContext} back={()=>{}} say={(x)=>window.notices.push(x)}/>));}
window.transition=(account,epoch,{guest=false}={})=>{ window.live={account,epoch,phase:guest?'signed_out':'signed_in',boundary:guest?null:'boundary-'+account,valid:true}; currentContext=makeContext({...window.live}); render(); return document.querySelector('[data-testid="G14"]')?.textContent||''; };
window.answer=(wanted,values={})=>{ for(const r of window.requests){if(r.settled||r.originTag!==wanted)continue;r.settled=true;const p=new URL(r.route,'http://fixture.invalid').pathname;if(values.fail?.includes(p)){r.reject(Object.assign(new Error('Synthetic 503'),{status:503}));continue;}const s=r.origin;if(p==='/api/connect/profile-content')r.resolve({saved:values.empty?[]:[{id:'POST-'+s.account,title:marker(s,'POST')}]});else if(p==='/api/shop/wishlist')r.resolve({items:values.empty?[]:[{id:'PRODUCT-'+s.account,name:marker(s,'PRODUCT')}],unavailableCount:0});else if(p.startsWith('/api/shop/wishlist/'))r.resolve({status:'success'});else if(p==='/api/auth/sessions/me')r.resolve({sessions:[{ref:'opaque-'+s.account,device_name:'Private device '+s.account,current:true,last_seen_at:new Date().toISOString()}]});else if(p==='/api/auth/password/status')r.resolve({password_enabled:true});else if(p==='/api/support/categories')r.resolve({categories:window.supportFixture.categories});else if(p==='/api/support/tickets/me')r.resolve({tickets:window.supportFixture.tickets});else if(p==='/api/support/tickets'&&r.options.method==='POST'){const ticket={id:44,ticket_code:'HD-FIXTURE',subject:r.options.body.subject,message:r.options.body.message,status:'OPEN',messages:[{id:1,sender_type:'CUSTOMER',message:r.options.body.message}]};window.supportFixture.tickets=[ticket];r.resolve({ticket});}else if(p.endsWith('/detail')){const ticket=window.supportFixture.tickets[0];r.resolve({ticket,messages:ticket?.messages||[]});}else if(p.endsWith('/messages')){const ticket=window.supportFixture.tickets[0];ticket.messages.push({id:2,sender_type:'CUSTOMER',message:r.options.body.message});r.resolve({});}else r.reject(new Error('Unexpected fixture path'));} };
window.summary=()=>window.requests.map((r)=>({route:r.route,method:r.options.method||'GET',originTag:r.originTag,settled:r.settled,aborted:r.options.signal?.aborted===true}));
render();window.fixtureReady=true;
window.openDestination=(target)=>flushSync(()=>app.render(<G28 ctx={currentContext} back={()=>window.navigation.push(['back'])} params={{target}}/>));
window.openHub=(fresh=false)=>{if(fresh)currentContext=makeContext({...window.live});flushSync(()=>app.render(<G06 ctx={currentContext} go={(...a)=>window.navigation.push(a)} back={()=>window.navigation.push(['back'])}/>));};
window.openSecurity=()=>flushSync(()=>app.render(<G20 ctx={currentContext} back={()=>window.navigation.push(['back'])} say={()=>{}}/>));
window.openSupport=()=>flushSync(()=>app.render(<G15 ctx={currentContext} back={()=>window.navigation.push(['back'])} say={()=>{}}/>));
window.changeSecurityAccount=(account,epoch)=>{window.live={account,epoch,phase:'signed_in',boundary:'boundary-'+account,valid:true};currentContext=makeContext({...window.live});flushSync(()=>app.render(<G20 ctx={currentContext} back={()=>{}} say={()=>{}}/>));return document.body.textContent||'';};
`);

const server = await createServer({ configFile: false, root: tmp, plugins: [react()], resolve: { alias: { react: reactDir, "react-dom": reactDomDir } }, server: { host: "127.0.0.1", port: 0, fs: { allow: [root, tmp, reactDir, reactDomDir] } }, logLevel: "error" });
let browser;
const cases = [];
const test = async (name, fn) => { try { await fn(); cases.push({ name, pass: true }); console.log(`PASS ${name}`); } catch (error) { cases.push({ name, pass: false, error: error.message }); throw error; } };
try {
  await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const pageErrors=[]; page.on("pageerror",(e)=>pageErrors.push(e.message));
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/,(r)=>r.abort());
  await page.goto(origin); await page.waitForFunction(()=>window.fixtureReady===true);
  const waitFor = async (tag,count=2)=>page.waitForFunction(({tag,count})=>window.summary().filter(x=>x.originTag===tag).length>=count,{tag,count});
  const waitForPaths = async (tag,paths)=>page.waitForFunction(({tag,paths})=>paths.every(p=>window.summary().some(x=>x.originTag===tag&&new URL(x.route,'http://fixture.invalid').pathname===p)),{tag,paths});
  const answer = async(tag,values)=>{await page.evaluate(({tag,values})=>window.answer(tag,values),{tag,values});await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));};
  const text = async()=>page.locator('[role="region"][data-testid="G14"]').textContent();

  await waitFor("A:1");
  const firstB = await page.evaluate(()=>window.transition('B',2));
  await test("account A saved content is absent in B's first DOM commit",()=>assert.doesNotMatch(firstB,/PRIVATE_A_1_/));
  await waitFor("B:2");
  await test("old account requests are cancelled on account switch",async()=>assert.ok((await page.evaluate(()=>window.summary())).filter(x=>x.originTag==='A:1').every(x=>x.aborted)));
  await answer("A:1");
  await test("late success from A cannot populate B's saved list",async()=>assert.doesNotMatch(await text(),/PRIVATE_A_1_/));
  await answer("B:2");
  await test("current B posts and products load from existing account APIs",async()=>{const t=await text();assert.match(t,/PRIVATE_B_2_POST/);assert.match(t,/PRIVATE_B_2_PRODUCT/);});

  await page.getByRole("button",{name:"Remove"}).first().click();
  await page.waitForFunction(()=>window.summary().some(x=>x.route.includes('/api/shop/wishlist/PRODUCT-B')));
  await test("remove saved product uses the existing authenticated wishlist delete route",async()=>assert.ok((await page.evaluate(()=>window.summary())).some(x=>x.route.includes('/api/shop/wishlist/PRODUCT-B')&&x.originTag==='B:2')));
  await page.evaluate(()=>{window.roleFixture=[{code:'CREATOR',status:'ACTIVE',publicBadge:true},{code:'LEARNER',status:'PENDING',publicBadge:false}];window.openHub();});
  await page.waitForFunction(()=>document.querySelector('[data-testid="G06-capabilities"]')?.textContent.includes('Creator'));
  await test("My HOWDI separates API-confirmed public capabilities from role applications",async()=>{const card=page.locator('[data-testid="G06-capabilities"]');const text=await card.textContent();assert.match(text,/Active public capabilities[\s\S]*Creator[\s\S]*Role applications[\s\S]*Student/);});
  await page.evaluate(()=>{window.roleApiFailures=['/api/v8/rides'];window.roleFixture=[{code:'CREATOR',status:'ACTIVE',publicBadge:true}];window.openHub(true);});
  await page.waitForFunction(()=>document.querySelector('[data-testid="G06-capabilities"]')?.textContent.includes('Rider application status is unavailable'));
  await test("rider status API failure does not become a false empty capability or application state",async()=>{const t=await page.locator('[data-testid="G06-capabilities"]').textContent();assert.match(t,/Rider capability status is unavailable/);assert.match(t,/Rider application status is unavailable/);assert.doesNotMatch(t,/No active public capabilities are linked/);assert.doesNotMatch(t,/No role applications are currently in review/);});
  await page.evaluate(()=>{window.roleApiFailures=[];window.roleFixture=[{code:'CREATOR',status:'ACTIVE',publicBadge:true},{code:'LEARNER',status:'PENDING',publicBadge:false}];window.openHub(true);});
  await page.waitForFunction(()=>document.querySelector('[data-testid="G06-capabilities"]')?.textContent.includes('Student'));
  await page.screenshot({path:path.join(evidence,"myhowdi-role-summary-mobile.png"),fullPage:true});
  await page.evaluate(()=>window.openSupport()); await waitForPaths("B:2",["/api/support/tickets/me","/api/support/categories"]); await answer("B:2");
  await page.getByRole('button',{name:'Contact HOWDI support'}).click();
  await page.getByRole('textbox',{name:'Subject'}).fill('Account access question');
  await page.getByRole('textbox',{name:'Message'}).fill('Please help me review my account access settings.');
  await page.getByRole('button',{name:'Send request'}).click();
  await page.waitForFunction(()=>window.summary().some(x=>x.route==='/api/support/tickets'&&x.originTag==='B:2'));
  await answer("B:2");
  await test("Help submits the real support-ticket contract and shows confirmation only after a ticket response",async()=>{assert.equal(await page.getByText(/Request HD-FIXTURE/).count(),1);assert.ok((await page.evaluate(()=>window.summary())).some(x=>x.route==='/api/support/tickets'&&x.method==='POST'&&x.originTag==='B:2'));});
  await test("support request is submitted once despite repeated render behavior",async()=>assert.equal((await page.evaluate(()=>window.summary())).filter(x=>x.route==='/api/support/tickets'&&x.method==='POST').length,1));
  await page.waitForFunction(()=>{const s=window.summary();return s.filter(x=>x.route==='/api/support/tickets/me'&&x.originTag==='B:2').length>=2&&s.filter(x=>x.route==='/api/support/categories'&&x.originTag==='B:2').length>=2;}); await answer("B:2");
  await page.getByRole('button',{name:'Done'}).click();
  await page.screenshot({path:path.join(evidence,"myhowdi-support-history-mobile.png"),fullPage:true});
  await page.getByRole('button',{name:/Account access question/}).click();
  await page.waitForFunction(()=>window.summary().some(x=>x.route.endsWith('/detail')&&x.originTag==='B:2')); await answer("B:2");
  await test("support history opens only the selected account's ticket detail",async()=>assert.equal(await page.getByText('Please help me review my account access settings.').count(),1));
  await page.getByRole('textbox',{name:'Reply'}).fill('I am adding a follow-up to my support request.');
  await page.getByRole('button',{name:'Send reply'}).click();
  await page.waitForFunction(()=>window.summary().some(x=>x.route.endsWith('/messages')&&x.method==='POST'&&x.originTag==='B:2')); await answer("B:2");
  await page.waitForFunction(()=>window.summary().filter(x=>x.route.endsWith('/detail')&&x.originTag==='B:2').length>=2); await answer("B:2");
  await test("support reply uses the existing message route and refreshes real response state",async()=>assert.equal(await page.getByText('I am adding a follow-up to my support request.').count(),1));
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>{const s=window.summary();return s.filter(x=>x.route==='/api/support/tickets/me'&&x.originTag==='B:2').length>=3&&s.filter(x=>x.route==='/api/support/categories'&&x.originTag==='B:2').length>=3;}); await answer("B:2");
  await page.getByRole('button',{name:'Contact HOWDI support'}).click();
  await test("support composer keeps the submit action disabled until required inputs are valid",async()=>assert.equal(await page.getByRole('button',{name:'Send request'}).isDisabled(),true));
  await page.getByRole('textbox',{name:'Subject'}).fill('A second support request'); await page.getByRole('textbox',{name:'Message'}).fill('This request receives a synthetic service-unavailable response.');
  await page.getByRole('button',{name:'Send request'}).click();
  await page.waitForFunction(()=>window.summary().filter(x=>x.route==='/api/support/tickets'&&x.method==='POST').length===2);
  await answer("B:2",{fail:["/api/support/tickets"]});
  await test("support 503 is shown as unconfirmed with a recheck action, never as success",async()=>{assert.equal(await page.getByText('Request HD-FIXTURE').count(),0);assert.equal(await page.getByRole('button',{name:'Recheck support requests'}).count(),1);});
  await page.evaluate(()=>window.transition('guest',3,{guest:true}));
  await test("logout immediately clears saved items",async()=>assert.doesNotMatch(await text(),/PRIVATE_B_2_/));
  await test("guest view performs no saved-item API reads",async()=>assert.equal((await page.evaluate(()=>window.summary())).filter(x=>x.originTag==='guest:3').length,0));
  await page.evaluate(()=>window.openDestination('communities'));
  await test("legacy communities destination has an explicit Connect bridge",async()=>{assert.equal(await page.getByRole('heading',{name:'Communities'}).count(),1);await page.getByRole('button',{name:'Open Communities'}).click();assert.deepEqual(await page.evaluate(()=>window.navigation.at(-1)),['connect','communities']);});
  await page.evaluate(()=>window.openDestination('unknown-legacy-target'));
  await test("unknown legacy destination reports unavailable instead of opening My HOWDI overview",async()=>{assert.equal(await page.getByRole('heading',{name:'Page unavailable'}).count(),1);assert.deepEqual(await page.evaluate(()=>window.navigation.at(-1)),['connect','communities']);});
  await page.evaluate(()=>window.openHub());
  await test("My HOWDI Privacy entry opens the authenticated Audiences & data screen",async()=>{await page.getByRole('button',{name:/Privacy, audiences & data/}).click();assert.deepEqual(await page.evaluate(()=>window.navigation.at(-1)),['G21']);});
  await page.evaluate(()=>window.openHub());
  await test("My HOWDI Data & storage entry opens the existing device settings screen",async()=>{await page.getByRole('button',{name:/Data & storage/}).click();assert.deepEqual(await page.evaluate(()=>window.navigation.at(-1)),['XA02']);});
  await page.evaluate(()=>window.openHub());
  await test("membership row opens the existing subscription screen without fabricated prices",async()=>{await page.getByRole('button',{name:/Membership \/ Plans/}).click();assert.deepEqual(await page.evaluate(()=>window.navigation.at(-1)),['spark','P04']);assert.doesNotMatch(await page.locator('body').textContent(),/₹99|₹199/);});
  await page.evaluate(()=>window.transition('C',4)); await waitFor("C:4");
  await page.evaluate(()=>window.openSecurity());
  await waitForPaths("C:4",["/api/auth/sessions/me","/api/auth/password/status"]); await answer("C:4");
  await test("security exposes the existing unavailable change-phone flow",async()=>{await page.getByRole('button',{name:/Change phone number/}).click();assert.deepEqual(await page.evaluate(()=>window.navigation.at(-1)),['home','XA04']);});
  const switched=await page.evaluate(()=>window.changeSecurityAccount('D',5));
  await test("Security clears the previous device list immediately on account switch",()=>assert.doesNotMatch(switched,/Private device C/));
  await waitForPaths("D:5",["/api/auth/sessions/me","/api/auth/password/status"]); await answer("D:5");
  await test("Security shows only the newly authenticated account's device after reload",async()=>{const body=await page.locator('body').textContent();assert.match(body,/Private device D/);assert.doesNotMatch(body,/Private device C/);});
  await test("browser reports no runtime errors",()=>assert.deepEqual(pageErrors,[]));
  await writeFile(path.join(evidence,"results.json"),JSON.stringify({cases,fixtureOnly:true,authenticatedBackendAcceptance:false,notes:["React components and handlers were exercised in Chromium; mocked API responses do not establish authenticated backend persistence."],screenshots:["myhowdi-role-summary-mobile.png","myhowdi-support-history-mobile.png"]},null,2));
  await page.close();
} finally { await browser?.close(); await server.close(); }
console.log(`G14 session boundary browser: ${cases.filter(c=>c.pass).length}/${cases.length} passed; evidence ${evidence}`);
