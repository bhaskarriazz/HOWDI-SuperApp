// Isolated mounted-browser security regression. No production API or database is used.
// PLAYWRIGHT_MODULE=<module URL/path> CHROMIUM_PATH=<optional executable> node this-file
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL("../../../", import.meta.url)).replaceAll("\\", "/");
const tmp = await mkdtemp(path.join(tmpdir(), "howdi-home-boundary-"));
const evidence = process.env.HOME_BOUNDARY_EVIDENCE || path.join(tmp, "evidence");
await mkdir(evidence, { recursive: true });
const { createServer } = await import(pathToFileURL(require.resolve("vite")).href);
const { default: react } = await import(pathToFileURL(require.resolve("@vitejs/plugin-react")).href);
let playwright = process.env.PLAYWRIGHT_MODULE || "playwright";
if (path.isAbsolute(playwright)) playwright = pathToFileURL(playwright).href;
const { chromium } = await import(playwright);
const reactDir = path.dirname(require.resolve("react/package.json"));
const reactDomDir = path.dirname(require.resolve("react-dom/package.json"));

await writeFile(path.join(tmp, "index.html"), `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Home account boundary fixture</title></head><body><div id="root"></div><script type="module" src="/fixture.jsx"></script></body></html>`);
await writeFile(path.join(tmp, "fixture.jsx"), `
import React, {useLayoutEffect} from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {G01} from '${root}/apps/customer/src/v8/zen/home/HomeMain.jsx';
import HomeWide from '${root}/apps/customer/src/v8/zen/home/HomeWide.jsx';
window.requests=[]; window.commits=[]; window.samples=[]; window.navigation=[];
window.live={account:'A',epoch:1,phase:'signed_in',boundary:'synthetic-boundary-A',valid:true};
const tag=(s)=>s.account+':'+s.epoch;
const marker=(s,kind)=>'PRIVATE_'+s.account+'_'+s.epoch+'_'+kind;
function makeContext(origin){
  return {
    user:origin.phase==='signed_in'?{full_name:'Fixture customer',public_username:'fixture_'+origin.account.toLowerCase(),city:'Fixture city'}:null,
    authPhase:origin.phase,authReason:origin.phase==='signed_out'?'logout':'login',
    sessionBoundary:origin.boundary,authEpoch:origin.epoch,apiBase:'',
    isLiveInstance:()=>window.live.valid&&window.live.phase==='signed_in'&&window.live.boundary===origin.boundary,
    isCurrentBoundary:(b)=>window.live.valid&&window.live.phase==='signed_in'&&b===origin.boundary&&b===window.live.boundary,
    isLiveGuest:()=>window.live.valid&&origin.phase==='signed_out'&&window.live.phase==='signed_out'&&window.live.epoch===origin.epoch,
    openAccount:(...a)=>window.navigation.push(a),openArea:(...a)=>window.navigation.push(a),requireLogin:()=>{},
    // Deliberately ignore cancellation here: settlement fences must reject late answers even from a non-cooperative transport.
    api:(route,options={})=>new Promise((resolve,reject)=>window.requests.push({route,options,origin:{...origin},originTag:tag(origin),dispatchedTag:tag(window.live),resolve,reject,settled:false})),
  };
}
let currentContext=makeContext({...window.live});
const go=(...a)=>window.navigation.push(a);
function Probe(){useLayoutEffect(()=>{window.commits.push({tag:tag(window.live),main:document.getElementById('home-main').textContent,wide:document.getElementById('home-wide').textContent,requestCount:window.requests.length})});return null;}
function Harness({ctx}){return <div id="fixtures"><section id="home-main"><G01 ctx={ctx} go={go} say={()=>{}}/></section><section id="home-wide" className="zh"><HomeWide ctx={ctx} go={go}/></section><Probe/></div>}
const app=createRoot(document.getElementById('root'));
function render(){flushSync(()=>app.render(<Harness ctx={currentContext}/>));}
window.transition=(account,epoch,{sameBoundary=false,guest=false}={})=>{
  const prior=window.live; window.live={account,epoch,phase:guest?'signed_out':'signed_in',boundary:guest?null:sameBoundary?prior.boundary:'synthetic-boundary-'+account,valid:true};
  currentContext=makeContext({...window.live}); render(); return window.commits.at(-1);
};
window.rerender=()=>{render();return window.commits.at(-1)};
window.revoke=()=>{window.live={...window.live,phase:'signed_out',valid:false}};
window.answer=(wanted,mode='success',onlyIndex=null)=>{
  for(let i=0;i<window.requests.length;i++){
    const r=window.requests[i];if(r.settled||r.originTag!==wanted||(onlyIndex!==null&&i!==onlyIndex))continue;
    r.settled=true;
    if(mode==='error'||(mode==='mixed'&&r.route.includes('/activity/'))){r.reject(Object.assign(new Error('Synthetic provider unavailable'),{status:503,code:'SYNTHETIC_UNAVAILABLE'}));continue;}
    const s=r.origin,empty=mode==='empty';
    if(r.route.includes('/api/connect/home')){
      const keys=new URL(r.route,'http://fixture.invalid').searchParams.get('sections').split(',');
      const sections={
        forYou:empty?{state:'empty',items:[]}:{state:'ready',items:[{content:{title:marker(s,'POST')}}]},
        worksRecommendations:empty?{state:'empty',items:[]}:{state:'ready',items:[{display_name:marker(s,'WORKER'),skill:'Fixture service'}]},
        continueYourJourney:empty?{state:'empty',items:[]}:{state:'ready',items:[{title:marker(s,'COURSE'),progress_percent:25}]},
        dailyQuote:empty?{state:'empty',items:[]}:{state:'ready',item:{text:marker(s,'QUOTE'),attribution:'Fixture'}},
      };r.resolve({status:'success',sections:Object.fromEntries(keys.map(k=>[k,sections[k]]))});
    }else if(r.route.includes('/activity/'))r.resolve({status:'success',items:empty?[]:[{kind:'order',title:marker(s,'ORDER'),key:'synthetic-order',at:'2026-11-14T00:00:00Z'}]});
    else if(r.route.includes('/org/spaces'))r.resolve({status:'success',spaces:empty?[]:[{code:'synthetic-space',name:marker(s,'SPACE')}]});
    else r.reject(new Error('Unexpected fixture route'));
  }
};
window.summary=()=>window.requests.map((r,i)=>({i,route:r.route,originTag:r.originTag,dispatchedTag:r.dispatchedTag,settled:r.settled,aborted:r.options.signal?.aborted===true}));
new MutationObserver(()=>window.samples.push({tag:tag(window.live),text:document.getElementById('fixtures').textContent})).observe(document.getElementById('root'),{subtree:true,childList:true,characterData:true});
render();window.fixtureReady=true;
`);

const server = await createServer({
  configFile: false, root: tmp, plugins: [react()],
  resolve: { alias: { react: reactDir, "react-dom": reactDomDir } },
  server: { host: "127.0.0.1", port: 0, fs: { allow: [root, tmp, reactDir, reactDomDir] } },
  logLevel: "error",
});
let browser;
const cases = [];
const pageErrors = [];
try {
  await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  for (const width of [390, 768, 1280, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 1000 } });
    page.on("pageerror", (e) => pageErrors.push({ width, message: e.message }));
    await page.route("**/*", (route) => route.request().url().startsWith(origin + "/") ? route.continue() : route.abort());
    const check = async (name, fn) => {
      try { await fn(); cases.push({ width, name, pass: true }); console.log(`PASS ${width}: ${name}`); }
      catch (error) {
        cases.push({ width, name, pass: false, error: error.message });
        await page.screenshot({ path: path.join(evidence, `failure-${width}-${cases.length}.png`), fullPage: true }).catch(() => {});
        throw error;
      }
    };
    const text = () => page.locator("#fixtures").textContent();
    const requests = () => page.evaluate(() => window.summary());
    const waitRequests = (tag, n = 5) => page.waitForFunction(({ tag, n }) => window.summary().filter(r => r.originTag === tag).length >= n, { tag, n });
    const answer = async (tag, mode = "success", index = null) => {
      await page.evaluate(({ tag, mode, index }) => window.answer(tag, mode, index), { tag, mode, index });
      // Allow promises and React's state commit to settle before asserting final state.
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    };
    const transition = async (account, epoch, options = {}) => {
      const first = await page.evaluate(({ account, epoch, options }) => window.transition(account, epoch, options), { account, epoch, options });
      return first;
    };
    const noPrivate = (snapshot, account, epoch) => {
      assert.ok(!snapshot.main.includes(`PRIVATE_${account}_${epoch}_`), `first committed G01 contains ${account}:${epoch} data`);
      assert.ok(!snapshot.wide.includes(`PRIVATE_${account}_${epoch}_`), `first committed standalone HomeWide contains ${account}:${epoch} data`);
    };
    try {
      await page.goto(origin);
      await page.waitForFunction(() => window.fixtureReady === true);
      await waitRequests("A:1");
      await check("actual G01 and standalone HomeWide load synthetic account A", async () => {
        await answer("A:1");
        const html = await text();
        for (const kind of ["POST", "COURSE", "QUOTE", "WORKER", "ORDER", "SPACE"]) assert.ok(html.includes(`PRIVATE_A_1_${kind}`), kind);
        assert.equal(await page.locator("#home-wide .zh-wide").isVisible(), width >= 768, "real responsive CSS controls HomeWide visibility");
      });
      await check("A to B first committed DOM contains zero A data before passive effects", async () => {
        const first = await transition("B", 2);
        noPrivate(first, "A", 1);
        await waitRequests("B:2");
        assert.ok((await requests()).filter(r => r.originTag === "A:1").every(r => r.aborted), "old read signals aborted");
        await answer("B:2");
        assert.ok((await text()).includes("PRIVATE_B_2_POST"));
        assert.ok(!(await text()).includes("PRIVATE_A_1_"));
      });
      await check("logout clears both components in the first commit and retains truthful guest Home", async () => {
        const first = await transition("guest", 3, { guest: true });
        noPrivate(first, "B", 2);
        assert.equal(first.wide, "", "signed-out standalone HomeWide has no private panels");
        await waitRequests("guest:3", 1);
        const guestReads = (await requests()).filter(r => r.originTag === "guest:3");
        assert.equal(guestReads.length, 1, "guest Home never dispatches orders or organisation reads");
        await answer("guest:3", "empty");
        assert.match(await text(), /Sign in to see your Home/);
      });
      await check("same-account epoch-only reauthentication resets the first render", async () => {
        await transition("A", 4); await waitRequests("A:4"); await answer("A:4");
        assert.ok((await text()).includes("PRIVATE_A_4_COURSE"));
        const first = await transition("A", 5, { sameBoundary: true });
        noPrivate(first, "A", 4);
        await waitRequests("A:5");
        const newer = await transition("A", 6, { sameBoundary: true });
        noPrivate(newer, "A", 4);
        await waitRequests("A:6"); await answer("A:6");
        assert.ok((await text()).includes("PRIVATE_A_6_ORDER"));
        await answer("A:5", "mixed");
        assert.ok((await text()).includes("PRIVATE_A_6_POST"), "new epoch stays visible after old success/error");
        assert.ok(!(await text()).includes("PRIVATE_A_5_"), "epoch-only stale response rejected even with unchanged boundary");
      });
      await check("late A successes and errors ignoring abort cannot overwrite B", async () => {
        await transition("A", 7); await waitRequests("A:7");
        const first = await transition("B", 8);
        noPrivate(first, "A", 6);
        await waitRequests("B:8");
        assert.ok((await requests()).filter(r => r.originTag === "A:7").every(r => r.aborted));
        const oldHome = (await requests()).find(r => r.originTag === "A:7" && r.route.includes("/api/connect/home"));
        await answer("A:7", "success", oldHome.i);
        assert.ok(!(await text()).includes("PRIVATE_A_7_"));
        assert.doesNotMatch(await text(), /Some Home sections couldn’t load|Couldn't load your orders|Couldn't load your spaces/);
        await answer("B:8");
        await answer("A:7", "mixed");
        assert.ok((await text()).includes("PRIVATE_B_8_POST"));
        assert.match(await page.locator("#home-wide").textContent(), /PRIVATE_B_8_ORDER/);
        assert.doesNotMatch(await text(), /Some Home sections couldn’t load|Couldn't load your orders|Couldn't load your spaces/);
        const samples = await page.evaluate(() => window.samples.filter(s => s.tag === "B:8").map(s => s.text));
        assert.ok(samples.every(t => !t.includes("PRIVATE_A_")), "no mutation-observer sample under B contains A content");
      });
      await check("current-account error, section retry and loading behavior remain usable", async () => {
        await transition("B", 9); await waitRequests("B:9"); await answer("B:9", "error");
        assert.match(await text(), /Some Home sections couldn’t load/);
        assert.match(await page.locator("#home-wide").textContent(), /Couldn't load your orders/);
        const before = (await requests()).length;
        await page.locator("#home-main .zh-colmain").getByRole("button", { name: "Try again", exact: true }).first().click();
        await page.waitForFunction(n => window.requests.length === n + 1, before);
        const retry = (await requests()).at(-1);
        assert.equal(new URL(retry.route, "http://fixture.invalid").searchParams.get("sections").split(",").length, 1, "section retry requests only one section");
        await answer("B:9", "success", retry.i);
        assert.ok((await page.locator("#home-main").textContent()).includes("PRIVATE_B_9_"));
        const orderBefore = (await requests()).length;
        await page.locator("#home-wide").getByRole("button", { name: "Try again", exact: true, includeHidden: true }).last().evaluate(button => button.click());
        await page.waitForFunction(({ n }) => window.requests.length === n + 1 && window.requests.at(-1).route.includes("/api/v8/activity/timeline"), { n: orderBefore });
        await answer("B:9", "success", (await requests()).at(-1).i);
        assert.match(await page.locator("#home-wide").textContent(), /PRIVATE_B_9_ORDER/);
      });
      await check("revoked live session blocks retained retry before a parent rerender", async () => {
        const before = (await requests()).length;
        await page.locator("#home-wide").getByRole("button", { name: "Try again", exact: true, includeHidden: true }).last().evaluate(button => { window.revoke(); button.click(); });
        await page.evaluate(() => Promise.resolve());
        assert.equal((await requests()).length, before, "retained retry never dispatches through new live credentials");
        const first = await page.evaluate(() => window.rerender());
        noPrivate(first, "B", 9);
        assert.equal(first.wide, "");
      });
      await check("successful empty responses preserve approved empty states and no error", async () => {
        await transition("B", 10); await waitRequests("B:10"); await answer("B:10", "empty");
        assert.match(await text(), /Nothing new for you yet/);
        assert.match(await page.locator("#home-wide").textContent(), /Orders and bookings you make show up here/);
        assert.doesNotMatch(await text(), /PRIVATE_|Some Home sections couldn’t load|Couldn't load your/);
        assert.ok((await requests()).every(r => r.originTag === r.dispatchedTag), "no retained caller dispatched under a different active account/epoch");
      });
      await writeFile(path.join(evidence, `commits-${width}.json`), JSON.stringify(await page.evaluate(() => ({ commits: window.commits, requests: window.summary(), samples: window.samples })), null, 2));
    } finally { await page.close(); }
  }
  assert.deepEqual(pageErrors, [], "no browser runtime errors");
} finally {
  await browser?.close();
  await server.close();
  await writeFile(path.join(evidence, "results.json"), JSON.stringify({ cases, pageErrors, fixtureOnly: true, evidence }, null, 2));
}
console.log(`Home account boundary browser: ${cases.filter(c => c.pass).length}/${cases.length} passed; evidence ${evidence}`);
