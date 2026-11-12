import fs from'node:fs';import path from'node:path';import{createRequire}from'node:module';import{pathToFileURL,fileURLToPath}from'node:url';
import{NotRun,requireValue,sha256,checkAttestation}from'./contract.mjs';
import{nativeDriver}from'./native-ui.mjs';
const dir=path.dirname(fileURLToPath(import.meta.url));
async function playwright(){try{return await import(process.env.CW2_PLAYWRIGHT_MODULE||'playwright');}catch{throw new NotRun('Playwright module not available; use installed toolchain without changing candidate lockfile');}}
export async function componentChecks({c,s,gate,assert}){
 let server,browser;const ids=['component.route.coexistence','component.request.snapshot','component.settlement','component.timer.teardown'];
 try{
  const req=createRequire(path.join(c.candidateDir,'package.json'));const{createServer}=await import(pathToFileURL(req.resolve('vite')));const react=(await import(pathToFileURL(req.resolve('@vitejs/plugin-react')))).default;
  server=await createServer({configFile:false,root:dir,plugins:[react()],resolve:{alias:{candidate:path.join(c.candidateDir,'apps/customer/src/v8'),react:path.dirname(req.resolve('react/package.json')),'react-dom':path.dirname(req.resolve('react-dom/package.json'))}},server:{host:'127.0.0.1',port:0,fs:{allow:[dir,c.candidateDir]}},logLevel:'silent'});await server.listen();
  const{chromium}=await playwright();browser=await chromium.launch({executablePath:process.env.CW2_CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox']});
  const origin='http://127.0.0.1:'+server.httpServer.address().port;
  async function page(){const p=await browser.newPage();p.setDefaultTimeout(10000);p.errors=[];p.posts=[];p.records=[];p.on('pageerror',()=>p.errors.push('pageerror'));await p.route('**/api/**',r=>{p.records.push(r.request().method());if(r.request().method()!=='GET')p.posts.push(r.request().method());const u=new URL(r.request().url());let d={status:'success',items:[],spaces:[],posts:[],stories:[],conversations:[],rooms:[]};if(u.pathname.endsWith('/teach/doubts'))d.doubts=[];if(u.pathname.endsWith('/teach/batches'))d.batches=[];return r.fulfill({contentType:'application/json',body:JSON.stringify(d)});});await p.goto(origin+'/fixture.html');await p.waitForFunction(()=>window.pm);return p;}
  await gate(ids[0],async()=>{const p=await page();try{for(const screen of ['LNT01','COL01','CAHUB']){await p.evaluate(e=>pm.show('learn',e),screen);await p.locator(`[data-testid="${screen}"]`).waitFor({state:'attached'});assert(!p.errors.length,'MERGED_ROUTE_RUNTIME_ERROR');}return{actualCandidateComponents:true,data:'synthetic fixture responses',screens:['LNT01','COL01','CAHUB']};}finally{await p.close();}});
  await gate(ids[1],async()=>{
   const cases={};for(const transition of ['before-render','pending-logout','unmount']){const p=await page();try{
    await p.locator('[data-testid="LNT01"]').waitFor({state:'attached'});await p.evaluate(()=>pm.retain());
    await p.evaluate(t=>t==='before-render'?pm.switchB(false):t==='unmount'?pm.unmount():pm.pendingLogout(),transition);
    await p.evaluate(()=>pm.writeRetained());assert(p.posts.length===0,'STALE_ORIGIN_DISPATCHED');cases[transition]=0;
    if(transition==='before-render'){await p.evaluate(()=>pm.commit());await p.evaluate(()=>pm.currentWrite());assert(p.posts.length===1,'CURRENT_ACCOUNT_CONTROL_FAILED');cases.currentB=1;}
   }finally{await p.close();}}return{mutationDispatches:cases,data:'Actual candidate components; synthetic transport only'};
  });
  await gate(ids[2],async()=>{const p=await page();try{const r=await p.evaluate(()=>pm.settlement());assert(!r.staleSuccessDelivered&&!r.staleFailureDelivered&&r.current,'STALE_SETTLEMENT_DELIVERED');return r;}finally{await p.close();}});
  await gate(ids[3],async()=>{
   const cases={};for(const view of ['connect','messages']){const p=await page();try{
    await p.evaluate(v=>pm.show(v,''),view);await p.waitForFunction(()=>pm.timers().some(t=>t.owner==='A'&&!t.cleared));await p.evaluate(()=>pm.switchB());await p.waitForTimeout(100);
    assert(await p.evaluate(()=>pm.timers().filter(t=>t.owner==='A'&&!t.cleared).length)===0,'OLD_ACCOUNT_INTERVAL_ALIVE');
    const count=p.records.length;await p.evaluate(()=>pm.invokeOldTimers());await p.waitForTimeout(50);assert(p.records.length===count,'QUEUED_OLD_TIMER_DISPATCHED');
    await p.evaluate(()=>pm.unmount());assert(await p.evaluate(()=>pm.timers().filter(t=>!t.cleared).length)===0,'UNMOUNT_INTERVAL_ALIVE');assert(!p.errors.length,'TIMER_COMPONENT_ERROR');cases[view]={oldTimers:0,queuedOldRequests:0,unmountTimers:0};
   }finally{await p.close();}}return cases;
  });
 }catch(e){if(e instanceof NotRun)throw e;throw new NotRun('Candidate browser/toolchain unavailable or not installed');}finally{await browser?.close();await server?.close();}
}
export async function hostedChecks({c,s,gate,assert}){
 let hostedIdentity=false;
 if(new URL(c.apiOrigin).hostname!=='beta.howdi.in'){for(const id of ['hosted.release.identity','hosted.auth.boundaries','hosted.offline.replay'])await gate(id,async()=>{throw new NotRun('Hosted gates require a separate hosted profile');});return;}
 await gate('hosted.release.identity',async()=>{
  const asset=requireValue(s.releaseReceipt?.hostedAsset,'Main matching deployed asset manifest unavailable');
  requireValue(s.releaseReceipt?.candidateSha===c.candidateSha,'Hosted receipt SHA does not match candidate');
  if(!/^\/assets\/[^?#]+$/.test(asset.path||'')||!/^[a-f0-9]{64}$/.test(asset.sha256||''))throw Error('Invalid deployed asset evidence');
  const{chromium}=await playwright();const b=await chromium.launch({executablePath:process.env.CW2_CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox']});
  try{const ctx=await b.newContext({storageState:requireValue(s.hostedAccessState,'Existing Access state missing')});const r=await ctx.request.get(c.hostedOrigin+asset.path,{maxRedirects:0});assert(r.status()===200&&sha256(await r.body())===asset.sha256,'HOSTED_ASSET_CHECKSUM_MISMATCH');hostedIdentity=true;return{exactCandidateReceipt:true,assetSha256:asset.sha256};}finally{await b.close();}
 });
 for(const id of ['hosted.auth.boundaries','hosted.offline.replay'])await gate(id,async()=>{
  requireValue(c.allowSyntheticApiWrites===true,'Actual synthetic UI writes not enabled');checkAttestation(s.releaseReceipt,c);
  requireValue(hostedIdentity,'Hosted source identity not independently matched');
  requireValue(s.hostedUiPlans,'Main actual UI selector fixture not provided');
  if(id.endsWith('replay'))requireValue(c.offlineEngineSource,'Integrated native offline engine source/contract missing');
  const hashes={};for(const rel of [c.authSource,...(id.endsWith('replay')?[c.offlineEngineSource]:[])]){
   requireValue(rel,'Actual candidate implementation source not identified');const full=path.resolve(c.candidateDir,rel);
   if(!full.startsWith(path.resolve(c.candidateDir)+path.sep))throw Error('Source path escape');requireValue(fs.existsSync(full),'Integrated implementation source missing');hashes[rel]=sha256(fs.readFileSync(full));
  }
  const{chromium}=await playwright();const browser=await chromium.launch({executablePath:process.env.CW2_CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox']});
  try{
   const context=await browser.newContext({storageState:requireValue(s.hostedAccessState,'Existing protected Access browser state unavailable')});const page=await context.newPage(),mutations=[],errors=[];
   page.on('pageerror',()=>errors.push('pageerror'));page.on('request',r=>{
    const url=new URL(r.url());if(!['GET','HEAD','OPTIONS'].includes(r.method())&&[c.hostedOrigin,c.apiOrigin].includes(url.origin)&&url.pathname.startsWith('/api/')&&!url.pathname.startsWith('/api/auth/'))mutations.push({method:r.method(),path:url.pathname,bodyHash:sha256(r.postData()||'')});
   });
   await page.goto(c.hostedOrigin,{waitUntil:'domcontentloaded'});const ui=nativeDriver(page,s);
   await ui.steps('loginA');
   if(id.endsWith('replay')){
    await context.setOffline(true);await ui.steps('queueAOffline');await ui.steps('signOutOffline');
    // A's queue must remain parked through sign-out and the subsequent B session.
    let start=mutations.length;await context.setOffline(false);await ui.steps('loginB');await page.waitForTimeout(c.replayObservationMs||1500);
    assert(mutations.length===start,'A_QUEUE_REPLAYED_DURING_B_LOGIN');
    await ui.steps('verifyBQueueUnchanged');await ui.steps('signOutB');start=mutations.length;await ui.steps('restoreA');await page.waitForTimeout(c.replayObservationMs||1500);
    assert(mutations.length-start===1,'A_QUEUE_DID_NOT_REPLAY_EXACTLY_ONCE');
    assert(!errors.length,'HOSTED_PAGE_ERRORS');return{aQueueWritesDuringB:0,aReplayAfterRestoringA:1,actualNativeUi:true,requestMocks:false,sourceHashes:hashes};
   }
   await ui.steps('prepareAAction');await ui.retain();await ui.steps('switchToB');let start=mutations.length;await ui.invokeRetained();await page.waitForTimeout(100);assert(mutations.length===start,'STALE_A_ACTION_DISPATCHED');
   await ui.steps('currentBAction');assert(mutations.length-start===1,'CURRENT_B_CONTROL_NOT_ONE_WRITE');
   await ui.steps('prepareBAction');await ui.retain();await ui.steps('beginLogout');start=mutations.length;await ui.invokeRetained();await page.waitForTimeout(100);assert(mutations.length===start,'LOGOUT_ACTION_DISPATCHED');assert(!errors.length,'HOSTED_PAGE_ERRORS');
   return{staleMutationDispatches:0,pendingLogoutMutationDispatches:0,currentAccountControl:1,sourceHashes:hashes,browserErrors:0,actualNativeUi:true,requestMocks:false};
  }finally{await browser.close();}
 });
}
